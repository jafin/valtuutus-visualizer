import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { EvaluateRequest, EvaluateResponse, SchemaResponse } from '../../api/contract'
import { sampleData } from '../../domain/samples'
import { parseTuples } from '../../domain/tuples'
import { examples } from '../../examples'

const API = process.env.CAPTURE

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  return (await res.json()) as T
}

/** Rewrites the fixtures from the real engine: CAPTURE=http://localhost:5180 pnpm vitest run src/test/fixtures/capture.test.ts */
describe.skipIf(!API)('capture Explain fixtures', () => {
  for (const ex of examples) {
    it(ex.id, async () => {
      const schema = await post<SchemaResponse>('/api/schema', { schema: ex.schema })
      if (!schema.ok) throw new Error(JSON.stringify(schema.errors))
      const sample = sampleData(schema.model)
      const parsed = parseTuples(ex.tuples ?? sample.tuplesText)
      const request: EvaluateRequest = {
        schema: ex.schema, relations: parsed.relations, attributes: parsed.attributes, queries: ex.queries ?? sample.queries,
      }
      const response = await post<EvaluateResponse>('/api/evaluate', request)
      expect(response.ok).toBe(true)
      writeFileSync(new URL(`./${ex.id}.json`, import.meta.url), JSON.stringify({ request, response }, null, 2) + '\n')
    })
  }
})
