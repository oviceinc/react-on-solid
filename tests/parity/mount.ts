import type { ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { afterEach } from 'vitest'

const mounted = new Set<() => void>()

afterEach(() => {
  for (const unmount of mounted) unmount()
})

// Use only public React APIs so the exact same fixture exercises both renderers.
export function mount(node: ReactNode) {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const rerender = (next: ReactNode) => flushSync(() => root.render(next))
  function unmount() {
    if (!mounted.delete(unmount)) return
    try {
      root.unmount()
    } finally {
      container.remove()
    }
  }
  mounted.add(unmount)
  rerender(node)
  return { container, rerender, unmount }
}
