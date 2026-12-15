import { describe, expect, it } from 'vitest'
import type { EvaluateRequest, EvaluateResponse, Query } from '../api/contract'
import projectsFixture from '../test/fixtures/projects.json'
import { projectsModel } from '../test/projectsModel'
import { instanceGraph } from './instance'
import { parseTuples } from './tuples'
import { examples } from '../examples'

const { request, response } = projectsFixture as { request: EvaluateRequest; response: EvaluateResponse }
if (!response.ok) throw new Error('fixture should hold results')
const tuples = parseTuples(examples.find((e) => e.id === 'projects')!.tuples!)

const graphOf = (i: number) => {
  const r = response.results[i]!
  if (r.kind !== 'check') throw new Error('expected a check')
  return instanceGraph(request.queries[i] as Extract<Query, { kind: 'check' }>, r.allowed, r.explain, tuples, projectsModel)
}
const edgesOf = (i: number) =>
  graphOf(i).edges.map((e) => `${e.source} -${e.label}-> ${e.target}${e.missing ? ' (missing)' : ''} ${e.outcome ?? '-'}`)

describe('instanceGraph from real Explain trees and the projects tuples', () => {
  it('kim delete apollo: names the organisation the org walk went through', () => {
    expect(edgesOf(0)).toEqual(expect.arrayContaining([
      'organization:acme -org-> project:apollo -',
      'user:kim -admin-> organization:acme true',
      'team:north -team-> project:apollo -',
      'user:kim -owner-> team:north (missing) false',
    ]))
    expect(edgesOf(1)).toEqual(expect.arrayContaining([
      'user:carl -member or admin-> organization:acme (missing) false',
    ]))
    expect(graphOf(0).nodes.find((n) => n.id === 'user:kim')?.label).toBe('user:kim')
  })

  it('carl view apollo: follows the userset through team:north', () => {
    expect(edgesOf(1)).toEqual(expect.arrayContaining(['team:north -member-> project:apollo -', 'user:carl -member-> team:north true']))
  })

  it('kim edit gemini: shows the attribute value the fn read, and nothing it skipped', () => {
    const g = graphOf(3)
    expect(g.nodes.find((n) => n.id === 'project:gemini')).toMatchObject({ outcome: false, facts: [{ text: 'isActiveStatus(status = 2)', held: false }] })
    expect(g.edges).toEqual([])
  })

  it('carl member outer: walks the nested_group chain inner to outer', () => {
    const e = edgesOf(6)
    expect(e).toEqual(expect.arrayContaining([
      'nested_group:middle -member-> nested_group:outer -',
      'nested_group:inner -member-> nested_group:middle -',
    ]))
  })
})
