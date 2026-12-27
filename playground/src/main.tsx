/** @jsxImportSource solid-js */
import { createSignal, ErrorBoundary, lazy, Show, Suspense } from 'solid-js'
import { render } from 'solid-js/web'
import { fromReact } from '@oviceinc/react-on-solid'
import { Counter, RunningTotal, Palette, colors } from './react/Examples'
import { Compiled, Uncompiled } from './react/Compiler'
import './style.css'

const Count = fromReact(Counter)
const Total = fromReact(RunningTotal)
const Picker = fromReact(Palette)
const CompilerOn = fromReact(Compiled)
const CompilerOff = fromReact(Uncompiled)
const Board = lazy(() => {
  const assets = import.meta.env.DEV
    ? './node_modules/@excalidraw/excalidraw/dist/dev/'
    : './'
  Object.assign(window, {
    EXCALIDRAW_ASSET_PATH: new URL(assets, document.baseURI).href
  })
  return import('./Board')
})

const repo = 'https://github.com/oviceinc/react-on-solid'

function App() {
  const [step, setStep] = createSignal(3)
  const [color, setColor] = createSignal<keyof typeof colors>('Indigo')
  const [updates, setUpdates] = createSignal(0)
  const [input, setInput] = createSignal(1)
  const [showBoard, setShowBoard] = createSignal(false)
  return (
    <main style={{ '--accent': colors[color()] }}>
      <nav aria-label="Project">
        <b>
          <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
            <path d="M2 20 16 13 30 20 16 28Z" />
            <path d="M2 12 16 4 30 12 16 20Z" fill-opacity=".65" />
          </svg>
          react-on-solid
        </b>
        <a href="https://www.npmjs.com/package/@oviceinc/react-on-solid">npm ↗</a>
        <a href={repo + '#readme'}>Docs ↗</a>
        <a href={repo + '/tree/main/playground'}>Source ↗</a>
      </nav>

      <header>
        <small>Interactive playground</small>
        <h1>
          React components. <em>SolidJS runtime.</em>
        </h1>
        <p>
          Vite redirects React imports to the compatibility layer. SolidJS runs
          the hooks and updates the DOM. Try it below.
        </p>
      </header>

      <div class="examples">
        <section>
          <small>01 / React</small>
          <h2>Counter</h2>
          <p>
            Update a React component’s local state with <code>useState</code>.
          </p>
          <div class="stage">
            <Count />
          </div>
        </section>
        <section>
          <small>02 / Solid + React</small>
          <h2>Shared state</h2>
          <p>Slide to change a Solid signal. Add that step to a React total.</p>
          <div class="stage">
            <Total step={step()} />
            <input
              type="range"
              aria-label="Step"
              min="1"
              max="9"
              value={step()}
              onInput={(e) => setStep(e.currentTarget.valueAsNumber)}
            />
          </div>
        </section>
        <section>
          <small>03 / Radix UI</small>
          <h2>Color popover</h2>
          <p>
            Pick a new page accent from a React popover rendered in a portal.
          </p>
          <div class="stage">
            <Picker color={color()} onChange={setColor} />
          </div>
        </section>
      </div>

      <section class="compiler">
        <div>
          <small>04 / React Compiler</small>
          <h2>Count child renders</h2>
          <p>
            Advance the tick in both parents. The compiler reuses the child
            until its input changes. Counts include the first render.
          </p>
          <div class="tools">
            <button onClick={() => setUpdates((n) => n + 1)}>
              Update parents
            </button>
            <button onClick={() => setInput((n) => n + 1)}>Change input</button>
          </div>
        </div>
        <div class="stats" aria-live="polite">
          <CompilerOn updates={updates()} input={input()} />
          <CompilerOff updates={updates()} input={input()} />
        </div>
      </section>

      <section>
        <small>05 / Excalidraw</small>
        <h2>Draw on a React whiteboard</h2>
        <p>
          Draw a shape, then switch to view only. A Solid signal changes the
          editor mode without losing your sketch. Reloading clears it.
        </p>
        <Show
          when={showBoard()}
          fallback={
            <div class="tools">
              <button onClick={() => setShowBoard(true)}>
                Load Excalidraw
              </button>
              <span>Downloads the editor on demand</span>
            </div>
          }
        >
          <ErrorBoundary
            fallback={
              <p role="alert">
                Couldn’t start the editor. Refresh to try again.
              </p>
            }
          >
            <Suspense fallback={<p role="status">Loading editor…</p>}>
              <Board />
            </Suspense>
          </ErrorBoundary>
        </Show>
      </section>
      <footer>
        <a href={repo + '/blob/main/docs/compiler.md'}>Compiler guide ↗</a>
        <a href={repo + '/blob/main/docs/runtime.md'}>API and limitations ↗</a>
        <Show when={import.meta.env.PROD}>
          <a href="./licenses.md">Licenses</a>
        </Show>
      </footer>
    </main>
  )
}

render(() => <App />, document.getElementById('app')!)
