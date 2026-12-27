import { createSignal, onCleanup, untrack, type Accessor } from 'solid-js'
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
  getDerivedStateFromProps?(props: Props, state: Props): Props | null
  getDerivedStateFromError?(error: unknown): Props
  contextType?: LegacyContext<unknown>
}

export function createInstance(type: ClassView, props: Accessor<Props>) {
  const [tick, invalidate] = createSignal(0)
  const context = () => type.contextType && useContext(type.contextType)
  const instance = new type(untrack(props), untrack(context))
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

  const read = observe(() => {
    tick()
    const next = props()
    const before = previous
    const state = current
    const derived = type.getDerivedStateFromProps?.(next, instance.state)
    const nextState = derived
      ? { ...instance.state, ...derived }
      : instance.state
    instance.state = state
    const nextContext = context()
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
