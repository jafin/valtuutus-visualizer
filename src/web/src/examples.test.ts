import { describe, expect, it } from 'vitest'
import type { Query, SchemaModel } from './api/contract'
import { parseTuples } from './domain/tuples'
import { sampleData } from './domain/samples'
import { CUSTOM, defaultExample, examples, findExample, pickerValue } from './examples'
import { projectsModel } from './test/projectsModel'

const projects = findExample('projects')!
const parsed = parseTuples(projects.tuples ?? '')

describe('example registry', () => {
  it('lists the organisation tree first, then the projects schema, each with distinct ids and schema text', () => {
    expect(examples.map((e) => e.id)).toEqual(['organisations', 'projects'])
    expect(defaultExample.id).toBe('organisations')
    expect(new Set(examples.map((e) => e.schema)).size).toBe(examples.length)
    for (const e of examples) {
      expect(e.name).not.toBe('')
      expect(e.description).not.toBe('')
      expect(e.schema).toMatch(/entity user/)
    }
  })

  it('lets the organisation example fall back to generated data', () => {
    expect(defaultExample.tuples).toBeUndefined()
    expect(defaultExample.queries).toBeUndefined()
  })
})

describe('picker state', () => {
  it('shows the chosen example while its schema is untouched', () => {
    expect(pickerValue('projects', projects.schema)).toBe('projects')
  })

  it('shows custom once the schema is edited', () => {
    expect(pickerValue('projects', projects.schema + '\nentity extra {}')).toBe(CUSTOM)
  })

  it('shows custom after an upload or for an unknown id', () => {
    expect(pickerValue(null, projects.schema)).toBe(CUSTOM)
    expect(pickerValue('gone', projects.schema)).toBe(CUSTOM)
  })
})

describe('projects example data', () => {
  it('parses without errors', () => {
    expect(parsed.errors).toEqual([])
  })

  it('stays in step with the schema text the model mirrors', () => {
    const names = (re: RegExp) => [...projects.schema.matchAll(re)].map((m) => m[1]).sort()
    expect(projectsModel.entities.map((e) => e.name).sort()).toEqual(names(/^entity (\w+)/gm))
    expect(projectsModel.entities.flatMap((e) => e.relations.map((r) => r.name)).sort()).toEqual(names(/^\s*relation (\w+)/gm))
    expect(projectsModel.entities.flatMap((e) => e.attributes.map((a) => a.name)).sort()).toEqual(names(/^\s*attribute (\w+)/gm))
    expect(projectsModel.entities.flatMap((e) => e.permissions.map((p) => p.name)).sort()).toEqual(names(/^\s*permission (\w+)/gm))
  })

  it('references only relations, attributes and subject types the schema declares', () => {
    const entity = (n: string) => projectsModel.entities.find((e) => e.name === n)
    for (const t of parsed.relations) {
      const rel = entity(t.entityType)?.relations.find((r) => r.name === t.relation)
      expect(rel, `${t.entityType}#${t.relation}`).toBeDefined()
      expect(rel!.targets, `${t.entityType}#${t.relation}@${t.subjectType}`).toContainEqual({ type: t.subjectType, relation: t.subjectRelation ?? null })
    }
    for (const a of parsed.attributes) {
      const decl = entity(a.entityType)?.attributes.find((x) => x.name === a.attribute)
      expect(decl, `${a.entityType}$${a.attribute}`).toBeDefined()
      expect(typeof a.value).toBe(decl!.type === 'bool' ? 'boolean' : 'number')
    }
  })

  it('has one project that passes the status fn and one that fails it', () => {
    const status = (id: string) => parsed.attributes.find((a) => a.entityType === 'project' && a.entityId === id && a.attribute === 'status')?.value
    expect(status('apollo')).toBe(1)
    expect(status('gemini')).not.toBe(1)
  })

  it('grants project membership through a team userset, a banned owner, and a two-level nested group', () => {
    expect(parsed.relations).toContainEqual({ entityType: 'project', entityId: 'apollo', relation: 'member', subjectType: 'team', subjectId: 'north', subjectRelation: 'member' })
    const dana = (relation: string) => parsed.relations.some((r) => r.entityType === 'team' && r.relation === relation && r.subjectId === 'dana')
    expect(['owner', 'member', 'banned'].every(dana)).toBe(true)
    const nested = parsed.relations.filter((r) => r.entityType === 'nested_group' && r.subjectRelation === 'member')
    expect(nested.length).toBeGreaterThanOrEqual(2)
  })

  const queries = projects.queries ?? []
  const checks = queries.filter((q): q is Extract<Query, { kind: 'check' }> => q.kind === 'check')
  const has = (type: string, id: string, permission: string, subject: string) =>
    checks.some((q) => q.entityType === type && q.entityId === id && q.permission === permission && q.subjectId === subject)

  it('asks the demo questions: org.admin walk, userset, fn allowed and denied, not(banned), nested group, lookup', () => {
    expect(has('project', 'apollo', 'delete', 'kim')).toBe(true)
    expect(has('project', 'apollo', 'view', 'carl')).toBe(true)
    expect(has('project', 'apollo', 'edit', 'kim')).toBe(true)
    expect(has('project', 'gemini', 'edit', 'kim')).toBe(true)
    expect(has('team', 'north', 'negate_sibling_batch', 'dana')).toBe(true)
    expect(has('nested_group', 'outer', 'member', 'carl')).toBe(true)
    expect(queries.some((q) => q.kind === 'lookupEntity')).toBe(true)
  })

  it('only queries entities that have tuples', () => {
    const known = new Set([...parsed.relations, ...parsed.attributes].map((t) => `${t.entityType}:${t.entityId}`))
    for (const q of queries) if ('entityId' in q) expect(known.has(`${q.entityType}:${q.entityId}`)).toBe(true)
  })
})

describe('sampleData on the projects schema', () => {
  const out = sampleData(projectsModel as SchemaModel)
  const p = parseTuples(out.tuplesText)

  it('sets bool attributes to true and an int attribute so a == literal fn passes', () => {
    expect(p.errors).toEqual([])
    expect(p.attributes.filter((a) => a.attribute === 'active' || a.attribute === 'public').every((a) => a.value === true)).toBe(true)
    expect(p.attributes.find((a) => a.attribute === 'status')?.value).toBe(1)
  })

  it('queries only entities that hold tuples', () => {
    const known = new Set([...p.relations, ...p.attributes].map((t) => `${t.entityType}:${t.entityId}`))
    for (const q of out.queries) if ('entityId' in q) expect(known.has(`${q.entityType}:${q.entityId}`)).toBe(true)
  })
})
