import { useEffect, useMemo, useState } from 'react'
import { Background, Handle, MarkerType, Position, ReactFlow, type Edge, type Node, type NodeProps } from '@xyflow/react'
import type { InstanceEdge, InstanceFact, InstanceGraph, InstanceNode, Rule } from '../domain/instance'
import { layoutGraph, nodeWidth, NODE_HEIGHT, type Layout } from '../domain/layout'
import { NODE_KINDS, SUBJECT_COLOR } from '../domain/nodeKinds'
import { edgeTypes, FAIL, outcomeGlyph, PASS, type RoutedEdgeData } from './edges'

/** Facts sit inside the pill after the label, so the layout sizes the node from both. */
const factText = (f: InstanceFact) => (f.permission ? `${outcomeGlyph(f.held === true)} ${f.text}` : f.text)
const factColor = (f: InstanceFact) => (f.held === undefined ? NEUTRAL : f.held ? PASS : FAIL)
const NEUTRAL = '#94a3b8'
const RELATION = NODE_KINDS.relation.color
const edgeText = (e: InstanceEdge) => (e.missing ? `no ${e.label}` : e.label)
const sizingLabel = (n: InstanceNode) => [n.label, ...n.facts.map(factText)].join('   ')

function ObjectNode({ data }: NodeProps<Node<{ node: InstanceNode }>>) {
  const n = data.node
  return (
    <div
      className="flex items-center gap-2 rounded-full px-3 text-sm font-medium whitespace-nowrap text-white shadow"
      style={{
        background: n.kind === 'subject' ? SUBJECT_COLOR : NODE_KINDS.entity.color,
        width: nodeWidth({ label: sizingLabel(n) }),
        height: NODE_HEIGHT,
        boxShadow: n.outcome === undefined ? undefined : `0 0 0 3px #14161d, 0 0 0 6px ${n.outcome ? PASS : FAIL}`,
      }}
    >
      <Handle type="target" position={Position.Left} className="!opacity-0" />
      <span className="font-semibold">{n.label}</span>
      {n.facts.map((f, i) => (
        f.permission ? (
          <span key={i} className="rounded bg-[#14161d] px-1.5 text-xs font-semibold" style={{ color: NODE_KINDS.permission.color }}>
            <span style={{ color: factColor(f) }}>{outcomeGlyph(f.held === true)}</span> {f.text}
          </span>
        ) : (
          <span key={i} className="rounded bg-[#14161d99] px-1.5 text-xs" style={{ color: factColor(f) }}>
            {f.text}
          </span>
        )
      ))}
      <Handle type="source" position={Position.Right} className="!opacity-0" />
    </div>
  )
}

const nodeTypes = { object: ObjectNode }

/** The asked permission's rule, each term coloured by whether it held; terms the engine never reached stay plain. */
function RuleCaption({ rule }: { rule: Rule }) {
  return (
    <div className="absolute top-2 left-3 z-10 rounded bg-[#14161dcc] px-2 py-1 font-mono text-sm text-slate-400">
      <span className="font-semibold" style={{ color: NODE_KINDS.permission.color }}>{rule.permission}</span>
      {' := '}
      {rule.parts.map((p, i) => (
        <span key={i} className={p.term && p.held !== undefined ? 'font-semibold' : ''} style={p.held === undefined ? undefined : { color: p.held ? PASS : FAIL }}>
          {p.text}
        </span>
      ))}
    </div>
  )
}

export function InstanceView({ graph }: { graph: InstanceGraph }) {
  const [layout, setLayout] = useState<{ graph: InstanceGraph; layout: Layout } | null>(null)

  useEffect(() => {
    let live = true
    const shape = {
      nodes: graph.nodes.map((n) => ({ id: n.id, kind: 'entity' as const, label: sizingLabel(n), entity: '', line: 0 })),
      edges: graph.edges.map((e) => ({ id: e.id, source: e.source, target: e.target, label: `${e.outcome === undefined ? '' : '✓ '}${edgeText(e)}`, dashed: e.missing })),
    }
    void layoutGraph(shape).then((l) => live && setLayout({ graph, layout: l }))
    return () => { live = false }
  }, [graph])

  const { nodes, edges } = useMemo(() => {
    if (!layout) return { nodes: [] as Node[], edges: [] as Edge[] }
    return {
      nodes: layout.graph.nodes.map<Node<{ node: InstanceNode }>>((n) => ({
        id: n.id,
        type: 'object',
        position: layout.layout.nodes.get(n.id) ?? { x: 0, y: 0 },
        data: { node: n },
      })),
      edges: layout.graph.edges.map<Edge<RoutedEdgeData>>((e) => {
        return {
          id: e.id,
          type: 'routed',
          source: e.source,
          target: e.target,
          markerEnd: { type: MarkerType.ArrowClosed, color: RELATION },
          data: { route: layout.layout.edges.get(e.id), text: edgeText(e), dashed: e.missing, emphasis: 'on', outcome: e.outcome, tone: RELATION },
        }
      }),
    }
  }, [layout])

  return (
    <div className="relative h-full">
      {graph.rule && <RuleCaption rule={graph.rule} />}
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        fitView
        nodesDraggable={false}
        nodesConnectable={false}
        minZoom={0.2}
        key={layout ? [...layout.layout.nodes.keys()].join() : 'empty'}
      >
        <Background gap={18} color="#2a2e3a" />
      </ReactFlow>
    </div>
  )
}
