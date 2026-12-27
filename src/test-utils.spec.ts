import { createElement, useEffect, useState, type ReactNode } from 'react'
import { expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook } from './test-utils.js'

it('keeps hook state across rerenders, then disposes the wrapper once', () => {
  const dispose = vi.fn()
  function Wrapper({ children }: { children: ReactNode }) {
    useEffect(
      () => () => {
        dispose()
      },
      []
    )
    return createElement('section', null, children)
  }
  function Counter({ label }: { label: string }) {
    const [count, setCount] = useState(0)
    return createElement(
      'button',
      { onClick: () => setCount((n) => n + 1) },
      label + count
    )
  }
  const view = render(createElement(Counter, { label: 'First ' }), {
    wrapper: Wrapper
  })
  fireEvent.click(view.getByRole('button', { name: 'First 0' }))
  view.rerender(createElement(Counter, { label: 'Second ' }))
  expect(
    view.getByRole('button', { name: 'Second 1' }).closest('section')
  ).toBeTruthy()
  expect(dispose).not.toHaveBeenCalled()
  view.unmount()
  cleanup()
  expect(dispose).toHaveBeenCalledOnce()
  expect(view.container.isConnected).toBe(false)
})

it('flushes asynchronous updates to a hook and accepts new props', async () => {
  const { result, rerender } = renderHook(
    (factor: number) => {
      const [value, setValue] = useState(1)
      return { product: value * factor, setValue }
    },
    { initialProps: 2 }
  )
  expect(result.current.product).toBe(2)
  await act(async () => {
    await Promise.resolve()
    result.current.setValue(3)
  })
  expect(result.current.product).toBe(6)
  rerender(5)
  expect(result.current.product).toBe(15)
})
