import { useState } from 'react'
import { expect, it, vi } from 'vitest'
import { fromReact } from '@oviceinc/solid-react-compat'
import { act } from '@oviceinc/solid-react-compat/testing'
import {
  fireEvent,
  render,
  renderHook
} from '@oviceinc/solid-react-compat/test-utils'
import { LayerSummary } from './react/LayerSummary'

it('shares the same hook state across the installed entry points', () => {
  const { result } = renderHook(() => useState(0))
  act(() => result.current[1](2))
  expect(result.current[0]).toBe(2)
  expect(fromReact(LayerSummary)).toBeTypeOf('function')
})

it('renders React JSX and handles events without React DOM', () => {
  function Counter() {
    const [count, setCount] = useState(0)
    return <button onClick={() => setCount(count + 1)}>{count}</button>
  }
  const { getByRole } = render(<Counter />)
  const button = getByRole('button')
  fireEvent.click(button)
  expect(button.textContent).toBe('1')
})

it('keeps the compiler cache until the layer list changes', () => {
  const layers = [{ visible: true }]
  const filter = vi.spyOn(layers, 'filter')
  const { rerender, getByText } = render(
    <LayerSummary layers={layers} readOnly={false} />
  )
  rerender(<LayerSummary layers={layers} readOnly />)
  expect(getByText('Viewing · 1 visible')).toBeDefined()
  expect(filter).toHaveBeenCalledTimes(1)
  rerender(<LayerSummary layers={[...layers, ...layers]} readOnly />)
  expect(getByText('Viewing · 2 visible')).toBeDefined()
})
