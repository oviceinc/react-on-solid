// Solid stops traversing a tree if a cleanup throws. During synchronous
// disposal, defer errors from user callbacks until all siblings have detached.
let errors: unknown[] | undefined

export function runCleanup(cleanup: () => void) {
  try {
    cleanup()
  } catch (error) {
    if (!errors) throw error
    errors.push(error)
  }
}

// Slots removed in a single update share a scope. A nested public root call
// gets its own scope so its caller can catch the error locally.
export function withCleanupErrors<T>(run: (errors: unknown[]) => T): T {
  const previous = errors
  const failures: unknown[] = []
  errors = failures
  try {
    const result = run(failures)
    if (failures.length) throw failures[0]
    return result
  } finally {
    errors = previous
  }
}

export function disposeTree(dispose: () => void) {
  if (errors) runCleanup(dispose)
  else withCleanupErrors(dispose)
}
