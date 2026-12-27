import {
  createRenderEffect,
  createSignal,
  onCleanup,
  untrack,
  type Accessor
} from 'solid-js'
import { runCleanup } from './cleanup.js'
import { attach, observe, useLayoutEffect } from './hooks.js'
import { shallowEqual, type LegacyContext, type Props } from './elements.js'
import { useContext } from './hooks.js'

type Update = Props | ((state: Props, props: Props) => Props | null)

export class Component {
  state: Props = {}
  props: Props
  context: unknown
  refs = {}
  notify?: (force: boolean, callback?: () => void) => void
  constructor(props: Props, context?: unknown) {
    this.props = props
    this.context = context
  }
  setState(next: Update, callback?: () => void) {
    const update =
      typeof next === 'function' ? next(this.state, this.props) : next
    if (update == null) return
    this.state = { ...this.state, ...update }
    this.notify?.(false, callback)
  }
  forceUpdate(callback?: () => void) {
    this.notify?.(true, callback)
  }
  render(): unknown {
    return null
  }
  componentDidMount?(): void
  componentDidUpdate?(props: Props, state: Props): void
  componentWillUnmount?(): void
  componentDidCatch?(error: unknown, info: { componentStack: string }): void
  shouldComponentUpdate?(props: Props, state: Props, context: unknown): boolean
}
Object.assign(Component.prototype, { isReactComponent: {} })

export class PureComponent extends Component {
  shouldComponentUpdate(props: Props, state: Props) {
    return !shallowEqual(props, this.props) || !shallowEqual(state, this.state)
  }
}

export type ClassView = typeof Component & {
  defaultProps?: Props
  getDerivedStateFromProps?(props: Props, state: Props): Props | null
  getDerivedStateFromError?(error: unknown): Props
  contextType?: LegacyContext<unknown>
}

// cloneElement preserves explicit undefined in the element. Class constructors
// and lifecycle methods still receive the default, without mutating that element.
function resolveProps(type: ClassView, input: Props) {
  const defaults = type.defaultProps
  if (!defaults) return input
  let result = input
  for (const name of Object.keys(defaults)) {
    if (input[name] !== undefined) continue
    if (result === input) result = { ...input }
    result[name] = defaults[name]
  }
  return result
}

export function createInstance(type: ClassView, props: Accessor<Props>) {
  const [tick, invalidate] = createSignal(0)
  const context = () => type.contextType && useContext(type.contextType)
  const instance = new type(
    resolveProps(type, untrack(props)),
    untrack(context)
  )
  const callbacks: (() => void)[] = []
  let force = false
  let mounted = false
  let previous: Props | undefined
  let current = instance.state
  let output: unknown
  instance.notify = (forced, callback) => {
    if (callback) callbacks.push(callback)
    force ||= forced
    invalidate((n) => n + 1)
  }
  onCleanup(() => {
    instance.notify = undefined
    if (mounted) runCleanup(() => instance.componentWillUnmount?.())
  })

  // A provider can notify a deeply nested class before the new props reach it.
  // Read context alongside props, then refresh any context-only changes once
  // the parent memos have propagated their updates.
  if (type.contextType) {
    createRenderEffect(() => {
      if (!Object.is(instance.context, context())) invalidate((n) => n + 1)
    })
  }

  const read = observe(() => {
    tick()
    const next = resolveProps(type, props())
    const before = previous
    const state = current
    const derived = type.getDerivedStateFromProps?.(next, instance.state)
    const nextState = derived
      ? { ...instance.state, ...derived }
      : instance.state
    instance.state = state
    const nextContext = untrack(context)
    const changed =
      force ||
      !previous ||
      (instance.shouldComponentUpdate?.(next, nextState, nextContext) ??
        true) ||
      !Object.is(instance.context, nextContext)
    instance.context = nextContext
    instance.props = previous = next
    instance.state = current = nextState
    force = false
    if (changed) output = instance.render()
    useLayoutEffect(() => attach(next.ref, instance), [next.ref])
    useLayoutEffect(() => {
      // The commit of the first render may have been cancelled by the next.
      if (!mounted) {
        mounted = true
        instance.componentDidMount?.()
      } else if (before && changed) {
        instance.componentDidUpdate?.(before, state)
      }
      for (const done of callbacks.splice(0)) done.call(instance)
    })
    return output
  })

  return { read, instance }
}
