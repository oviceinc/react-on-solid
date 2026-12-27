/**
 * The module that native views are compiled against (see `vite.mjs`). It is
 * Solid's DOM runtime, except that each component always has its own owner.
 */
import {
  createComponent as createSolidComponent,
  createMemo,
  DEV,
  untrack,
  type Component,
  type JSX
} from 'solid-js'

export * from 'solid-js/web'

/**
 * The hooks of a view commit together, after those of its descendants. The
 * scheduler finds both by their Solid owners, but only the development build
 * creates an owner for each component. In production, views next to each other
 * would commit as one. The memo reads no signals, so it runs only once.
 */
export function createComponent<P extends Record<string, unknown>>(
  view: Component<P>,
  props: P
): JSX.Element {
  if (DEV) return createSolidComponent(view, props)
  return untrack(createMemo(() => createSolidComponent(view, props)))
}
