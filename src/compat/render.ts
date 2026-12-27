import type { ComponentType, ReactNode } from 'react'
import {
  batch,
  children as resolveChildren,
  createComponent,
  createEffect,
  createMemo,
  createRoot,
  createSignal,
  ErrorBoundary,
  getOwner,
  lazy,
  mergeProps,
  onCleanup,
  Suspense as SolidSuspense,
  untrack,
  type Accessor,
  type Component as SolidComponent,
  type JSX,
  type Owner,
  type ParentComponent
} from 'solid-js'
import { insert, Portal as SolidPortal } from 'solid-js/web'
import { bindPortal, bindProps } from './attributes.js'
import { disposeTree } from './cleanup.js'
import { Component, createInstance, type ClassView } from './component.js'
import {
  Fragment,
  isValidElement,
  jsx,
  Portal,
  Profiler,
  shallowEqual,
  StrictMode,
  Suspense,
  type Description,
  type LegacyContext,
  type Props,
  type View
} from './elements.js'
import {
  createBoundary,
  hideBoundary,
  observe,
  PassiveBoundary,
  retireOwner
} from './hooks.js'

const TextNode = Symbol('text')
const empty = jsx(null)
const portalAnchors = new WeakSet<Node>()

function isList(child: unknown): child is Iterable<unknown> {
  return child != null && typeof child === 'object' && Symbol.iterator in child
}

function describe(child: unknown): Description {
  if (isValidElement(child)) return child
  // Preserve empty positions so toggling an adjacent sibling retains focus.
  if (child == null || typeof child === 'boolean') return empty
  if (
    typeof child === 'string' ||
    typeof child === 'number' ||
    typeof child === 'bigint'
  ) {
    return jsx(TextNode, { value: String(child) })
  }
  // A nested list occupies one sibling position and has its own key scope.
  // Flattening it would remount later siblings whenever the list grows.
  if (isList(child)) return jsx(Fragment, { children: child })
  throw new Error('Unsupported child in legacy JSX')
}

type Slot = {
  type: unknown
  key: string | null
  output: JSX.Element
  update?: (value: Props) => void
  dispose?: () => void
  owner?: Owner
}

const emptySlot: Slot = { type: null, key: null, output: null }

function makeSlot(item: Description, svg: boolean): Slot {
  const { type, key } = item
  if (type == null) return emptySlot
  if (type === TextNode) {
    // New text is detached. Only updates to visible nodes have to wait for
    // commit, so static labels need neither a root nor a signal.
    const output = document.createTextNode(item.props.value as string)
    return {
      type,
      key,
      output,
      update({ value }) {
        if (output.data === value) return
        createEffect(
          () => {
            output.data = value as string
          },
          undefined,
          { render: true }
        )
      }
    }
  }
  const compare = (type as { compare?: (a: Props, b: Props) => boolean })
    .compare
  const [props, update] = createSignal(item.props, {
    // A custom memo comparator cannot veto moving a ref to a new owner.
    equals: compare
      ? (a, b) => compare(a, b) && (a.ref ?? null) === (b.ref ?? null)
      : Object.is
  })
  return createRoot((dispose) => {
    try {
      const output = mount(type, props, svg)
      return { type, key, output, update, dispose, owner: getOwner()! }
    } catch (error) {
      // A detached root is not yet reachable by its parent's cleanup.
      dispose()
      throw error
    }
  })
}

function sameSlot(slot: Slot, item: Description) {
  return slot.type === item.type && slot.key === item.key
}

type Children = { slots: Slot | Slot[]; output: JSX.Element[] }
const initial: Children = { slots: emptySlot, output: [] }

/** Render the React-style children returned by an accessor under the current Solid owner. */
export function renderView(read: Accessor<unknown>, svg = false): JSX.Element {
  // Keep the slot table in the memo's value. Solid can then retain the visible
  // version while a transition calculates a replacement in the background.
  // Most views have at most one child. Allocate an index only when multiple
  // roots coexist (a list, or a pending replacement).
  let roots: Slot | Set<Slot> | undefined
  function retain(entry: Slot) {
    if (!entry.dispose) return
    if (!roots) roots = entry
    else if (roots instanceof Set) roots.add(entry)
    else roots = new Set([roots, entry])
  }
  function release(entry: Slot) {
    if (roots === entry) roots = undefined
    else if (!(roots instanceof Set && roots.delete(entry))) return
    if (entry.dispose) disposeTree(entry.dispose)
  }
  // Removing the last resource may unblock a transition. Complete that
  // update only after the entire subtree has been released.
  let disposed = false
  onCleanup(() =>
    batch(() => {
      disposed = true
      if (roots instanceof Set) roots.forEach(release)
      else if (roots) release(roots)
    })
  )

  function retire(entry: Slot) {
    if (!entry.owner) return
    // Schedule under the retiring root so a second parent render cannot
    // cancel its cleanup. Run before new refs and layout effects attach.
    retireOwner(entry.owner, () => release(entry))
  }

  const children: Accessor<Children> = createMemo<Children>((staged) => {
    // After an urgent update, Solid recalculates a staged memo in a microtask.
    // If the transition commits first, the staged value is already gone.
    // Continue from the committed slots so that their state is preserved.
    const previous = (staged as Children | undefined) ?? untrack(children)
    if (disposed) return previous
    if (!staged && roots instanceof Set) {
      // The commit also replaced any slots created by the urgent update.
      // They are no longer in the table, so nothing else would retire them.
      const kept = new Set([previous.slots].flat())
      for (const entry of roots) if (!kept.has(entry)) retire(entry)
    }
    const value = read()
    const list = isList(value)
    const current = previous.slots
    if (!list && !Array.isArray(current)) {
      const item = describe(value)
      if (sameSlot(current, item)) {
        current.update?.(item.props)
        return previous
      }
      const slot = makeSlot(item, svg)
      retain(slot)
      retire(current)
      // Give Solid a consistent array shape so that adding a sibling
      // reconciles existing nodes without detaching a focused child.
      return { slots: slot, output: slot.output == null ? [] : [slot.output] }
    }
    const slots = Array.isArray(current) ? current : [current]
    const items = list ? Array.from(value, describe) : [describe(value)]
    if (
      items.length === slots.length &&
      items.every((item, i) => sameSlot(slots[i], item))
    ) {
      for (let i = 0; i < items.length; i++) slots[i].update?.(items[i].props)
      return previous
    }
    const available = new Map<string | number, Slot>()
    slots.forEach((entry, i) => {
      available.set(
        entry.key == null || available.has(entry.key) ? i : entry.key,
        entry
      )
    })
    const created: Slot[] = []
    let next: Slot[]
    try {
      next = items.map((item, index) => {
        const id =
          item.key == null || !available.has(item.key) ? index : item.key
        const entry = available.get(id)
        if (entry && sameSlot(entry, item)) {
          available.delete(id)
          entry.update?.(item.props)
          return entry
        }
        const slot = makeSlot(item, svg)
        if (slot.dispose) created.push(slot)
        return slot
      })
    } catch (error) {
      for (const slot of created) slot.dispose?.()
      throw error
    }
    for (const slot of created) retain(slot)
    for (const entry of available.values()) retire(entry)
    return { slots: next, output: next.map((entry) => entry.output) }
  }, initial)
  return (() => children().output) as unknown as JSX.Element
}

function mount(
  type: NonNullable<unknown>,
  props: Accessor<Props>,
  svg: boolean
): JSX.Element {
  const children = () => renderView(() => props().children, svg)
  if (type === Fragment || type === StrictMode || type === Profiler)
    return children()
  if (type === Suspense) {
    const boundary = createBoundary()
    return createComponent(SolidSuspense, {
      get fallback() {
        hideBoundary(boundary)
        return renderView(() => props().fallback, svg)
      },
      get children() {
        return createComponent(PassiveBoundary.Provider, {
          value: boundary,
          get children() {
            return children()
          }
        })
      }
    })
  }
  if (type === Portal) {
    // Radix keeps closed select options in a nested, detached portal. Keep
    // the empty bridge out of the modal's background so it can't inherit
    // aria-hidden before the listbox opens.
    const content = resolveChildren(children)
    let detached: DocumentFragment | undefined
    const container = createMemo(() => {
      const visible = content
        .toArray()
        .some(
          (child) =>
            child != null &&
            typeof child !== 'boolean' &&
            !(child instanceof Node && portalAnchors.has(child))
        )
      if (visible) return props().container as Node
      return (detached ??= document.createDocumentFragment())
    })
    const marker: Text = SolidPortal({
      ref(node) {
        // Keep the event bridge out of the layout, including full-height PiP.
        node.style.display = 'contents'
        bindPortal(node, marker)
      },
      get mount() {
        return container()
      },
      get children() {
        return content()
      }
    })
    portalAnchors.add(marker)
    return marker
  }
  if (typeof type === 'string') {
    const isSvg = svg || type === 'svg'
    const node = isSvg
      ? document.createElementNS('http://www.w3.org/2000/svg', type)
      : document.createElement(type)
    bindProps(node, props, isSvg)
    if (
      !('dangerouslySetInnerHTML' in untrack(props)) &&
      !/^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/.test(
        type
      )
    ) {
      // A null marker limits updates to the nodes Solid inserted. Without it
      // an empty child list clears the entire host, including external canvases.
      const content = createMemo(() => props().children)
      insert(node, renderView(content, isSvg && type !== 'foreignObject'), null)
    }
    return node
  }
  if (typeof type === 'object' && 'solid' in type) {
    const context = (type as LegacyContext<unknown>).solid
    const value = createMemo(() => props().value, undefined, {
      equals: Object.is
    })
    return createComponent(context.Provider, {
      value,
      get children() {
        return children()
      }
    })
  }
  if (typeof type !== 'function')
    throw new Error('Invalid legacy component type')
  if ('mountSolid' in type) {
    return (type.mountSolid as NativeView)(props)
  }
  if (type.prototype instanceof Component) {
    const view = type as ClassView
    const { instance, read } = createInstance(view, props)
    if (!view.getDerivedStateFromError && !instance.componentDidCatch)
      return renderView(read, svg)
    return createComponent(ErrorBoundary, {
      get children() {
        return renderView(read, svg)
      },
      fallback(error, reset) {
        if (view.getDerivedStateFromError)
          instance.setState(view.getDerivedStateFromError(error))
        instance.componentDidCatch?.(error, { componentStack: view.name })
        queueMicrotask(reset)
        return null
      }
    })
  }
  return renderView(
    observe(() => (type as View)(props())),
    svg
  )
}

/**
 * Adapt a React component for Solid without adding a wrapper or a second root.
 * Shallowly equal props skip the render. Use fromReactWithChildren for providers.
 */
export function fromReact<P extends object>(
  component: ComponentType<P>
): SolidComponent<P> {
  return (props) => {
    const current = createMemo(() => ({ ...props }) as Props, undefined, {
      equals: (previous, next) =>
        previous !== undefined && shallowEqual(previous, next)
    })
    return renderView(() => jsx(component, current()))
  }
}

export { observe as createHook } from './hooks.js'

type NativeView = (props: Accessor<Props>) => JSX.Element

/**
 * Mount a Solid subtree inside the compatibility renderer. Read the props
 * accessor in reactive expressions to follow updates without remounting.
 */
export function toReact<P extends object>(
  mountSolid: (read: Accessor<P>) => JSX.Element
) {
  return Object.assign(
    function SolidView(): never {
      throw new Error('A Solid component must be mounted by the Solid renderer')
    },
    { mountSolid }
  ) as ComponentType<P>
}

type ReactProps<P> = P extends { children?: unknown }
  ? Omit<P, 'children'> & { children?: ReactNode }
  : P

/**
 * Adapt a Solid view for React-style JSX managed by the compatibility renderer.
 * The view follows prop changes without being mounted again.
 */
export function asReact<P extends object>(
  view: SolidComponent<P>
): ComponentType<ReactProps<P>> {
  return toReact<ReactProps<P>>((read) =>
    createComponent(
      view,
      mergeProps(read, {
        get children() {
          return renderView(() => (read() as Props).children)
        }
      }) as unknown as P
    )
  )
}

/**
 * Evaluate Solid children inside a React provider's owner so they read the
 * scoped context and follow reactive changes to the provider's props.
 */
export function fromReactWithChildren<P extends object>(
  provider: ComponentType<P>
): ParentComponent<Omit<P, 'children'>> {
  return (props) => {
    const child = toReact(
      () => createMemo(() => props.children) as unknown as JSX.Element
    )
    return renderView(() => {
      const config: Props = {}
      for (const key of Object.keys(props)) {
        if (key !== 'children') config[key] = (props as Props)[key]
      }
      return jsx(provider, { ...config, children: jsx(child) })
    })
  }
}

/**
 * Load a default React component export under Solid Suspense. Route props
 * stay reactive when the router reuses the same page.
 */
export function lazyRoute<P extends object>(
  load: () => Promise<{ default: ComponentType<P> }>
) {
  const Page = lazy(async () => {
    const { default: component } = await load()
    return {
      default: ({ read }: { read: Accessor<P> }) =>
        renderView(() => jsx(component, { ...read() } as Props))
    }
  })
  return toReact<P>((read) => createComponent(Page, { read }))
}
