import {
  batch,
  createContext,
  createEffect,
  createMemo,
  createResource,
  createSignal,
  createUniqueId,
  getOwner,
  onCleanup,
  requestCallback,
  runWithOwner,
  startTransition as startSolidTransition,
  untrack,
  useContext as readContext,
  useTransition as transition,
  type Accessor,
  type Owner,
  type Signal
} from 'solid-js'
import { runCleanup, withCleanupErrors } from './cleanup.js'
import type { LegacyContext } from './elements.js'

type Cleanup = () => void
type Effect = () => void | Cleanup
type Deps = readonly unknown[] | undefined
type EffectSlot = {
  deps?: Deps
  dispose?: Cleanup
  revision: number
  queued?: object
  passive: boolean
  layout?: { boundary: Boundary; reconnect: Cleanup; hidden: boolean }
}
type Frame = {
  slots: unknown[]
  index: number
  effects: Cleanup[]
  cleanups: Set<EffectSlot>
  updates?: Signal<void>
  disposed: boolean
}
let active: Frame | undefined

function frame() {
  if (!active) throw new Error('Hooks require a component owner')
  return active
}

export function slot<T>(init: () => T): T {
  const { slots } = frame()
  const index = frame().index++
  if (index === slots.length) slots.push(untrack(init))
  return slots[index] as T
}

const same = (a: Deps, b: Deps) =>
  a != null &&
  b != null &&
  a.length === b.length &&
  a.every((value, i) => Object.is(value, b[i]))

// Solid queues effects in creation order. A layout effect that reads its
// children (e.g. a panel group) needs the child registrations first.
// An entry that outlives its pass belongs to a cancelled commit: the component
// rendered again before the commit ran, and Solid disposed the queued effect.
// The descendants do not render again, so the next commit takes them over.
const commits = new WeakMap<Owner, Cleanup[]>()

function scheduleCommit(scope: Owner, run: Cleanup) {
  const children = commits.get(scope) ?? []
  const effectOwner = getOwner()
  commits.set(scope, children)
  const commit = () => {
    commits.delete(scope)
    for (const child of children.splice(0)) child()
    runWithOwner(effectOwner, run)
  }
  for (let parent = scope.owner; parent; parent = parent.owner) {
    const queue = commits.get(parent)
    if (queue) {
      queue.push(commit)
      return
    }
  }
  // A nested effect starts after this pass has collected the descendants.
  // Keep each callback under its own Solid context and error boundary.
  createEffect(commit)
}

// A removed child can still be queued for a context update in this pass.
// Signal reads in the visible tree must keep working during a transition.
const retiring = new Map<Owner, Accessor<boolean>>()
export function retireOwner(owner: Owner, release: Cleanup) {
  const [removed, markRemoved] = createSignal(false)
  markRemoved(true)
  retiring.set(owner, removed)
  runWithOwner(owner, () => {
    onCleanup(() => retiring.delete(owner))
    // Give the nearest surviving error boundary the first chance to handle
    // a failed cleanup. Only defer uncaught errors to the enclosing batch.
    createEffect(
      () =>
        runCleanup(() => runWithOwner(owner, () => withCleanupErrors(release))),
      undefined,
      { render: true }
    )
  })
}

function isRemoved(owner: Owner | null) {
  if (!retiring.size) return false
  for (let parent = owner; parent; parent = parent.owner) {
    const removed = retiring.get(parent)
    if (removed && untrack(removed)) return true
  }
  return false
}

/**
 * Run React hooks inside a Solid owner. Read the returned accessor in a
 * reactive expression to follow changes. It may be undefined while suspended.
 */
export function observe<T>(read: () => T): Accessor<T | undefined> {
  const scope = getOwner()
  const owner: Frame = {
    slots: [],
    index: 0,
    effects: [],
    cleanups: new Set(),
    disposed: false
  }
  onCleanup(() => {
    owner.disposed = true
    // Solid reuses the owner when a memo runs again. A cancelled commit left
    // behind would collect effects of the next view, which may have no hooks.
    if (scope) commits.delete(scope)
    // Layout cleanups detach portal hosts. Passive cleanups may retain them
    // for the next view, even if the host attached on a later render.
    for (const item of owner.cleanups) {
      if (item.layout) {
        for (
          let parent: Boundary | undefined = item.layout.boundary;
          parent;
          parent = parent.parent
        )
          parent.layouts.delete(item)
      }
      if (!item.passive && item.dispose) runCleanup(item.dispose)
    }
    for (const { passive, dispose } of owner.cleanups) {
      if (passive && dispose) runCleanup(dispose)
    }
    owner.cleanups.clear()
  })
  let committed = false
  let output: Accessor<T | undefined> = () => undefined
  // The staged value is lost when a transition commits before Solid's queued
  // recalculation. Keep the committed output instead of clearing the view.
  const keep = (staged: T | undefined) =>
    staged === undefined ? untrack(output) : staged
  output = createMemo<T | undefined>((previous) => {
    if (owner.disposed || isRemoved(scope)) return keep(previous)
    const parent = active
    owner.index = 0
    const effects: Cleanup[] = []
    owner.effects = effects
    active = owner
    try {
      const result = read()
      // The parent memo owns only this render's work. Skip the Solid effect
      // entirely when there is no new setup or first commit to observe.
      if (effects.length || (!committed && owner.slots.length)) {
        createEffect(() => {
          committed = true
          if (!effects.length) return
          const flush = () => {
            if (owner.disposed) return
            duringCommit(() => effects.forEach((run) => run()))
            effects.length = 0
          }
          if (scope) scheduleCommit(scope, flush)
          else untrack(flush)
        })
      }
      return result
    } catch (reason) {
      if (!isPromise(reason)) throw reason
      // A retry must read fresh external snapshots when the first render
      // suspended before its subscriptions could be attached.
      if (!committed) owner.slots = []
      const [ready] = createResource(async () => {
        await Promise.resolve(reason).catch(() => undefined)
        return true
      })
      ready()
      return keep(previous)
    } finally {
      active = parent
    }
  })
  return output
}

// A composed ref may detach and reattach in a single commit. Publish only the
// final value, otherwise a null -> node update can invalidate the ref itself.
const pending = new Set<Cleanup>()
// Each item write remembers the boundary that can hold back its registration.
const pendingItems = new Map<Cleanup, Boundary | undefined>()
const hiddenItems = new Set<Cleanup>()
let inTransitionAction = false
let attachingCollectionItem = false
let awaitingEffects: Cleanup[] | undefined

// Refs and layout effects run before their commit has queued all of its
// passive effects.
let committing = false
function duringCommit<T>(run: () => T): T {
  const previous = committing
  committing = true
  try {
    return run()
  } finally {
    committing = previous
  }
}

function hasPending() {
  return pending.size > 0 || pendingItems.size > 0
}

// Items wait until the batch holding their registration has run.
function flushQueued(publishItems = !awaitingEffects) {
  const writes = Array.from(pending)
  pending.clear()
  if (publishItems) {
    awaitingEffects = undefined
    for (const [write, boundary] of pendingItems) {
      if (!hideItem(write, boundary)) writes.push(write)
    }
    pendingItems.clear()
  }
  batch(() => writes.forEach((write) => write()))
}

// A hidden boundary also holds the effect that registers the item. Publish the
// item after that effect, unless a newer write to the cell replaces it.
function hideItem(write: Cleanup, boundary: Boundary | undefined) {
  const waiting = findWaiting(boundary)
  if (!waiting) return false
  hiddenItems.add(write)
  waiting.push(() => {
    if (!hiddenItems.delete(write)) return
    if (!hideItem(write, boundary)) write()
  })
  return true
}

// One failing effect does not keep the others from running.
function runEffects(effects: Cleanup[], errors: unknown[]) {
  for (let left = effects.length; left > 0; left--) {
    try {
      effects.shift()?.()
    } catch (error) {
      errors.push(error)
    }
  }
}

export function flushPending(errors: unknown[]) {
  // React runs passive effects before it renders again. Do the same for
  // collection items, whose registration the next render reads. An item of an
  // unfinished commit has no registration to run yet: leave it to its batch.
  const publishItems = pendingItems.size > 0 && !committing
  if (publishItems && awaitingEffects) runEffects(awaitingEffects, errors)
  flushQueued(publishItems)
}

function enqueue(write: Cleanup) {
  const queue = attachingCollectionItem ? pendingItems : pending
  if (!queue.size) queueMicrotask(() => flushQueued())
  // Keep only the last write to each cell, even across a ref and an event.
  hiddenItems.delete(write)
  if (attachingCollectionItem) {
    pending.delete(write)
    pendingItems.set(write, readContext(PassiveBoundary))
  } else {
    pendingItems.delete(write)
    pending.add(write)
  }
  settleNativeInput()
}

// All external stores in a component can share their invalidation signal.
function useUpdate() {
  const owner = frame()
  const [track, invalidate] = (owner.updates ??= createSignal<void>(undefined, {
    equals: false
  }))
  track()
  return invalidate
}

function stateCell<T, A>(initial: T, reducer: (prev: T, action: A) => T) {
  const owner = frame()
  // Solid keeps separate visible and suspended values. Publishing a render-time
  // reset from a microtask would apply it to the visible tree, which can reset
  // it back indefinitely. Tag edits with the reset they were made against so
  // typing in the visible form cannot overwrite a pending replacement.
  type Reset = { value: T }
  type Edit = { value: T; reset?: Reset }
  const [edited, edit] = createSignal<Edit>(
    { value: initial },
    {
      equals: (a, b) => a.reset === b.reset && Object.is(a.value, b.value)
    }
  )
  let resets: Signal<Reset | undefined> | undefined
  const current = () => {
    const last = edited()
    const reset = resets?.[0]()
    return reset && reset !== last.reset ? reset : last
  }
  // A queued edit stays pending even while its collection item is hidden.
  // Only the commit callback consumes it, regardless of which queue runs it.
  let next: Edit | undefined
  const commit = () => {
    const change = next
    next = undefined
    if (!owner.disposed && change) edit(change)
  }
  const cell = {
    read: () => current().value,
    reducer,
    dispatch(action: A) {
      if (owner.disposed) return
      const reset = resets && untrack(resets[0])
      const prev =
        !inTransitionAction && next && next.reset === reset
          ? next
          : untrack(current)
      const value = untrack(() => cell.reducer(prev.value, action))
      // A matching edit still needs a new reset so later edits to the old
      // view stay there. Repeating the same reset is a no-op.
      if (Object.is(value, prev.value) && (active !== owner || prev === reset))
        return
      if (active === owner) {
        if (!resets) {
          // Subscribe on first use. Subsequent renders subscribe in read().
          resets = createSignal<Reset>()
          resets[0]()
        }
        resets[1]({ value })
        return
      }
      if (inTransitionAction) {
        edit({ value, reset })
        return
      }
      next = { value, reset }
      enqueue(commit)
    }
  }
  return cell
}

type StateAction<T> = T | ((prev: T) => T)
function applyAction<T>(value: T, update: StateAction<T>) {
  return typeof update === 'function'
    ? (update as (prev: T) => T)(value)
    : update
}

export function useState<T>(initial: T | (() => T)) {
  const cell = slot(() =>
    stateCell<T, StateAction<T>>(
      typeof initial === 'function' ? (initial as () => T)() : initial,
      applyAction
    )
  )
  return [cell.read(), cell.dispatch] as const
}

export function useReducer<T, A, I>(
  reducer: (prev: T, action: A) => T,
  initial: I,
  init?: (initial: I) => T
) {
  const cell = slot(() =>
    stateCell(init ? init(initial) : (initial as unknown as T), reducer)
  )
  cell.reducer = reducer
  return [cell.read(), cell.dispatch] as const
}

export const useRef = <T>(current: T) => slot(() => ({ current }))
export const useId = () => slot(createUniqueId)

export function useMemo<T>(make: () => T, deps?: Deps): T {
  const cache = slot<{ deps?: Deps; value?: T }>(() => ({}))
  if (!same(cache.deps, deps)) {
    cache.value = make()
    cache.deps = deps
  }
  return cache.value as T
}

export const useCallback = <T>(fn: T, deps?: Deps) => useMemo(() => fn, deps)

export function useEffectEvent<A extends unknown[], R>(
  callback: (...args: A) => R
) {
  const ref = slot(() => ({ fn: callback }))
  ref.fn = callback
  return useCallback((...args: A) => ref.fn(...args), [])
}

// Solid defers effects under the nearest Suspense boundary. A resolved child
// can still be detached by an outer fallback while a passive effect is queued.
export type Boundary = {
  parent?: Boundary
  waiting?: Cleanup[]
  layouts: Set<EffectSlot>
  reveal: Cleanup
}
export const PassiveBoundary = createContext<Boundary>()

function findWaiting(boundary: Boundary | undefined) {
  for (let current = boundary; current; current = current.parent)
    if (current.waiting) return current.waiting
}

// A fallback hides the existing subtree without unmounting its owners.
// Resume layout work only after Solid has reinserted the visible nodes.
export function createBoundary(): Boundary {
  const [revision, reveal] = createSignal(0)
  const boundary: Boundary = {
    parent: readContext(PassiveBoundary),
    layouts: new Set(),
    reveal: () => reveal((n) => n + 1)
  }
  createEffect(() => {
    if (!revision()) return
    for (const item of boundary.layouts) {
      const layout = item.layout
      if (!layout?.hidden || findWaiting(layout.boundary)) continue
      layout.hidden = false
      layout.reconnect()
    }
  })
  return boundary
}

export function hideBoundary(boundary: Boundary) {
  const waiting: Cleanup[] = []
  boundary.waiting = waiting
  for (const item of boundary.layouts) {
    if (!item.layout || item.layout.hidden) continue
    item.layout.hidden = true
    const dispose = item.dispose
    item.dispose = undefined
    untrack(() => dispose?.())
  }
  onCleanup(() => {
    boundary.waiting = undefined
    boundary.reveal()
    // Wait for Solid to put the content back before checking the full chain.
    for (const deliver of waiting) queueMicrotask(deliver)
  })
}

// Cross a task boundary before running passive effects. A state write in an
// effect can otherwise keep refilling the microtask queue and block the event
// that completes an async preview. Use one Solid task per batch, preserving
// registration order and keeping each effect's errors independent.
let passiveEffects: Cleanup[] = []
function flushPassiveEffects() {
  const effects = passiveEffects
  passiveEffects = []
  // Take each effect from the list, as a synchronous flush may run it first.
  for (let i = effects.length; i > 0; i--)
    queueMicrotask(() => effects.shift()?.())
  if (awaitingEffects === effects)
    queueMicrotask(() => flushQueued(awaitingEffects === effects))
}

function enqueuePassiveEffect(run: Cleanup) {
  const scope = getOwner()
  const boundary = readContext(PassiveBoundary)
  const deliver = () => {
    const waiting = findWaiting(boundary)
    if (waiting) waiting.push(deliver)
    else runWithOwner(scope, run)
  }
  // A callback ref can queue a state update that reads a collection built
  // by this commit's passive effects (e.g. Radix slider thumbs). Wait for
  // the batch to finish before publishing those writes.
  if (pendingItems.size) awaitingEffects = passiveEffects
  passiveEffects.push(deliver)
  settleNativeInput()
  if (passiveEffects.length !== 1) return
  const batch = passiveEffects
  requestCallback(() => {
    if (passiveEffects === batch) flushPassiveEffects()
  })
}

// Bounds effects that keep updating, which would otherwise hang a test.
const MAX_FLUSHES = 100

/** Publishes all queued state and effects at once, for tests. */
export function flushAll() {
  const errors: unknown[] = []
  for (let count = 0; hasPending() || passiveEffects.length; count++) {
    if (count === MAX_FLUSHES)
      throw new Error('Effects keep updating the state')
    if (hasPending()) {
      flushPending(errors)
      continue
    }
    const effects = passiveEffects
    passiveEffects = []
    runEffects(effects, errors)
  }
  if (errors.length) throw errors[0]
}

const discreteInputs = new Set(['click', 'pointerdown', 'keydown'])
export const isDiscreteInput = (event: Event) => discreteInputs.has(event.type)

// Native Solid handlers do not pass through the adapter's event dispatch, so
// work they cause is recognized by the event being handled, as React does.
// The event stays set in the microtasks that follow a listener. Settle once per
// listener target, or effects that keep updating would hold up the next task.
const settledTargets = new WeakMap<Event, EventTarget | null>()
function settleNativeInput() {
  // A listener would miss events whose propagation is stopped.
  const event = typeof window === 'undefined' ? undefined : window.event
  if (!event || !isDiscreteInput(event)) return
  if (settledTargets.get(event) === event.currentTarget) return
  settledTargets.set(event, event.currentTarget)
  settleInput()
}

// A discrete input can open a portaled layer. Install its effects and the
// handlers updated by layer registration before the next input task. Leave
// further feedback to the regular scheduler so previews can finish loading.
let inputQueued = false
export function settleInput() {
  if (inputQueued || (!hasPending() && !passiveEffects.length)) return
  inputQueued = true
  const commit = () => {
    if (hasPending()) flushQueued()
    if (passiveEffects.length) flushPassiveEffects()
  }
  queueMicrotask(() => {
    commit()
    queueMicrotask(() => {
      inputQueued = false
      commit()
    })
  })
}

function schedule(
  effect: Effect,
  deps: Deps,
  phase: 'layout' | 'passive' | 'subscription'
) {
  const passive = phase === 'passive'
  const owner = frame()
  const item = slot<EffectSlot>(() => ({ revision: 0, passive }))
  // An effect of an earlier render can still wait for its commit. Queue this
  // one even if the deps are back to the committed ones: a cancelled commit
  // needs a successor for its descendants, and one that still runs must not
  // have the last word. The deps are compared again on commit. Both commits
  // can be pending at once, so the older one must not clear the newer mark.
  if (!item.queued && same(item.deps, deps)) return
  const token = (item.queued = {})
  owner.effects.push(() => {
    if (item.queued === token) item.queued = undefined
    if (same(item.deps, deps)) return
    item.deps = deps
    const revision = ++item.revision
    const run = () => {
      if (owner.disposed || revision !== item.revision) return
      if (item.dispose) {
        owner.cleanups.delete(item)
        const dispose = item.dispose
        item.dispose = undefined
        dispose()
      }
      const dispose = effect()
      // Use the slot as the identity: several effects may share a cleanup.
      item.dispose = typeof dispose === 'function' ? dispose : undefined
      if (item.dispose || item.layout) owner.cleanups.add(item)
    }
    if (passive) return enqueuePassiveEffect(run)
    const boundary = phase === 'layout' && readContext(PassiveBoundary)
    if (boundary) {
      const scope = getOwner()
      if (!item.layout) {
        for (
          let parent: Boundary | undefined = boundary;
          parent;
          parent = parent.parent
        )
          parent.layouts.add(item)
      }
      item.layout = {
        boundary,
        hidden: !!findWaiting(boundary),
        reconnect: () => runWithOwner(scope, () => duringCommit(run))
      }
      owner.cleanups.add(item)
      if (item.layout.hidden) return
    }
    run()
  })
}

export const useLayoutEffect = (effect: Effect, deps?: Deps) =>
  schedule(effect, deps, 'layout')
// Base UI detects this alias and initializes stable callbacks before refs attach.
export const useInsertionEffect = useLayoutEffect
export const useEffect = (effect: Effect, deps?: Deps) =>
  schedule(effect, deps, 'passive')
export function attach(ref: unknown, value: unknown): Cleanup {
  if (typeof ref === 'function') {
    const previous = attachingCollectionItem
    // Radix marks items registered by its collection effect. Ordinary refs
    // (including the target for a Select label portal) must publish promptly.
    attachingCollectionItem =
      value instanceof Element &&
      value.hasAttribute('data-radix-collection-item')
    try {
      const cleanup = duringCommit(() => ref(value))
      return typeof cleanup === 'function' ? cleanup : () => ref(null)
    } finally {
      attachingCollectionItem = previous
    }
  }
  const target = ref as { current: unknown } | undefined
  if (target) target.current = value
  return () => {
    if (target) target.current = null
  }
}

export function useImperativeHandle(
  ref: unknown,
  make: () => unknown,
  deps?: Deps
) {
  useLayoutEffect(() => attach(ref, make()), deps && [...deps, ref])
}

export function useSyncExternalStore<T>(
  subscribe: (callback: Cleanup) => Cleanup,
  snapshot: () => T
): T {
  const update = useUpdate()
  const value = snapshot()
  const latest = slot(() => ({ value, snapshot }))
  latest.value = value
  latest.snapshot = snapshot
  // A store stays subscribed while Suspense hides a mounted view. Re-subscribing
  // would restart requests configured to refetch on mount.
  schedule(
    () => {
      const check = () => {
        const current = latest
        if (!Object.is(current.snapshot(), current.value)) enqueue(update)
      }
      const dispose = subscribe(check)
      check()
      return dispose
    },
    [subscribe, update],
    'subscription'
  )
  return value
}

export const useContext = <T>(ctx: LegacyContext<T>) => readContext(ctx.solid)()
export const useDebugValue = () => undefined
export const useDeferredValue = <T>(value: T) => value
export function useTransition() {
  const [waiting] = transition()
  return [waiting(), startTransition] as const
}

export function startTransition(action: Cleanup) {
  return startSolidTransition(() => {
    const previous = inTransitionAction
    inTransitionAction = true
    try {
      action()
    } finally {
      inTransitionAction = previous
    }
  })
}

type Result = { value: unknown } | { error: unknown }
const results = new WeakMap<PromiseLike<unknown>, Result>()
const isPromise = (value: unknown): value is PromiseLike<unknown> =>
  typeof (value as PromiseLike<unknown>)?.then === 'function'

export function use<T>(input: LegacyContext<T> | PromiseLike<T>): T {
  if (!isPromise(input)) return useContext(input)
  if (!results.has(input)) {
    input.then(
      (value) => results.set(input, { value }),
      (error) => results.set(input, { error })
    )
    throw input
  }
  const result = results.get(input)!
  if ('error' in result) throw result.error
  return result.value as T
}
