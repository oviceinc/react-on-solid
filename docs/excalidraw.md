# A React whiteboard inside a Solid page

The host controls the editor's read-only prop with a Solid signal. The editor retains its own drawing and undo history while the mode changes.

This example uses the oVice fork, `@oviceinc/excalidraw@0.17.29`. You need separate access to that package on [GitHub Packages](getting-started.md#install-a-tagged-release). The [included layer example](../example/src/main.tsx) works without it.

## Set up the editor

[Install the compatibility package](getting-started.md) and add the editor to your app.

```sh
npm install @oviceinc/excalidraw@0.17.29
```

This app only uses prebuilt React code. For application-owned React components and hooks, preserve the [React Compiler configuration](compiler.md) and add the `define` entry below to it.

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import { solidReactCompat } from '@oviceinc/solid-react-compat/vite'

export default defineConfig({
  plugins: [solidReactCompat()],
  define: { 'process.env.IS_PREACT': false }
})
```

## Mount the editor

Use the [HTML entry](getting-started.md#check-the-integration) and save the following as `src/main.tsx`.

```tsx
/** @jsxImportSource solid-js */
import { createSignal } from 'solid-js'
import { render } from 'solid-js/web'
import { Excalidraw } from '@oviceinc/excalidraw'
import '@oviceinc/excalidraw/index.css'
import { fromReact } from '@oviceinc/solid-react-compat'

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

Import the editor stylesheet and give its parent a nonzero height. A mounted editor with a zero-height parent looks like a failed render.

## Check a production build

1. Run `npx vite build`, then `npx vite preview`. Draw a rectangle in the preview.
2. Click **View only**. Confirm that the shape stays visible and that editing controls disappear.
3. Click **Enable editing**. Confirm that the same shape is still visible.
4. Use **Undo**. The rectangle should disappear.

These interactions passed in Chrome with the installed tarball and the oVice fork. The build included the editor and passed the [React module check](runtime.md#bundle-check). This is a manual integration example. The upstream editor, multiplayer synchronization and the full editing surface require their own verification.

## Reproduce the benchmark

Run from a repository checkout. The optional benchmark has a separate lockfile so installing the main package and running its tests require neither React nor access to the private editor. Use Node.js 24, npm and Chrome. Configure `NODE_AUTH_TOKEN` for the [GitHub Packages registry](getting-started.md#install-a-tagged-release) before installing the benchmark dependencies. The benchmark's `.npmrc` scopes this credential to `npm.pkg.github.com`.

```sh
npm ci
npm ci --prefix benchmark --ignore-scripts
npm run benchmark
```

The editor pins older Radix UI packages whose peer ranges stop at React 18. npm reports peer warnings for those packages with the React 19 baseline. The locked benchmark installed and completed with npm 11.12.1. These dependencies are isolated from the main package.

Set `CHROME_PATH` for a different Chromium executable. Set `ROUNDS` to a positive even number to change the sample count. The runner prints the environment, compressed bytes, median timings, heap usage and individual samples for each build. The benchmark is independent of release CI.

### Workload and measurement

Both builds use the same `benchmark/scene.js`. It imports `createRoot` from `react-dom/client` and `createElement` from `react`. The baseline resolves them to React DOM and React. The other build uses `solidReactCompat()` to redirect them to the Solid implementation. The runner checks which renderer was bundled. Both builds use precompiled editor code with React Compiler off.

The scene contains 120 rectangles in 15 columns and eight rows. Each rectangle measures 40 × 40 px. All fit inside a 1200 × 800 px viewport with a device scale factor of 1. The movement tests shift rectangles 8 px to the right and back.

Each timer ends at the first matching Excalidraw `onChange` while the editor has the expected element count and `isLoading` is false. The runner waits two animation frames between actions, outside the timed interval.

| Operation | Timer starts immediately before | Completion condition |
| --- | --- | --- |
| Mount | `createRoot` after module loading and scene generation | Initial scene is available |
| Move one / all | `updateScene({ elements })` | The first rectangle reaches its target x-coordinate |
| Switch tools | `setActiveTool` | Tool matches rectangle or selection |
| Change zoom | `updateScene({ appState })` | Zoom reaches 110% or 100% |
| Toggle view mode | Re-rendering the root with a new `viewModeEnabled` prop | The editor reports the requested mode |

Both move cases pass the entire array to the editor. The single move replaces one object and retains the others. The bulk move replaces all of them. Preparing those objects is outside the timer. The runner checks all x-coordinates after each move and checks the DOM class after each mode change.

After timed updates, the runner samples two canvas pixels before and after one extra 30 px move. It waits up to 2.5 seconds for each expected pixel pattern. This confirms that a rectangle actually moved without introducing canvas readback into the timings. A failed check stops the benchmark.

- **Initial JavaScript** sums the gzip level 9 sizes of the entry and its static JS imports. This includes the standalone editor, renderer and benchmark code. It excludes CSS, fonts and lazy chunks. An existing Solid app may share parts of this runtime.
- **JS heap** uses Chrome's `Runtime.getHeapUsage` after `HeapProfiler.collectGarbage` with the editor still mounted. It measures the page's live V8 heap after the workload. It excludes native canvas and GPU allocations. It cannot establish peak memory consumption or the presence of a leak.

### Recorded run

The [README results](../README.md#excalidraw-benchmark) used an Apple M4, macOS 15.3.1, Node.js 24.15.0, Vite 8.4.4 and headless Chrome 160.0.8195.45. The editor was `@oviceinc/excalidraw@0.17.29`, React and React DOM were 19.3.1, and SolidJS was 1.9.21.

The runner discarded one warm-up pair, then measured 20 pairs in alternating order. Each page had a fresh browser context. A page performed one mount followed by bulk moves, single moves, tool switches, zooms and mode toggles, in that order. The first round trip per operation was discarded. Each page contributed 12 bulk moves and six samples for each other operation, evenly split between directions.

The table in the README reports the median across pages. For repeated actions, each page contributes its own median. The [CSV](excalidraw-samples.csv) includes 40 mounts, 1,440 operation timings and 40 heap measurements. Odd-numbered samples within each operation show the forward direction (move right, select rectangle, zoom in, enable view mode). Even-numbered samples show the reverse.

The following ranges cover the middle 50% of page results (25th–75th percentiles with linear interpolation). Times are in milliseconds and heap sizes in MiB.

| Metric | React DOM | Solid compatibility layer |
| --- | ---: | ---: |
| Mount editor | 23.68–25.43 | 20.28–22.05 |
| Move one rectangle | 0.50–0.60 | 0.79–0.90 |
| Move all rectangles | 0.70–0.80 | 0.90–1.00 |
| Switch tools (selection ↔ rectangle) | 1.20–1.60 | 1.64–2.38 |
| Change zoom (100% ↔ 110%) | 0.50–0.50 | 0.64–0.75 |
| Toggle view mode | 1.35–1.70 | 0.65–0.80 |
| JS heap after GC | 5.88–5.89 | 5.77–5.88 |

Direction can matter. For example, the median time to enter view mode was 0.90 ms with React DOM and 0.70 ms with Solid. Returning to edit mode took 2.95 ms and 0.60 ms, respectively. These figures use only the three samples per direction on each page.

The measurements come from one machine and one editor fork. Interpret small timing differences cautiously, especially near the browser timer resolution. These callbacks do not establish paint time, sustained drawing FPS, pointer latency or multiplayer performance.
