import { useEffect, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { mount } from './mount'

it('releases store subscriptions and event listeners on every keyed replacement', async () => {
  const subscribers = new Set<() => void>()
  const events = new EventTarget()
  const received: number[] = []
  let active = -1
  const subscribe = (notify: () => void) => {
    subscribers.add(notify)
    return () => subscribers.delete(notify)
  }
  function Panel({ id }: { id: number }) {
    useSyncExternalStore(subscribe, () => 0)
    useEffect(() => {
      const receive = () => received.push(id)
      events.addEventListener('refresh', receive)
      active = id
      return () => {
        events.removeEventListener('refresh', receive)
        active = -1
      }
    }, [id])
    return null
  }

  const { rerender, unmount } = mount(null)
  for (let id = 0; id < 6; id++) {
    rerender(<Panel key={id} id={id} />)
    await vi.waitFor(() => expect(active).toBe(id), { interval: 1 })
    expect(subscribers.size).toBe(1)
    events.dispatchEvent(new Event('refresh'))
    expect(received.splice(0)).toEqual([id])
  }
  unmount()
  await vi.waitFor(() => expect(active).toBe(-1), { interval: 1 })
  expect(subscribers.size).toBe(0)
  events.dispatchEvent(new Event('refresh'))
  expect(received).toEqual([])
})

it('stops dispatching events through a retained subtree after unmount', () => {
  const calls: string[] = []
  const { container, unmount } = mount(
    <div onClickCapture={() => calls.push('capture')}>
      <button title="Save draft" onClick={() => calls.push('click')}>
        Save
      </button>
    </div>
  )
  const button = container.querySelector('button')!
  button.click()
  expect(calls).toEqual(['capture', 'click'])
  unmount()
  expect(button.isConnected).toBe(false)
  expect(button.title).toBe('Save draft')
  button.click()
  expect(calls).toEqual(['capture', 'click'])
})

it('does not restore a controlled value after the field has been unmounted', async () => {
  const { container, unmount } = mount(
    <input value="initial" onChange={() => {}} />
  )
  const field = container.querySelector('input')!
  field.value = 'edited'
  field.dispatchEvent(new Event('input', { bubbles: true }))
  unmount()
  field.value = 'reused'
  await Promise.resolve()
  expect(field.value).toBe('reused')
})

it('allows repeated unmounts but rejects new renders on a disposed root', () => {
  const container = document.createElement('div')
  const root = createRoot(container)
  flushSync(() => root.render(<div>Initial</div>))
  root.unmount()
  expect(container.childNodes).toHaveLength(0)
  container.textContent = 'Reused'
  expect(() => root.unmount()).not.toThrow()
  expect(() => root.render(<div>Again</div>)).toThrow()
  expect(container.textContent).toBe('Reused')
})
