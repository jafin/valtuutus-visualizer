export type NodeKind = 'entity' | 'relation' | 'permission' | 'attribute'

export type NodeKindSpec = { label: string; icon: string; color: string }

/** Single source of truth for how each schema element looks; graph nodes and the legend both read it. */
export const NODE_KINDS: Record<NodeKind, NodeKindSpec> = {
  entity: { label: 'Entity', icon: '▣', color: '#5b8def' },
  relation: { label: 'Relation', icon: '⚷', color: '#c76bd1' },
  permission: { label: 'Permission', icon: '✓', color: '#34c9a6' },
  attribute: { label: 'Attribute', icon: '#', color: '#e0a23a' },
}

export const SUBJECT_COLOR = '#d9806b'
