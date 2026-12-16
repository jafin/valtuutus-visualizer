import { useEffect, useMemo, useRef, useState } from 'react'
import { Cell, Grid, Gridline, useDefaultGridLayout } from 'react-resizable-panels'
import type { Query, QueryResult } from './api/contract'
import { useTransport } from './api/transport'
import { CodeEditor, type Jump } from './components/CodeEditor'
import { GraphPreview } from './components/GraphPreview'
import { QueryPanel } from './components/QueryPanel'
import { Legend } from './components/Sentence'
import { AppVersion } from './components/AppVersion'
import { TuplesPanel } from './components/TuplesPanel'
import { queryFocus } from './domain/focus'
import { instanceGraph } from './domain/instance'
import { sampleData } from './domain/samples'
import { parseTuples } from './domain/tuples'
import { CUSTOM, defaultExample, examples, findExample, pickerValue } from './examples'
import { useDebounced, useEngine, usePersistentState, useSchema } from './hooks'
import { vttLanguage } from './vtt'

const tracks = [{ id: 'first', minSize: '15' }, { id: 'second', minSize: '15' }]

const panelTitle = 'px-5 pt-4 text-sm font-semibold tracking-widest text-slate-400'

export default function App() {
  const transport = useTransport()
  const [schema, setSchema] = usePersistentState('vv.schema', defaultExample.schema)
  const [exampleId, setExampleId] = usePersistentState<string | null>('vv.example', defaultExample.id)
  const [tuples, setTuples, hadTuples] = usePersistentState('vv.tuples', defaultExample.tuples ?? '')
  const [queries, setQueries] = usePersistentState<Query[]>('vv.queries', defaultExample.queries ?? [])
  const [results, setResults] = useState<(QueryResult | undefined)[]>([])
  const [evalError, setEvalError] = useState<string | null>(null)
  const [jump, setJump] = useState<Jump | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const paneLayout = useDefaultGridLayout({ id: 'vv.panes', storage: localStorage })

  const engine = useEngine()
  const { model, goodText, errors, failure } = useSchema(schema)
  const parsed = useMemo(() => parseTuples(tuples), [tuples])

  const seeded = useRef(hadTuples || defaultExample.tuples !== undefined)
  useEffect(() => {
    if (seeded.current || !model || goodText !== schema) return
    seeded.current = true
    loadSample()
  })

  function loadSample() {
    if (!model) return
    const s = sampleData(model)
    setTuples(s.tuplesText)
    setQueries(s.queries)
  }

  const evalKey = useDebounced(
    JSON.stringify({ goodText, r: parsed.relations, a: parsed.attributes, queries }),
    300,
  )
  useEffect(() => {
    if (!goodText || queries.length === 0) {
      setResults([])
      return
    }
    let live = true
    setResults([])
    transport.evaluate({ schema: goodText, relations: parsed.relations, attributes: parsed.attributes, queries }).then(
      (r) => {
        if (!live) return
        if (r.ok) { setResults(r.results); setEvalError(null) }
        else setEvalError(r.errors.map((e) => `Line ${e.line}: ${e.message}`).join('; '))
      },
      (e: unknown) => live && setEvalError(e instanceof Error ? e.message : String(e)),
    )
    return () => { live = false }
    // evalKey is the debounced digest of every input read above.
  }, [evalKey, transport])

  const entries = queries.map((query, i) => ({ query, result: results[i] }))
  const [focused, setFocused] = useState<Query | null>(null)
  const focusedIndex = focused ? queries.indexOf(focused) : -1
  const focusedResult = results[focusedIndex]
  const focus = useMemo(
    () => (model && focused && focusedIndex >= 0 ? queryFocus(model, focused, focusedResult) : null),
    [model, focused, focusedIndex, focusedResult],
  )
  const instance = useMemo(
    () =>
      model && focused?.kind === 'check' && focusedIndex >= 0 && focusedResult?.kind === 'check'
        ? instanceGraph(focused, focusedResult.allowed, focusedResult.explain, parsed, model)
        : null,
    [model, focused, focusedIndex, focusedResult, parsed],
  )
  const banner = (engine.error && `Could not start the ${engine.name} engine: ${engine.error}`) ?? failure ?? (errors.length ? `${errors.length} schema error${errors.length > 1 ? 's' : ''}. Showing the last valid graph. Line ${errors[0]!.line}: ${errors[0]!.message}` : null)

  async function upload(file: File) {
    setSchema(await file.text())
    setExampleId(null)
  }

  function chooseExample(id: string) {
    const ex = findExample(id)
    if (!ex) return
    setSchema(ex.schema)
    setExampleId(ex.id)
    setTuples(ex.tuples ?? '')
    setQueries(ex.queries ?? [])
    seeded.current = ex.tuples !== undefined
  }

  const picked = pickerValue(exampleId, schema)

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-3 border-b border-slate-800 px-5 py-2">
        <img src={`${import.meta.env.BASE_URL}logo.png`} alt="" className="h-7 w-7" />
        <h1
          className="bg-slate-100 bg-cover bg-center bg-clip-text font-['Inter_Variable',Inter,sans-serif] text-xl font-black tracking-tight text-transparent motion-reduce:bg-none! motion-reduce:text-slate-100"
          style={{ backgroundImage: `url(${import.meta.env.BASE_URL}title-fill.gif)` }}
        >
          Valtuutus Visualizer
        </h1>
        <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300" title="Where the engine runs">
          {engine.status === 'loading' ? `loading engine… (${engine.name})` : engine.name}
        </span>
        <span className="text-sm text-slate-400">Visualizer for Valtuutus schemas</span>
        <div className="ml-auto flex gap-2">
          <select
            className="btn"
            aria-label="Example schema"
            title={findExample(picked)?.description ?? 'The schema has been edited since an example was loaded'}
            value={picked}
            onChange={(e) => chooseExample(e.target.value)}
          >
            {picked === CUSTOM && <option value={CUSTOM} disabled>Custom (edited)</option>}
            {examples.map((ex) => <option key={ex.id} value={ex.id} title={ex.description}>{ex.name}</option>)}
          </select>
          <input ref={fileInput} type="file" accept=".vtt,text/plain" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = '' }} />
          <button className="btn" onClick={() => fileInput.current?.click()}>Upload .vtt</button>
          <a
            className="btn inline-flex items-center gap-1.5 no-underline"
            href="https://github.com/jafin/valtuutus-visualizer"
            target="_blank"
            rel="noopener noreferrer"
            title="Source on GitHub"
          >
            <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="currentColor">
              <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
            </svg>
            GitHub
          </a>
        </div>
      </header>
      {banner && <div role="alert" className="border-b border-red-900 bg-red-950 px-5 py-1.5 text-sm text-red-300">{banner}</div>}
      <Grid
        className="min-h-0 flex-1 border-b border-slate-800"
        columns={tracks}
        rows={tracks}
        defaultLayout={paneLayout.defaultLayout}
        onLayoutChanged={paneLayout.onLayoutChanged}
      >
        <Cell column={0} row={0} className="flex min-h-0 flex-col min-w-0 overflow-hidden">
          <h2 className={panelTitle}>SCHEMA</h2>
          <div className="min-h-0 flex-1 p-3">
            <CodeEditor value={schema} onChange={setSchema} errors={errors} extensions={[vttLanguage]} jump={jump} />
          </div>
        </Cell>
        <Cell column={1} row={0} className="flex min-h-0 flex-col min-w-0 overflow-hidden">
          <h2 className={panelTitle}>GRAPH</h2>
          <div className="min-h-0 flex-1">
            <GraphPreview model={model} focus={focus} instance={instance} onSelectLine={(line) => setJump({ line, nonce: Date.now() })} />
          </div>
        </Cell>
        <Cell column={0} row={1} className="min-h-0 min-w-0 overflow-hidden">
          <TuplesPanel value={tuples} onChange={setTuples} parsed={parsed} model={model} onGenerate={loadSample} canGenerate={!!model} />
        </Cell>
        <Cell column={1} row={1} className="min-h-0 min-w-0 overflow-hidden">
          <QueryPanel
            model={model}
            parsed={parsed}
            entries={entries}
            onRun={(q) => setQueries([q, ...queries])}
            onRemove={(i) => setQueries(queries.filter((_, j) => j !== i))}
            focused={focused}
            onFocus={setFocused}
            evalError={evalError}
          />
        </Cell>
        <Gridline type="column" column={1} className="pane-gridline" />
        <Gridline type="row" row={1} className="pane-gridline" />
      </Grid>
      <footer className="flex items-center justify-between pl-4">
        <AppVersion />
        <Legend />
      </footer>
    </div>
  )
}
