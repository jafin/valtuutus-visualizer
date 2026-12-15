import { describe, expect, it } from 'vitest'
import { exampleModel } from '../test/exampleModel'
import type { SchemaModel } from '../api/contract'
import { sampleData } from './samples'
import { parseTuples } from './tuples'

describe('sampleData', () => {
  const { tuplesText, queries } = sampleData(exampleModel)
  const parsed = parseTuples(tuplesText)

  it('produces tuples that parse cleanly and fill every relation', () => {
    expect(parsed.errors).toEqual([])
    const used = new Set(parsed.relations.map((r) => r.relation))
    expect([...used].sort()).toEqual(['content_manager', 'member', 'parent', 'user_manager'])
  })

  it('builds a parent chain for a self-referencing relation', () => {
    expect(parsed.relations).toContainEqual({
      entityType: 'organisation', entityId: 'dept', relation: 'parent', subjectType: 'organisation', subjectId: 'acme',
    })
  })

  it('asks one check per permission, an allowed-looking and a denied one, and a lookup', () => {
    const checks = queries.filter((q) => q.kind === 'check')
    expect(new Set(checks.map((q) => q.permission)).size).toBe(6)
    const grantees = new Set(parsed.relations.filter((r) => r.subjectType === 'user').map((r) => r.subjectId))
    expect(checks.some((q) => grantees.has(q.subjectId))).toBe(true)
    expect(checks.some((q) => !grantees.has(q.subjectId))).toBe(true)
    expect(queries.filter((q) => q.kind === 'lookupEntity')).toHaveLength(1)
  })

  it('handles a schema with usersets and attributes', () => {
    const model: SchemaModel = {
      functions: [],
      entities: [
        { name: 'user', line: 1, relations: [], attributes: [], permissions: [] },
        { name: 'team', line: 2, relations: [{ name: 'member', line: 3, targets: [{ type: 'user', relation: null }] }], attributes: [], permissions: [] },
        {
          name: 'doc', line: 5,
          relations: [{ name: 'viewer', line: 6, targets: [{ type: 'team', relation: 'member' }] }],
          attributes: [{ name: 'public', line: 7, type: 'bool' }],
          permissions: [{ name: 'view', line: 8, source: 'viewer or public', expr: { kind: 'or', children: [{ kind: 'ref', name: 'viewer' }, { kind: 'ref', name: 'public' }] } }],
        },
      ],
    }
    const out = sampleData(model)
    const p = parseTuples(out.tuplesText)
    expect(p.errors).toEqual([])
    expect(p.relations.find((r) => r.relation === 'viewer')?.subjectRelation).toBe('member')
    expect(p.attributes).toHaveLength(1)
    expect(out.queries.length).toBeGreaterThan(1)
  })
})
