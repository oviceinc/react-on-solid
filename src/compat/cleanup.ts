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

export function disposeTree(dispose: () => void) {
  if (errors) return runCleanup(dispose)
  const failures: unknown[] = []
  errors = failures
  try {
    dispose()
  } finally {
    errors = undefined
  }
  if (failures.length) throw failures[0]
}
