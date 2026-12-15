import { useEffect, useRef, useState } from 'react'
import type { LangError, SchemaModel } from './api/contract'
import { useTransport } from './api/transport'

export function usePersistentState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key)
      return raw === null ? initial : (JSON.parse(raw) as T)
    } catch {
      return initial
    }
  })
  useEffect(() => localStorage.setItem(key, JSON.stringify(value)), [key, value])
  const stored = useRef(localStorage.getItem(key) !== null)
  return [value, setValue, stored.current] as const
}

export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

export type SchemaState = {
  /** Last model that parsed; stays on screen while the current text is broken. */
  model: SchemaModel | null
  /** The schema text that produced `model`. */
  goodText: string
  errors: LangError[]
  failure: string | null
}

export function useSchema(text: string): SchemaState {
  const transport = useTransport()
  const debounced = useDebounced(text, 400)
  const [state, setState] = useState<SchemaState>({ model: null, goodText: '', errors: [], failure: null })

  useEffect(() => {
    let live = true
    transport.parseSchema({ schema: debounced }).then(
      (r) => {
        if (!live) return
        setState((s) =>
          r.ok ? { model: r.model, goodText: debounced, errors: [], failure: null } : { ...s, errors: r.errors, failure: null },
        )
      },
      (e: unknown) => live && setState((s) => ({ ...s, failure: e instanceof Error ? e.message : String(e) })),
    )
    return () => { live = false }
  }, [debounced, transport])

  return state
}

export type EngineState = { name: string; status: 'loading' | 'ready' | 'failed'; error: string | null }

/** Tracks whether the active transport's engine has started, so the UI never hangs silently on a load failure. */
export function useEngine(): EngineState {
  const transport = useTransport()
  const [state, setState] = useState<EngineState>({ name: transport.name, status: 'loading', error: null })
  useEffect(() => {
    let live = true
    setState({ name: transport.name, status: 'loading', error: null })
    transport.ready().then(
      () => live && setState({ name: transport.name, status: 'ready', error: null }),
      (e: unknown) => live && setState({ name: transport.name, status: 'failed', error: e instanceof Error ? e.message : String(e) }),
    )
    return () => { live = false }
  }, [transport])
  return state
}
