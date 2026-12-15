import type { EvaluateRequest, EvaluateResponse, SchemaResponse } from './contract'
import type { Transport } from './transport'

type VisualizerExports = {
  ParseSchema(requestJson: string): string
  Evaluate(requestJson: string): Promise<string>
}

type DotnetRuntime = {
  getAssemblyExports(assembly: string): Promise<{ VisualizerExports: VisualizerExports }>
  getConfig(): { mainAssemblyName: string }
}

async function start(): Promise<VisualizerExports> {
  // The runtime ships as static files in /_framework. The bundler must leave this import alone.
  const { dotnet } = (await import(/* @vite-ignore */ `${import.meta.env.BASE_URL}_framework/dotnet.js`)) as {
    dotnet: { create(): Promise<DotnetRuntime> }
  }
  const runtime = await dotnet.create()
  const exports = await runtime.getAssemblyExports(runtime.getConfig().mainAssemblyName)
  return exports.VisualizerExports
}

export function createWasmTransport(): Transport {
  let engine: Promise<VisualizerExports> | null = null
  const load = () => (engine ??= start())
  return {
    name: 'WASM',
    ready: async () => void (await load()),
    async parseSchema(req) {
      return JSON.parse((await load()).ParseSchema(JSON.stringify(req))) as SchemaResponse
    },
    async evaluate(req: EvaluateRequest) {
      return JSON.parse(await (await load()).Evaluate(JSON.stringify(req))) as EvaluateResponse
    },
  }
}
