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
  const id = config?.key === undefined ? key : config.key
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
    key: id === undefined ? null : String(id),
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
  // Defaults have already been applied to the source. An explicit undefined
  // overrides an ordinary prop, but leaves a key or ref unchanged.
  const { key, ref, ...overrides } = props ?? {}
  const next = { ...node.props, ...overrides }
  if (ref !== undefined) next.ref = ref
  if (children.length)
    next.children = children.length === 1 ? children[0] : children
  return {
    ...node,
    props: next,
    key: key === undefined ? node.key : String(key),
    ref: next.ref ?? null
  }
}

export function isDescription(node: unknown): node is Description {
  return (node as Description)?.$$typeof === element
}

// The renderer represents a portal as a description, but Children must not
// clone it or compose a new key when converting or mapping a list.
export function isValidElement(node: unknown): node is Description {
  return isDescription(node) && node.type !== Portal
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

// Flatten collections, not element subtrees. The key path scopes each list
// independently, while callback indices count even empty positions.
function visitChildren(
  input: unknown,
  visit: (child: unknown, index: number, path: string) => void
) {
  let index = 0
  function walk(
    value: unknown,
    parent: string,
    position: number,
    resolved = false
  ) {
    if (typeof value === 'function' || typeof value === 'symbol') return
    const element = isDescription(value)
    if (!element && value != null && typeof value === 'object') {
      if (!(Symbol.iterator in value)) {
        if ('then' in value && typeof value.then === 'function')
          return walk(
            use(value as PromiseLike<unknown>),
            parent,
            position,
            true
          )
        throw new Error('Invalid object as a child')
      }
      const prefix = parent ? parent + position.toString(36) + ':' : '.'
      let i = 0
      for (const child of value as Iterable<unknown>) walk(child, prefix, i++)
      return
    }
    // A promise inside a list already occupies its position before resolving.
    const key =
      element && value.key != null && !(parent && resolved)
        ? '$' + value.key.replaceAll('=', '=0').replaceAll(':', '=2')
        : position.toString(36)
    const child = value == null || typeof value === 'boolean' ? null : value
    visit(child, index++, (parent || '.') + key)
  }
  if (input != null) walk(input, '', 0)
  return index
}

// A returned array or a replacement key introduces another scope. Escape
// slashes in user keys so they cannot collide with the scope separator.
const prefixKey = (key: string) => key.replace(/\/+/g, (s) => s + '/') + '/'

function mapChildren(
  input: unknown,
  visit: (child: unknown, index: number) => unknown,
  thisArg?: unknown
) {
  if (input == null) return input
  const mapped: unknown[] = []
  visitChildren(input, (child, index, path) => {
    const result = visit.call(thisArg, child, index)
    if (Array.isArray(result)) {
      const prefix = prefixKey(path)
      visitChildren(result, (item, _, inner) => {
        if (item != null)
          mapped.push(
            isValidElement(item) ? { ...item, key: prefix + inner } : item
          )
      })
    } else if (isValidElement(result)) {
      const prefix =
        result.key != null &&
        (!isDescription(child) || child.key !== result.key)
          ? prefixKey(result.key)
          : ''
      mapped.push({ ...result, key: prefix + path })
    } else if (result != null) mapped.push(result)
  })
  return mapped
}

export const Children = {
  count: (input: unknown) => visitChildren(input, () => {}),
  only(input: unknown) {
    if (!isValidElement(input))
      throw new Error('Expected a single child element')
    return input
  },
  toArray: (input: unknown) => mapChildren(input, (child) => child) ?? [],
  forEach(
    input: unknown,
    visit: (child: unknown, index: number) => void,
    thisArg?: unknown
  ) {
    visitChildren(input, (value, index) => visit.call(thisArg, value, index))
  },
  map: mapChildren
}

export function Activity(props: Props) {
  return jsx('div', {
    style: { display: props.mode === 'hidden' ? 'none' : 'contents' },
    children: props.children
  })
}
