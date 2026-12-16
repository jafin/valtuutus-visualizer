import { useEffect, useMemo, useState } from 'react'
import { Background, Handle, MarkerType, Position, ReactFlow, type Edge, type Node, type NodeProps } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { SchemaModel } from '../api/contract'
import { edgeOutcome, focusHighlight, type Focus, type Highlight } from '../domain/focus'
import { buildGraph, dependencySubgraph, type Graph, type GraphNode } from '../domain/graph'
import { layoutGraph, nodeWidth, NODE_HEIGHT, type Layout } from '../domain/layout'
import type { InstanceGraph } from '../domain/instance'
import { NODE_KINDS } from '../domain/nodeKinds'
import { edgeTypes, FAIL, PASS, type Emphasis, type RoutedEdgeData } from './edges'
import { InstanceView } from './InstanceView'

type NodeData = { node: GraphNode; emphasis: Emphasis; outcome?: boolean; selected: boolean }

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

const nodeTypes = { schema: SchemaNode }

/** Only the highlighted part, for laying out on its own. */
function restrict(graph: Graph, h: Highlight): Graph {
  return { nodes: graph.nodes.filter((n) => h.nodes.has(n.id)), edges: graph.edges.filter((e) => h.edges.has(e.id)) }
}

type Props = { model: SchemaModel | null; focus: Focus | null; instance: InstanceGraph | null; onSelectLine: (line: number) => void }

export function GraphPreview({ model, focus, instance, onSelectLine }: Props) {
  const full = useMemo(() => (model ? buildGraph(model) : null), [model])
  const [selected, setSelected] = useState<string | null>(null)
  const [hideRest, setHideRest] = useState(false)
  const [view, setView] = useState<'schema' | 'objects'>('schema')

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
    // Entities are the query's endpoints and the objects along the way, not steps the engine evaluates,
    // so they never read as unreached.
    const nodeEmphasis = (n: GraphNode): Emphasis => {
      if (!highlight) return 'none'
      if (!highlight.nodes.has(n.id)) return 'off'
      return trace && trace.trace.size > 0 && !trace.trace.has(n.id) && n.kind !== 'entity' ? 'unreached' : 'on'
    }
    return {
      nodes: g.nodes.map<Node<NodeData>>((n) => ({
        id: n.id,
        type: 'schema',
        position: positions.layout.nodes.get(n.id) ?? { x: 0, y: 0 },
        data: { node: n, emphasis: nodeEmphasis(n), outcome: trace?.trace.get(n.id), selected: n.id === selected },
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

  const objects = view === 'objects' && !!instance

  return (
    <div className="relative h-full">
      {(highlight || instance) && (
        <div className="absolute top-2 right-3 z-10 flex items-center gap-3 text-xs text-slate-300">
          {(objects || (trace && trace.trace.size > 0)) && (
            <span className="flex items-center gap-3">
              <span className="flex items-center gap-1"><span className="inline-block size-2.5 rounded-full" style={{ background: PASS }} />held</span>
              <span className="flex items-center gap-1"><span className="inline-block size-2.5 rounded-full" style={{ background: FAIL }} />did not hold</span>
              <span className="opacity-60">{objects ? 'dashed: no such tuple' : 'faded: not reached'}</span>
            </span>
          )}
          {instance && (
            <span className="flex">
              <button className={`btn rounded-r-none ${objects ? '' : 'btn-on'}`} onClick={() => setView('schema')}>Schema</button>
              <button className={`btn rounded-l-none border-l-0 ${objects ? 'btn-on' : ''}`} onClick={() => setView('objects')}>People and objects</button>
            </span>
          )}
          {!objects && highlight && (
            <button className={`btn ${hideRest ? 'btn-on' : ''}`} onClick={() => setHideRest(!hideRest)}>
              {hideRest ? 'Show whole schema' : 'Hide the rest'}
            </button>
          )}
        </div>
      )}
      {objects ? <InstanceView graph={instance} /> : (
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
      )}
    </div>
  )
}
