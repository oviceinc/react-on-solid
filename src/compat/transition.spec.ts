import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createResource,
  createSignal,
  onCleanup,
  startTransition
} from 'solid-js'
import { render } from 'solid-js/web'
import { createRoot, flushSync } from './dom.js'
import { jsx, Suspense, type Props } from './elements.js'
import {
  startTransition as startLegacy,
  useLayoutEffect,
  useState,
  useTransition
} from './hooks.js'
import { renderView, toReact } from './render.js'

const container = document.createElement('div')
document.body.append(container)
let dispose: (() => void) | undefined
afterEach(() => {
  dispose?.()
  dispose = undefined
  container.replaceChildren()
})

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
const button = () => container.querySelector('button')!

// A real, already resolved Suspense boundary keeps the first page interactive
// while the second page waits for its data. Hold the response until after the click.
async function openPage(view: (page: () => string) => unknown) {
  const [page, change] = createSignal('old')
  let resolve!: (data: string) => void
  const response = new Promise<string>((done) => {
    resolve = done
  })
  const Page = toReact(() => {
    const [data] = createResource(page, (id) =>
      id === 'old' ? 'old' : response
    )
    return renderView(() => [view(page), jsx('p', { children: data() })])
  })
  dispose = render(
    () =>
      renderView(() =>
        jsx(Suspense, { fallback: 'loading', children: jsx(Page) })
      ),
    container
  )
  await tick()
  expect(container.querySelector('p')?.textContent).toBe('old')
  return {
    resolve,
    change: () => change('next'),
    async finish(pending: Promise<void>) {
      resolve('next')
      await pending
      expect(container.querySelector('p')?.textContent).toBe('next')
    }
  }
}

it('keeps a button label consistent with the action it will invoke', async () => {
  const hits: string[] = []
  let navigate!: () => Promise<void>
  const page = await openPage((read) => {
    function Action() {
      const [, start] = useTransition()
      navigate = () =>
        start(() => {
          page.change()
        })
      const target = read()
      return jsx('button', {
        title: target,
        children: target,
        onClick: () => hits.push(target)
      })
    }
    return jsx(Action)
  })
  const pending = navigate()
  await tick()
  const label = button().textContent
  const title = button().title
  button().click()
  await page.finish(pending)
  button().click()
  expect(hits).toEqual(['old', 'next'])
  expect(title).toBe('old')
  expect(label).toBe('old')
  expect(button().textContent).toBe('next')
})

it.each(['single', 'siblings'])(
  'detaches listeners after an uncaught mount error (%s)',
  (mode) => {
    const bus = new EventTarget()
    const receive = vi.fn()
    const Subscriber = toReact(() => {
      const handler = () => receive()
      bus.addEventListener('data', handler)
      onCleanup(() => bus.removeEventListener('data', handler))
      if (mode === 'single') throw new Error('mount failed')
      return document.createTextNode('ok')
    })
    function Bad() {
      throw new Error('mount failed')
    }
    for (let i = 0; i < 10; i++) {
      const root = createRoot(container)
      const view =
        mode === 'single' ? jsx(Subscriber) : [jsx(Subscriber), jsx(Bad)]
      try {
        expect(() => root.render(view)).toThrow('mount failed')
      } finally {
        root.unmount()
      }
    }
    bus.dispatchEvent(new Event('data'))
    expect(receive).not.toHaveBeenCalled()
  }
)

it.each(['automatic', 'flushSync', 'solid', 'exported'])(
  'keeps hook state consistent with the committed page during a pending-status render (%s)',
  async (mode) => {
    const hits: string[] = []
    let navigate!: () => Promise<void>
    function Action() {
      const [id, setId] = useState('old')
      const [waiting, schedule] = useTransition()
      const start =
        mode === 'solid'
          ? startTransition
          : mode === 'exported'
            ? startLegacy
            : schedule
      navigate = () =>
        start(() => {
          if (mode === 'automatic' || mode === 'exported') setId('next')
          else flushSync(() => setId('next'))
          page.change()
        })
      return jsx('button', {
        title: id,
        children: waiting ? 'waiting' : 'open',
        onClick: () => hits.push(id)
      })
    }
    const page = await openPage(() => jsx(Action))
    const pending = navigate()
    await tick()
    const snapshot = [
      button().textContent,
      button().title,
      container.querySelector('p')?.textContent
    ]
    button().click()
    await page.finish(pending)
    button().click()
    expect(hits).toEqual(['old', 'next'])
    expect(snapshot).toEqual(['waiting', 'old', 'old'])
  }
)

it.each(['single', 'list'])(
  'keeps the visible keyed child alive until its replacement is ready (%s)',
  async (mode) => {
    const events: string[] = []
    function Action({ id }: Props) {
      const [count, setCount] = useState(0)
      useLayoutEffect(() => {
        events.push('mount ' + id)
        return () => {
          events.push('unmount ' + id)
        }
      }, [])
      return jsx('button', {
        children: String(id) + count,
        onClick: () => setCount((n) => n + 1)
      })
    }
    function Panel({ id }: Props) {
      return jsx(Action, { id }, id)
    }
    const page = await openPage((read) =>
      mode === 'single'
        ? jsx(Panel, { id: read() })
        : jsx(Action, { id: read() }, read())
    )
    const pending = startTransition(() => {
      page.change()
    })
    await tick()
    button().click()
    await tick()
    const snapshot = { text: button().textContent, events: events.slice() }
    await page.finish(pending)
    expect(events).toEqual(['mount old', 'unmount old', 'mount next'])
    expect(snapshot).toEqual({ text: 'old1', events: ['mount old'] })
  }
)

it('keeps the ref on the visible button until a keyed replacement commits', async () => {
  const events: Array<string | null> = []
  const ref = (node: HTMLButtonElement | null) => {
    events.push(node?.title ?? null)
  }
  const page = await openPage((read) =>
    jsx('button', { title: read(), ref }, read())
  )
  const pending = startTransition(() => {
    page.change()
  })
  await tick()
  const during = events.slice()
  await page.finish(pending)
  expect(during).toEqual(['old'])
  expect(events).toEqual(['old', null, 'next'])
})

it('disposes both the visible and staged roots on unmount during a transition', async () => {
  const events: string[] = []
  const Child = toReact<{ id: string }>((props) => {
    const id = props().id
    onCleanup(() => {
      events.push(id)
    })
    return document.createTextNode(id)
  })
  const page = await openPage((read) => jsx(Child, { id: read() }, read()))
  const pending = startTransition(() => {
    page.change()
  })
  await tick()
  dispose?.()
  dispose = undefined
  expect(events.sort()).toEqual(['next', 'old'])
  // Finish the outstanding request so no transition survives this test.
  page.resolve('next')
  await pending
  expect(events.sort()).toEqual(['next', 'old'])
  expect(container.textContent).toBe('')
})

it('skips queued updates inside a subtree removed by the same navigation', () => {
  const [path, navigate] = createSignal('/owners')
  const rendered: string[] = []
  function ErrorMessage() {
    rendered.push(path())
    return 'old error'
  }
  function ErrorPanel() {
    return jsx('section', { children: jsx(ErrorMessage) })
  }
  dispose = render(
    () =>
      renderView(() => (path() === '/owners' ? jsx(ErrorPanel) : 'overview')),
    container
  )
  navigate('/')
  expect(container.textContent).toBe('overview')
  expect(rendered).toEqual(['/owners'])
})

it.each(['single', 'list'])(
  'survives an urgent update queued just before a transition commits (%s)',
  async (mode) => {
    const errors: unknown[] = []
    const report = (error: unknown) => {
      errors.push(error)
    }
    process.on('uncaughtException', report)
    try {
      const events: string[] = []
      const [label, setLabel] = createSignal('a')
      function Panel({ id, text }: Props) {
        const [count, setCount] = useState(0)
        useLayoutEffect(() => {
          events.push('mount ' + id)
          return () => {
            events.push('unmount ' + id)
          }
        }, [])
        return jsx('button', {
          title: text,
          children: String(id) + count,
          onClick: () => setCount((n) => n + 1)
        })
      }
      const page = await openPage((read) => {
        const View = () => {
          const panel = jsx(Panel, { id: read(), text: label() }, read())
          return mode === 'single' ? panel : [panel, 'footer']
        }
        return jsx(View)
      })
      const pending = startTransition(() => {
        page.change()
      })
      await tick()
      // The response commits the transition in the first microtask. Solid's
      // recalculation for the label runs in the next one.
      page.resolve('next')
      setLabel('b')
      await pending
      await tick()
      expect(errors).toEqual([])
      expect(events).toEqual(['mount old', 'unmount old', 'mount next'])
      expect(button().textContent).toBe('next0')
      expect(button().title).toBe('b')
      button().click()
      await tick()
      expect(button().textContent).toBe('next1')
      setLabel('c')
      await tick()
      expect(button().title).toBe('c')
      expect(button().textContent).toBe('next1')
      expect(events).toEqual(['mount old', 'unmount old', 'mount next'])
    } finally {
      process.off('uncaughtException', report)
    }
  }
)

it.each(['single', 'list'])(
  'releases a child replaced by a commit before its queued recalculation (%s)',
  async (mode) => {
    const live = new Set<string>()
    const [label, setLabel] = createSignal('a')
    const Child = toReact<{ id: string }>((props) => {
      const id = props().id
      live.add(id)
      onCleanup(() => {
        live.delete(id)
      })
      return document.createTextNode(id)
    })
    function View({ id }: Props) {
      const child = jsx(Child, { id }, id as string)
      return mode === 'single' ? child : [child, 'footer']
    }
    const page = await openPage((read) => jsx(View, { id: read() + label() }))
    const pending = startTransition(() => {
      page.change()
    })
    await tick()
    // The urgent update mounts "oldb", then the commit replaces it before
    // Solid's queued recalculation can retire it.
    page.resolve('next')
    setLabel('b')
    await pending
    await tick()
    expect([...live]).toEqual(['nextb'])
    setLabel('c')
    await tick()
    expect([...live]).toEqual(['nextc'])
    expect(container.textContent).toContain('nextc')
    dispose?.()
    dispose = undefined
    expect([...live]).toEqual([])
  }
)

describe('render-time title resets', () => {
  function EditableTitle({ title }: { title: string }) {
    const [previous, setPrevious] = useState(title)
    const [value, setValue] = useState(title)
    if (previous !== title) {
      setPrevious(title)
      setValue(title)
    }
    return jsx('input', {
      value,
      title: value,
      onChange: (e: Event) => setValue((e.target as HTMLInputElement).value)
    })
  }

  it('keeps a reset in the transition while a copied memo loads', async () => {
    const page = await openPage((read) => jsx(EditableTitle, { title: read() }))
    const pending = startLegacy(page.change)
    // Let the transition render and then flush any queued state writes.
    await Promise.resolve()
    await Promise.resolve()
    const during = container.querySelector('input')!.value
    await page.finish(pending)
    expect(during).toBe('old')
    expect(container.querySelector('input')!.value).toBe('next')
  })

  function editTitle(input: HTMLInputElement, value = 'pending') {
    input.value = value
    input.dispatchEvent(new Event('input'))
  }

  it.each(['queued', 'suspended', 'matching title'])(
    'keeps edits in the visible form during a transition (%s)',
    async (phase) => {
      const page = await openPage((read) =>
        jsx(EditableTitle, { title: read() })
      )
      const input = container.querySelector('input')!
      if (phase === 'matching title') {
        editTitle(input, 'next')
        await tick()
      }
      const pending = startLegacy(page.change)
      // Avoid waiting for a timer if the regression keeps queuing microtasks.
      if (phase !== 'queued') await Promise.resolve()
      editTitle(input)
      await Promise.resolve()
      await Promise.resolve()
      // Check the rendered state independently of the native input value.
      const during = input.title
      await page.finish(pending)
      expect(during).toBe('pending')
      const copy = container.querySelector('input')!
      expect(copy.value).toBe('next')
      editTitle(copy)
      await tick()
      expect(copy.title).toBe('pending')
    }
  )

  it('applies a reset after an already queued edit', async () => {
    const [title, change] = createSignal('initial')
    dispose = render(
      () => renderView(() => jsx(EditableTitle, { title: title() })),
      container
    )
    const input = container.querySelector('input')!
    editTitle(input)
    change('replacement')
    await tick()
    expect(input.value).toBe('replacement')
  })
})
