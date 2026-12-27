import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from 'solid-js/web'
import { jsx } from './compat/elements.js'
import { useEffect, useState } from './compat/hooks.js'
import { renderView } from './compat/render.js'
import { act } from './testing.js'

const container = document.createElement('div')
let dispose: VoidFunction | undefined
const mount = (View: () => unknown) =>
  act(() => {
    dispose = render(() => renderView(() => jsx(View, {})), container)
  })

describe('act', () => {
  afterEach(() => {
    dispose?.()
    dispose = undefined
  })

  it('runs effects, and the updates and effects that follow from them', () => {
    let start!: (value: number) => void
    const seen: number[] = []
    mount(() => {
      const [count, setCount] = useState(0)
      start = setCount
      useEffect(() => {
        seen.push(count)
        if (count > 0 && count < 3) setCount(count + 1)
      }, [count])
      return count
    })
    expect(seen).toEqual([0])

    act(() => start(1))

    expect(container.textContent).toBe('3')
    expect(seen).toEqual([0, 1, 2, 3])
  })

  it('returns the result of the callback', () => {
    expect(act(() => 'result')).toBe('result')
  })

  it('reports a failing effect after running the others', () => {
    const other = vi.fn()
    expect(() =>
      mount(() => {
        useEffect(() => {
          throw new Error('broken effect')
        }, [])
        useEffect(other, [])
        return null
      })
    ).toThrow('broken effect')
    expect(other).toHaveBeenCalledOnce()
  })

  it('stops when effects never settle', () => {
    let running = true
    expect(() =>
      mount(() => {
        const [count, setCount] = useState(0)
        useEffect(() => {
          if (running) setCount(count + 1)
        }, [count])
        return count
      })
    ).toThrow('Effects keep updating the state')
    running = false
  })
})
