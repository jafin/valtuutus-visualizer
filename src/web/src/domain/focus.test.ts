import { describe, expect, it } from 'vitest'
import type { EvaluateRequest, EvaluateResponse } from '../api/contract'
import projectsFixture from '../test/fixtures/projects.json'
import { projectsModel } from '../test/projectsModel'
import { edgeOutcome, focusHighlight, queryFocus } from './focus'
import { buildGraph } from './graph'

const { request, response } = projectsFixture as { request: EvaluateRequest; response: EvaluateResponse }
if (!response.ok) throw new Error('fixture should hold results')
const graph = buildGraph(projectsModel)
const focusOf = (i: number) => queryFocus(projectsModel, request.queries[i]!, response.results[i])
const traced = (i: number) => Object.fromEntries(focusOf(i).trace)

describe('queryFocus from real Explain trees', () => {
  it('tod delete apollo: the org.admin walk held, the team.owner walk did not', () => {
    expect(traced(0)).toEqual({
      'project.delete': true,
      'project.team': false,
      'team.owner': false,
      'project.org': true,
      'organization.admin': true,
    })
  })

  it('luke view apollo: follows the userset into team:north, and leaves the skipped attribute out', () => {
    const t = traced(1)
    expect(t).toMatchObject({ 'project.member': true, team: true, 'team.member': true, 'organization.member': false })
    expect(t).not.toHaveProperty('project.public')
  })

  it('tod edit gemini: the failing fn marks its attribute, and the skipped branch is not reached', () => {
    expect(traced(3)).toEqual({ 'project.edit': false, 'project.status': false })
  })

  it('a lookup has no trace but still names the permission it asks about', () => {
    const f = focusOf(7)
    expect(f.starts).toEqual(['project.edit'])
    expect(f.trace.size).toBe(0)
  })
})

describe('focusHighlight', () => {
  it('covers the permission dependencies and the traced path, not the rest of the schema', () => {
    const h = focusHighlight(graph, focusOf(1))
    expect([...h.nodes]).toEqual(expect.arrayContaining(['project', 'project.view', 'project.member', 'team', 'team.member']))
    expect(h.nodes.has('group')).toBe(false)
    expect(h.edges.has('team->team.member')).toBe(true)
  })

  it('colours a step by the outcome of the node it leads into', () => {
    const f = focusOf(0)
    expect(edgeOutcome(f, 'project.delete', 'organization.admin')).toBe(true)
    expect(edgeOutcome(f, 'project.delete', 'team.owner')).toBe(false)
    expect(edgeOutcome(f, 'project', 'project.delete')).toBeUndefined()
  })
})
