import { slot } from './hooks.js'

// React Compiler emits one cache request per compiled component or hook.
// Keep each cache in its own hook slot, including when the same hook runs twice.
const empty = Symbol.for('react.memo_cache_sentinel')

function useMemoCache(size: number) {
  const cache = slot<{ current?: unknown[] }>(() => ({}))
  if (cache.current?.length !== size) {
    // oxlint-disable-next-line unicorn/no-new-array -- The compiler supplies a slot count. Fill it without a per-slot callback.
    cache.current = new Array<unknown>(size).fill(empty)
  }
  return cache.current
}

export { useMemoCache as c }
