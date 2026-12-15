import type { EntityModel, ExplainNode, Query, QueryResult, SchemaModel } from '../api/contract'
import type { ParsedTuples } from './tuples'

export type SegmentKind = 'subject' | 'relation' | 'permission' | 'attribute' | 'object' | 'text'
export type Segment = { kind: SegmentKind; text: string }
export type Sentence = Segment[]

const text = (t: string): Segment => ({ kind: 'text', text: t })
const subject = (t: string): Segment => ({ kind: 'subject', text: t })
const relation = (t: string): Segment => ({ kind: 'relation', text: t })
const attribute = (t: string): Segment => ({ kind: 'attribute', text: t })
const object = (t: string): Segment => ({ kind: 'object', text: t })

export const sentenceText = (s: Sentence) => s.map((x) => x.text).join('')

const entityRef = (n: { entityType: string | null; entityId: string | null }) =>
  n.entityType && n.entityId ? `${n.entityType}:${n.entityId}` : 'this object'

const isSkipped = (n: ExplainNode) => n.detail?.startsWith('skipped') ?? false
const evaluated = (n: ExplainNode) => n.children.filter((c) => !isSkipped(c))

function join(items: Sentence[], sep: string): Sentence {
  return items.flatMap((item, i) => (i === 0 ? item : [text(sep), ...item]))
}

/** "a", "a and b", "a, b and c" */
function list(items: Sentence[]): Sentence {
  if (items.length < 2) return items[0] ?? []
  return [...join(items.slice(0, -1), ', '), text(' and '), ...items[items.length - 1]!]
}

/** One step of the argument: the facts, then what they settle about one permission on one object. */
type Clause = { facts: Sentence[]; conclusion: Sentence }
/** Clauses settled deeper in the tree come first; `facts` are what this node adds to its parent's clause. */
type Reason = { clauses: Clause[]; facts: Sentence[] }
type Verdict = 'holds' | 'fails'

const fact = (s: Sentence): Reason => ({ clauses: [], facts: [s] })
const merge = (rs: Reason[]): Reason => ({ clauses: rs.flatMap((r) => r.clauses), facts: rs.flatMap((r) => r.facts) })

const conclude = (who: string, verdict: Verdict, perm: string, at: string): Sentence =>
  verdict === 'holds'
    ? [subject(who), text(' → '), relation(perm), text(' on '), object(at)]
    : [subject(who), text(' cannot '), relation(perm), text(' on '), object(at)]

const isRelationOf = (who: string, rel: string, at: string, negated = false): Sentence =>
  [subject(who), text(negated ? ' is not ' : ' is '), relation(rel), text(' of '), object(at)]

/** Settles a permission node into its own clause; its parent sees only the conclusion, or the walk that reached it. */
function settle(n: ExplainNode, who: string, verdict: Verdict): Clause[] {
  const inner = explain(n, who, verdict)
  return [...inner.clauses, { facts: inner.facts, conclusion: conclude(who, verdict, n.name, entityRef(n)) }]
}

type Explainer = Record<Verdict, (n: ExplainNode, who: string) => Reason>

const EXPLAINERS: Record<ExplainNode['type'], Explainer> = {
  Permission: {
    holds: (n, who) => because(evaluated(n).filter((c) => c.result).slice(0, 1), who, 'holds'),
    fails: (n, who) => because(evaluated(n), who, 'fails'),
  },
  Expression: {
    holds: (n, who) => {
      const live = evaluated(n)
      if (n.name === 'not') return because(live, who, 'fails')
      if (n.name === 'and') return because(live, who, 'holds')
      return because(live.filter((c) => c.result).slice(0, 1), who, 'holds')
    },
    fails: (n, who) => {
      const live = evaluated(n)
      if (n.name === 'not') return because(live, who, 'holds')
      if (n.name === 'and') return because(live.filter((c) => !c.result), who, 'fails')
      return because(live, who, 'fails')
    },
  },
  Relation: {
    // A userset tuple (project:apollo#member@team:north#member) nests the relation that matched on the subject set.
    holds: (n, who) => {
      const via = evaluated(n).find((c) => c.result)
      if (!via) return fact(isRelationOf(who, n.name, entityRef(n)))
      const r = explain(via, who, 'holds')
      return { clauses: r.clauses, facts: [...r.facts, [text('every '), relation(via.name), text(' of '), object(entityRef(via)), text(' is '), relation(n.name), text(' of '), object(entityRef(n))]] }
    },
    fails: (n, who) => fact(isRelationOf(who, n.name, entityRef(n), true)),
  },
  TupleToUserSet: {
    holds: (n, who) => {
      const { via, target } = walk(n)
      const parent = evaluated(n).find((c) => c.result)
      // The engine's fast path joins the two relations without reporting which object it went through.
      if (!parent) return fact([subject(who), text(' is '), relation(target), text(' of the '), relation(via), text(' of '), object(entityRef(n))])
      const bridge = [object(entityRef(parent)), text(' is '), relation(via), text(' of '), object(entityRef(n))]
      return parentReason(parent, who, 'holds', bridge)
    },
    fails: (n, who) => {
      const { via, target } = walk(n)
      const parents = evaluated(n)
      if (parents.length === 0) {
        return n.detail?.startsWith('no matching')
          ? fact([object(entityRef(n)), text(' has no '), relation(via)])
          : fact([subject(who), text(' is not '), relation(target), text(' of any '), relation(via), text(' of '), object(entityRef(n))])
      }
      return merge(parents.map((p) => parentReason(p, who, 'fails', [subject(who), text(' cannot '), relation(target), text(' on '), relation(via), text(' '), object(entityRef(p))])))
    },
  },
  Attribute: {
    holds: (n) => fact([attribute(n.name), text(' is true on '), object(entityRef(n))]),
    fails: (n) => fact([attribute(n.name), text(' is not true on '), object(entityRef(n))]),
  },
  Function: {
    holds: (n) => fact([relation(n.name), text(' holds on '), object(entityRef(n))]),
    fails: (n) => fact([relation(n.name), text(' does not hold on '), object(entityRef(n))]),
  },
  FusedOp: {
    holds: (n) => fact([relation(n.name), text(' holds on '), object(entityRef(n))]),
    fails: (n) => fact([relation(n.name), text(' does not hold on '), object(entityRef(n))]),
  },
}

function walk(n: ExplainNode) {
  const [via = n.name, ...rest] = n.name.split('.')
  return { via, target: rest.join('.') || n.name }
}

/** A walk reached a parent object: a permission there settles in its own clause and the walk bridges to it; anything else reads inline. */
function parentReason(parent: ExplainNode, who: string, verdict: Verdict, bridge: Sentence): Reason {
  if (parent.type === 'Permission') return { clauses: settle(parent, who, verdict), facts: [bridge] }
  const r = explain(parent, who, verdict)
  return verdict === 'holds' ? { clauses: r.clauses, facts: [...r.facts, bridge] } : r
}

function explain(n: ExplainNode, who: string, verdict: Verdict): Reason {
  return EXPLAINERS[n.type][verdict](n, who)
}

/** Explains each child, settling any permission reached through a plain reference into its own clause. */
function because(children: ExplainNode[], who: string, verdict: Verdict): Reason {
  return merge(children.map((c) => {
    if (c.type !== 'Permission') return explain(c, who, verdict)
    return { clauses: settle(c, who, verdict), facts: [conclude(who, verdict, c.name, entityRef(c))] }
  }))
}

function narrateCheck(q: Extract<Query, { kind: 'check' }>, allowed: boolean, root: ExplainNode, model: SchemaModel | null): Sentence {
  const who = subjectRef(model, q.subjectType, q.subjectId)
  const verdict: Verdict = allowed ? 'holds' : 'fails'
  const r = explain(root, who, verdict)
  const at = `${q.entityType}:${q.entityId}`
  if (r.facts.length === 0 && r.clauses.length === 0) {
    return [text(allowed ? 'Yes. ' : 'No. '), ...conclude(who, verdict, q.permission, at), text(root.detail ? `: ${root.detail}.` : '.')]
  }
  const clauses = [...r.clauses, { facts: r.facts, conclusion: conclude(who, verdict, q.permission, at) }]
  return [
    text(allowed ? 'Yes.' : 'No.'),
    ...clauses.flatMap((c) => [text(' '), ...(c.facts.length ? [...list(c.facts), text(', so ')] : []), ...c.conclusion, text('.')]),
  ]
}

export function narrate(query: Query, result: QueryResult, model: SchemaModel | null): Sentence {
  if (result.kind === 'error') return [text(`Could not run this query: ${result.message}`)]
  switch (query.kind) {
    case 'check':
      return result.kind === 'check' ? narrateCheck(query, result.allowed, result.explain, model) : mismatch()
    case 'subjectPermission': {
      if (result.kind !== 'subjectPermission') return mismatch()
      const yes = Object.entries(result.permissions).filter(([, v]) => v).map(([k]) => [relation(k)])
      const no = Object.entries(result.permissions).filter(([, v]) => !v).map(([k]) => [relation(k)])
      return [
        subject(subjectRef(model, query.subjectType, query.subjectId)),
        text(' on '),
        object(`${query.entityType}:${query.entityId}`),
        text(yes.length ? ' can: ' : ' can do nothing'),
        ...join(yes, ', '),
        ...(no.length ? [text('. Cannot: '), ...join(no, ', ')] : []),
        text('.'),
      ]
    }
    case 'lookupEntity': {
      if (result.kind !== 'lookupEntity') return mismatch()
      const head: Sentence = [subject(subjectRef(model, query.subjectType, query.subjectId)), text(' can '), relation(query.permission), text(' on')]
      return result.entityIds.length === 0
        ? [...head, text(' no '), object(query.entityType), text(' at all.')]
        : [...head, text(': '), ...join(result.entityIds.map((id) => [object(`${query.entityType}:${id}`)]), ', ')]
    }
    case 'lookupSubject': {
      if (result.kind !== 'lookupSubject') return mismatch()
      const head: Sentence = [text('Who can '), relation(query.permission), text(' on '), object(`${query.entityType}:${query.entityId}`)]
      return result.subjectIds.length === 0
        ? [...head, text('? Nobody.')]
        : [...head, text('? '), ...join(result.subjectIds.map((id) => [subject(subjectRef(model, query.subjectType, id))]), ', ')]
    }
  }
}

const mismatch = (): Sentence => [text('The server returned a different kind of answer than the question asked.')]

/** The question as a chip sentence, for display above the answer. */
export function describeQuery(q: Query, model: SchemaModel | null): Sentence {
  const who = 'subjectId' in q ? subjectRef(model, q.subjectType, q.subjectId) : ''
  switch (q.kind) {
    case 'check':
      return [text('Is '), subject(who), text(' allowed to '), relation(q.permission), text(' on '), object(`${q.entityType}:${q.entityId}`), text('?')]
    case 'subjectPermission':
      return [text('What can '), subject(who), text(' do on '), object(`${q.entityType}:${q.entityId}`), text('?')]
    case 'lookupEntity':
      return [text('Which '), object(q.entityType), text(' can '), subject(who), text(' '), relation(q.permission), text('?')]
    case 'lookupSubject':
      return [text('Which '), subject(q.subjectType), text(' can '), relation(q.permission), text(' on '), object(`${q.entityType}:${q.entityId}`), text('?')]
  }
}

/**
 * Sentences name schema members without knowing which kind they are (a check can ask about a relation as well as a
 * permission), so colour each name by what the schema declares it as. A name declared as different kinds on
 * different entities keeps the relation colour.
 */
export function colourMembers(sentence: Sentence, model: SchemaModel | null): Sentence {
  if (!model) return sentence
  const kinds = new Map<string, Set<SegmentKind>>()
  const add = (name: string, kind: SegmentKind) => (kinds.get(name) ?? kinds.set(name, new Set()).get(name)!).add(kind)
  for (const e of model.entities) {
    e.relations.forEach((r) => add(r.name, 'relation'))
    e.permissions.forEach((p) => add(p.name, 'permission'))
    e.attributes.forEach((a) => add(a.name, 'attribute'))
  }
  return sentence.map((s) => {
    const k = s.kind === 'relation' ? kinds.get(s.text) : undefined
    return k?.size === 1 ? { ...s, kind: [...k][0]! } : s
  })
}

const isSubjectOnly = (e: EntityModel) => !e.relations.length && !e.attributes.length && !e.permissions.length

/**
 * A subject of the schema's only subject-only type (an entity with an empty body, like `user`) reads fine as a bare id.
 * With two such types (`user` and `service_account`) a bare id could be either, so every subject keeps its type.
 */
export function subjectRef(model: SchemaModel | null, type: string, id: string, relation?: string): string {
  const subjectOnly = model?.entities.filter(isSubjectOnly) ?? []
  const bare = !relation && subjectOnly.length === 1 && subjectOnly[0]!.name === type
  return `${bare ? id : `${type}:${id}`}${relation ? `#${relation}` : ''}`
}

export function tupleSentences(p: ParsedTuples, model: SchemaModel | null): Sentence[] {
  const rels = p.relations.map<Sentence>((r) => [
    subject(subjectRef(model, r.subjectType, r.subjectId, r.subjectRelation)),
    text(' is '),
    relation(r.relation),
    text(' of '),
    object(`${r.entityType}:${r.entityId}`),
  ])
  const attrs = p.attributes.map<Sentence>((a) => [
    object(`${a.entityType}:${a.entityId}`),
    text(' has '),
    attribute(a.attribute),
    text(` = ${JSON.stringify(a.value)}`),
  ])
  return [...rels, ...attrs]
}
