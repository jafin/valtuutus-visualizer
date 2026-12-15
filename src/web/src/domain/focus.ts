import type { EntityModel, Expr, ExplainNode, Query, QueryResult, SchemaModel } from '../api/contract'
import { dependencySubgraph, nodeId, type Graph } from './graph'

/**
 * The part of the schema graph one query is about: the permissions it asks about, and, for a check,
 * whether each schema node the engine reached held (true) or not (false).
 */
export type Focus = { starts: string[]; trace: Map<string, boolean> }

export type Highlight = { nodes: Set<string>; edges: Set<string> }

export function queryFocus(model: SchemaModel, query: Query, result?: QueryResult): Focus {
  const starts =
    query.kind === 'subjectPermission'
      ? (model.entities.find((e) => e.name === query.entityType)?.permissions ?? []).map((p) => nodeId(query.entityType, p.name))
      : [nodeId(query.entityType, query.permission)]
  const trace = new Map<string, boolean>()
  if (result?.kind === 'check') traceExplain(model, result.explain, trace)
  return { starts, trace }
}

/** Everything the focused permissions depend on, plus every node the engine reached. */
export function focusHighlight(graph: Graph, focus: Focus): Highlight {
  const nodes = new Set<string>()
  const edges = new Set<string>()
  for (const start of focus.starts) {
    const sub = dependencySubgraph(graph, start)
    sub.nodes.forEach((n) => nodes.add(n))
    sub.edges.forEach((e) => edges.add(e))
  }
  for (const id of focus.trace.keys()) nodes.add(id)
  for (const e of graph.edges) if (focus.trace.has(e.source) && focus.trace.has(e.target)) edges.add(e.id)
  return { nodes, edges }
}

/** A step leading into a node the engine decided takes that node's outcome. */
export function edgeOutcome(focus: Focus, source: string, target: string): boolean | undefined {
  return focus.trace.has(source) ? focus.trace.get(target) : undefined
}

const SKIPPED = /^skipped/

function traceExplain(model: SchemaModel, node: ExplainNode, trace: Map<string, boolean>): void {
  if (node.detail && SKIPPED.test(node.detail)) return
  // A node reached more than once (say org.admin failing on one branch and holding on another) shows as held.
  const mark = (id: string, held: boolean) => trace.set(id, trace.get(id) === true || held)
  const entity = model.entities.find((e) => e.name === node.entityType)
  if (entity) {
    switch (node.type) {
      case 'Permission':
      case 'Relation':
      case 'Attribute':
        mark(nodeId(entity.name, node.name), node.result)
        break
      case 'TupleToUserSet': {
        const [via, target] = node.name.split('.')
        if (!via || !target) break
        mark(nodeId(entity.name, via), node.result)
        for (const t of entity.relations.find((r) => r.name === via)?.targets ?? []) mark(nodeId(t.type, target), node.result)
        break
      }
      case 'Function':
        for (const attr of fnAttributes(entity, node.name)) mark(nodeId(entity.name, attr), node.result)
        break
    }
  }
  for (const child of node.children) {
    if (child.entityType && child.entityType !== node.entityType && !(child.detail && SKIPPED.test(child.detail))) {
      mark(nodeId(child.entityType), child.result)
    }
    traceExplain(model, child, trace)
  }
}

export function fnAttributes(entity: EntityModel, fn: string): string[] {
  const found = new Set<string>()
  const visit = (x: Expr): void => {
    if (x.kind === 'or' || x.kind === 'and') x.children.forEach(visit)
    else if (x.kind === 'not') visit(x.child)
    else if (x.kind === 'call' && x.fn === fn) for (const a of x.args) if (a.kind === 'attribute') found.add(a.name)
  }
  entity.permissions.forEach((p) => visit(p.expr))
  return [...found]
}
