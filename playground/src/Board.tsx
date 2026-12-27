/** @jsxImportSource solid-js */
import { createSignal } from 'solid-js'
import { fromReact } from '@oviceinc/solid-react-compat'
import { Excalidraw } from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'

const Editor = fromReact(Excalidraw)

export default function Board() {
  const [readOnly, setReadOnly] = createSignal(false)
  const [count, setCount] = createSignal(0)
  return (
    <>
      <div class="tools">
        <button onClick={() => setReadOnly((value) => !value)}>
          {readOnly() ? 'Enable editing' : 'View only'}
        </button>
        <output aria-label="Drawing size">
          {count()} {count() === 1 ? 'shape' : 'shapes'}
        </output>
      </div>
      <div class="canvas">
        <Editor
          viewModeEnabled={readOnly()}
          onChange={(elements) =>
            setCount(elements.filter((e) => !e.isDeleted).length)
          }
        />
      </div>
    </>
  )
}
