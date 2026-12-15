// Publishes the WebAssembly host and copies its _framework folder into public/ for Vite to serve.
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const web = join(dirname(fileURLToPath(import.meta.url)), '..')
const project = join(web, '..', 'server', 'Valtuutus.Visualizer.Wasm', 'Valtuutus.Visualizer.Wasm.csproj')
const out = join(web, '..', 'server', 'Valtuutus.Visualizer.Wasm', 'bin', 'Release', 'publish')

const publish = spawnSync('dotnet', ['publish', project, '-c', 'Release', '-o', out, '--nologo', '-v', 'minimal'], { stdio: 'inherit' })
if (publish.status !== 0) {
  console.error('dotnet publish failed')
  process.exit(publish.status ?? 1)
}

const framework = join(out, 'wwwroot', '_framework')
if (!existsSync(framework)) {
  console.error(`Expected ${framework} after publish`)
  process.exit(1)
}
const target = join(web, 'public', '_framework')
rmSync(target, { recursive: true, force: true })
mkdirSync(join(web, 'public'), { recursive: true })
cpSync(framework, target, { recursive: true })
console.log(`Copied ${framework} -> ${target}`)
