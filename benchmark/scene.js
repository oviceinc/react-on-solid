// Identical entry for both builds. Only Vite's resolution of React changes.
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { Excalidraw, convertToExcalidrawElements } from '@oviceinc/excalidraw'
import '@oviceinc/excalidraw/index.css'

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))

window.measure = async () => {
  const elements = convertToExcalidrawElements(
    Array.from({ length: 120 }, (_, i) => ({
      id: 'box-' + i,
      type: 'rectangle',
      seed: i + 1,
      x: 140 + (i % 15) * 60,
      y: 130 + Math.floor(i / 15) * 65,
      width: 40,
      height: 40,
      backgroundColor: '#a5d8ff',
      fillStyle: 'solid'
    })),
    { regenerateIds: false }
  )
  let api
  let changed
  const props = {
    initialData: { elements },
    excalidrawAPI: (value) => {
      api = value
    },
    onChange: (scene, state) => {
      if (scene.length === 120 && !state.isLoading) changed?.(scene)
    }
  }
  const ready = new Promise((resolve) => {
    changed = () => resolve(performance.now())
  })
  const start = performance.now()
  const root = createRoot(document.getElementById('app'))
  root.render(createElement(Excalidraw, props))
  const mount = (await ready) - start
  await document.fonts.ready
  await frame()
  await frame()
  if (!api || !document.querySelector('canvas'))
    throw new Error('Editor did not mount')

  const updates = []
  // Read pixels only after the timings. Canvas readback can alter acceleration.
  function checkCanvas(moved) {
    const canvas = document.querySelector('canvas.excalidraw__canvas.static')
    const context = canvas.getContext('2d')
    const blue = (x) => {
      const [red, , blue, alpha] = context.getImageData(x, 150, 1, 1).data
      return alpha > 200 && blue - red > 40
    }
    if (blue(152) !== !moved || blue(188) !== moved) {
      throw new Error('Expected the first rectangle to move on the canvas')
    }
  }

  for (let i = 0; i < 15; i++) {
    const verification = i === 14
    if (verification) checkCanvas(false)
    const dx = verification ? 24 : i % 2 ? -8 : 8
    const next = api.getSceneElements().map((el) => ({
      ...el,
      x: el.x + dx,
      version: el.version + 1,
      versionNonce: i + 1
    }))
    const applied = new Promise((resolve) => {
      changed = (scene) => {
        if (scene[0].x === next[0].x) resolve(performance.now())
      }
    })
    const before = performance.now()
    api.updateScene({ elements: next })
    const elapsed = (await applied) - before
    if (i >= 2 && !verification) updates.push(elapsed)
    await frame()
    await frame()
    const current = api.getSceneElements()
    if (current.length !== 120 || current.some((el, j) => el.x !== next[j].x)) {
      throw new Error('Scene update lost')
    }
  }
  checkCanvas(true)
  root.unmount()
  return { mount, updates }
}
