/** Testing Library helpers for Vitest projects using the compatibility renderer. */
import {
  type BoundFunctions,
  configure,
  getQueriesForElement,
  type queries
} from '@testing-library/dom'
import { act as actNow } from './testing.js'
import { renderView } from './index.js'
import { createElement } from './compat/elements.js'
import type { ComponentType, ReactNode } from 'react'
import { createSignal } from 'solid-js'
import { render as mount } from 'solid-js/web'
import { afterEach } from 'vitest'
import { setImmediate } from 'node:timers/promises'

export * from '@testing-library/dom'

/** Like the real one: also waits for an async callback. */
export function act(run: () => void | Promise<unknown>): Promise<void> {
  const result = actNow(run)
  if (!result || typeof result.then !== 'function') return Promise.resolve()
  return result.then(async () => {
    // Handlers started by an event can enqueue more work after the callback
    // resolves. Drain their microtasks before flushing the remaining effects.
    await setImmediate()
    actNow(() => {})
  })
}

// Specs see the final result right after an event, and after `waitFor` or
// `findBy`, which can return before the effects have run.
configure({
  eventWrapper: actNow,
  asyncWrapper: async (run) => {
    const result = await run()
    actNow(() => {})
    return result
  },
  unstable_advanceTimersWrapper: actNow
})

export type RenderOptions = {
  container?: HTMLElement
  wrapper?: ComponentType<{ children: ReactNode }>
}

const mounted = new Map<VoidFunction, HTMLElement | undefined>()

type MountedView<T> = BoundFunctions<typeof queries> & {
  container: HTMLElement
  baseElement: HTMLElement
  asFragment: () => DocumentFragment
  unmount: VoidFunction
  rerender: (next: T) => void
}

export type RenderResult = MountedView<ReactNode>

export function render(
  ui: ReactNode,
  options: RenderOptions = {}
): RenderResult {
  return mountView(ui, options)
}

function mountView<T>(ui: T, options: RenderOptions): MountedView<T> {
  const baseElement = document.body
  const container =
    options.container ?? baseElement.appendChild(document.createElement('div'))
  const [view, setView] = createSignal(ui, { equals: false })
  const { wrapper } = options
  const read = () =>
    wrapper ? createElement(wrapper, null, view()) : (view() as unknown)
  const dispose = actNow(() => mount(() => renderView(read), container))
  let disposed = false
  const unmount = () => {
    if (disposed) return
    disposed = true
    actNow(dispose)
  }
  mounted.set(unmount, options.container ? undefined : container)
  return {
    container,
    baseElement,
    asFragment: () =>
      document.createRange().createContextualFragment(container.innerHTML),
    unmount,
    rerender: (next: T) => {
      actNow(() => setView(() => next))
    },
    ...getQueriesForElement(baseElement)
  }
}

export function renderHook<Result, Props>(
  useValue: (props: Props) => Result,
  options: RenderOptions & { initialProps?: Props } = {}
) {
  const result = {} as { current: Result }
  function Probe({ value }: { value: Props }) {
    result.current = useValue(value)
    return null
  }
  const view = (value: Props) => createElement(Probe, { value })
  const { rerender, unmount } = mountView(
    view(options.initialProps as Props),
    options
  )
  return {
    result,
    unmount,
    rerender: (props?: Props) => rerender(view(props as Props))
  }
}

export function cleanup() {
  for (const [unmount, container] of mounted) {
    unmount()
    container?.remove()
  }
  mounted.clear()
}

afterEach(cleanup)
