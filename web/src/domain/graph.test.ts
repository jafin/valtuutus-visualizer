import { describe, expect, it } from 'vitest'
import { exampleModel } from '../test/exampleModel'
import { buildGraph, dependencySubgraph } from './graph'

const g = buildGraph(exampleModel)
const edgeSet = new Set(g.edges.map((e) => `${e.source}->${e.target}${e.dashed ? ' (walk)' : ''}${e.label ? ` [${e.label}]` : ''}`))

describe('buildGraph for example.vtt', () => {
  it('has a node per entity, relation and permission', () => {
    expect(g.nodes.filter((n) => n.kind === 'entity').map((n) => n.id)).toEqual(['user', 'organisation'])
    expect(g.nodes.filter((n) => n.kind === 'relation')).toHaveLength(4)
    expect(g.nodes.filter((n) => n.kind === 'permission')).toHaveLength(6)
  })

  it('entity owns members, relations point at target entities', () => {
    expect(edgeSet).toContain('organisation->organisation.parent')
    expect(edgeSet).toContain('organisation.member->user')
    expect(edgeSet).toContain('organisation.parent->organisation')
  })

  it('permissions point at refs and walks (dashed to the remote permission)', () => {
    expect(edgeSet).toContain('organisation.manage_users->organisation.user_manager')
    expect(edgeSet).toContain('organisation.manage_users->organisation.parent')
    expect(edgeSet).toContain('organisation.manage_users->organisation.manage_users (walk) [via parent]')
    expect(edgeSet).toContain('organisation.direct_member->organisation.member')
  })

  it('emits a walk back to the same permission as a dashed self-loop on that permission', () => {
    const loops = g.edges.filter((e) => e.source === e.target)
    expect(loops.map((e) => e.source).sort()).toEqual(['organisation.is_member', 'organisation.manage_content', 'organisation.manage_users'])
    expect(loops.every((e) => e.dashed && e.label === 'via parent')).toBe(true)
  })

  it('does not loop a walk that lands on a different permission', () => {
    const model = structuredClone(exampleModel)
    model.entities[1]!.permissions[0] = { name: 'manage_users', line: 25, source: 'parent.is_member', expr: { kind: 'walk', via: 'parent', target: 'is_member' } }
    const edges = buildGraph(model).edges
    expect(edges.some((e) => e.source === e.target && e.source === 'organisation.manage_users')).toBe(false)
    expect(edges.map((e) => e.id)).toContain('organisation.manage_users->organisation.is_member|via parent|walk')
  })

  it('dependency subgraph of a permission excludes unrelated siblings', () => {
    const sub = dependencySubgraph(g, 'organisation.direct_member')
    expect([...sub.nodes].sort()).toEqual(['organisation', 'organisation.direct_member', 'organisation.member', 'user'])
  })
})
