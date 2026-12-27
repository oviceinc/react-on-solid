# solid-react-compat

Run React components and hooks inside a SolidJS app without shipping the React runtime.

You can migrate a whiteboard page to Solid while keeping a third-party React editor. Write the toolbar and permissions in Solid, pass reactive props into the editor and let Solid manage its lifetime.

> **Private preview.** This repository currently contains the design and usage guide. The implementation still lives in [`@oviceinc/solid-ui`](https://github.com/oviceinc/ovice-ui/tree/698d0485759f55a90aefc8edb1a8f6e95682b94c/packages/solid-ui). The examples use that workspace package. There is no standalone release to install yet.

[React Compiler](#react-compiler-for-application-code) · [Whiteboard](#whiteboard-with-a-solid-toolbar) · [API guide](#api-guide) · [Compatibility](#compatibility) · [Verification](#verification) · [Troubleshooting](#troubleshooting)

## React Compiler for application code

**Keep React Compiler enabled for existing React components and hooks during migration.** Replacing React at runtime changes how a component renders. Removing the compiler can also remove memoization that the application relies on for performance.

| Code in the app | Recommended configuration |
| --- | --- |
| In-house React components or hooks alongside Solid | Keep the compiler on those source files, including shared workspace packages. |
| Native Solid views and the compatibility runtime | Keep them outside the React Compiler transform. |
| Solid app using only prebuilt React libraries | Use the [library-only setup](#library-only-vite-setup). Leave dependencies in `node_modules` untouched. |

In **ovice-ui**, keep the existing [`solidApp()` configuration](https://github.com/oviceinc/ovice-ui/blob/698d0485759f55a90aefc8edb1a8f6e95682b94c/scripts/solid-app.mts). It already combines the compatibility plugin and React Compiler. Replacing it with just `solidUI()` would silently drop the compiler pass.

### Vite setup for a mixed app

This example puts application-owned React files in `src/react/` and native Solid files elsewhere. Adjust `include` to cover **all** of your React source directories before using it in a monorepo. Keep the existing filters in projects that already have compiler coverage.

The example uses Vite 8, `@vitejs/plugin-react` 6 and the workspace package linked above. Add the compiler tooling to the app's development dependencies.

```sh
yarn add -D @vitejs/plugin-react@6 @rolldown/plugin-babel@0.3.2 @babel/core@7 babel-plugin-react-compiler@1.0.0
```

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import babel from '@rolldown/plugin-babel'
import { reactCompilerPreset } from '@vitejs/plugin-react'
import { solidUI } from '@oviceinc/solid-ui/vite'

export default defineConfig({
  plugins: [
    solidUI(),
    babel({
      parallel: true,
      presets: [reactCompilerPreset()],
      include: /[/\\]src[/\\]react[/\\]/,
      exclude: /[/\\]node_modules[/\\]/
    })
  ],
  // Only needed if you also use the oVice Excalidraw build below.
  define: { 'process.env.IS_PREACT': false }
})
```

The [compiler preset](https://react.dev/learn/react-compiler/installation) adds memoization to eligible code. Its default [React 19 target](https://react.dev/reference/react-compiler/target) imports `react/compiler-runtime`. The compatibility plugin maps that import to a local cache implementation. **The alias alone does not compile source files.** The React 17 and 18 targets use a different module name.

### Reuse a calculation across prop changes

This React component filters a list on each render in plain JavaScript. When only the editing mode changes, the compiler can reuse the result for the same `layers` array.

```tsx
// src/react/LayerSummary.tsx
type Props = {
  layers: readonly { visible: boolean }[]
  readOnly: boolean
}

export function LayerSummary({ layers, readOnly }: Props) {
  const visible = layers.filter(layer => layer.visible)
  return (
    <p>
      {readOnly ? 'Viewing' : 'Editing'} · {visible.length} visible
    </p>
  )
}
```

Mount it from a native Solid file. Keep the array reference stable between edits and replace it when its contents change.

```tsx
/** @jsxImportSource solid-js */
// src/main.tsx
import { createSignal } from 'solid-js'
import { render } from 'solid-js/web'
import { fromReact } from '@oviceinc/solid-ui'
import { LayerSummary } from './react/LayerSummary'

const Summary = fromReact(LayerSummary)

function App() {
  const [readOnly, setReadOnly] = createSignal(false)
  const [layers, setLayers] = createSignal([{ visible: true }])
  return (
    <>
      <Summary layers={layers()} readOnly={readOnly()} />
      <button onClick={() => setReadOnly(value => !value)}>Toggle mode</button>
      <button onClick={() => setLayers(list => [...list, { visible: true }])}>
        Add layer
      </button>
    </>
  )
}

render(() => <App />, document.getElementById('app')!)
```

Use an HTML entry with `<div id="app"></div>` and `<script type="module" src="/src/main.tsx"></script>`. Toggle the mode twice, then add one layer. The label should change on both toggles and the count should increase only when the array changes.

### Check that memoization survives migration

Both builds displayed the same text in Chrome. Counting calls to `layers.filter` in the production builds revealed the difference.

| Action | Visible text | Cumulative calls with Compiler | Cumulative calls without Compiler |
| --- | --- | ---: | ---: |
| Mount | Editing · 1 visible | 1 | 1 |
| Toggle mode | Viewing · 1 visible | 1 | 2 |
| Toggle mode again | Editing · 1 visible | 1 | 3 |
| Add layer | Editing · 2 visible | 2 | 4 |

The compiler skipped the two redundant filters. This measures work in one component. It does not predict a speedup for the whole application.

Before removing the compiler from a source directory, check a representative interaction in a production build.

1. Inspect the component in the unminified output. In this example the compiler emits a cache check against `layers` around the filter call. Finding the runtime alias alone cannot tell you whether this component was compiled.
2. Count calls in a browser test or use a breakpoint on the filter. Keep instrumentation outside the component so the compiler sees the same function.
3. Profile the same interaction with realistic data before and after the change. Keep the transform for any remaining React source that benefits from it.

## Whiteboard with a Solid toolbar

The editor below is the oVice fork of Excalidraw. The host owns the read-only setting. The editor owns the drawing.

```tsx
/** @jsxImportSource solid-js */
import { createSignal } from 'solid-js'
import { render } from 'solid-js/web'
import { Excalidraw } from '@oviceinc/excalidraw'
import '@oviceinc/excalidraw/index.css'
import { fromReact } from '@oviceinc/solid-ui'

const Board = fromReact(Excalidraw)

function Whiteboard() {
  const [readOnly, setReadOnly] = createSignal(false)

  return (
    <>
      <button onClick={() => setReadOnly(value => !value)}>
        {readOnly() ? 'Enable editing' : 'View only'}
      </button>
      <div style={{ height: '70vh' }}>
        <Board viewModeEnabled={readOnly()} />
      </div>
    </>
  )
}

render(() => <Whiteboard />, document.getElementById('app')!)
```

Create the adapter once at module scope. When the signal changes, the mounted editor receives a new prop. Try drawing a rectangle, switching to view mode and enabling editing again. The rectangle should still be there.

### Library-only Vite setup

Use this shorter configuration only when the app no longer needs to compile its own React components or hooks. For a mixed app, keep the [compiler-enabled configuration](#vite-setup-for-a-mixed-app) above.

Use this in a workspace that can resolve `@oviceinc/solid-ui`, `solid-js`, `vite-plugin-solid` and the editor package. Include `vite/client` in your TypeScript types for CSS imports. Save the component above as `src/main.tsx` and add the following to the body of `index.html`.

```html
<div id="app"></div>
<script type="module" src="/src/main.tsx"></script>
```

Configure `vite.config.ts` with the workspace plugin.

```ts
import { defineConfig } from 'vite'
import { solidUI } from '@oviceinc/solid-ui/vite'

export default defineConfig({
  plugins: [solidUI()],
  // Specific to the oVice Excalidraw build.
  define: { 'process.env.IS_PREACT': false }
})
```

The plugin includes the Solid transform. Register it once. Put `/** @jsxImportSource solid-js */` at the top of each native Solid TSX file. The plugin leaves other TSX files on the React JSX path, so existing React-style source can coexist with new Solid views.

## How it works

```text
Solid app ── reactive props ──► fromReact(Editor)
                                     │
React library imports                │
  react ────────────────► hooks, context and class components
  react/jsx-runtime ────► element descriptions
  react-dom ────────────► portals and synchronous updates
                                     │
                              Solid owners and signals
                                     │
                                  DOM nodes
```

1. **Resolve imports.** Vite redirects the library's React imports to the compatibility modules. This also covers the automatic JSX runtime and `react-dom/client`.
2. **Render in the Solid tree.** `fromReact` tracks props, skips shallowly equal updates and renders the component under its Solid owner. The adapter adds no wrapper element or separate React root.
3. **Manage updates and cleanup.** Each component keeps its hook state across renders. The runtime coordinates refs, layout effects, passive effects and disposal with Solid's ownership tree.
4. **Check the build.** The Vite plugin fails the build if it finds modules from `react`, `react-dom` or `react-reconciler` under `node_modules` in the output chunks. Check libraries that bundle their own copy of React separately.

A dependency may still declare React as a peer, and TypeScript consumers may need React types. The build check concerns the JavaScript that reaches the browser.

## API guide

Choose the smallest adapter that fits the boundary. Compose native Solid components directly everywhere else.

| Goal | API | Behavior |
| --- | --- | --- |
| Render a React component in Solid | `fromReact(Component)` | Returns a Solid component with reactive props. |
| Wrap Solid children in a React provider | `fromReactWithChildren(Provider)` | Evaluates children inside the provider so they see its context. |
| Call a React hook from Solid | `createHook(() => useSomething())` | Returns a Solid accessor for the hook result. |
| Use a Solid component in React-style JSX | `asReact(View)` | Adapts a Solid component and its children for the compatibility renderer. |
| Control how a Solid subtree mounts | `toReact(read => …)` | Supplies a props accessor to a custom Solid mount function. |
| Render an existing element description | `renderView(value)` | Resolves React-style elements into Solid-rendered output. |
| Load a route on demand | `lazyRoute(load)` | Loads a default export under the surrounding Solid Suspense boundary. |

`asReact` and `toReact` expect the compatibility renderer. A host using the original React DOM renderer needs a different integration.

### Keep a hook while migrating its view

```tsx
/** @jsxImportSource solid-js */
import { useState } from 'react'
import { createHook } from '@oviceinc/solid-ui'

function useCounter() {
  const [count, setCount] = useState(0)
  return { count, increment: () => setCount(n => n + 1) }
}

export function Counter() {
  const counter = createHook(useCounter)
  return (
    <button onClick={() => counter()?.increment()}>
      Count: {counter()?.count}
    </button>
  )
}
```

Read the accessor where the value is displayed. Destructuring its result once during component setup would capture the initial count. For new Solid code, use `createSignal` directly.

## Compatibility

The current target is client-side rendering with Solid 1.x. Compatibility varies by library and React version.

| Area | Current behavior |
| --- | --- |
| Components | Function components, `Component`, `PureComponent`, refs, context, memoization and selected lifecycle methods. |
| Hooks | State, reducers, effects, memoization, refs and external store subscriptions. |
| DOM | Keyed children, controlled inputs, portals, `createRoot` and `flushSync`. |
| Async UI | Lazy components and Suspense use Solid's scheduling and ownership model. Timing can differ from React. |
| `StrictMode` and `Profiler` | Render their children without React's development checks or profiling callbacks. |
| `useDeferredValue` | Returns the current value immediately. |
| Server rendering | React DOM server rendering, hydration and React Server Components are outside the current scope. |

Libraries that depend on React internals, a specific scheduler or an embedded React runtime need individual evaluation. Keep native React tests and compatibility tests in separate module graphs so that the aliases apply only where intended.

## Verification

These results come from a local run against an isolated copy of [the source implementation](https://github.com/oviceinc/ovice-ui/tree/698d0485759f55a90aefc8edb1a8f6e95682b94c/packages/solid-ui). This repository has no standalone CI yet.

| Check | Observed result |
| --- | --- |
| Vitest 5.1.2 with Solid 1.9.21 | 234 tests passed across development and production configurations combined. |
| Vite 8.4.4 production build | The editor was present in the output. The module list contained no React, React DOM or React Reconciler package modules. |
| Chrome with `@oviceinc/excalidraw@0.17.29` | Drew a rectangle, switched to view mode and back, verified the drawing survived both changes, then removed it with Undo. |
| Hook example in Chrome | Clicking the Solid button updated the React hook's count from 0 to 1. |

The browser check covers the oVice fork. Upstream Excalidraw, multiplayer synchronization and full editor feature coverage remain unverified.

### Reproduce the checks

From the root of the linked source monorepo with its dependencies installed, run the two test configurations together.

```sh
yarn workspace @oviceinc/solid-ui test
```

For a library integration, build the smallest page that uses the library and serve the production output. Check an interaction that changes local state, a prop update from Solid and an unmount followed by a remount. Inspect the output chunks, including lazy imports. For the whiteboard, check that Undo removes the shape and that keyboard shortcuts stop affecting the page after disposal.

## Troubleshooting

| Symptom | First thing to check |
| --- | --- |
| Interactions get slower after a build change | Check whether the file still matches the Babel filters. Inspect the compiled component for cache checks and compare the [calculation counts](#check-that-memoization-survives-migration). |
| A hook loses state or has no active owner | Ensure app code and dependencies resolve the same compatibility modules. Avoid mixing prebundled and live copies. |
| A Solid view behaves like React JSX | Check the leading JSX pragma and remove duplicate Solid transforms. |
| A provider returns its default value | Use `fromReactWithChildren` and let the provider evaluate its children. |
| The editor mounts but appears blank | Import the editor stylesheet and give its parent a nonzero height. |
| The build reports a React runtime module | Trace the reported module ID to the importing package. Check deep imports and CommonJS entry points before changing the aliases. |

## Before the first standalone release

- [ ] Move the runtime, Vite plugin and tests together, preserving the development and production test configurations.
- [ ] Publish a clear peer dependency range for Solid and verify that the host shares a single runtime.
- [ ] Test the packed artifact in a clean consumer project, including types, `/vite`, `/web` and `/testing`.
- [ ] Automate the browser checks and add an example that uses only publicly available dependencies.
- [ ] Run the mixed-app example in CI and check both cache reuse and invalidation when inputs change.
- [ ] Review source provenance, choose a license and document the supported versions before making the repository public.
