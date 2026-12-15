import ELK from 'elkjs/lib/elk.bundled.js'
import type { Graph } from './graph'

export const NODE_SIZE = { width: 150, height: 40 }
export type Positions = Map<string, { x: number; y: number }>

const elk = new ELK()

export async function layoutGraph(graph: Graph): Promise<Positions> {
  const laid = await elk.layout({
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.spacing.nodeNode': '24',
      'elk.layered.spacing.nodeNodeBetweenLayers': '70',
    },
    children: graph.nodes.map((n) => ({ id: n.id, ...NODE_SIZE })),
    edges: graph.edges.map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] })),
  })
  return new Map((laid.children ?? []).map((c) => [c.id, { x: c.x ?? 0, y: c.y ?? 0 }]))
}
