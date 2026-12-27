# A React whiteboard inside a Solid page

This example uses the public `@excalidraw/excalidraw` package. The Solid page toggles the editor's read-only prop with a signal. Keeping the editor mounted lets it retain its drawing and undo history.

To compare the two renderers from a checkout, [skip to the benchmark](#reproduce-the-benchmark).

## Set up the editor

[Install the compatibility package](getting-started.md) and add the editor to your app. To use the same Nano ID, lodash-es and KaTeX versions as the benchmark, merge the `overrides` from the [benchmark manifest](https://github.com/oviceinc/solid-react-compat/blob/main/benchmark/package.json) into your app's `package.json` before installing the editor.

```sh
npm install --save-exact @excalidraw/excalidraw@0.18.1
```

The editor declares React and React DOM as peers, so npm can install both. The Vite plugin redirects their imports and [checks the production build](runtime.md#bundle-check). The editor ships prebuilt JavaScript, so the [library-only configuration](getting-started.md#library-only-configuration) works here. Keep [React Compiler enabled](compiler.md) if your app also contains its own React components and hooks.

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import { solidReactCompat } from '@oviceinc/solid-react-compat/vite'

export default defineConfig({
  plugins: [solidReactCompat()]
})
```

## Mount the editor

Use the [HTML entry](getting-started.md#check-the-integration) and save the following as `src/main.tsx`.

```tsx
/** @jsxImportSource solid-js */
import { createSignal } from 'solid-js'
import { render } from 'solid-js/web'
import { Excalidraw } from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'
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

To serve fonts locally, copy the `fonts` directory from `node_modules/@excalidraw/excalidraw/dist/prod/` to `public/fonts`. For a page served at the app root, add this script to `index.html` before the module entry.

```html
<script>window.EXCALIDRAW_ASSET_PATH = new URL('./', document.baseURI).href</script>
```

## Check a production build

1. Run `npx vite build`, then `npx vite preview`. Draw a rectangle in the preview.
2. Click **View only**. Confirm that the shape stays visible and that editing controls disappear.
3. Click **Enable editing**. Confirm that the same shape is still visible.
4. Use **Undo**. The rectangle should disappear.

This example passed the four steps above in headless Chrome using pointer input and canvas pixel checks. The benchmark below drives the editor through its API. Check any additional interactions and collaboration features separately in your app.

## Reproduce the benchmark

Run these commands from the repository root with Node.js 24, npm and Google Chrome. The optional benchmark has a separate lockfile. Both installs use the public npm registry and work without credentials.

```sh
npm ci
npm ci --prefix benchmark --ignore-scripts
npm run benchmark
```

The editor pins older Radix UI packages whose peer ranges stop at React 18. npm reports peer warnings for those packages with the React 19 baseline. The locked benchmark installed and completed with npm 11.12.1. These dependencies are isolated from the main package.

Set `CHROME_PATH` for a different Chromium executable. Set `ROUNDS` to a positive even number to change the number of measured pairs (default 20). The runner serves the builds and fonts locally and blocks external browser requests. It prints the environment followed by one JSON line per renderer with median timings, heap usage and individual samples. The benchmark is independent of release CI.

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

With the editor still mounted, the runner calls Chrome's `HeapProfiler.collectGarbage` and then `Runtime.getHeapUsage`. This measures the page's live V8 heap after the workload. It excludes native canvas and GPU allocations. It cannot establish peak memory consumption or the presence of a leak.

### Recorded run

The [README results](../README.md#excalidraw-benchmark) used an Apple M4, macOS 15.3.1, Node.js 24.15.0, Vite 8.4.4 and headless Chrome 160.0.8195.45. The editor was `@excalidraw/excalidraw@0.18.1`, React and React DOM were 19.3.1, and SolidJS was 1.9.21.

The runner discarded one warm-up pair, then measured 20 pairs in alternating order. Each page had a fresh browser context. A page performed one mount followed by bulk moves, single moves, tool switches, zooms and mode toggles, in that order. The first round trip per operation was discarded. Each page contributed 12 bulk moves and six samples for each other operation, evenly split between directions.

The table in the README reports the median across pages. For repeated actions, each page contributes its own median. The [CSV](excalidraw-samples.csv) includes 40 mounts, 1,440 operation timings and 40 heap measurements. Odd-numbered samples within each operation show the forward direction (move right, select rectangle, zoom in, enable view mode). Even-numbered samples show the reverse.

The following ranges cover the middle 50% of page results (25th–75th percentiles with linear interpolation). Times are in milliseconds and heap sizes in MiB.

| Metric | React DOM | Solid compatibility layer |
| --- | ---: | ---: |
| Mount editor | 33.68–37.60 | 25.60–29.08 |
| Move one rectangle | 0.65–0.70 | 0.85–0.95 |
| Move all rectangles | 0.85–0.96 | 1.00–1.10 |
| Switch tools (selection ↔ rectangle) | 1.00–1.25 | 1.50–1.76 |
| Change zoom (100% ↔ 110%) | 0.55–0.60 | 0.80–0.95 |
| Toggle view mode | 1.35–1.43 | 0.70–0.81 |
| JS heap after GC | 5.96–6.01 | 6.07–6.13 |

Direction can matter. The median time to enter view mode was 0.90 ms for both builds. Returning to edit mode took 1.85 ms with React DOM and 0.70 ms with Solid. These figures use the three samples per direction on each page.

The measurements come from one machine and one editor version. Interpret small timing differences cautiously, especially near the browser timer resolution. These callbacks do not establish paint time, sustained drawing FPS, pointer latency or multiplayer performance.
