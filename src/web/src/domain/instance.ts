import type { ExplainNode, Query, SchemaModel } from '../api/contract'
import { fnAttributes } from './focus'
import type { ParsedTuples } from './tuples'

/**
 * Something the engine settled on an object: a permission, an attribute value, or a fn over attribute values.
 * `held` is unset for a note that neither passed nor failed, such as an object at the root of a walk.
 */
export type InstanceFact = { text: string; held?: boolean; permission?: true }
export type InstanceNode = { id: string; kind: 'subject' | 'object'; label: string; facts: InstanceFact[]; outcome?: boolean }
/**
 * One tuple, drawn from its subject to its object and labelled with the relation, so a path reads left to right:
 * tod -admin-> organization:acme -org · admin-> project:apollo. A walked tuple also names what it carried, and its
 * outcome is whether that held on the far side. `missing` is a tuple the engine looked for and did not find.
 */
export type InstanceEdge = { id: string; source: string; target: string; label: string; outcome?: boolean; missing: boolean }
/** The asked permission's rule, split so each term can show whether it held; `held` is unset for text and for terms never reached. */
export type RulePart = { text: string; term: boolean; held?: boolean }
export type Rule = { permission: string; parts: RulePart[] }
export type InstanceGraph = { nodes: InstanceNode[]; edges: InstanceEdge[]; rule: Rule | null }

type Check = Extract<Query, { kind: 'check' }>

const SKIPPED = /^skipped/

/**
 * The objects and tuples behind one check. The engine's Explain tree says which steps it took and how each came out;
 * the tuples say which objects those steps went through, since a walk's tree node names only the relation it followed.
 */
export function instanceGraph(query: Check, allowed: boolean, explain: ExplainNode, tuples: ParsedTuples, model: SchemaModel): InstanceGraph {
  const nodes = new Map<string, InstanceNode>()
  const edges = new Map<string, InstanceEdge>()
  const who = `${query.subjectType}:${query.subjectId}`

  const node = (id: string, kind: InstanceNode['kind'] = 'object') => {
    if (!nodes.has(id)) {
      nodes.set(id, { id, kind, label: id, facts: [] })
    }
    return nodes.get(id)!
  }
  const edge = (source: string, target: string, label: string, outcome: boolean | undefined, missing = false) => {
    node(source, source === who ? 'subject' : 'object')
    node(target)
    const id = `${source}->${target}|${label}`
    const prev = edges.get(id)
    // Seen on several branches, a tuple counts as found once any branch found it.
    if (!prev || (prev.missing && !missing)) edges.set(id, { id, source, target, label, outcome, missing })
  }
  // A tuple a walk went through, with what it carried: acme -parent-> dept carries manage_content.
  const walks = new Map<string, { source: string; target: string; via: string; carried: Map<string, boolean | undefined> }>()
  const walk = (source: string, target: string, via: string, carried: string, held: boolean | undefined) => {
    const id = `${source}->${target}|${via}`
    const w = walks.get(id) ?? { source, target, via, carried: new Map() }
    const prev = w.carried.get(carried)
    w.carried.set(carried, prev === true || held === true ? true : (prev ?? held))
    walks.set(id, w)
  }
  const isRelation = (type: string, name: string) =>
    model.entities.find((e) => e.name === type)?.relations.some((r) => r.name === name) ?? false
  const tuplesOn = (at: string, relation: string) => tuples.relations.filter((t) => `${t.entityType}:${t.entityId}` === at && t.relation === relation)
  const attributeValue = (at: string, name: string) =>
    tuples.attributes.find((a) => `${a.entityType}:${a.entityId}` === at && a.attribute === name)?.value

  const root = `${query.entityType}:${query.entityId}`
  node(who, 'subject')
  node(root).outcome = allowed
  // Each term of the rule, as the tree names it on the asked object: org.admin, owner, isActiveStatus.
  const terms = new Map<string, boolean>()

  const visit = (n: ExplainNode): void => {
    if (n.detail && SKIPPED.test(n.detail)) return
    const at = n.entityType && n.entityId ? `${n.entityType}:${n.entityId}` : null
    if (at === root && n !== explain && n.type !== 'Expression') terms.set(n.name, terms.get(n.name) === true || n.result)
    if (at) {
      switch (n.type) {
        case 'Relation': {
          const found = tuplesOn(at, n.name)
          const direct = found.filter((t) => !t.subjectRelation && `${t.subjectType}:${t.subjectId}` === who)
          const usersets = found.filter((t) => t.subjectRelation)
          if (direct.length) edge(who, at, n.name, true)
          for (const t of usersets) edge(`${t.subjectType}:${t.subjectId}`, at, n.name, undefined)
          if (!direct.length && !usersets.length && !n.result) edge(who, at, n.name, false, true)
          break
        }
        case 'TupleToUserSet': {
          const [via, target] = n.name.split('.')
          if (!via || !target) break
          const parents = tuplesOn(at, via).filter((t) => !t.subjectRelation)
          if (!parents.length) node(at).facts.push({ text: `root (no ${via})` })
          for (const p of parents) {
            const parent = `${p.subjectType}:${p.subjectId}`
            // The engine's step on the parent says whether the walk held there; visiting it draws what it found.
            const step = n.children.find((c) => `${c.entityType}:${c.entityId}` === parent)
            let held = step?.result
            if (!step && isRelation(p.subjectType, target)) {
              // A fast path answers without a step, so look for the tuple; a permission has no tuple to look for.
              const has = tuplesOn(parent, target).some((t) => !t.subjectRelation && `${t.subjectType}:${t.subjectId}` === who)
              edge(who, parent, target, has || (n.result ? undefined : false), !has)
              held = has
            }
            walk(parent, at, via, target, held ?? (parents.length === 1 ? n.result : undefined))
          }
          break
        }
        case 'Attribute': {
          const value = attributeValue(at, n.name)
          node(at).facts.push({ text: `${n.name} = ${value === undefined ? 'unset' : String(value)}`, held: n.result })
          break
        }
        case 'Function': {
          const entity = model.entities.find((e) => e.name === n.entityType)
          const args = entity ? fnAttributes(entity, n.name).map((a) => `${a} = ${String(attributeValue(at, a) ?? 'unset')}`) : []
          node(at).facts.push({ text: `${n.name}(${args.join(', ')})`, held: n.result })
          break
        }
        case 'Permission': {
          const facts = node(at).facts
          if (!facts.some((f) => f.permission && f.text === n.name)) facts.unshift({ text: n.name, held: n.result, permission: true })
          break
        }
        default:
          node(at)
      }
    }
    n.children.forEach(visit)
  }
  visit(explain)
  for (const w of walks.values()) {
    const held = [...w.carried.values()]
    const outcome = held.includes(true) ? true : held.length && held.every((h) => h === false) ? false : undefined
    edge(w.source, w.target, `${w.via} · ${[...w.carried.keys()].join(', ')}`, outcome)
  }

  // Tuples missing between the same pair share one dashed edge, so their labels don't stack on top of each other.
  const missing = new Map<string, InstanceEdge>()
  const found: InstanceEdge[] = []
  for (const e of edges.values()) {
    if (!e.missing) found.push(e)
    else {
      const id = `${e.source}->${e.target}|missing`
      const prev = missing.get(id)
      missing.set(id, prev ? { ...prev, label: `${prev.label} or ${e.label}`, outcome: prev.outcome ?? e.outcome } : { ...e, id })
    }
  }
  const source = model.entities.find((e) => e.name === query.entityType)?.permissions.find((p) => p.name === query.permission)?.source
  const rule = source ? { permission: query.permission, parts: ruleParts(source, terms) } : null
  return { nodes: [...nodes.values()], edges: [...found, ...missing.values()], rule }
}

const KEYWORDS = new Set(['and', 'or', 'not'])

function ruleParts(source: string, terms: Map<string, boolean>): RulePart[] {
  const parts: RulePart[] = []
  let last = 0
  for (const m of source.matchAll(/[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)?/g)) {
    if (KEYWORDS.has(m[0])) continue
    if (m.index > last) parts.push({ text: source.slice(last, m.index), term: false })
    parts.push({ text: m[0], term: true, ...(terms.has(m[0]) ? { held: terms.get(m[0]) } : {}) })
    last = m.index + m[0].length
  }
  if (last < source.length) parts.push({ text: source.slice(last), term: false })
  return parts
}
