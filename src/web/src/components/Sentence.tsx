import type { Sentence, SegmentKind } from '../domain/narrate'
import { NODE_KINDS, SUBJECT_COLOR } from '../domain/nodeKinds'

const CHIP_COLOR: Record<Exclude<SegmentKind, 'text'>, string> = {
  subject: SUBJECT_COLOR,
  relation: NODE_KINDS.relation.color,
  permission: NODE_KINDS.permission.color,
  attribute: NODE_KINDS.attribute.color,
  object: NODE_KINDS.entity.color,
}

export function Chip({ kind, children }: { kind: Exclude<SegmentKind, 'text'>; children: React.ReactNode }) {
  return (
    <span className="inline-block rounded-md px-2 py-px text-[0.92em] font-medium text-white" style={{ background: CHIP_COLOR[kind] }}>
      {children}
    </span>
  )
}

export function SentenceView({ sentence }: { sentence: Sentence }) {
  return (
    <p className="flex flex-wrap items-center gap-x-1 gap-y-1 leading-7">
      {sentence.map((s, i) =>
        s.kind === 'text' ? <span key={i} className="whitespace-pre-wrap">{s.text}</span> : <Chip key={i} kind={s.kind}>{s.text}</Chip>,
      )}
    </p>
  )
}

export function Legend() {
  const items = [
    ['User', SUBJECT_COLOR],
    ['Relation', NODE_KINDS.relation.color],
    ['Object', NODE_KINDS.entity.color],
    ['Permission', NODE_KINDS.permission.color],
    ['Attribute', NODE_KINDS.attribute.color],
  ] as const
  return (
    <div className="flex items-center justify-end gap-6 px-4 py-2 text-sm text-slate-300">
      {items.map(([label, color]) => (
        <span key={label} className="flex items-center gap-2">
          <span className="inline-block size-3 rounded-sm" style={{ background: color }} />
          {label}
        </span>
      ))}
    </div>
  )
}
