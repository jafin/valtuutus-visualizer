import { useEffect, useMemo, useState } from 'react'
import { Background, Handle, MarkerType, Position, ReactFlow, type Edge, type Node, type NodeProps } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { SchemaModel } from '../api/contract'
import { buildGraph, dependencySubgraph, type GraphNode } from '../domain/graph'
import { layoutGraph, NODE_SIZE, type Positions } from '../domain/layout'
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
        width: NODE_SIZE.width,
        height: NODE_SIZE.height,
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

const nodeTypes = { schema: SchemaNode }

export function GraphPreview({ model, onSelectLine }: { model: SchemaModel | null; onSelectLine: (line: number) => void }) {
  const graph = useMemo(() => (model ? buildGraph(model) : null), [model])
  const [positions, setPositions] = useState<{ graph: typeof graph; pos: Positions } | null>(null)
  const [selected, setSelected] = useState<string | null>(null)

  useEffect(() => {
    if (!graph) return
    let live = true
    void layoutGraph(graph).then((pos) => live && setPositions({ graph, pos }))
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
        position: positions.pos.get(n.id) ?? { x: 0, y: 0 },
        data: { node: n, dim: !!sub && !sub.nodes.has(n.id), selected: n.id === selected },
      })),
      edges: g.edges.map<Edge>((e) => {
        const dim = !!sub && !sub.edges.has(e.id)
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          label: e.label,
          animated: !dim && !!sub,
          markerEnd: { type: MarkerType.ArrowClosed, color: '#8a90a2' },
          style: { stroke: '#8a90a2', strokeDasharray: e.dashed ? '6 4' : undefined, opacity: dim ? 0.15 : 1 },
          labelStyle: { fill: '#c5c9d6', fontSize: 11 },
          labelBgStyle: { fill: '#14161d' },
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
      fitView
      nodesDraggable={false}
      nodesConnectable={false}
      minZoom={0.2}
      onNodeClick={(_, n) => {
        setSelected(n.id)
        onSelectLine((n.data as NodeData).node.line)
      }}
      onPaneClick={() => setSelected(null)}
      key={positions ? [...positions.pos.keys()].join() : 'empty'}
    >
      <Background gap={18} color="#2a2e3a" />
    </ReactFlow>
  )
}
