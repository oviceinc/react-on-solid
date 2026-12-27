import { useState, version as react } from 'react'
import { flushSync, unstable_batchedUpdates, version as dom } from 'react-dom'
import { expect, it, vi } from 'vitest'
import { mount } from './mount'

it('loads the intended renderer and reuses the root across updates', ({
  task
}) => {
  const reference = task.file.projectName === 'react-dom'
  expect(react).toMatch(reference ? /^19\.\d+\.\d+$/ : /-solid$/)
  expect(dom).toBe(react)
  const { container, rerender, unmount } = mount(<button>First</button>)
  const button = container.querySelector('button')
  expect(button?.textContent).toBe('First')
  rerender(<button>Second</button>)
  expect(container.querySelector('button')).toBe(button)
  expect(button?.textContent).toBe('Second')
  unmount()
  expect(container.childNodes).toHaveLength(0)
})

it('commits two functional updates from one external callback', () => {
  function Counter() {
    const [count, setCount] = useState(0)
    return (
      <button
        onClick={() => {
          unstable_batchedUpdates((step: number) => {
            setCount((n) => n + step)
            setCount((n) => n + step)
          }, 2)
        }}
      >
        {count}
      </button>
    )
  }
  const { container } = mount(<Counter />)
  const button = container.querySelector('button')!
  flushSync(() => button.click())
  expect(button.textContent).toBe('4')
})

it('supports event cancellation and detaches replaced listeners', () => {
  const parent = vi.fn()
  const flags: boolean[] = []
  const { container, rerender } = mount(
    <div onClick={parent}>
      <button
        onClick={(event) => {
          event.persist()
          event.preventDefault()
          event.stopPropagation()
          flags.push(event.isDefaultPrevented(), event.isPropagationStopped())
        }}
      >
        Save
      </button>
    </div>
  )
  const button = container.querySelector('button')!
  button.click()
  expect(flags).toEqual([true, true])
  expect(parent).not.toHaveBeenCalled()
  rerender(
    <div onClick={parent}>
      <button>Save</button>
    </div>
  )
  button.click()
  expect(parent).toHaveBeenCalledOnce()
  expect(flags).toHaveLength(2)
})

it('normalizes numeric styles and removes styles missing on the next render', () => {
  const { container, rerender } = mount(
    <div style={{ marginTop: 8, lineHeight: 2 }} />
  )
  const style = container.querySelector('div')!.style
  expect(style.marginTop).toBe('8px')
  expect(style.lineHeight).toBe('2')
  rerender(<div style={{ lineHeight: 1 }} />)
  expect(style.marginTop).toBe('')
  expect(style.lineHeight).toBe('1')
})
