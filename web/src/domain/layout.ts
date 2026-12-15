import ELK, { type ElkExtendedEdge, type ElkNode } from 'elkjs/lib/elk.bundled.js'
import type { Graph, GraphNode } from './graph'

export const NODE_HEIGHT = 40
const MIN_NODE_WIDTH = 96
/** Horizontal padding, icon and gap around the label, matching SchemaNode's classes. */
const NODE_CHROME = 56
const CHAR_WIDTH = 8.2
const LABEL_CHAR_WIDTH = 6.4
const LABEL_HEIGHT = 16

export const nodeWidth = (n: Pick<GraphNode, 'label'>) => Math.max(MIN_NODE_WIDTH, Math.ceil(n.label.length * CHAR_WIDTH + NODE_CHROME))
const edgeLabelWidth = (text: string) => Math.ceil(text.length * LABEL_CHAR_WIDTH + 10)

export type Point = { x: number; y: number }
export type RoutedEdge = { points: Point[]; label?: Point & { width: number; height: number } }
export type Layout = { nodes: Map<string, Point>; edges: Map<string, RoutedEdge> }

const elk = new ELK()

export async function layoutGraph(graph: Graph): Promise<Layout> {
  const laid = await elk.layout({
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.spacing.nodeNode': '24',
      'elk.layered.spacing.nodeNodeBetweenLayers': '70',
      'elk.spacing.edgeLabel': '4',
    },
    children: graph.nodes.map((n) => ({ id: n.id, width: nodeWidth(n), height: NODE_HEIGHT })),
    edges: graph.edges.map<ElkExtendedEdge>((e) => ({
      id: e.id,
      sources: [e.source],
      targets: [e.target],
      ...(e.label
        ? { labels: [{ text: e.label, width: edgeLabelWidth(e.label), height: LABEL_HEIGHT, layoutOptions: { 'elk.edgeLabels.placement': 'CENTER' } }] }
        : {}),
    })),
  })
  const nodes = new Map((laid.children ?? []).map((c: ElkNode) => [c.id, { x: c.x ?? 0, y: c.y ?? 0 }]))
  const edges = new Map(
    ((laid.edges ?? []) as ElkExtendedEdge[]).map((e) => {
      const sec = e.sections?.[0]
      const points = sec ? [sec.startPoint, ...(sec.bendPoints ?? []), sec.endPoint] : []
      const l = e.labels?.[0]
      const label = l && l.x !== undefined && l.y !== undefined ? { x: l.x, y: l.y, width: l.width ?? 0, height: l.height ?? 0 } : undefined
      return [e.id, { points, ...(label ? { label } : {}) }] as const
    }),
  )
  return { nodes, edges }
}
