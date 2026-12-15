import type { AttributeTuple, AttributeValue, EntityModel, Expr, Query, RelationTuple, SchemaModel } from '../api/contract'
import { formatTuples } from './tuples'

const SUBJECT_POOLS = [
  ['kim', 'ben', 'carl'],
  ['alice', 'bob', 'cara'],
  ['dana', 'eli', 'fay'],
]
const OBJECT_POOLS = [
  ['acme', 'dept'],
  ['north', 'south'],
  ['alpha', 'beta'],
  ['red', 'blue'],
  ['hq', 'lab'],
]
const ATTRIBUTE_SAMPLES: Record<string, AttributeValue> = { bool: true, int: 42, string: 'demo', decimal: 3.5 }

const isSubjectOnly = (e: EntityModel) => e.relations.length === 0 && e.permissions.length === 0 && e.attributes.length === 0

type Names = { subjects: Map<string, string[]>; objects: Map<string, string[]> }

export function sampleData(model: SchemaModel): { tuplesText: string; queries: Query[] } {
  const entities = new Map(model.entities.map((e) => [e.name, e]))
  const names = assignNames(model)
  const relations: RelationTuple[] = []
  const attributes: AttributeTuple[] = []
  const granted = new Map<string, string>() // "entity.relation" -> subject id given that relation

  // Only the first two subjects of a type receive grants; the third stays an outsider for denied checks.
  let grantCounter = 0
  for (const e of model.entities) {
    const ids = names.objects.get(e.name)
    if (!ids) continue
    const [root, leaf] = ids as [string, string]
    for (const r of e.relations) {
      for (const t of r.targets) {
        const isChain = t.type === e.name && t.relation === null
        const entityId = isChain || t.type === e.name ? leaf : root
        const targetSubjects = names.subjects.get(t.type)
        let subjectId: string
        if (targetSubjects) {
          subjectId = targetSubjects[grantCounter++ % 2]!
          granted.set(`${e.name}.${r.name}`, subjectId)
        } else if (entities.has(t.type)) {
          subjectId = names.objects.get(t.type)?.[0] ?? root
        } else continue
        relations.push({
          entityType: e.name, entityId, relation: r.name,
          subjectType: t.type, subjectId,
          ...(t.relation ? { subjectRelation: t.relation } : {}),
        })
      }
    }
    for (const a of e.attributes) {
      attributes.push({ entityType: e.name, entityId: root, attribute: a.name, value: ATTRIBUTE_SAMPLES[a.type] ?? true })
    }
  }

  const firstSubjectType = [...names.subjects.keys()][0]
  const grantedFor = (entity: string, perm: string) => findGrant(entities, granted, entity, perm, new Set())
  const queries: Query[] = []
  let lookupDone = false

  for (const e of model.entities) {
    const ids = names.objects.get(e.name)
    if (!ids) continue
    const target = ids[ids.length - 1]!
    const subjectType = firstSubjectType
    if (!subjectType) continue
    const outsider = names.subjects.get(subjectType)![2]!
    e.permissions.forEach((p, i) => {
      const who = grantedFor(e.name, p.name) ?? names.subjects.get(subjectType)![0]!
      const whoType = [...names.subjects].find(([, ns]) => ns.includes(who))?.[0] ?? subjectType
      queries.push({ kind: 'check', entityType: e.name, entityId: target, permission: p.name, subjectType: whoType, subjectId: who })
      if (i === 0) {
        queries.push({ kind: 'check', entityType: e.name, entityId: target, permission: p.name, subjectType, subjectId: outsider })
      }
      if (!lookupDone) {
        lookupDone = true
        queries.push({ kind: 'lookupEntity', entityType: e.name, permission: p.name, subjectType: whoType, subjectId: who })
      }
    })
  }

  return { tuplesText: formatTuples(relations, attributes), queries }
}

function assignNames(model: SchemaModel): Names {
  const subjects = new Map<string, string[]>()
  const objects = new Map<string, string[]>()
  model.entities.forEach((e) => {
    if (isSubjectOnly(e)) subjects.set(e.name, SUBJECT_POOLS[subjects.size % SUBJECT_POOLS.length]!)
    else objects.set(e.name, OBJECT_POOLS[objects.size % OBJECT_POOLS.length]!)
  })
  return { subjects, objects }
}

/** First subject that was handed a relation the permission (transitively) depends on. */
function findGrant(
  entities: Map<string, EntityModel>,
  granted: Map<string, string>,
  entity: string,
  name: string,
  seen: Set<string>,
): string | undefined {
  const key = `${entity}.${name}`
  if (seen.has(key)) return undefined
  seen.add(key)
  const e = entities.get(entity)
  if (!e) return undefined
  const direct = granted.get(key)
  if (direct) return direct
  const perm = e.permissions.find((p) => p.name === name)
  if (!perm) return undefined

  const visit = (x: Expr): string | undefined => {
    switch (x.kind) {
      case 'or':
      case 'and':
        return firstDefined(x.children, visit)
      case 'not':
        return undefined
      case 'ref':
        return findGrant(entities, granted, entity, x.name, seen)
      case 'walk': {
        const via = e.relations.find((r) => r.name === x.via)
        return firstDefined(via?.targets ?? [], (t) => findGrant(entities, granted, t.type, x.target, seen))
      }
      case 'call':
        return undefined
    }
  }
  return visit(perm.expr)
}

function firstDefined<T>(items: T[], f: (x: T) => string | undefined): string | undefined {
  for (const i of items) {
    const r = f(i)
    if (r !== undefined) return r
  }
  return undefined
}
