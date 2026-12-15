import { useEffect, useRef } from 'react'
import CodeMirror from '@uiw/react-codemirror'
import { setDiagnostics, lintGutter, type Diagnostic } from '@codemirror/lint'
import { EditorView } from '@codemirror/view'
import type { Extension } from '@codemirror/state'

export type EditorError = { line: number; column: number; message: string }
export type Jump = { line: number; nonce: number }

type Props = {
  value: string
  onChange: (v: string) => void
  errors: EditorError[]
  extensions?: Extension[]
  jump?: Jump | null
}

export function CodeEditor({ value, onChange, errors, extensions = [], jump }: Props) {
  const view = useRef<EditorView | null>(null)

  useEffect(() => {
    const v = view.current
    if (!v) return
    const diagnostics: Diagnostic[] = errors
      .filter((e) => e.line >= 1 && e.line <= v.state.doc.lines)
      .map((e) => {
        const line = v.state.doc.line(e.line)
        const from = Math.min(line.from + Math.max(e.column, 0), line.to)
        const to = Math.min(Math.max(from + 1, line.to), v.state.doc.length)
        return { from, to, severity: 'error', message: e.message }
      })
    v.dispatch(setDiagnostics(v.state, diagnostics))
  }, [errors, value])

  useEffect(() => {
    const v = view.current
    if (!v || !jump || jump.line < 1 || jump.line > v.state.doc.lines) return
    const line = v.state.doc.line(jump.line)
    v.dispatch({ selection: { anchor: line.from, head: line.to }, effects: EditorView.scrollIntoView(line.from, { y: 'center' }) })
    v.focus()
  }, [jump])

  return (
    <CodeMirror
      value={value}
      theme="dark"
      height="100%"
      style={{ height: '100%' }}
      basicSetup={{ foldGutter: false }}
      extensions={[lintGutter(), ...extensions]}
      onChange={onChange}
      onCreateEditor={(v) => { view.current = v }}
    />
  )
}
