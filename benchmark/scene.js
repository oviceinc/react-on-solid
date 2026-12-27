// Identical entry for both builds. Only Vite's resolution of React changes.
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { Excalidraw, convertToExcalidrawElements } from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
async function settle() {
  await frame()
  await frame()
}

const count = 120
const grid = { columns: 15, x: 140, y: 130, stepX: 60, stepY: 65, size: 40 }

function makeScene() {
  return convertToExcalidrawElements(
    Array.from({ length: count }, (_, i) => ({
      id: 'box-' + i,
      type: 'rectangle',
      seed: i + 1,
      x: grid.x + (i % grid.columns) * grid.stepX,
      y: grid.y + Math.floor(i / grid.columns) * grid.stepY,
      width: grid.size,
      height: grid.size,
      backgroundColor: '#a5d8ff',
      fillStyle: 'solid'
    })),
    { regenerateIds: false }
  )
}

// Only read pixels after timing. Readback can change canvas acceleration.
async function checkCanvas(moved) {
  const context = document
    .querySelector('canvas.excalidraw__canvas.static')
    .getContext('2d')
  const blueAt = (x) => {
    const [r, , b, a] = context.getImageData(
      x,
      grid.y + grid.size / 2,
      1,
      1
    ).data
    return a > 200 && b - r > 40
  }
  const edge = grid.x + grid.stepX / 4
  const deadline = performance.now() + 2500
  while (blueAt(edge) === moved || blueAt(edge + grid.stepX / 2) !== moved) {
    if (performance.now() > deadline) {
      throw new Error(
        'Canvas mismatch ' +
          JSON.stringify({
            moved,
            left: blueAt(edge),
            right: blueAt(edge + grid.stepX / 2)
          })
      )
    }
    await frame()
  }
}

window.measure = async () => {
  let api, changed, root
  const props = {
    initialData: { elements: makeScene() },
    excalidrawAPI: (value) => {
      api = value
    },
    onChange: (scene, state) => {
      if (scene.length === count && !state.isLoading) changed?.(scene, state)
    }
  }

  // End at the first matching notification, not when the caller returns.
  // A synchronous notification is possible on either side of the comparison.
  async function time(label, action, matches) {
    let start
    const elapsed = await new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error('Timeout: ' + label)),
        4000
      )
      changed = (scene, state) => {
        if (!matches(scene, state)) return
        const end = performance.now()
        clearTimeout(timeout)
        changed = undefined
        resolve(end - start)
      }
      start = performance.now()
      action()
    })
    await settle()
    return elapsed
  }

  const mount = await time(
    'mount',
    () => {
      root = createRoot(document.getElementById('app'))
      root.render(createElement(Excalidraw, props))
    },
    () => true
  )
  await document.fonts.ready
  if (!api || !document.querySelector('canvas'))
    throw new Error('Editor did not mount')

  async function move(dx, onlyFirst) {
    const next = api.getSceneElements().map((el, i) =>
      onlyFirst && i > 0
        ? el
        : {
            ...el,
            x: el.x + dx,
            version: el.version + 1,
            versionNonce: el.version + 1
          }
    )
    const elapsed = await time(
      'move',
      () => api.updateScene({ elements: next }),
      (scene) => scene[0].x === next[0].x
    )
    const current = api.getSceneElements()
    if (
      current.length !== count ||
      current.some((el, j) => el.x !== next[j].x)
    ) {
      throw new Error('Scene update lost')
    }
    return elapsed
  }

  // Discard the first round trip of each action. Always return to the
  // initial state before starting the next operation.
  const results = { count, mount }
  async function repeat(name, action, pairs = 3) {
    const values = []
    for (let i = 0; i <= pairs; i++) {
      const forward = await action(true)
      const back = await action(false)
      if (i > 0) values.push(forward, back)
    }
    results[name] = values
  }
  await repeat('updates', (forward) => move(forward ? 8 : -8, false), 6)
  await repeat('single', (forward) => move(forward ? 8 : -8, true))
  await repeat('tool', (forward) => {
    const type = forward ? 'rectangle' : 'selection'
    return time(
      'tool',
      () => api.setActiveTool({ type }),
      (_, state) => state.activeTool.type === type
    )
  })
  await repeat('zoom', (forward) => {
    const value = forward ? 1.1 : 1
    return time(
      'zoom',
      () => api.updateScene({ appState: { zoom: { value } } }),
      (_, state) => state.zoom.value === value
    )
  })
  await repeat('mode', async (viewModeEnabled) => {
    const duration = await time(
      'mode',
      () =>
        root.render(createElement(Excalidraw, { ...props, viewModeEnabled })),
      (_, state) => state.viewModeEnabled === viewModeEnabled
    )
    if (
      Boolean(document.querySelector('.excalidraw--view-mode')) !==
      viewModeEnabled
    )
      throw new Error('Mode and DOM disagree')
    return duration
  })

  await checkCanvas(false)
  await move(grid.stepX / 2, false)
  await checkCanvas(true)
  window.disposeEditor = () => root.unmount()
  return results
}
