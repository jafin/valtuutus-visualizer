import { describe, expect, it } from 'vitest'
import { exampleModel } from '../test/exampleModel'
import { buildGraph } from './graph'
import { layoutGraph, nodeWidth, NODE_HEIGHT } from './layout'

const g = buildGraph(exampleModel)

describe('layoutGraph', () => {
  it('lays out every node of the example graph at distinct positions', async () => {
    const { nodes } = await layoutGraph(g)
    expect(nodes.size).toBe(g.nodes.length)
    expect(new Set([...nodes.values()].map((p) => `${p.x},${p.y}`)).size).toBe(g.nodes.length)
  })

  it('routes every edge and places every edge label', async () => {
    const { edges } = await layoutGraph(g)
    for (const e of g.edges) {
      const routed = edges.get(e.id)
      expect(routed?.points.length, e.id).toBeGreaterThanOrEqual(2)
      if (e.label) expect(routed?.label, e.id).toBeDefined()
    }
  })

  it('keeps edge labels off every node', async () => {
    const { nodes, edges } = await layoutGraph(g)
    const sized = g.nodes.map((n) => ({ ...nodes.get(n.id)!, w: nodeWidth(n) }))
    for (const [id, { label }] of edges) {
      if (!label) continue
      const hit = sized.some((n) => label.x < n.x + n.w && label.x + label.width > n.x && label.y < n.y + NODE_HEIGHT && label.y + label.height > n.y)
      expect(hit, id).toBe(false)
    }
  })
})

describe('nodeWidth', () => {
  it('grows with the label so long names are not truncated', () => {
    expect(nodeWidth({ label: 'direct_manage_content' })).toBeGreaterThan(nodeWidth({ label: 'parent' }))
    expect(nodeWidth({ label: 'direct_manage_content' })).toBeGreaterThan(150)
  })
})
