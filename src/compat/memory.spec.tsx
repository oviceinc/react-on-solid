import { setImmediate as nextTurn } from 'node:timers/promises'
import { Component, useEffect, useLayoutEffect, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import { createComponent, createSignal } from 'solid-js'
import { render } from 'solid-js/web'
import { expect, it } from 'vitest'
import { act } from '../testing.js'
import { fromReact } from './render.js'

type Probe = { name: string; ref: WeakRef<object> }

async function expectCollected(probes: Probe[]) {
  const gc = globalThis.gc
  if (!gc) throw new Error('Run memory tests in a fork with --expose-gc')
  for (let attempt = 0; attempt < 8; attempt++) {
    // Creating or reading a WeakRef keeps its target alive for this job.
    await nextTurn()
    gc()
    if (probes.every(({ ref }) => ref.deref() === undefined)) return
  }
  const retained = probes.filter(({ ref }) => ref.deref() !== undefined)
  expect(retained.map(({ name }) => name)).toEqual([])
}

type Props = { payload: { id: number }; portal: Element; probes: Probe[] }

class Row extends Component<Props> {
  componentDidMount() {
    this.props.probes.push({ name: 'instance', ref: new WeakRef(this) })
  }

  render() {
    return <Editor {...this.props} />
  }
}

function Editor({ payload, portal, probes }: Props) {
  const [state, setState] = useState(() => {
    const initial = { count: 0 }
    probes.push({ name: 'state', ref: new WeakRef(initial) })
    return initial
  })
  const count = () => setState({ count: state.count + payload.id })
  return (
    <button onClick={count} onPointerDownCapture={count}>
      {payload.id}
      {createPortal(<span>{payload.id}</span>, portal)}
    </button>
  )
}

function show(root: Root, host: Element, portal: Element, id: number) {
  const payload = { id }
  const probes: Probe[] = [{ name: 'payload', ref: new WeakRef(payload) }]
  act(() =>
    root.render(
      <Row key={id} payload={payload} portal={portal} probes={probes} />
    )
  )
  probes.push(
    { name: 'button', ref: new WeakRef(host.querySelector('button')!) },
    { name: 'portal', ref: new WeakRef(portal.querySelector('span')!) }
  )
  expect(probes).toHaveLength(5)
  return probes
}

it('releases old props as a mounted fromReact view receives updates', async () => {
  const host = document.createElement('div')
  const [payload, update] = createSignal({ id: 0 })
  const clicks: number[] = []
  const View = fromReact(({ item }: { item: { id: number } }) => (
    <button onClick={() => clicks.push(item.id)}>{item.id}</button>
  ))
  const dispose = render(
    () =>
      createComponent(View, {
        get item() {
          return payload()
        }
      }),
    host
  )
  try {
    const button = host.querySelector('button')!
    const previous: Probe[] = []
    for (let id = 1; id <= 12; id++) {
      previous.push({ name: 'item', ref: new WeakRef(payload()) })
      update({ id })
    }
    await expectCollected(previous)
    expect(host.firstChild).toBe(button)
    button.click()
    expect(clicks).toEqual([12])
  } finally {
    dispose()
  }
})

it('releases replaced keyed subtrees while the root stays mounted', async () => {
  const host = document.createElement('div')
  const portal = document.createElement('div')
  const root = createRoot(host)
  try {
    const retired: Probe[] = []
    for (let id = 1; id <= 12; id++)
      retired.push(...show(root, host, portal, id))
    const current = show(root, host, portal, 13)
    await expectCollected(retired)
    expect(current.every(({ ref }) => ref.deref() !== undefined)).toBe(true)
    expect(host.textContent).toBe('13')
    expect(portal.textContent).toBe('13')
  } finally {
    root.unmount()
  }
})

it('releases the last tree even when callers keep the unmounted roots', async () => {
  const portal = document.createElement('div')
  const disposed: Probe[] = []
  const roots = Array.from({ length: 12 }, (_, id) => {
    const host = document.createElement('div')
    const root = createRoot(host)
    disposed.push({ name: 'container', ref: new WeakRef(host) })
    disposed.push(...show(root, host, portal, id))
    root.unmount()
    expect(host.childNodes.length).toBe(0)
    return root
  })
  await expectCollected(disposed)
  for (const root of roots) root.unmount()
  expect(portal.childNodes).toHaveLength(0)
})

it('releases handler captures when a detached element is retained', async () => {
  const host = document.createElement('div')
  const root = createRoot(host)
  const probes = show(root, host, document.createElement('div'), 1)
  const button = host.querySelector('button')!
  root.unmount()
  await expectCollected(probes.filter(({ name }) => name !== 'button'))
  expect(probes.find(({ name }) => name === 'button')!.ref.deref()).toBe(button)
})

it.each(['ref', 'effect', 'class'])(
  'finishes unmounting when cleanup throws (%s)',
  (source) => {
    const host = document.createElement('div')
    const root = createRoot(host)
    const calls: string[] = []
    function fail(at: string) {
      if (source === at) throw new Error('cleanup failed')
    }
    class Item extends Component {
      componentWillUnmount() {
        fail('class')
      }
      render() {
        return <button ref={() => () => fail('ref')} />
      }
    }
    function Panel() {
      useLayoutEffect(() => () => fail('effect'), [])
      useEffect(
        () => () => {
          calls.push('unsubscribed')
        },
        []
      )
      return (
        <section onClick={() => calls.push('parent')}>
          <Item />
          <button onClick={() => calls.push('child')}>Save</button>
        </section>
      )
    }
    act(() => root.render(<Panel />))
    const button = host.querySelector<HTMLButtonElement>('button:last-child')!
    expect(() => root.unmount()).toThrow('cleanup failed')
    button.click()
    expect(calls).toEqual(['unsubscribed'])
    expect(host.childNodes).toHaveLength(0)
  }
)

it('reports a nested root cleanup error to its own caller', () => {
  const inner = createRoot(document.createElement('div'))
  const outer = createRoot(document.createElement('div'))
  const failure = new Error('inner cleanup')
  let caught: unknown
  function Child() {
    useLayoutEffect(
      () => () => {
        throw failure
      },
      []
    )
    return null
  }
  function Parent() {
    useLayoutEffect(
      () => () => {
        try {
          inner.unmount()
        } catch (error) {
          caught = error
        }
      },
      []
    )
    return null
  }
  act(() => {
    inner.render(<Child />)
    outer.render(<Parent />)
  })
  outer.unmount()
  expect(caught).toBe(failure)
})

it('routes cleanup failures to a boundary that stays mounted', async () => {
  const host = document.createElement('div')
  const root = createRoot(host)
  const caught: string[] = []
  class Boundary extends Component<{ children: React.ReactNode }> {
    state = { failed: false }
    static getDerivedStateFromError() {
      return { failed: true }
    }
    componentDidCatch(error: Error) {
      caught.push(error.message)
    }
    render() {
      return this.state.failed ? 'fallback' : this.props.children
    }
  }
  function Child() {
    useLayoutEffect(
      () => () => {
        throw new Error('cleanup')
      },
      []
    )
    return null
  }
  try {
    flushSync(() =>
      root.render(
        <Boundary>
          <Child />
        </Boundary>
      )
    )
    flushSync(() => root.render(<Boundary>after</Boundary>))
    await nextTurn()
    expect(caught).toEqual(['cleanup'])
    expect(host.textContent).toBe('fallback')
  } finally {
    root.unmount()
  }
})

it.each(['direct', 'batched'])(
  'detaches every removed sibling after a cleanup error (%s render)',
  (mode) => {
    const host = document.createElement('div')
    const root = createRoot(host)
    const events: string[] = []
    function Item({ id }: { id: number }) {
      useLayoutEffect(
        () => () => {
          events.push('removed ' + id)
          if (id === 1) throw new Error('first cleanup')
        },
        [id]
      )
      return <button onClick={() => events.push('click ' + id)}>{id}</button>
    }
    const list = (ids: number[]) => (
      <div>
        {ids.map((id) => (
          <Item key={id} id={id} />
        ))}
      </div>
    )
    try {
      root.render(list([1, 2]))
      const buttons = Array.from(host.querySelectorAll('button'))
      expect(buttons).toHaveLength(2)
      const replace = () => root.render(list([3]))
      expect(mode === 'direct' ? replace : () => flushSync(replace)).toThrow(
        'first cleanup'
      )
      for (const button of buttons) button.click()
      expect(events).toEqual(['removed 1', 'removed 2'])
      expect(host.textContent).toBe('3')
    } finally {
      root.unmount()
    }
  }
)
