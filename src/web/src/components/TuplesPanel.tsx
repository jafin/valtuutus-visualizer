import { useMemo } from 'react'
import { CodeEditor } from './CodeEditor'
import { SentenceView } from './Sentence'
import type { ParsedTuples } from '../domain/tuples'
import { tupleSentences } from '../domain/narrate'
import type { SchemaModel } from '../api/contract'
import { tupleHighlighting } from '../tuplesHighlight'

const EXTENSIONS = [tupleHighlighting]

type Props = { value: string; onChange: (v: string) => void; parsed: ParsedTuples; model: SchemaModel | null; onGenerate: () => void; canGenerate: boolean }

export function TuplesPanel({ value, onChange, parsed, model, onGenerate, canGenerate }: Props) {
  const sentences = useMemo(() => tupleSentences(parsed, model), [parsed, model])
  const errors = useMemo(() => parsed.errors.map((e) => ({ line: e.line, column: 0, message: e.message })), [parsed])
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-5 pt-4">
        <h2 className="text-sm font-semibold tracking-widest text-slate-400">TUPLES</h2>
        <button className="btn" disabled={!canGenerate} onClick={onGenerate}>Generate sample data</button>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-3 p-4">
        <div className="min-h-0 overflow-auto rounded-lg border border-slate-700">
          <CodeEditor value={value} onChange={onChange} errors={errors} extensions={EXTENSIONS} />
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
