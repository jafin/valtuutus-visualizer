import type { Expr, SchemaModel } from '../api/contract'
import type { NodeKind } from './nodeKinds'

export type GraphNode = {
  id: string
  kind: NodeKind
  label: string
  /** Owning entity name; for an entity node, itself. */
  entity: string
  line: number
}
export type GraphEdge = {
  id: string
  source: string
  target: string
  label?: string
  dashed: boolean
}
export type Graph = { nodes: GraphNode[]; edges: GraphEdge[] }

export const nodeId = (entity: string, member?: string) => (member ? `${entity}.${member}` : entity)

export function buildGraph(model: SchemaModel): Graph {
  const nodes: GraphNode[] = []
  const edges = new Map<string, GraphEdge>()
  const addEdge = (source: string, target: string, label?: string, dashed = false) => {
    const id = `${source}->${target}${label ? `|${label}` : ''}${dashed ? '|walk' : ''}`
    if (!edges.has(id)) edges.set(id, { id, source, target, ...(label ? { label } : {}), dashed })
  }

  const byName = new Map(model.entities.map((e) => [e.name, e]))

  for (const e of model.entities) {
    nodes.push({ id: nodeId(e.name), kind: 'entity', label: e.name, entity: e.name, line: e.line })
    const member = (kind: NodeKind, name: string, line: number) => {
      const id = nodeId(e.name, name)
      nodes.push({ id, kind, label: name, entity: e.name, line })
      addEdge(nodeId(e.name), id)
      return id
    }

    for (const r of e.relations) {
      const id = member('relation', r.name, r.line)
      for (const t of r.targets) addEdge(id, nodeId(t.type), t.relation ? `#${t.relation}` : undefined)
    }
    for (const a of e.attributes) member('attribute', a.name, a.line)
    for (const p of e.permissions) {
      const id = member('permission', p.name, p.line)
      const visit = (x: Expr): void => {
        switch (x.kind) {
          case 'or':
          case 'and':
            x.children.forEach(visit)
            break
          case 'not':
            visit(x.child)
            break
          case 'ref':
            addEdge(id, nodeId(e.name, x.name))
            break
          case 'walk': {
            const via = nodeId(e.name, x.via)
            addEdge(id, via)
            const rel = e.relations.find((r) => r.name === x.via)
            for (const t of rel?.targets ?? []) {
              if (byName.get(t.type)) addEdge(id, nodeId(t.type, x.target), `via ${x.via}`, true)
            }
            break
          }
          case 'call':
            for (const arg of x.args) if (arg.kind === 'attribute') addEdge(id, nodeId(e.name, arg.name))
            break
        }
      }
      visit(p.expr)
    }
  }

  const known = new Set(nodes.map((n) => n.id))
  return { nodes, edges: [...edges.values()].filter((e) => known.has(e.source) && known.has(e.target)) }
}

/** Nodes and edges reachable from `startId` following edge direction (what it depends on, plus its owner chain). */
export function dependencySubgraph(graph: Graph, startId: string): { nodes: Set<string>; edges: Set<string> } {
  const entityIds = new Set(graph.nodes.filter((n) => n.kind === 'entity').map((n) => n.id))
  const out = new Map<string, GraphEdge[]>()
  // An entity's outgoing edges are ownership, not dependency, so they would drag in every sibling.
  for (const e of graph.edges) if (!entityIds.has(e.source)) (out.get(e.source) ?? out.set(e.source, []).get(e.source)!).push(e)
  const nodes = new Set([startId])
  const edges = new Set<string>()
  const stack = [startId]
  while (stack.length) {
    for (const e of out.get(stack.pop()!) ?? []) {
      edges.add(e.id)
      if (!nodes.has(e.target)) {
        nodes.add(e.target)
        stack.push(e.target)
      }
    }
  }
  const owner = graph.nodes.find((n) => n.id === startId)?.entity
  if (owner) {
    nodes.add(nodeId(owner))
    for (const e of graph.edges) if (e.source === nodeId(owner) && e.target === startId) edges.add(e.id)
  }
  return { nodes, edges }
}
