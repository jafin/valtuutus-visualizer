import type { ExplainNode, Query, SchemaModel } from '../api/contract'
import { fnAttributes } from './focus'
import { subjectRef } from './narrate'
import type { ParsedTuples } from './tuples'

/** Something the engine read off an object on the way: an attribute value, or a fn over attribute values. */
export type InstanceFact = { text: string; held: boolean }
export type InstanceNode = { id: string; kind: 'subject' | 'object'; label: string; facts: InstanceFact[]; outcome?: boolean }
/**
 * One tuple, drawn from its subject to its object and labelled with the relation, so a path reads left to right:
 * kim -admin-> organization:acme -org-> project:apollo. `missing` is a tuple the engine looked for and did not find.
 */
export type InstanceEdge = { id: string; source: string; target: string; label: string; outcome?: boolean; missing: boolean }
export type InstanceGraph = { nodes: InstanceNode[]; edges: InstanceEdge[] }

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
      const [type = '', ident = ''] = id.split(':')
      nodes.set(id, { id, kind, label: kind === 'subject' ? subjectRef(model, type, ident) : id, facts: [] })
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
  const tuplesOn = (at: string, relation: string) => tuples.relations.filter((t) => `${t.entityType}:${t.entityId}` === at && t.relation === relation)
  const attributeValue = (at: string, name: string) =>
    tuples.attributes.find((a) => `${a.entityType}:${a.entityId}` === at && a.attribute === name)?.value

  node(who, 'subject')
  node(`${query.entityType}:${query.entityId}`).outcome = allowed

  const visit = (n: ExplainNode): void => {
    if (n.detail && SKIPPED.test(n.detail)) return
    const at = n.entityType && n.entityId ? `${n.entityType}:${n.entityId}` : null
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
          if (!parents.length) node(at).facts.push({ text: `no ${via}`, held: false })
          for (const p of parents) {
            const parent = `${p.subjectType}:${p.subjectId}`
            edge(parent, at, via, undefined)
            const has = tuplesOn(parent, target).some((t) => !t.subjectRelation && `${t.subjectType}:${t.subjectId}` === who)
            edge(who, parent, target, has || (n.result ? undefined : false), !has)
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
        default:
          node(at)
      }
    }
    n.children.forEach(visit)
  }
  visit(explain)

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
  return { nodes: [...nodes.values()], edges: [...found, ...missing.values()] }
}
