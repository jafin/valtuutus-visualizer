import { useMemo, useState } from 'react'
import type { Query, QueryResult, SchemaModel } from '../api/contract'
import { colourMembers, describeQuery, narrate } from '../domain/narrate'
import type { ParsedTuples } from '../domain/tuples'
import { FAIL, PASS } from './edges'
import { SentenceView } from './Sentence'

type Kind = Query['kind']
const KINDS: [Kind, string][] = [
  ['check', 'Check'],
  ['subjectPermission', 'What can X do here'],
  ['lookupEntity', 'Which entities'],
  ['lookupSubject', 'Which subjects'],
]

type Draft = { kind: Kind; entityType: string; entityId: string; permission: string; subjectType: string; subjectId: string }

function Pick({ value, options, onChange }: { value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => <option key={o}>{o}</option>)}
    </select>
  )
}

const OTHER = '\u0000other'

/**
 * Picks an id from those in the tuples, or takes any typed id: asking about an id with no tuples is a fair
 * question (the answer is no). A native datalist hid its suggestions once the field held a match, so its arrow
 * looked broken.
 */
function IdField({ value, ids, onChange }: { value: string; ids: string[]; onChange: (v: string) => void }) {
  const [typing, setTyping] = useState(false)
  const known = ids.includes(value)
  if (ids.length === 0 || typing || (value !== '' && !known)) {
    return (
      <span className="flex items-center gap-1">
        <input className="field w-28" value={value} placeholder="any id" autoFocus={typing} onChange={(e) => onChange(e.target.value)} />
        {ids.length > 0 && (
          <button
            className="text-xs text-slate-400 hover:text-slate-200"
            title="Pick from the ids in the tuples"
            onClick={() => {
              setTyping(false)
              onChange(ids[0]!)
            }}
          >
            list
          </button>
        )}
      </span>
    )
  }
  return (
    <select
      className="field"
      value={value}
      onChange={(e) => {
        if (e.target.value !== OTHER) return onChange(e.target.value)
        setTyping(true)
        onChange('')
      }}
    >
      {value === '' && <option value="" disabled>pick an id</option>}
      {ids.map((i) => <option key={i} value={i}>{i}</option>)}
      <option value={OTHER}>other…</option>
    </select>
  )
}

function toQuery(d: Draft): Query {
  const { kind, entityType, entityId, permission, subjectType, subjectId } = d
  switch (kind) {
    case 'check': return { kind, entityType, entityId, permission, subjectType, subjectId }
    case 'subjectPermission': return { kind, entityType, entityId, subjectType, subjectId }
    case 'lookupEntity': return { kind, entityType, permission, subjectType, subjectId }
    case 'lookupSubject': return { kind, entityType, entityId, permission, subjectType }
  }
}

type Props = {
  model: SchemaModel | null
  parsed: ParsedTuples
  entries: { query: Query; result?: QueryResult }[]
  onRun: (q: Query) => void
  onRemove: (index: number) => void
  focused: Query | null
  onFocus: (query: Query | null) => void
  evalError: string | null
}

export function QueryPanel({ model, parsed, entries, onRun, onRemove, focused, onFocus, evalError }: Props) {
  const entities = model?.entities ?? []
  const withPerms = entities.filter((e) => e.permissions.length > 0)
  const [draft, setDraft] = useState<Draft>({ kind: 'check', entityType: '', entityId: '', permission: '', subjectType: '', subjectId: '' })
  const [raw, setRaw] = useState(false)

  const idsByType = useMemo(() => {
    const m = new Map<string, Set<string>>()
    const add = (t: string, id: string) => (m.get(t) ?? m.set(t, new Set()).get(t)!).add(id)
    for (const r of parsed.relations) { add(r.entityType, r.entityId); add(r.subjectType, r.subjectId) }
    for (const a of parsed.attributes) add(a.entityType, a.entityId)
    return m
  }, [parsed])

  // Blank or stale fields fall back to the first schema-valid choice, so the sentence is always runnable.
  const entityType = withPerms.some((e) => e.name === draft.entityType) ? draft.entityType : (withPerms[0]?.name ?? '')
  const permissions = withPerms.find((e) => e.name === entityType)?.permissions.map((p) => p.name) ?? []
  const permission = permissions.includes(draft.permission) ? draft.permission : (permissions[0] ?? '')
  const subjectTypes = entities.map((e) => e.name)
  const subjectType = subjectTypes.includes(draft.subjectType) ? draft.subjectType : (subjectTypes.find((n) => n === 'user') ?? subjectTypes[0] ?? '')
  const idsOf = (t: string) => [...(idsByType.get(t) ?? [])]
  const entityId = draft.entityId || idsOf(entityType)[0] || ''
  const subjectId = draft.subjectId || idsOf(subjectType)[0] || ''
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, entityType, permission, subjectType, ...patch })
  const kind = draft.kind

  const subject = (
    <>
      <Pick value={subjectType} options={subjectTypes} onChange={(v) => set({ subjectType: v, subjectId: '' })} />
      <IdField value={subjectId} ids={idsOf(subjectType)} onChange={(v) => set({ subjectId: v })} />
    </>
  )
  const entity = (
    <>
      <Pick value={entityType} options={withPerms.map((e) => e.name)} onChange={(v) => set({ entityType: v, entityId: '', permission: '' })} />
      <IdField value={entityId} ids={idsOf(entityType)} onChange={(v) => set({ entityId: v })} />
    </>
  )
  const perm = <Pick value={permission} options={permissions} onChange={(v) => set({ permission: v })} />

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-5 pt-4">
        <h2 className="text-sm font-semibold tracking-widest text-slate-400">QUERY</h2>
        <button className={`btn ${raw ? 'btn-on' : ''}`} title="Show raw explain tree" onClick={() => setRaw(!raw)}>{'<>'}</button>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-auto p-4">
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-700 p-3">
          <select className="field" value={kind} onChange={(e) => set({ kind: e.target.value as Kind })}>
            {KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          {kind === 'check' && <>Is {subject} allowed to {perm} on {entity} ?</>}
          {kind === 'subjectPermission' && <>What can {subject} do on {entity} ?</>}
          {kind === 'lookupEntity' && <>Which {entityType ? <b>{entityType}</b> : null} can {subject} {perm} ?</>}
          {kind === 'lookupSubject' && <>Which <Pick value={subjectType} options={subjectTypes} onChange={(v) => set({ subjectType: v })} /> can {perm} on {entity} ?</>}
          <button
            className="btn btn-primary ml-auto"
            disabled={!model || !entityType}
            onClick={() => onRun(toQuery({ kind, entityType, entityId, permission, subjectType, subjectId }))}
          >
            Run
          </button>
        </div>

        {evalError && <p className="rounded border border-red-800 bg-red-950 p-2 text-sm text-red-300">{evalError}</p>}

        {entries.map((e, i) => {
          const allowed = e.result?.kind === 'check' ? e.result.allowed : e.result?.kind === 'error' ? false : null
          const bar = e.result?.kind === 'error' ? '#e0a23a' : allowed === false ? FAIL : PASS
          // A faint wash of the answer's colour, for yes/no checks only (alpha 0x14 is about 8%).
          const shade = e.result?.kind === 'check' ? `${e.result.allowed ? PASS : FAIL}14` : undefined
          return (
            <div
              key={i}
              className={`cursor-pointer rounded-lg border ${e.query === focused ? 'border-slate-300' : 'border-slate-700 hover:border-slate-500'}`}
              style={{ background: shade }}
              title={e.query === focused ? 'Click to stop highlighting this in the graph' : 'Click to highlight this in the graph'}
              onClick={() => onFocus(e.query === focused ? null : e.query)}
            >
              <div className="flex items-start justify-between gap-2 border-b border-slate-700 px-4 py-2">
                <SentenceView sentence={colourMembers(describeQuery(e.query, model), model)} />
                <button className="text-slate-500 hover:text-slate-200" title="Remove" onClick={(ev) => { ev.stopPropagation(); onRemove(i) }}>×</button>
              </div>
              <div className="border-l-4 px-4 py-3 text-base" style={{ borderColor: e.result ? bar : '#475' }}>
                {e.result ? <SentenceView sentence={colourMembers(narrate(e.query, e.result, model), model)} /> : <span className="text-slate-400">Running…</span>}
                {raw && e.result && (
                  <pre onClick={(ev) => ev.stopPropagation()} className="mt-2 cursor-auto max-h-64 overflow-auto rounded bg-black/30 p-2 text-xs text-slate-300">{JSON.stringify(e.result, null, 2)}</pre>
                )}
              </div>
            </div>
          )
        })}
        {entries.length === 0 && <p className="text-sm text-slate-400">Run a question above, or generate sample data to see some answers.</p>}
      </div>
    </div>
  )
}
