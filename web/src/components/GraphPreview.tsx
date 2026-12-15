import { useEffect, useMemo, useState } from 'react'
import { BaseEdge, Background, EdgeLabelRenderer, Handle, MarkerType, Position, ReactFlow, type Edge, type EdgeProps, type Node, type NodeProps } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { SchemaModel } from '../api/contract'
import { buildGraph, dependencySubgraph, type GraphNode } from '../domain/graph'
import { layoutGraph, nodeWidth, NODE_HEIGHT, type Layout, type Point, type RoutedEdge } from '../domain/layout'
import { NODE_KINDS } from '../domain/nodeKinds'

type NodeData = { node: GraphNode; dim: boolean; selected: boolean }

function SchemaNode({ data }: NodeProps<Node<NodeData>>) {
  const spec = NODE_KINDS[data.node.kind]
  const isEntity = data.node.kind === 'entity'
  return (
    <div
      className="flex items-center gap-2 rounded-full px-3 text-sm font-medium text-white shadow transition-opacity"
      style={{
        background: spec.color,
        width: nodeWidth(data.node),
        height: NODE_HEIGHT,
        opacity: data.dim ? 0.25 : 1,
        outline: data.selected ? '2px solid white' : 'none',
        fontWeight: isEntity ? 700 : 500,
      }}
      title={`${spec.label}: ${data.node.id}`}
    >
      <Handle type="target" position={Position.Left} className="!opacity-0" />
      <span aria-hidden>{spec.icon}</span>
      <span className="truncate">{data.node.label}</span>
      <Handle type="source" position={Position.Right} className="!opacity-0" />
    </div>
  )
}

type RoutedEdgeData = { route?: RoutedEdge; text?: string; dashed: boolean; dim: boolean }

const CORNER = 8

/** Polyline through ELK's route with rounded corners. */
function routePath(points: Point[]): string {
  const [first, ...rest] = points
  if (!first) return ''
  let d = `M ${first.x} ${first.y}`
  rest.forEach((p, i) => {
    const prev = points[i]!
    const next = rest[i + 1]
    if (!next) return void (d += ` L ${p.x} ${p.y}`)
    const r = Math.min(CORNER, Math.hypot(p.x - prev.x, p.y - prev.y) / 2, Math.hypot(next.x - p.x, next.y - p.y) / 2)
    const toward = (a: Point, b: Point): Point => {
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
      return { x: a.x + ((b.x - a.x) / len) * r, y: a.y + ((b.y - a.y) / len) * r }
    }
    const a = toward(p, prev)
    const b = toward(p, next)
    d += ` L ${a.x} ${a.y} Q ${p.x} ${p.y} ${b.x} ${b.y}`
  })
  return d
}

/** Draws the route ELK computed, and its label at the spot ELK reserved, so neither lands on a node. */
function ElkEdge({ id, data, markerEnd, style }: EdgeProps<Edge<RoutedEdgeData>>) {
  if (!data?.route) return null
  const { route, text, dashed, dim } = data
  return (
    <>
      <BaseEdge
        id={id}
        path={routePath(route.points)}
        markerEnd={markerEnd}
        style={{ ...style, stroke: '#8a90a2', strokeDasharray: dashed ? '6 4' : undefined, opacity: dim ? 0.15 : 1 }}
      />
      {text && route.label && (
        <EdgeLabelRenderer>
          <div
            className="absolute rounded bg-[#14161d] px-1 text-center text-[11px] leading-4 text-slate-300"
            style={{
              transform: `translate(${route.label.x}px, ${route.label.y}px)`,
              width: route.label.width,
              height: route.label.height,
              opacity: dim ? 0.15 : 1,
            }}
          >
            {text}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

const nodeTypes = { schema: SchemaNode }
const edgeTypes = { routed: ElkEdge }

export function GraphPreview({ model, onSelectLine }: { model: SchemaModel | null; onSelectLine: (line: number) => void }) {
  const graph = useMemo(() => (model ? buildGraph(model) : null), [model])
  const [positions, setPositions] = useState<{ graph: typeof graph; layout: Layout } | null>(null)
  const [selected, setSelected] = useState<string | null>(null)

  useEffect(() => {
    if (!graph) return
    let live = true
    void layoutGraph(graph).then((layout) => live && setPositions({ graph, layout }))
    return () => { live = false }
  }, [graph])

  useEffect(() => setSelected(null), [graph])

  const { nodes, edges } = useMemo(() => {
    if (!positions?.graph) return { nodes: [] as Node<NodeData>[], edges: [] as Edge[] }
    const g = positions.graph
    const sub = selected ? dependencySubgraph(g, selected) : null
    return {
      nodes: g.nodes.map<Node<NodeData>>((n) => ({
        id: n.id,
        type: 'schema',
        position: positions.layout.nodes.get(n.id) ?? { x: 0, y: 0 },
        data: { node: n, dim: !!sub && !sub.nodes.has(n.id), selected: n.id === selected },
      })),
      edges: g.edges.map<Edge<RoutedEdgeData>>((e) => {
        const dim = !!sub && !sub.edges.has(e.id)
        return {
          id: e.id,
          type: 'routed',
          source: e.source,
          target: e.target,
          animated: !dim && !!sub,
          markerEnd: { type: MarkerType.ArrowClosed, color: '#8a90a2' },
          data: { route: positions.layout.edges.get(e.id), text: e.label, dashed: e.dashed, dim },
        }
      }),
    }
  }, [positions, selected])

  if (!model) return <p className="p-6 text-slate-400">Waiting for a valid schema.</p>

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      fitView
      nodesDraggable={false}
      nodesConnectable={false}
      minZoom={0.2}
      onNodeClick={(_, n) => {
        setSelected(n.id)
        onSelectLine((n.data as NodeData).node.line)
      }}
      onPaneClick={() => setSelected(null)}
      key={positions ? [...positions.layout.nodes.keys()].join() : 'empty'}
    >
      <Background gap={18} color="#2a2e3a" />
    </ReactFlow>
  )
}
