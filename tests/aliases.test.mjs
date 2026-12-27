import { expect, it } from 'vitest'
import { useSyncExternalStore } from 'use-sync-external-store/shim'
import { renderHook } from '@testing-library/react'
import { DEV } from 'solid-js'

it('redirects legacy test imports and reads external stores in production', () => {
  expect(DEV).toBeUndefined()
  const { result } = renderHook(() =>
    useSyncExternalStore(
      () => () => {},
      () => 42
    )
  )
  expect(result.current).toBe(42)
})
