# Valtuutus Visualizer

A web app for reading a [Valtuutus](https://github.com/valtuutus/valtuutus) schema. Paste a schema and the app draws it as a graph. Add tuples and run queries, and it answers each one in plain English with the reasoning behind it.

The Valtuutus engine is C#. The app compiles it to WebAssembly and runs it in the browser, so it needs no backend.

## Two transports

The React app talks to the engine through one `Transport` interface (`src/web/src/api/transport.ts`). The header shows which one is active.

| Transport | Where the engine runs | How to select it |
| --- | --- | --- |
| WASM (default) | In the browser, from `src/server/Valtuutus.Visualizer.Wasm` | no parameter |
| API | In the .NET API, over HTTP | `?transport=http` |

Both call the same `VisualizerApi` in `src/server/Valtuutus.Visualizer.Core`. The JSON contract is in [api-contract.md](api-contract.md). The API is a dev and test harness.

## Run it

Requirements: .NET SDK 11, Node 26, pnpm 10. The engine comes from the `Valtuutus.Core`, `Valtuutus.Data.InMemory` and `Valtuutus.Lang` NuGet packages, so no Valtuutus checkout is needed.

WASM transport:

```sh
cd src/web
pnpm install
pnpm build:wasm   # publishes the engine into src/web/public/_framework
pnpm dev          # http://localhost:5173
```

API transport:

```sh
cd src/server/Valtuutus.Visualizer.Api
dotnet run        # http://localhost:5180
```

Then open `http://localhost:5173/?transport=http`. Vite proxies `/api` to port 5180.

`pnpm build` runs `build:wasm` first, then builds the app into `src/web/dist`. `pnpm preview` serves it locally. Set `VITE_BASE` to build for a subpath, for example `VITE_BASE=/valtuutus-visualizer/ pnpm build`. It defaults to `/`. In production, serve `dist` with any static host that sends `.wasm` as `application/wasm`.

## Why the WASM host targets net10.0

The package's `lib/net11.0` asset is compiled with runtime-async, which the browser-wasm runtime cannot execute (the Mono runtime in SDK 11.0.101 throws `InvalidProgramException` on that IL). `lib/net9.0` and `lib/net10.0` are compiled without it. The WASM host targets `net10.0`, so it takes the `lib/net10.0` asset.

`Valtuutus.Visualizer.Core` targets both `net10.0` and `net11.0`. The API stays on `net11.0`.

The engine runs on the interpreter. The `wasm-tools` workload is not needed. Measured in Chrome against a local static server, the engine is ready about 0.7 s after navigation, and the framework files total about 2 MB compressed.

## Tests

```sh
cd src/server && dotnet test Valtuutus.Visualizer.slnx
cd src/web && pnpm test
cd src/web && pnpm lint
```

## Deploy

The site is published at https://jafin.github.io/valtuutus-visualizer/. The workflow `.github/workflows/pages.yml` builds and deploys it on each push to `main`, and on demand from the Actions tab.

One-time setup: in the repo settings, under Pages, set Source to "GitHub Actions".

The build restores the Valtuutus packages from nuget.org. Their version is the `ValtuutusVersion` property in `src/server/Directory.Build.props`. To move the site to a newer engine, change it in a commit. The job runs the server and web tests and the lint before it builds with `VITE_BASE=/valtuutus-visualizer/`.
