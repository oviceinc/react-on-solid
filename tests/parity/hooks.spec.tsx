import {
  createRef,
  forwardRef,
  useCallback,
  useEffectEvent,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef
} from 'react'
import { expect, it } from 'vitest'
import { mount } from './mount'

it('keeps a mutable ref across renders and resets it on a keyed remount', () => {
  const clicks: string[] = []
  function Button({ name }: { name: string }) {
    const count = useRef(0)
    function click() {
      count.current += 1
      clicks.push(name + count.current)
    }
    return <button onClick={click}>{name}</button>
  }

  const { container, rerender } = mount(<Button key="one" name="A" />)
  const click = () => container.querySelector('button')!.click()
  click()
  rerender(<Button key="one" name="B" />)
  click()
  rerender(<Button key="two" name="B" />)
  click()
  expect(clicks).toEqual(['A1', 'B2', 'B1'])
})

it('gives sibling fields distinct IDs and preserves their label associations', () => {
  function Field({ label }: { label: string }) {
    const id = useId()
    return (
      <div>
        <label htmlFor={id}>{label}</label>
        <input id={id} />
      </div>
    )
  }

  const fields = (name: string) => (
    <>
      <Field label={name} />
      <Field label="Email" />
    </>
  )
  const { container, rerender } = mount(fields('Name'))
  const ids = () =>
    Array.from(container.querySelectorAll('input'), (input) => input.id)
  const initial = ids()
  expect(initial).toHaveLength(2)
  expect(initial.every(Boolean)).toBe(true)
  expect(initial[0]).not.toBe(initial[1])
  rerender(fields('Full name'))
  expect(ids()).toEqual(initial)
  const labels = Array.from(
    container.querySelectorAll('label'),
    (label) => label.htmlFor
  )
  expect(labels).toEqual(initial)
})

it('replaces a callback subscription only when its dependencies change', () => {
  const log: string[] = []
  function Listener({ room, muted }: { room: string; muted: boolean }) {
    const channel = useCallback(() => room, [room])
    useLayoutEffect(() => {
      log.push('subscribe ' + channel())
      return () => {
        log.push('unsubscribe ' + channel())
      }
    }, [channel])
    return <span>{muted ? 'muted' : 'live'}</span>
  }

  const { rerender, unmount } = mount(<Listener room="A" muted={false} />)
  rerender(<Listener room="A" muted />)
  rerender(<Listener room="B" muted />)
  unmount()
  expect(log).toEqual([
    'subscribe A',
    'unsubscribe A',
    'subscribe B',
    'unsubscribe B'
  ])
})

it('reads current props in an effect event through the original listener', () => {
  const events = new EventTarget()
  const messages: string[] = []
  function Listener({ user }: { user: string }) {
    const onMessage = useEffectEvent((event: Event) => {
      messages.push(user + ' ' + event.type)
    })
    useLayoutEffect(() => {
      const receive = (event: Event) => onMessage(event)
      events.addEventListener('joined', receive)
      return () => events.removeEventListener('joined', receive)
    }, [])
    return null
  }

  const { rerender, unmount } = mount(<Listener user="Alice" />)
  events.dispatchEvent(new Event('joined'))
  rerender(<Listener user="Bob" />)
  events.dispatchEvent(new Event('joined'))
  unmount()
  events.dispatchEvent(new Event('joined'))
  expect(messages).toEqual(['Alice joined', 'Bob joined'])
})

it('transfers a forwarded DOM node between refs and clears it on unmount', () => {
  const Input = forwardRef<HTMLInputElement>((_, ref) => <input ref={ref} />)
  const first = createRef<HTMLInputElement>()
  const second = createRef<HTMLInputElement>()
  const { container, rerender, unmount } = mount(<Input ref={first} />)
  const node = container.querySelector('input')
  expect(node).toBeInstanceOf(HTMLInputElement)
  expect(first.current).toBe(node)
  rerender(<Input ref={second} />)
  expect(first.current).toBeNull()
  expect(second.current).toBe(node)
  unmount()
  expect(second.current).toBeNull()
})

it('runs the returned ref cleanup once on replacement and unmount', () => {
  const log: string[] = []
  const observe = (name: string) => (node: HTMLDivElement | null) => {
    log.push(name + (node ? ' attached' : ' null'))
    return () => {
      log.push(name + ' disposed')
    }
  }
  const first = observe('first')
  const { rerender, unmount } = mount(<div ref={first} />)
  rerender(<div ref={first} title="updated" />)
  rerender(<div ref={observe('second')} />)
  unmount()
  expect(log).toEqual([
    'first attached',
    'first disposed',
    'second attached',
    'second disposed'
  ])
})

it('keeps an imperative handle until its dependency or receiving ref changes', () => {
  type Handle = { read: () => number }
  const Slider = forwardRef<Handle, { value: number; label: string }>(
    ({ value, label }, ref) => {
      useImperativeHandle(ref, () => ({ read: () => value }), [value])
      return <span>{label}</span>
    }
  )
  const first = createRef<Handle>()
  const second = createRef<Handle>()
  const { rerender, unmount } = mount(
    <Slider ref={first} value={1} label="A" />
  )
  const handle = first.current
  expect(handle?.read()).toBe(1)
  rerender(<Slider ref={first} value={1} label="B" />)
  expect(first.current).toBe(handle)
  rerender(<Slider ref={first} value={2} label="B" />)
  expect(first.current?.read()).toBe(2)
  rerender(<Slider ref={second} value={2} label="B" />)
  expect(first.current).toBeNull()
  expect(second.current?.read()).toBe(2)
  unmount()
  expect(second.current).toBeNull()
})
