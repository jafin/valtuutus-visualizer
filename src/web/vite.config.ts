import { execSync } from 'node:child_process'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const git = (args: string): string => {
  try {
    return execSync(`git ${args}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}

/** Footer version of a local build: the latest version tag plus the commit, as semver build metadata (0.1.1+5afce9c). */
function devVersion(): string {
  const hash = git('rev-parse --short HEAD')
  if (!hash) return ''
  const tag = git('describe --tags --abbrev=0 --match "v*"').replace(/^v/, '')
  return `${tag || '0.0.0'}+${hash}`
}

export default defineConfig({
  define: { __DEV_VERSION__: JSON.stringify(devVersion()) },
  base: process.env.VITE_BASE ?? '/',
  plugins: [react(), tailwindcss()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:5180' } },
  test: { environment: 'node' },
})
