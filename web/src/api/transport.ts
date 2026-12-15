import { createContext, useContext } from 'react'
import type { EvaluateRequest, EvaluateResponse, SchemaResponse } from './contract'

export type Transport = {
  parseSchema(req: { schema: string }): Promise<SchemaResponse>
  evaluate(req: EvaluateRequest): Promise<EvaluateResponse>
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`${url} returned HTTP ${res.status}`)
  return (await res.json()) as T
}

export const httpTransport: Transport = {
  parseSchema: (req) => post<SchemaResponse>('/api/schema', req),
  evaluate: (req) => post<EvaluateResponse>('/api/evaluate', req),
}

const TransportContext = createContext<Transport>(httpTransport)
export const TransportProvider = TransportContext.Provider
export const useTransport = () => useContext(TransportContext)
