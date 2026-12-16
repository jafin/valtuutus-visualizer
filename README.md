# Valtuutus Visualizer

[![The Valtuutus Visualizer showing a schema, its tuples, the path behind one answer, and plain-English answers](docs/screenshot.jpg)](https://jafin.github.io/valtuutus-visualizer/)

A web app for reading a [Valtuutus](https://github.com/valtuutus/valtuutus) schema. Paste a schema and the app draws it as a graph. Add tuples and run queries, and it answers each one in plain English with the reasoning behind it.

The Valtuutus engine is C#. The app compiles it to WebAssembly and runs it in the browser, so it needs no backend.

## What Valtuutus is

Valtuutus is a .NET authorization library. It answers the question "is this user allowed to do this to that object?" with relationship-based access control (ReBAC), the model of Google's Zanzibar paper. Access comes from how users and objects relate, not from fixed roles.

A Valtuutus setup has three parts:

- **A schema** declares the entity types, how they can relate, and the rules for each permission:

  ```
  entity user {}
  entity organization {
      relation admin @user;
  }
  entity project {
      relation org @organization;
      relation owner @user;
      permission delete := org.admin or owner;
  }
  ```

  A permission combines relations with `and`, `or` and `not`. It can follow a relation to another object, as in `org.admin`. It can also test attributes, such as `public` or `status`, through functions.
- **Tuples** are the facts. `organization:acme#admin@user:kim` says kim is an admin of acme, and `project:apollo#org@organization:acme` says acme owns apollo. Attributes hold values, such as `project:apollo$public = true`.
- **Queries** ask the engine about those facts:
  - A check asks "can kim delete apollo?". Here the answer is yes, because kim is an admin of apollo's org.
  - A subject permission lookup asks what kim can do on apollo.
  - A lookup asks which projects kim can delete, or who can delete apollo.

The engine evaluates each query against the stored tuples, from memory or from a database. It can also return an explanation of how it reached its answer. This app draws that explanation.

## Two transports

The React app talks to the engine through one `Transport` interface (`src/web/src/api/transport.ts`). The header shows which one is active.

| Transport | Where the engine runs | How to select it |
| --- | --- | --- |
| WASM (default) | In the browser, from `src/server/Valtuutus.Visualizer.Wasm` | no parameter |
| API | In the .NET API, over HTTP | `?transport=http` |

Both call the same `VisualizerApi` in `src/server/Valtuutus.Visualizer.Core`. The JSON contract is defined twice, once per side: `src/server/Valtuutus.Visualizer.Core/Contract.cs` and `src/web/src/api/contract.ts`. The API is a dev and test harness.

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

