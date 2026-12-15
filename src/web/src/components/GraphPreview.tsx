import { useEffect, useMemo, useState } from 'react'
import { BaseEdge, Background, EdgeLabelRenderer, Handle, MarkerType, Position, ReactFlow, type Edge, type EdgeProps, type Node, type NodeProps } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { SchemaModel } from '../api/contract'
import { edgeOutcome, focusHighlight, type Focus, type Highlight } from '../domain/focus'
import { buildGraph, dependencySubgraph, type Graph, type GraphNode } from '../domain/graph'
import { layoutGraph, nodeWidth, NODE_HEIGHT, type Layout, type Point, type RoutedEdge } from '../domain/layout'
import { NODE_KINDS } from '../domain/nodeKinds'

/** Whether a node is in the highlight, and if the engine reached it, whether it held. */
type Emphasis = 'none' | 'off' | 'on' | 'unreached'
type NodeData = { node: GraphNode; emphasis: Emphasis; outcome?: boolean; selected: boolean }

const PASS = '#34c9a6'
const FAIL = '#d9806b'
const OPACITY: Record<Emphasis, number> = { none: 1, on: 1, unreached: 0.5, off: 0.15 }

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
        opacity: OPACITY[data.emphasis],
        outline: data.selected ? '2px solid white' : 'none',
        boxShadow: data.outcome === undefined ? undefined : `0 0 0 3px #14161d, 0 0 0 6px ${data.outcome ? PASS : FAIL}`,
        fontWeight: isEntity ? 700 : 500,
      }}
      title={`${spec.label}: ${data.node.id}${data.outcome === undefined ? '' : data.outcome ? ' (held)' : ' (did not hold)'}`}
    >
      <Handle type="target" position={Position.Left} className="!opacity-0" />
      <span aria-hidden>{spec.icon}</span>
      <span className="truncate">{data.node.label}</span>
      <Handle type="source" position={Position.Right} className="!opacity-0" />
    </div>
  )
}

type RoutedEdgeData = { route?: RoutedEdge; text?: string; dashed: boolean; emphasis: Emphasis; outcome?: boolean }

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
  const { route, text, dashed, emphasis, outcome } = data
  const stroke = outcome === undefined ? '#8a90a2' : outcome ? PASS : FAIL
  const opacity = emphasis === 'off' ? 0.15 : 1
  return (
    <>
      <BaseEdge
        id={id}
        path={routePath(route.points)}
        markerEnd={markerEnd}
        style={{ ...style, stroke, strokeWidth: outcome === undefined ? 1 : 2.5, strokeDasharray: dashed ? '6 4' : undefined, opacity }}
      />
      {text && route.label && (
        <EdgeLabelRenderer>
          <div
            className="absolute rounded bg-[#14161d] px-1 text-center text-[11px] leading-4 text-slate-300"
            style={{
              transform: `translate(${route.label.x}px, ${route.label.y}px)`,
              width: route.label.width,
              height: route.label.height,
              opacity,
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

/** Only the highlighted part, for laying out on its own. */
function restrict(graph: Graph, h: Highlight): Graph {
  return { nodes: graph.nodes.filter((n) => h.nodes.has(n.id)), edges: graph.edges.filter((e) => h.edges.has(e.id)) }
}

export function GraphPreview({ model, focus, onSelectLine }: { model: SchemaModel | null; focus: Focus | null; onSelectLine: (line: number) => void }) {
  const full = useMemo(() => (model ? buildGraph(model) : null), [model])
  const [selected, setSelected] = useState<string | null>(null)
  const [hideRest, setHideRest] = useState(false)

  useEffect(() => setSelected(null), [full, focus])

  // A clicked node wins over the selected query; both light up the same way.
  const highlight = useMemo<Highlight | null>(() => {
    if (!full) return null
    if (selected) return dependencySubgraph(full, selected)
    return focus ? focusHighlight(full, focus) : null
  }, [full, focus, selected])
  const trace = selected ? null : focus
  const graph = useMemo(() => (full && highlight && hideRest ? restrict(full, highlight) : full), [full, highlight, hideRest])

  const [positions, setPositions] = useState<{ graph: Graph; layout: Layout } | null>(null)
  useEffect(() => {
    if (!graph) return
    let live = true
    void layoutGraph(graph).then((layout) => live && setPositions({ graph, layout }))
    return () => { live = false }
  }, [graph])

  const { nodes, edges } = useMemo(() => {
    if (!positions) return { nodes: [] as Node<NodeData>[], edges: [] as Edge[] }
    const g = positions.graph
    const nodeEmphasis = (id: string): Emphasis => {
      if (!highlight) return 'none'
      if (!highlight.nodes.has(id)) return 'off'
      return trace && trace.trace.size > 0 && !trace.trace.has(id) ? 'unreached' : 'on'
    }
    return {
      nodes: g.nodes.map<Node<NodeData>>((n) => ({
        id: n.id,
        type: 'schema',
        position: positions.layout.nodes.get(n.id) ?? { x: 0, y: 0 },
        data: { node: n, emphasis: nodeEmphasis(n.id), outcome: trace?.trace.get(n.id), selected: n.id === selected },
      })),
      edges: g.edges.map<Edge<RoutedEdgeData>>((e) => {
        const emphasis: Emphasis = !highlight ? 'none' : highlight.edges.has(e.id) ? 'on' : 'off'
        const outcome = trace && emphasis === 'on' ? edgeOutcome(trace, e.source, e.target) : undefined
        const color = outcome === undefined ? '#8a90a2' : outcome ? PASS : FAIL
        return {
          id: e.id,
          type: 'routed',
          source: e.source,
          target: e.target,
          animated: emphasis === 'on' && outcome === undefined,
          markerEnd: { type: MarkerType.ArrowClosed, color },
          data: { route: positions.layout.edges.get(e.id), text: e.label, dashed: e.dashed, emphasis, outcome },
        }
      }),
    }
  }, [positions, highlight, trace, selected])

  if (!model) return <p className="p-6 text-slate-400">Waiting for a valid schema.</p>

  return (
    <div className="relative h-full">
      {highlight && (
        <div className="absolute top-2 right-3 z-10 flex items-center gap-3 text-xs text-slate-300">
          {trace && trace.trace.size > 0 && (
            <span className="flex items-center gap-3">
              <span className="flex items-center gap-1"><span className="inline-block size-2.5 rounded-full" style={{ background: PASS }} />held</span>
              <span className="flex items-center gap-1"><span className="inline-block size-2.5 rounded-full" style={{ background: FAIL }} />did not hold</span>
              <span className="opacity-60">faded: not reached</span>
            </span>
          )}
          <button className={`btn ${hideRest ? 'btn-on' : ''}`} onClick={() => setHideRest(!hideRest)}>
            {hideRest ? 'Show whole schema' : 'Hide the rest'}
          </button>
        </div>
      )}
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
    </div>
  )
}
