import { createContext as context, type Accessor, type Context } from 'solid-js'
import { use } from './hooks.js'

export type Props = Record<string, unknown>
export type View = (props: Props) => unknown
export type Description = {
  $$typeof: symbol
  type: unknown
  props: Props
  key: string | null
  ref: unknown
}

const element = Symbol.for('react.transitional.element')
export const Fragment = Symbol.for('react.fragment')
export const StrictMode = Symbol.for('react.strict_mode')
export const Suspense = Symbol.for('react.suspense')
export const Profiler = Symbol.for('react.profiler')
export const Portal = Symbol.for('react.portal')

export function jsx(
  type: unknown,
  config?: Props | null,
  key?: unknown
): Description {
  const id = config?.key ?? key
  const defaults = (type as { defaultProps?: Props })?.defaultProps
  // Automatic JSX already supplies a props object. Copy it only when
  // extracting a key or applying defaults would mutate the caller's input.
  let props = config ?? {}
  if (defaults || 'key' in props) {
    props = { ...props }
    delete props.key
  }
  if (defaults)
    for (const name of Object.keys(defaults)) {
      if (props[name] === undefined) props[name] = defaults[name]
    }
  return {
    $$typeof: element,
    type,
    props,
    key: id == null ? null : String(id),
    ref: props.ref ?? null
  }
}
export { jsx as jsxs, jsx as jsxDEV }

export function createElement(
  type: unknown,
  config?: Props | null,
  ...children: unknown[]
) {
  const props = { ...config }
  if (children.length)
    props.children = children.length === 1 ? children[0] : children
  return jsx(type, props)
}

export function cloneElement(
  node: Description,
  props?: Props | null,
  ...children: unknown[]
) {
  return createElement(
    node.type,
    { key: node.key, ...node.props, ...props },
    ...children
  )
}

export function isValidElement(node: unknown): node is Description {
  return (node as Description)?.$$typeof === element
}

export const createRef = () => ({ current: null })

export function forwardRef(render: (props: Props, ref: unknown) => unknown) {
  return Object.assign(
    ({ ref, ...props }: Props) => render(props, ref ?? null),
    {
      $$typeof: Symbol.for('react.forward_ref'),
      render
    }
  )
}

export function shallowEqual(a: Props, b: Props) {
  return (
    a === b ||
    (Object.keys(a).length === Object.keys(b).length &&
      Object.keys(a).every(
        (key) =>
          Object.prototype.hasOwnProperty.call(b, key) &&
          Object.is(a[key], b[key])
      ))
  )
}

export function memo(type: unknown, compare = shallowEqual) {
  return Object.assign((props: Props) => jsx(type, props), {
    $$typeof: Symbol.for('react.memo'),
    type,
    compare: compare ?? shallowEqual
  })
}

export function lazy(load: () => Promise<{ default: unknown }>) {
  let promise: ReturnType<typeof load> | undefined
  return (props: Props) => jsx(use((promise ??= load())).default, props)
}

export type LegacyContext<T> = {
  solid: Context<Accessor<T>>
  Provider: LegacyContext<T>
  Consumer: View
}
export function createContext<T>(initial: T) {
  const solid = context<Accessor<T>>(() => initial)
  const provider: LegacyContext<T> = {
    solid,
    get Provider() {
      return provider
    },
    Consumer: ({ children }) =>
      (children as (value: T) => unknown)(use(provider))
  }
  return provider
}

function childList(input: unknown): unknown[] {
  if (input == null) return []
  return [input]
    .flat(Infinity)
    .map((child) => (typeof child === 'boolean' ? null : child))
}

export const Children = {
  count: (input: unknown) => childList(input).length,
  only(input: unknown) {
    if (!isValidElement(input))
      throw new Error('Expected a single child element')
    return input
  },
  toArray: (input: unknown) =>
    childList(input).filter((child) => child != null),
  forEach(
    input: unknown,
    visit: (child: unknown, index: number) => void,
    thisArg?: unknown
  ) {
    childList(input).forEach(visit, thisArg)
  },
  map(
    input: unknown,
    visit: (child: unknown, index: number) => unknown,
    thisArg?: unknown
  ) {
    return input == null
      ? input
      : childList(input)
          .flatMap(visit, thisArg)
          .filter((child) => child != null)
  }
}

export function Activity(props: Props) {
  return jsx('div', {
    style: { display: props.mode === 'hidden' ? 'none' : 'contents' },
    children: props.children
  })
}
