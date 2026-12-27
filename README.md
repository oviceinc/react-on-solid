# react-on-solid

**Run React components and hooks on SolidJS without bundling React DOM.**

[![npm version](https://img.shields.io/npm/v/@oviceinc/react-on-solid)](https://www.npmjs.com/package/@oviceinc/react-on-solid)
[![Package CI](https://github.com/oviceinc/react-on-solid/actions/workflows/package.yml/badge.svg?branch=main)](https://github.com/oviceinc/react-on-solid/actions/workflows/package.yml)
[![Line coverage threshold](https://img.shields.io/badge/line%20coverage%20gate-98%25-168463)](docs/testing.md)
[![License](https://img.shields.io/badge/license-MIT-4169bd)](LICENSE)

Keep a React editor while migrating the surrounding page to SolidJS. A Vite plugin redirects React imports to the adapter. SolidJS drives state, DOM updates and cleanup.

**[Try the live playground](https://oviceinc.github.io/react-on-solid/)** · [npm](https://www.npmjs.com/package/@oviceinc/react-on-solid) · [Migration walkthrough](docs/migration.md) · [Compatibility limits](docs/runtime.md#compatibility-limits)

In the playground, click **Load Excalidraw**, draw a shape, then switch to **View only**. A Solid signal changes the editor mode while the drawing stays in place.

## Install

In a client-side SolidJS 1.x app with Vite 8, install the stable release from npm.

```sh
npm install @oviceinc/react-on-solid
```

See the [setup guide](docs/getting-started.md) for peer dependencies, TypeScript settings and registry options.

For a prebuilt React library, replace the standalone Solid plugin in `vite.config.ts` with `reactOnSolid()`. It includes the Solid transform. **If you compile your own React components or hooks, keep [React Compiler](docs/compiler.md) enabled.**

```ts
import { defineConfig } from 'vite'
import { reactOnSolid } from '@oviceinc/react-on-solid/vite'

export default defineConfig({ plugins: [reactOnSolid()] })
```

## Run the example locally

From the [repository](https://github.com/oviceinc/react-on-solid) root, use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open the URL Vite prints. Click **Toggle mode** twice, then **Add layer**. The [Solid parent](example/src/main.tsx) changes the mode and the list. The [React component](example/src/react/LayerSummary.tsx) displays the result. React Compiler can reuse the filtered list when only the mode changes.

[Playground guide](docs/playground.md) · [Runtime and API](docs/runtime.md) · [Testing](docs/testing.md) · [Benchmark](#excalidraw-benchmark) · [Releases](docs/releasing.md)

## What runs where

```text
                 Vite transforms and resolves imports
                 ──────────────────────────────────────
  Solid TSX ──► Solid compiler ────────────────┐
                                              │
  React TSX ──► JSX + optional React Compiler  │
                        │                     │
  React library ────────┤                     │
                        ▼                     ▼
              React API aliases ──────► SolidJS runtime ──► DOM
              hooks, JSX, portals      signals, effects, cleanup
```

1. **At build time**, `reactOnSolid()` compiles TSX files that start with `/** @jsxImportSource solid-js */` as Solid. React-style files keep automatic JSX. Vite maps imports such as `react`, `react/jsx-runtime` and `react-dom` to the compatibility implementation.
2. **In the browser**, `fromReact` makes a React component usable in Solid JSX. Solid tracks its props, keeps hook state across updates and disposes its effects with the surrounding view.
3. **During a production build**, the plugin checks the generated chunks for React runtime modules. [See the checks and their limits](docs/runtime.md#bundle-check).

## Pick the right Vite configuration

**Keep React Compiler enabled for application-owned React components and hooks.** Removing it can silently remove memoization even when the UI still looks right. The Vite alias for `react/compiler-runtime` supplies the cache. The Babel transform creates the code that uses it.

| Your app | Start here |
| --- | --- |
| Solid views with in-house React code | [Mixed app with React Compiler](docs/compiler.md). Includes a check that detects redundant work. |
| Solid views with prebuilt React libraries only | [Library-only configuration](docs/getting-started.md#library-only-configuration). See the [Excalidraw example](docs/excalidraw.md). |
| Existing React-style unit tests | [Vitest and Testing Library](docs/testing.md). Keep tests that use React DOM in a separate project. |

## Excalidraw benchmark

We built the same 120-rectangle scene twice with the public `@excalidraw/excalidraw@0.18.1` package. One build uses React DOM 19.3.1. The other uses the Vite plugin and SolidJS 1.9.21. Both use the prebuilt editor without React Compiler.

| Metric | React DOM | Solid compatibility layer |
| --- | ---: | ---: |
| Mount editor | 35.40 ms | 26.45 ms |
| Move one rectangle | 0.70 ms | 0.93 ms |
| Move all rectangles | 0.90 ms | 1.05 ms |
| Switch tools (selection ↔ rectangle) | 1.10 ms | 1.60 ms |
| Change zoom (100% ↔ 110%) | 0.60 ms | 0.85 ms |
| Toggle view mode | 1.35 ms | 0.80 ms |
| JS heap after GC | 5.97 MiB | 6.07 MiB |

In this run, Solid reached the mount and view-mode callbacks sooner. React DOM reached the move, tool and zoom callbacks sooner. Live JS heap was similar.

Timings and heap sizes are medians across 20 runs per build in headless Chrome on an Apple M4. Timers stop at the matching `onChange` callback. They exclude page loading and do not measure paint time or FPS. Heap usage covers the page after garbage collection and excludes native canvas and GPU memory.

[Method and reproduction steps](docs/excalidraw.md#reproduce-the-benchmark) · [Raw samples](docs/excalidraw-samples.csv)

## Use a React component from Solid

```tsx
/** @jsxImportSource solid-js */
import { createSignal } from 'solid-js'
import { fromReact } from '@oviceinc/react-on-solid'
import { LayerSummary } from './react/LayerSummary'

const Summary = fromReact(LayerSummary)

export function Panel() {
  const [readOnly, setReadOnly] = createSignal(false)
  const layers = [{ visible: true }]

  return (
    <>
      <Summary layers={layers} readOnly={readOnly()} />
      <button onClick={() => setReadOnly(value => !value)}>Toggle mode</button>
    </>
  )
}
```

Create the adapter once outside the component. Changing a signal updates the mounted view. You can also [reuse hooks and providers](docs/runtime.md#adapter-guide) before migrating their implementations.

## Scope and verification

| Example | What the example checks |
| --- | --- |
| React hooks | Local counter state, Solid signal updates and cleanup |
| Radix UI Popover | Opening a portal and passing a selection back to Solid |
| React Compiler | Child updates with stable and changed props |
| Excalidraw | Editor startup, drawing and the operations in the benchmark above |

These checks cover specific workflows. Validate your own library and version before migrating.

This package targets client-side Solid 1.x apps with Vite. Check the [compatibility notes](docs/runtime.md#compatibility-limits) for differences in scheduling, profiling and server rendering. A dependency can still declare React as a peer.

The browser runtime depends on SolidJS. This repository installs React and React DOM as development dependencies for [comparison tests](docs/testing.md#compare-behavior-with-react-dom). CI also builds an app from the packed package with neither React runtime installed.

Run `npm run check` locally before opening a PR. It covers both required GitHub checks, `lint` and `test`. See [contributing](https://github.com/oviceinc/react-on-solid/blob/main/CONTRIBUTING.md), [testing prerequisites](docs/testing.md), [the changelog](https://github.com/oviceinc/react-on-solid/blob/main/CHANGELOG.md) and [security reporting](https://github.com/oviceinc/react-on-solid/blob/main/SECURITY.md).

## License

[MIT](LICENSE) © 2026 oVice, Inc. The optional Excalidraw dependency is distributed separately under its own license.
