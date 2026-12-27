import { batch, createSignal } from 'solid-js'
import { render } from 'solid-js/web'
import { jsx, Portal } from './elements.js'
import { renderView } from './render.js'
import { flushPending } from './hooks.js'
import { version } from './react.js'

export { version }
export function flushSync<T>(run?: () => T) {
  const errors: unknown[] = []
  const result = batch(() => {
    const value = run?.()
    flushPending(errors)
    return value
  })
  // Solid drops the updates of a batch that throws.
  if (errors.length) throw errors[0]
  return result
}
export function unstable_batchedUpdates<A extends unknown[], R>(
  callback: (...args: A) => R,
  ...args: A
) {
  return batch(() => callback(...args))
}
export const createPortal = (
  children: unknown,
  container: Element | DocumentFragment,
  key?: string
) => jsx(Portal, { children, container }, key)

// Used by editor extensions which imperatively mount outside the main tree.
export function createRoot(container: Element) {
  const [value, set] = createSignal<unknown>(null)
  container.replaceChildren()
  const unmount = render(() => renderView(value), container)
  return { render: (child: unknown) => set(() => child), unmount }
}

export default {
  createPortal,
  createRoot,
  flushSync,
  unstable_batchedUpdates,
  version
}
