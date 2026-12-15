import { expect, it } from 'vitest'
import { exampleModel } from '../test/exampleModel'
import { buildGraph } from './graph'
import { layoutGraph } from './layout'

it('lays out every node of the example graph at distinct positions', async () => {
  const g = buildGraph(exampleModel)
  const pos = await layoutGraph(g)
  expect(pos.size).toBe(g.nodes.length)
  expect(new Set([...pos.values()].map((p) => `${p.x},${p.y}`)).size).toBe(g.nodes.length)
})
