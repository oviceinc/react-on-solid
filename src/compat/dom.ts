import { batch, createSignal } from 'solid-js'
import { render } from 'solid-js/web'
import { withCleanupErrors } from './cleanup.js'
import { jsx, Portal } from './elements.js'
import { renderView } from './render.js'
import { flushPending } from './hooks.js'
import { version } from './react.js'

export { version }
export function flushSync<T>(run?: () => T) {
  // Solid drops the updates of a batch that throws. Surface effect and
  // cleanup failures only after the whole batch has committed.
  return withCleanupErrors((errors) =>
    batch(() => {
      const value = run?.()
      flushPending(errors)
      return value
    })
  )
}
export function unstable_batchedUpdates<A extends unknown[], R>(
  callback: (...args: A) => R,
  ...args: A
) {
  return withCleanupErrors(() => batch(() => callback(...args)))
}
export const createPortal = (
  children: unknown,
  container: Element | DocumentFragment,
  key?: string
) => jsx(Portal, { children, container }, key)

function mountRoot(container: Element) {
  const [value, set] = createSignal<unknown>(null)
  container.replaceChildren()
  return { set, dispose: render(() => renderView(value), container) }
}

// Editor extensions may retain the public handle after disposing the editor.
// Release both the signal with the last element and Solid's container closure.
export function createRoot(container: Element) {
  let mounted: ReturnType<typeof mountRoot> | undefined = mountRoot(container)
  return {
    render(child: unknown) {
      const current = mounted
      if (!current) throw new Error('Cannot update an unmounted root.')
      withCleanupErrors(() => current.set(() => child))
    },
    unmount() {
      const current = mounted
      mounted = undefined
      if (current) withCleanupErrors(current.dispose)
    }
  }
}

export default {
  createPortal,
  createRoot,
  flushSync,
  unstable_batchedUpdates,
  version
}
