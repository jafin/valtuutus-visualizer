import { useMemo } from 'react'
import { CodeEditor } from './CodeEditor'
import { SentenceView } from './Sentence'
import type { ParsedTuples } from '../domain/tuples'
import type { Sentence } from '../domain/narrate'

export function tupleSentences(p: ParsedTuples): Sentence[] {
  const rels = p.relations.map<Sentence>((r) => [
    { kind: 'subject', text: r.subjectId },
    { kind: 'text', text: r.subjectRelation ? ` (${r.subjectType} ${r.subjectRelation}) is ` : ' is ' },
    { kind: 'relation', text: r.relation },
    { kind: 'text', text: ' of the ' },
    { kind: 'object', text: `${r.entityType}:${r.entityId}` },
  ])
  const attrs = p.attributes.map<Sentence>((a) => [
    { kind: 'object', text: `${a.entityType}:${a.entityId}` },
    { kind: 'text', text: ' has ' },
    { kind: 'relation', text: a.attribute },
    { kind: 'text', text: ` = ${JSON.stringify(a.value)}` },
  ])
  return [...rels, ...attrs]
}

type Props = { value: string; onChange: (v: string) => void; parsed: ParsedTuples; onGenerate: () => void; canGenerate: boolean }

export function TuplesPanel({ value, onChange, parsed, onGenerate, canGenerate }: Props) {
  const sentences = useMemo(() => tupleSentences(parsed), [parsed])
  const errors = useMemo(() => parsed.errors.map((e) => ({ line: e.line, column: 0, message: e.message })), [parsed])
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-5 pt-4">
        <h2 className="text-sm font-semibold tracking-widest text-slate-400">TUPLES</h2>
        <button className="btn" disabled={!canGenerate} onClick={onGenerate}>Generate sample data</button>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-3 p-4">
        <div className="min-h-0 overflow-auto rounded-lg border border-slate-700">
          <CodeEditor value={value} onChange={onChange} errors={errors} />
        </div>
        <div className="min-h-0 overflow-auto rounded-lg border border-slate-700 divide-y divide-slate-700">
          {sentences.map((s, i) => (
            <div key={i} className="px-3 py-2"><SentenceView sentence={s} /></div>
          ))}
          {parsed.errors.map((e) => (
            <p key={e.line} className="px-3 py-2 text-sm text-red-400">Line {e.line}: {e.message}</p>
          ))}
          {sentences.length === 0 && parsed.errors.length === 0 && (
            <p className="p-3 text-sm text-slate-400">One tuple per line, e.g. organisation:acme#member@user:kim</p>
          )}
        </div>
      </div>
    </div>
  )
}
