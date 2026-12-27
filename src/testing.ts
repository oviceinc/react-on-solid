import { flushAll } from './compat/hooks.js'

/**
 * Runs a callback and the state updates and effects it causes, like React's
 * `act`. Promises and timers still have to be awaited.
 */
export function act<T>(run: () => T): T {
  const result = run()
  flushAll()
  return result
}
