import type { ExplainNode, Query, QueryResult, SchemaModel } from '../api/contract'
import type { ParsedTuples } from './tuples'

export type SegmentKind = 'subject' | 'relation' | 'object' | 'text'
export type Segment = { kind: SegmentKind; text: string }
export type Sentence = Segment[]

const text = (t: string): Segment => ({ kind: 'text', text: t })
const subject = (t: string): Segment => ({ kind: 'subject', text: t })
const relation = (t: string): Segment => ({ kind: 'relation', text: t })
const object = (t: string): Segment => ({ kind: 'object', text: t })

export const sentenceText = (s: Sentence) => s.map((x) => x.text).join('')

const entityRef = (n: { entityType: string | null; entityId: string | null }) =>
  n.entityType && n.entityId ? `${n.entityType}:${n.entityId}` : 'this object'

const isSkipped = (n: ExplainNode) => n.detail?.startsWith('skipped') ?? false

function join(items: Sentence[], sep: string): Sentence {
  return items.flatMap((item, i) => (i === 0 ? item : [text(sep), ...item]))
}

type Perm = { name: string; at: string }
type Clause = { because: Sentence; conclusion: Sentence }

function prove(n: ExplainNode, who: string, perm: Perm | null): Clause[] {
  const live = n.children.filter((c) => c.result && !isSkipped(c))
  switch (n.type) {
    case 'Permission': {
      const here = { name: n.name, at: entityRef(n) }
      return live.slice(0, 1).flatMap((c) => prove(c, who, here))
    }
    case 'Expression':
      if (n.name === 'and') return n.children.filter((c) => !isSkipped(c)).flatMap((c) => prove(c, who, perm))
      if (n.name === 'not') return [clause([text('the excluded condition does not apply')], who, perm, n)]
      return live.slice(0, 1).flatMap((c) => prove(c, who, perm))
    case 'TupleToUserSet': {
      const via = n.name.split('.')[0] ?? n.name
      const hit = live.find((c) => c.type === 'Permission')
      const inner = hit ? prove(hit, who, perm) : []
      const because = hit
        ? [object(entityRef(hit)), text(' is '), relation(via), text(' of '), object(entityRef(n))]
        : [relation(via), text(' of '), object(entityRef(n)), text(' grants it')]
      return [...inner, clause(because, who, perm, n)]
    }
    case 'Relation':
      return [clause([subject(who), text(' is '), relation(n.name), text(' of '), object(entityRef(n))], who, perm, n)]
    case 'Attribute':
      return [clause([relation(n.name), text(' is true on '), object(entityRef(n))], who, perm, n)]
    default:
      return [clause([relation(n.name), text(' holds on '), object(entityRef(n))], who, perm, n)]
  }
}

function clause(because: Sentence, who: string, perm: Perm | null, at: ExplainNode): Clause {
  const p = perm ?? { name: at.name, at: entityRef(at) }
  return { because, conclusion: [subject(who), text(' → '), relation(p.name), text(' on '), object(p.at)] }
}

function failedItems(n: ExplainNode): Sentence[] {
  const live = n.children.filter((c) => !isSkipped(c))
  switch (n.type) {
    case 'Permission':
      return live.length ? live.flatMap(failedItems) : [[relation(n.name), text(' on '), object(entityRef(n))]]
    case 'Expression':
      if (n.name === 'or') return live.flatMap(failedItems)
      if (n.name === 'not') return [[text('not '), ...join(live.flatMap(failedItems), ', ')]]
      return [join(live.filter((c) => !c.result).flatMap(failedItems), ' and ')]
    case 'TupleToUserSet': {
      const [via, ...rest] = n.name.split('.')
      return [[relation(rest.join('.') || n.name), text(' via '), relation(via ?? n.name)]]
    }
    default:
      return [[relation(n.name), text(' on '), object(entityRef(n))]]
  }
}

function narrateCheck(q: Extract<Query, { kind: 'check' }>, allowed: boolean, root: ExplainNode): Sentence {
  const who = q.subjectId
  if (allowed) {
    const clauses = prove(root, who, null)
    return [
      text('Yes.'),
      ...clauses.flatMap((c) => [text(' '), ...c.because, text(', so '), ...c.conclusion, text('.')]),
    ]
  }
  const items = failedItems(root)
  if (root.children.length === 0 || items.length === 0) {
    return [text('No. '), subject(who), text(` cannot ${q.permission} on `), object(`${q.entityType}:${q.entityId}`), text(root.detail ? `: ${root.detail}.` : '.')]
  }
  const lead = items.length === 1 ? ' is missing: ' : ' has none of: '
  return [text('No. '), subject(who), text(lead), ...join(items, ', '), text('.')]
}

export function narrate(query: Query, result: QueryResult): Sentence {
  if (result.kind === 'error') return [text(`Could not run this query: ${result.message}`)]
  switch (query.kind) {
    case 'check':
      return result.kind === 'check' ? narrateCheck(query, result.allowed, result.explain) : mismatch()
    case 'subjectPermission': {
      if (result.kind !== 'subjectPermission') return mismatch()
      const yes = Object.entries(result.permissions).filter(([, v]) => v).map(([k]) => [relation(k)])
      const no = Object.entries(result.permissions).filter(([, v]) => !v).map(([k]) => [relation(k)])
      return [
        subject(query.subjectId),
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
      const head: Sentence = [subject(query.subjectId), text(' can '), relation(query.permission), text(' on')]
      return result.entityIds.length === 0
        ? [...head, text(' no '), object(query.entityType), text(' at all.')]
        : [...head, text(': '), ...join(result.entityIds.map((id) => [object(`${query.entityType}:${id}`)]), ', ')]
    }
    case 'lookupSubject': {
      if (result.kind !== 'lookupSubject') return mismatch()
      const head: Sentence = [text('Who can '), relation(query.permission), text(' on '), object(`${query.entityType}:${query.entityId}`)]
      return result.subjectIds.length === 0
        ? [...head, text('? Nobody.')]
        : [...head, text('? '), ...join(result.subjectIds.map((id) => [subject(id)]), ', ')]
    }
  }
}

const mismatch = (): Sentence => [text('The server returned a different kind of answer than the question asked.')]

/** The question as a chip sentence, for display above the answer. */
export function describeQuery(q: Query): Sentence {
  switch (q.kind) {
    case 'check':
      return [text('Is '), subject(q.subjectId), text(' allowed to '), relation(q.permission), text(' on '), object(`${q.entityType}:${q.entityId}`), text('?')]
    case 'subjectPermission':
      return [text('What can '), subject(q.subjectId), text(' do on '), object(`${q.entityType}:${q.entityId}`), text('?')]
    case 'lookupEntity':
      return [text('Which '), object(q.entityType), text(' can '), subject(q.subjectId), text(' '), relation(q.permission), text('?')]
    case 'lookupSubject':
      return [text('Which '), subject(q.subjectType), text(' can '), relation(q.permission), text(' on '), object(`${q.entityType}:${q.entityId}`), text('?')]
  }
}

/** A subject-only type (an entity with an empty body, like `user`) reads fine as a bare id. Any other subject keeps its type. */
export function subjectRef(model: SchemaModel | null, type: string, id: string, relation?: string): string {
  const entity = model?.entities.find((e) => e.name === type)
  const subjectOnly = !!entity && !entity.relations.length && !entity.attributes.length && !entity.permissions.length
  return `${subjectOnly && !relation ? id : `${type}:${id}`}${relation ? `#${relation}` : ''}`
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
    relation(a.attribute),
    text(` = ${JSON.stringify(a.value)}`),
  ])
  return [...rels, ...attrs]
}
