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

Set `CHROME_PATH` for a different Chromium executable. Set `ROUNDS` to a positive even number to change the sample count. The runner prints the environment, compressed bytes, median timings and individual samples for each build. The benchmark is independent of release CI.

### Workload and measurement

Both production builds use the same `benchmark/scene.js` entry. It imports `createRoot` from `react-dom/client` and `createElement` from `react`. The baseline resolves them to React DOM and React. In the second build, `solidReactCompat()` redirects them to the Solid implementation. The runner verifies which renderer was bundled. React Compiler is off in both builds.

- **Initial JavaScript** sums the gzip level 9 sizes of the entry and its static JavaScript imports. The result covers the standalone page, including the editor and its renderer. CSS, fonts and lazy chunks are excluded. Reusing an existing Solid app's runtime can change the incremental cost.
- **Mount** starts just before `createRoot` after module loading and scene generation. It ends at the first `onChange` containing 120 elements with `isLoading` false.
- **Update** alternates moving all 120 rectangles 8 pixels right and left. The timer starts immediately before `updateScene` and ends at the callback matching the new position. Preparing the input array is outside the timer. The runner waits two animation frames between updates and verifies every rectangle's position.
- **Drawing verification** runs after the timed updates. The runner reads two canvas pixels before and after an extra 24-pixel move to confirm that the first rectangle moved on screen. Reading pixels during timed updates could affect canvas acceleration.

### Recorded run

The [README results](../README.md#excalidraw-benchmark) used an Apple M4, macOS 15.3.1, Node.js 24.15.0, Vite 8.4.4 and headless Chrome 160.0.8195.45 at 1200 × 800 with device scale factor 1. The editor was `@oviceinc/excalidraw@0.17.29`, React and React DOM were 19.3.1, and SolidJS was 1.9.21.

After a discarded warm-up pair, the runner measured 20 pairs in alternating order, opening a fresh browser context for each page. Within a page it discarded two warm-up updates and recorded the next 12. The update statistic is the median of the 20 per-page medians. The mount statistic is the median of 20 page measurements. The [CSV](excalidraw-samples.csv) contains 40 mounts and 480 update measurements.

| Metric | React DOM range across pages | Solid range across pages |
| --- | ---: | ---: |
| Mount | 22.8–25.3 ms | 19.6–23.2 ms |
| Median update per page | 0.65–0.80 ms | 0.85–1.00 ms |

The small update difference is close to browser timer granularity. The benchmark measures editor lifecycle notifications on one machine. It cannot predict pointer-to-paint latency, sustained drawing FPS, collaborative editing performance or the behavior of upstream Excalidraw.
