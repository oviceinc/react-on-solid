# Keep React Compiler during a Solid migration

**Preserve the compiler pass for application-owned React components and hooks.** The compatibility plugin changes which runtime receives React calls. React Compiler changes how often eligible calculations and JSX expressions run. An app can still display the right output after losing those optimizations.

## Configure a mixed app

Follow [the installation guide](getting-started.md) first. Put React source under `src/react/` in this example. The rest of the app can use native Solid TSX. Install the compiler tooling in the consumer.

```sh
npm install -D @vitejs/plugin-react@6 @rolldown/plugin-babel@0.3.2 @babel/core@7 babel-plugin-react-compiler@1.0.0 zod@4
```

```ts
// vite.config.ts
import babel from '@rolldown/plugin-babel'
import { reactCompilerPreset } from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { solidReactCompat } from '@oviceinc/solid-react-compat/vite'

export default defineConfig({
  plugins: [
    solidReactCompat(),
    babel({
      presets: [reactCompilerPreset()],
      include: /[/\\]src[/\\]react[/\\]/,
      exclude: /[/\\]node_modules[/\\]/
    })
  ]
})
```

The compiler plugin’s declarations reference Zod 4. Including it as a development dependency lets TypeScript check those declarations with `skipLibCheck: false`.

The `include` pattern matches this example's directory layout. **Preserve the existing filters in a real app** and check that all React code under shared workspaces still gets compiled. Keep native Solid views, the compatibility runtime and prebuilt dependencies out of the compiler pass. The plugin registers the Solid transform itself.

The [React Compiler preset](https://react.dev/learn/react-compiler/installation) inserts cache reads and writes for eligible code. Its default [React 19 target](https://react.dev/reference/react-compiler/target) imports `react/compiler-runtime`. Vite maps that import to a cache per component and hook position. Targets 17 and 18 import `react-compiler-runtime`, a different package name outside this mapping.

## Run a small example

Use the two source files from this repository in the same relative locations in your app.

| File | What to look for |
| --- | --- |
| [`src/react/LayerSummary.tsx`](../example/src/react/LayerSummary.tsx) | A React function filters a list of visible layers and displays the editing mode. |
| [`src/main.tsx`](../example/src/main.tsx) | A Solid parent adapts the component once with `fromReact`. Toggling mode preserves the list reference. Adding a layer creates a new array. |

Use the [HTML entry and preview commands](getting-started.md#check-the-integration). To run the sample in this repository directly, use `npm ci` followed by `npm run dev`.

## Verify cache reuse

Both configurations below displayed the same text in a Chrome check on production builds of the original example. The difference appeared when counting calls to `layers.filter`.

| Action | Visible text | Cumulative calls with Compiler | Cumulative calls without Compiler |
| --- | --- | ---: | ---: |
| Mount | Editing · 1 visible | 1 | 1 |
| Toggle mode | Viewing · 1 visible | 1 | 2 |
| Toggle mode again | Editing · 1 visible | 1 | 3 |
| Add layer | Editing · 2 visible | 2 | 4 |

The compiler skipped two redundant filters. These counts measure one operation in this example. Use a performance profile to judge the effect on your own application.

1. Build an unminified production bundle and find `LayerSummary`. Look for a cache check against the `layers` reference around the filter. A resolved runtime alias alone does not prove this component was compiled.
2. Put a breakpoint on the filter call in the output or count calls from a browser test. Keep instrumentation outside the component so it cannot affect compiler eligibility.
3. Toggle the mode twice, then add a layer. The count should increase when the array changes. Reusing a mutated array can leave cached results stale.
4. Compare the same interaction with realistic data before narrowing compiler coverage. Check a shared hook separately if it lives outside the component directory.

If the browser shows the right text but the filter runs on every click, first check the Babel filters and the identity of the `layers` prop. If updated data never appears, check for in-place mutation.
