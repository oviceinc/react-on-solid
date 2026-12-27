/** @jsxImportSource solid-js */
import { createSignal } from 'solid-js'
import { render } from 'solid-js/web'
import { fromReact } from '@oviceinc/solid-react-compat'
import { LayerSummary } from './react/LayerSummary'

const Summary = fromReact(LayerSummary)

function App() {
  const [readOnly, setReadOnly] = createSignal(false)
  const [layers, setLayers] = createSignal([{ visible: true }])

  return (
    <main>
      <header>SolidJS + React Compiler</header>
      <h1>Layer inspector</h1>
      <section>
        <h2>React component</h2>
        <Summary layers={layers()} readOnly={readOnly()} />
      </section>
      <h2>Solid controls</h2>
      <button onClick={() => setReadOnly((value) => !value)}>
        Toggle mode
      </button>
      <button onClick={() => setLayers((list) => [...list, { visible: true }])}>
        Add layer
      </button>
      <footer>
        Toggle mode to reuse the filtered list. Add a layer to see the compiler
        recompute it when the input changes.
      </footer>
    </main>
  )
}

render(() => <App />, document.getElementById('app')!)
