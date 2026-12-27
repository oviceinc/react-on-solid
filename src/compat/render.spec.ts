import { afterEach, describe, expect, it, vi } from 'vitest'
import { createComponent, createSignal, onCleanup } from 'solid-js'
import { insert, render } from 'solid-js/web'
import { c as useMemoCache } from './compiler-runtime.js'
import { createPortal, flushSync } from './dom.js'
import {
  Activity,
  createContext,
  Fragment,
  jsx,
  lazy,
  Suspense,
  type Props
} from './elements.js'
import {
  use,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useState,
  useSyncExternalStore
} from './hooks.js'
import {
  asReact,
  fromReact,
  fromReactWithChildren,
  lazyRoute,
  renderView,
  toReact
} from './render.js'
import { Component } from './component.js'
import { act } from '../testing.js'

const container = document.createElement('div')
document.body.append(container)
let dispose: (() => void) | undefined
function mount(view: () => unknown) {
  dispose = render(() => renderView(view), container)
}
afterEach(() => {
  dispose?.()
  dispose = undefined
})

describe('asReact', () => {
  it('updates the props and the children of a view without mounting it again', () => {
    const mounts = vi.fn()
    const Field = asReact((props: { label: string; children?: unknown }) => {
      mounts()
      const node = document.createElement('label')
      insert(node, () => props.label)
      insert(node, () => props.children as never, null)
      return node
    })
    const [label, setLabel] = createSignal('Name')
    mount(() =>
      jsx(Field, { label: label(), children: jsx('b', { children: label() }) })
    )
    const node = container.querySelector('label')
    expect(node?.outerHTML).toBe('<label>Name<b>Name</b></label>')
    setLabel('Email')
    expect(container.querySelector('label')).toBe(node)
    expect(node?.outerHTML).toBe('<label>Email<b>Email</b></label>')
    expect(mounts).toHaveBeenCalledOnce()
  })
})

describe('fromReact', () => {
  it('runs the component again only when a prop has changed', () => {
    const [value, setValue] = createSignal('')
    const renders = vi.fn()
    const Save = fromReact(({ disabled }: { disabled: boolean }) => {
      renders(disabled)
      return jsx('button', { disabled }) as never
    })
    dispose = render(
      () =>
        createComponent(Save, {
          get disabled() {
            return value() === ''
          }
        }),
      container
    )
    const button = container.querySelector('button')!
    expect(button.disabled).toBe(true)

    setValue('a')
    expect(button.disabled).toBe(false)
    setValue('ab')
    setValue('abc')
    expect(renders.mock.calls).toEqual([[true], [false]])

    setValue('')
    expect(button.disabled).toBe(true)
    expect(container.querySelector('button')).toBe(button)
  })

  it('follows props that are added and removed', () => {
    const [props, setProps] = createSignal<{ title?: string }>({})
    const Label = fromReact(
      (current: { title?: string }) =>
        jsx('p', { children: Object.keys(current).join() || 'none' }) as never
    )
    dispose = render(
      () =>
        createComponent(
          Label,
          new Proxy({} as { title?: string }, {
            get: (_, key) => Reflect.get(props(), key),
            has: (_, key) => key in props(),
            ownKeys: () => Reflect.ownKeys(props()),
            getOwnPropertyDescriptor: (_, key) => ({
              configurable: true,
              enumerable: true,
              value: Reflect.get(props(), key)
            })
          })
        ),
      container
    )
    expect(container.textContent).toBe('none')
    setProps({ title: undefined })
    expect(container.textContent).toBe('title')
    setProps({})
    expect(container.textContent).toBe('none')
  })
})

describe('fromReactWithChildren', () => {
  it('follows a text child that changes', () => {
    const [name, setName] = createSignal('Before')
    const Cell = fromReactWithChildren(
      (props: Props) => jsx('p', props) as never
    )
    dispose = render(
      () =>
        createComponent(Cell, {
          get children() {
            return name()
          }
        }),
      container
    )
    const cell = container.querySelector('p')!
    expect(cell.textContent).toBe('Before')

    setName('After')
    expect(cell.textContent).toBe('After')
    expect(container.querySelector('p')).toBe(cell)
  })
})

describe('Solid rendering of existing JSX', () => {
  it('retains the workspace after a variable number of screen share watchers', () => {
    const [shares, setShares] = createSignal<string[]>([])
    const disposeWorkspace = vi.fn()
    function Watcher() {
      return null
    }
    function Workspace() {
      useLayoutEffect(() => disposeWorkspace, [])
      return jsx('div')
    }
    mount(() => [shares().map((id) => jsx(Watcher, {}, id)), jsx(Workspace)])
    const host = container.firstElementChild!
    const canvas = host.appendChild(document.createElement('canvas'))
    for (const ids of [['a'], ['a', 'b'], ['b'], []]) {
      setShares(ids)
      expect(container.firstElementChild).toBe(host)
      expect(canvas.isConnected).toBe(true)
      expect(disposeWorkspace).not.toHaveBeenCalled()
    }
  })

  it('isolates compiler caches by instance and hook position across updates', () => {
    const empty = Symbol.for('react.memo_cache_sentinel')
    const [labels, setLabels] = createSignal(['a', 'b'])
    function Item({ label }: Props) {
      const first = useMemoCache(1)
      const second = useMemoCache(1)
      if (first[0] === empty) first[0] = label
      if (second[0] === empty) second[0] = String(label) + '!'
      return [first[0], second[0], label]
    }
    mount(() => labels().map((label) => jsx(Item, { label })))
    expect(container.textContent).toBe('aa!abb!b')
    setLabels(['c', 'd'])
    expect(container.textContent).toBe('aa!cbb!d')
    setLabels([])
    setLabels(['e'])
    expect(container.textContent).toBe('ee!e')
  })

  it('applies the stored codec after mounting and replacing the options', async () => {
    const [codecs, replace] = createSignal(['default', 'av1'])
    const Options = () =>
      codecs().map((value) => jsx('option', { value, children: value }, value))
    mount(() => jsx('select', { value: 'av1', children: jsx(Options) }))
    const select = container.querySelector('select')!
    expect(select.value).toBe('av1')
    replace(['vp9'])
    await vi.waitFor(() => expect(select.value).toBe('vp9'))
    replace(['vp9', 'av1'])
    await vi.waitFor(() => expect(select.value).toBe('av1'))
    select.value = 'vp9'
    select.dispatchEvent(new Event('change'))
    await Promise.resolve()
    expect(select.value).toBe('av1')
  })

  it('updates multiple selection without losing the other selected options', () => {
    const [value, change] = createSignal(['a', 'c'])
    const options = ['a', 'b', 'c'].map((key) =>
      jsx('option', { value: key }, key)
    )
    mount(() =>
      jsx('select', { multiple: true, value: value(), children: options })
    )
    const select = container.querySelector('select')!
    const selected = () =>
      Array.from(select.options)
        .filter((option) => option.selected)
        .map((option) => option.value)
    expect(selected()).toEqual(['a', 'c'])
    change(['b', 'c'])
    expect(selected()).toEqual(['b', 'c'])
  })

  it('restores rejected edits and respects accepted and uncontrolled input', async () => {
    function Field() {
      const [value, set] = useState('8')
      return jsx('input', {
        value,
        onChange: (event: Event) =>
          set((event.target as HTMLInputElement).value.replace(/\D/g, ''))
      })
    }
    mount(() => [
      jsx(Field),
      jsx('input', { type: 'checkbox', checked: false, onChange: () => {} }),
      jsx('textarea')
    ])
    const [field, checkbox] = container.querySelectorAll('input')
    const textarea = container.querySelector('textarea')!
    field.value = '8a'
    field.dispatchEvent(new Event('input'))
    checkbox.checked = true
    checkbox.dispatchEvent(new Event('change'))
    textarea.value = 'free'
    textarea.dispatchEvent(new Event('input'))
    await Promise.resolve()
    expect(field.value).toBe('8')
    expect(checkbox.checked).toBe(false)
    expect(textarea.value).toBe('free')
    field.value = '82'
    field.dispatchEvent(new Event('input'))
    await Promise.resolve()
    expect(field.value).toBe('82')
  })

  it('blocks script URLs on mount and update without rewriting safe links', () => {
    const [url, change] = createSignal('\u0001 \tJaVa\nScRi\rPt:')
    mount(() => [
      jsx('a', { href: url() }),
      jsx('img', { src: url() }),
      jsx('form', { action: url() }),
      jsx('button', { formAction: url() }),
      jsx('svg', { children: jsx('use', { xlinkHref: url() }) })
    ])
    const read = () => [
      container.querySelector('a')!.getAttribute('href'),
      container.querySelector('img')!.getAttribute('src'),
      container.querySelector('form')!.getAttribute('action'),
      container.querySelector('button')!.getAttribute('formaction'),
      container
        .querySelector('use')!
        .getAttributeNS('http://www.w3.org/1999/xlink', 'href')
    ]
    const blocked = Array(5).fill('about:blank')
    expect(read()).toEqual(blocked)
    change('/safe?scheme=javascript:')
    expect(read()).toEqual(Array(5).fill('/safe?scheme=javascript:'))
    change('javascript:')
    expect(read()).toEqual(blocked)
  })

  it('starts an uncontrolled field with its default and keeps the edits', () => {
    const [name, setName] = createSignal<string | undefined>('Lobby')
    mount(() => [
      jsx('input', { defaultValue: name() }, 'text'),
      jsx('textarea', { defaultValue: 'Notes' }, 'area'),
      jsx('input', { type: 'checkbox', defaultChecked: true }, 'box')
    ])
    const [text, box] = container.querySelectorAll('input')
    expect(text.value).toBe('Lobby')
    expect(container.querySelector('textarea')?.value).toBe('Notes')
    expect(box.checked).toBe(true)

    text.value = 'Edited'
    setName('Office')
    expect(text.value).toBe('Edited')
  })

  it('prefers the value of a controlled field to its default', () => {
    mount(() => jsx('input', { value: 'Now', defaultValue: 'Before' }))
    expect(container.querySelector('input')?.value).toBe('Now')
  })

  it('writes autofocus only for a field that asks for it', () => {
    mount(() => [
      jsx('input', { autoFocus: false }),
      jsx('input', { autoFocus: true })
    ])
    const fields = [...container.querySelectorAll('input')]
    expect(fields.map((field) => field.hasAttribute('autofocus'))).toEqual([
      false,
      true
    ])
  })

  it('retains the focused field and its selection during input', async () => {
    function Input() {
      const [value, setValue] = useState('')
      return jsx('input', {
        value,
        onChange: (e: Event) => setValue((e.target as HTMLInputElement).value)
      })
    }
    mount(() => jsx(Input))
    const input = container.querySelector('input')!
    input.focus()
    input.value = 'abc'
    input.setSelectionRange(1, 1)
    input.dispatchEvent(new Event('input'))
    await Promise.resolve()
    expect(input).toBe(document.activeElement)
    expect(input.selectionStart).toBe(1)
  })

  it('reorders keyed nodes and disposes only removed owners', () => {
    const removed = vi.fn()
    const [items, setItems] = createSignal(['first', 'second'])
    const Item = toReact<{ label: string }>((read) => {
      const label = read().label
      onCleanup(() => removed(label))
      return document.createTextNode(label)
    })
    mount(() => items().map((label) => jsx(Item, { label }, label)))
    const first = container.firstChild
    setItems(['second', 'first'])
    expect(container.lastChild).toBe(first)
    expect(removed).not.toHaveBeenCalled()
    setItems(['second'])
    expect(removed).toHaveBeenCalledExactlyOnceWith('first')
    expect(container.textContent).toBe('second')
  })

  it('batches independent hook slots and ignores cancelled updates', () => {
    const renders: string[] = []
    let increment!: () => void
    let select!: (tab: string) => void
    function Panel() {
      const [tab, setTab] = useState('online')
      const [count, add] = useReducer(
        (n: number, delta: number) => n + delta,
        0
      )
      select = setTab
      increment = () => add(1)
      const label = tab + count
      renders.push(label)
      return label
    }
    mount(() => jsx(Panel))
    flushSync(() => {
      select('away')
      select('online')
    })
    expect(renders).toEqual(['online0'])
    flushSync(() => {
      select('offline')
      increment()
      increment()
    })
    expect(renders).toEqual(['online0', 'offline2'])
    expect(container.textContent).toBe('offline2')
    increment()
    dispose?.()
    dispose = undefined
    flushSync()
    expect(renders).toHaveLength(2)
  })

  it('runs updated effects even when the rendered element is cached', () => {
    const calls: string[] = []
    const [tab, change] = createSignal('online')
    const button = jsx('button', { children: 'Users' })
    function Tabs({ value }: Props) {
      useLayoutEffect(() => {
        calls.push('open ' + String(value))
        return () => {
          calls.push('close ' + String(value))
        }
      }, [value])
      return button
    }
    mount(() => jsx(Tabs, { value: tab() }))
    const original = container.firstChild
    change('away')
    expect(container.firstChild).toBe(original)
    dispose?.()
    dispose = undefined
    expect(calls).toEqual([
      'open online',
      'close online',
      'open away',
      'close away'
    ])
  })

  it('preserves a keyed input across single, list and empty children', () => {
    const [mode, change] = createSignal('single')
    const released = vi.fn()
    function Field({ value }: Props) {
      useLayoutEffect(() => released, [])
      return jsx('input', { value })
    }
    mount(() => {
      const input = jsx(Field, { value: mode() }, 'editor')
      if (mode() === 'empty') return null
      return mode() === 'list' ? [null, input, 'label'] : input
    })
    const original = container.querySelector('input')!
    original.focus()
    change('list')
    expect(container.querySelector('input')).toBe(original)
    expect(original.value).toBe('list')
    expect(document.activeElement).toBe(original)
    change('single')
    expect(container.firstChild).toBe(original)
    expect(document.activeElement).toBe(original)
    expect(released).not.toHaveBeenCalled()
    change('empty')
    expect(original.isConnected).toBe(false)
    expect(released).toHaveBeenCalledTimes(1)
    change('single')
    expect(container.querySelector('input')).not.toBe(original)
  })

  it('reuses JSX props without mutating keyed or defaulted inputs', () => {
    const plain = Object.freeze({ title: 'title' })
    const keyed = Object.freeze({ key: 'id', title: 'title' })
    const view = Object.assign(() => null, { defaultProps: { open: true } })
    expect(jsx('div', plain).props).toBe(plain)
    expect(jsx('div', keyed).props).toEqual(plain)
    expect(jsx(view, plain).props).toEqual({ ...plain, open: true })
    expect(keyed.key).toBe('id')
  })

  it('registers child panels before their group and its container measure them', () => {
    const [size, setSize] = createSignal(10)
    const calls: string[] = []
    const Registry = createContext('panel')
    function Panel({ id, size }: Props) {
      const label = useContext(Registry)
      useLayoutEffect(() => {
        calls.push(label + String(id))
      }, [size])
      return jsx('div')
    }
    function Group({ size }: Props) {
      useLayoutEffect(() => {
        calls.push('group')
      }, [size])
      return jsx(Registry.Provider, {
        value: 'panel',
        children: [jsx(Panel, { id: 1, size }), jsx(Panel, { id: 2, size })]
      })
    }
    function Room({ size }: Props) {
      useLayoutEffect(() => {
        calls.push('room')
      }, [size])
      return jsx(Group, { size })
    }
    mount(() => jsx(Room, { size: size() }))
    expect(calls).toEqual(['panel1', 'panel2', 'group', 'room'])
    calls.length = 0
    setSize(20)
    expect(calls).toEqual(['panel1', 'panel2', 'group', 'room'])
  })

  it('disconnects layout effects under a hidden outer boundary and reconnects after insertion', () => {
    const [loading, hide] = createSignal(false)
    const pending = new Promise<void>(() => {})
    const unsubscribe = vi.fn()
    const subscribe = vi.fn(() => unsubscribe)
    const events: string[] = []
    function Canvas() {
      useSyncExternalStore(subscribe, () => true)
      useLayoutEffect(() => {
        events.push(
          container.querySelector('canvas')?.isConnected
            ? 'attached'
            : 'detached'
        )
        return () => {
          events.push('cleanup')
        }
      }, [])
      useEffect(() => {
        events.push('start')
        return () => {
          events.push('stop')
        }
      }, [])
      return jsx('canvas')
    }
    function Data() {
      if (loading()) throw pending
      return null
    }
    act(() =>
      mount(() =>
        jsx(Suspense, {
          fallback: 'loading',
          children: [jsx(Suspense, { children: jsx(Canvas) }), jsx(Data)]
        })
      )
    )
    expect(events).toEqual(['attached', 'start'])
    act(() => hide(true))
    expect(container.textContent).toBe('loading')
    expect(events).toEqual(['attached', 'start', 'cleanup'])
    act(() => hide(false))
    expect(events).toEqual(['attached', 'start', 'cleanup', 'attached'])
    act(() => hide(true))
    expect(subscribe).toHaveBeenCalledOnce()
    expect(unsubscribe).not.toHaveBeenCalled()
    dispose?.()
    expect(unsubscribe).toHaveBeenCalledOnce()
    dispose = undefined
    expect(events).toEqual([
      'attached',
      'start',
      'cleanup',
      'attached',
      'cleanup',
      'stop'
    ])
  })

  it('defers a queued canvas effect while Suspense hides the workspace', async () => {
    const [loading, hide] = createSignal(false)
    let finish!: () => void
    const ready = new Promise<void>((resolve) => {
      finish = resolve
    })
    const connected: boolean[] = []
    const outside = vi.fn()
    function Canvas() {
      useEffect(() => {
        connected.push(!!container.querySelector('canvas')?.isConnected)
      }, [])
      return jsx('canvas')
    }
    function Data() {
      if (loading()) use(ready)
      return null
    }
    function Sibling() {
      useEffect(outside, [])
      return null
    }
    mount(() => [
      jsx(Suspense, {
        fallback: 'loading',
        children: [jsx(Suspense, { children: jsx(Canvas) }), jsx(Data)]
      }),
      jsx(Sibling)
    ])
    expect(container.querySelector('canvas')).toBeTruthy()
    hide(true)
    expect(container.textContent).toBe('loading')
    await vi.waitFor(() => expect(outside).toHaveBeenCalledOnce())
    expect(connected).toEqual([])
    finish()
    await vi.waitFor(() => expect(connected).toEqual([true]))
  })

  it('hands Escape to a newly opened layer before the next input task', async () => {
    const dismiss = vi.fn()
    function Dialog() {
      const [open, setOpen] = useState(false)
      const [top, setTop] = useState(false)
      // Registering the new layer causes a second commit of the key handlers.
      useEffect(() => {
        setTop(open)
      }, [open])
      useEffect(() => {
        const escape = (event: KeyboardEvent) => {
          if (event.key === 'Escape') dismiss(top ? 'menu' : 'dialog')
        }
        document.addEventListener('keydown', escape, true)
        return () => document.removeEventListener('keydown', escape, true)
      }, [top])
      return jsx('button', { onClick: () => setOpen(true) })
    }
    mount(() => jsx(Dialog))
    const escape = () =>
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await vi.waitFor(() => {
      escape()
      expect(dismiss).toHaveBeenCalledWith('dialog')
    })
    dismiss.mockClear()
    container.querySelector('button')!.click()
    // Drain microtasks without giving the normal task scheduler a turn.
    for (let i = 0; i < 12; i++) await Promise.resolve()
    escape()
    expect(dismiss.mock.calls).toEqual([['menu']])
  })

  it('settles effects caused by a native Solid click before the next task', async () => {
    const effect = vi.fn()
    const Menu = fromReact(({ open }: { open: boolean }) => {
      const [shown, setShown] = useState(false)
      useEffect(() => {
        setShown(open)
      }, [open])
      useEffect(() => {
        effect(shown)
      }, [shown])
      return null as never
    })
    const [open, setOpen] = createSignal(false)
    dispose = render(
      () =>
        createComponent(Menu, {
          get open() {
            return open()
          }
        }),
      container
    )
    await vi.waitFor(() => expect(effect).toHaveBeenCalledWith(false))
    effect.mockClear()
    // happy-dom does not expose the event being handled.
    vi.stubGlobal('event', new MouseEvent('click'))
    try {
      setOpen(true)
    } finally {
      vi.unstubAllGlobals()
    }
    // Drain microtasks without giving the normal task scheduler a turn.
    for (let i = 0; i < 12; i++) await Promise.resolve()
    expect(effect.mock.calls).toEqual([[true]])
  })

  it('lets tasks run while the effects of a click keep updating the state', async () => {
    let yielded = false
    let starved = false
    let deadline = Infinity
    const Feedback = fromReact(({ running }: { running: boolean }) => {
      const [step, setStep] = useState(0)
      useEffect(() => {
        if (!running || yielded) return
        starved = performance.now() > deadline
        if (!starved) setStep(step + 1)
      }, [running, step])
      return null as never
    })
    const [running, setRunning] = createSignal(false)
    dispose = render(
      () =>
        createComponent(Feedback, {
          get running() {
            return running()
          }
        }),
      container
    )
    // Browsers keep exposing the event in the microtasks after its listener.
    vi.stubGlobal('event', new MouseEvent('click'))
    try {
      deadline = performance.now() + 500
      setRunning(true)
      await new Promise((resolve) => setTimeout(resolve))
      yielded = true
    } finally {
      vi.unstubAllGlobals()
    }
    expect(starved).toBe(false)
  })

  it('yields between passive effects that trigger further updates', async () => {
    const events: string[] = []
    function Preview() {
      const [step, setStep] = useState(0)
      useLayoutEffect(() => {
        events.push('layout ' + step)
      }, [step])
      useEffect(() => {
        events.push('effect ' + step)
        if (step === 0) setStep(1)
      }, [step])
      return null
    }
    mount(() => jsx(Preview))
    await Promise.resolve()
    expect(events).toEqual(['layout 0'])
    await vi.waitFor(() =>
      expect(events).toEqual(['layout 0', 'effect 0', 'layout 1', 'effect 1'])
    )
  })

  it('hides and restores Activity children without application CSS', () => {
    const [mode, setMode] = createSignal('visible')
    mount(() => jsx(Activity, { mode: mode(), children: jsx('input') }))
    const field = container.querySelector('input')!
    field.value = 'draft'
    expect(field.parentElement?.style.display).toBe('contents')
    setMode('hidden')
    expect(field.parentElement?.style.display).toBe('none')
    setMode('visible')
    expect(field.parentElement?.style.display).toBe('contents')
    expect(container.querySelector('input')?.value).toBe('draft')
  })

  it('updates a portal from context and cleans up refs and effects', async () => {
    const context = createContext('initial')
    const target = document.createElement('aside')
    const acquire = vi.fn()
    const release = vi.fn()
    const detach = vi.fn()
    const ref = () => detach
    const [value, set] = createSignal('a')
    function Consumer() {
      const current = useContext(context)
      useEffect(() => {
        acquire(current)
        return () => release(current)
      }, [current])
      return createPortal(jsx('span', { ref, children: current }), target)
    }
    mount(() =>
      jsx(context.Provider, { value: value(), children: jsx(Consumer) })
    )
    await vi.waitFor(() => expect(acquire).toHaveBeenCalledWith('a'))
    expect(target.firstElementChild).toHaveProperty('style.display', 'contents')
    expect(target.textContent).toBe('a')
    set('b')
    await vi.waitFor(() => expect(acquire).toHaveBeenCalledWith('b'))
    expect(target.textContent).toBe('b')
    expect(release).toHaveBeenCalledWith('a')
    dispose?.()
    dispose = undefined
    expect(detach).toHaveBeenCalledTimes(1)
    expect(release).toHaveBeenCalledWith('b')
    expect(target.childNodes).toHaveLength(0)
  })

  it('keeps a newly opened listbox outside the hidden background of a modal', () => {
    const target = document.createElement('div')
    const background = target.appendChild(document.createElement('main'))
    const detached = document.createDocumentFragment()
    const [open, setOpen] = createSignal(false)
    function Menu() {
      const option = jsx('div', { role: 'option', children: 'Speaker' })
      // A closed Radix Select keeps its options in a detached portal.
      return open()
        ? jsx('div', { role: 'listbox', children: option })
        : createPortal(option, detached)
    }
    mount(() => createPortal(jsx(Menu), target))
    expect(detached.textContent).toBe('Speaker')
    for (const child of target.children)
      child.setAttribute('aria-hidden', 'true')
    setOpen(true)
    const option = target.querySelector('[role=option]')!
    expect(option.textContent).toBe('Speaker')
    expect(option.closest('[aria-hidden=true]')).toBeNull()
    expect(background.getAttribute('aria-hidden')).toBe('true')
    setOpen(false)
    expect(Array.from(target.childNodes)).toEqual([background])
    expect(background.getAttribute('aria-hidden')).toBe('true')
    expect(detached.textContent).toBe('Speaker')
  })

  it('retains focus as siblings are added and removed inside a portal', () => {
    const target = document.body.appendChild(document.createElement('aside'))
    const [showHint, setShowHint] = createSignal(false)
    try {
      mount(() =>
        createPortal([jsx('input'), showHint() && jsx('small')], target)
      )
      const input = target.querySelector('input')!
      input.focus()
      setShowHint(true)
      expect(target.querySelector('small')).not.toBeNull()
      expect(document.activeElement).toBe(input)
      setShowHint(false)
      expect(target.querySelector('small')).toBeNull()
      expect(document.activeElement).toBe(input)
    } finally {
      target.remove()
    }
  })

  it('captures focus and pointer events through nested menu portals', () => {
    const parent = document.createElement('div')
    const popup = document.createElement('div')
    const events: string[] = []
    const capture = (event: Event) => {
      events.push((event.currentTarget as Element).id + ':' + event.type)
    }
    const handlers = {
      onFocusCapture: capture,
      onBlurCapture: capture,
      onPointerDownCapture: capture
    }
    mount(() =>
      jsx('div', {
        ...handlers,
        id: 'root',
        children: createPortal(
          jsx('div', {
            ...handlers,
            id: 'menu',
            children: createPortal(
              jsx('button', { ...handlers, id: 'item' }),
              popup
            )
          }),
          parent
        )
      })
    )
    const item = popup.querySelector('button')!
    for (const type of ['focusin', 'pointerdown', 'focusout']) {
      item.dispatchEvent(new Event(type, { bubbles: true }))
      expect(events.splice(0)).toEqual([
        'root:' + type,
        'menu:' + type,
        'item:' + type
      ])
    }
  })

  it('respects a changed capture handler and stopPropagation across a portal', () => {
    const popup = document.createElement('div')
    const [block, setBlock] = createSignal(false)
    const press = vi.fn()
    const stop = (event: Event) => event.stopPropagation()
    mount(() =>
      jsx('div', {
        onPointerDownCapture: block() ? stop : undefined,
        children: createPortal(jsx('button', { onPointerDown: press }), popup)
      })
    )
    const item = popup.querySelector('button')!
    const click = () =>
      item.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    click()
    setBlock(true)
    click()
    expect(press).toHaveBeenCalledTimes(1)
    setBlock(false)
    click()
    expect(press).toHaveBeenCalledTimes(2)
  })

  it('captures only once when the portal target is inside the parent', () => {
    const focus = vi.fn()
    const [target, setTarget] = createSignal<Element>()
    mount(() =>
      jsx('div', {
        onFocusCapture: focus,
        children: [
          jsx('section'),
          target() && createPortal(jsx('button'), target()!)
        ]
      })
    )
    setTarget(container.querySelector('section')!)
    container
      .querySelector('button')!
      .dispatchEvent(new Event('focusin', { bubbles: true }))
    expect(focus).toHaveBeenCalledTimes(1)
  })

  it.each(['mount', 'click'])(
    'registers a slider thumb before its ref update reads the collection on %s',
    async (mode) => {
      const items: Element[] = []
      function Item({ register }: Props) {
        useEffect(() => {
          items.push(container.querySelector('span')!)
        }, [])
        return jsx('span', { 'data-radix-collection-item': '', ref: register })
      }
      function Slider() {
        const [thumb, setThumb] = useState<Element | null>(null)
        const index = useMemo(() => thumb && items.indexOf(thumb), [thumb])
        return [jsx(Item, { register: setThumb }), index]
      }
      function Panel() {
        const [open, setOpen] = useState(mode === 'mount')
        return open
          ? jsx(Slider)
          : jsx('button', { onClick: () => setOpen(true) })
      }
      mount(() => jsx(Panel))
      if (mode === 'click') container.querySelector('button')!.click()
      await vi.waitFor(() => expect(items).toHaveLength(1))
      expect(container.textContent).toBe('0')
    }
  )

  it('publishes ordinary refs and layout updates while collection items wait', async () => {
    const registered = vi.fn()
    function Measured() {
      const [width, setWidth] = useState(0)
      useLayoutEffect(() => setWidth(320), [])
      useEffect(registered, [])
      return width
    }

    function WithRef() {
      const [node, setNode] = useState<Element | null>(null)
      return jsx('span', {
        'data-radix-collection-item': '',
        ref: setNode,
        children: node?.tagName
      })
    }

    function ValueTarget() {
      const [node, setNode] = useState<Element | null>(null)
      return jsx('div', { ref: setNode, children: node?.tagName })
    }

    mount(() => [jsx(WithRef), jsx(Measured), jsx(ValueTarget)])
    await Promise.resolve()
    await Promise.resolve()
    expect(container.textContent).toBe('320DIV')
    expect(registered).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(container.textContent).toBe('SPAN320DIV'))
  })

  it('coalesces a ref update with a later layout update to the same cell', async () => {
    const effect = vi.fn()
    function Panel() {
      const [count, setCount] = useState(0)
      const register = useMemo(
        () => (node: Element | null) => {
          if (node) setCount((value) => value + 1)
        },
        []
      )
      useLayoutEffect(() => setCount((value) => value + 1), [])
      useEffect(effect, [])
      return jsx('span', {
        'data-radix-collection-item': '',
        ref: register,
        children: count
      })
    }
    mount(() => jsx(Panel))
    await Promise.resolve()
    expect(container.textContent).toBe('2')
    await vi.waitFor(() => expect(effect).toHaveBeenCalledOnce())
    expect(container.textContent).toBe('2')
  })

  it('publishes an ordinary ref on flushSync without running passive effects', () => {
    const effect = vi.fn()
    function Panel() {
      const [node, setNode] = useState<Element | null>(null)
      useEffect(effect, [])
      return jsx('span', { ref: setNode, children: node?.tagName })
    }
    mount(() => jsx(Panel))
    flushSync()
    expect(container.textContent).toBe('SPAN')
    expect(effect).not.toHaveBeenCalled()
  })

  describe('collection items', () => {
    // Like a Radix slider thumb: its index is computed once, from a collection
    // that a passive effect fills.
    const items: Element[] = []
    function Item({ register }: Props) {
      useEffect(() => {
        const item = container.querySelector('span')!
        items.push(item)
        return () => void items.splice(items.indexOf(item), 1)
      }, [])
      return jsx('span', { 'data-radix-collection-item': '', ref: register })
    }
    function Slider() {
      const [thumb, setThumb] = useState<Element | null>(null)
      const index = useMemo(() => thumb && items.indexOf(thumb), [thumb])
      return [jsx(Item, { register: setThumb }), index]
    }

    it('registers an item before flushSync publishes its ref', () => {
      mount(() => jsx(Slider))
      flushSync()
      expect(container.textContent).toBe('0')
    })

    it('registers an item before act publishes its ref', () => {
      act(() => mount(() => jsx(Slider)))
      expect(container.textContent).toBe('0')
    })

    it('publishes the ref even when an effect fails during flushSync', () => {
      function Broken() {
        useEffect(() => {
          throw new Error('broken effect')
        }, [])
        return null
      }
      mount(() => [jsx(Broken), jsx(Slider)])
      expect(() => flushSync()).toThrow('broken effect')
      expect(container.textContent).toBe('0')
    })

    // Such a commit has attached the thumb, but not queued its registration.
    it.each(['layout effect', 'ref'])(
      'leaves an item to the scheduler when a %s calls flushSync',
      async (source) => {
        function Flusher({ children }: Props) {
          useLayoutEffect(() => {
            if (source === 'layout effect') flushSync()
          }, [])
          return children
        }
        const flushRef = (node: unknown) => {
          if (node && source === 'ref') flushSync()
        }
        function Thumb({ register }: Props) {
          useEffect(() => {
            const item = container.querySelector('span')!
            items.push(item)
            return () => void items.splice(items.indexOf(item), 1)
          }, [])
          return [
            jsx('span', { 'data-radix-collection-item': '', ref: register }),
            jsx('i', { ref: flushRef }),
            jsx(Flusher)
          ]
        }
        function Slider() {
          const [thumb, setThumb] = useState<Element | null>(null)
          const index = useMemo(() => thumb && items.indexOf(thumb), [thumb])
          return [jsx(Thumb, { register: setThumb }), index]
        }
        mount(() => jsx(Slider))
        await vi.waitFor(() => expect(container.textContent).not.toBe(''))
        expect(container.textContent).toBe('0')
      }
    )

    it('leaves passive effects queued once no item waits for them', () => {
      const effect = vi.fn()
      let replace!: (value: unknown) => void
      function Replaced() {
        const [node, setNode] = useState<unknown>(null)
        replace = setNode
        useEffect(effect, [])
        return jsx('b', {
          'data-radix-collection-item': '',
          ref: setNode,
          children: typeof node === 'string' ? node : ''
        })
      }
      mount(() => jsx(Replaced))
      replace('replaced')
      flushSync()
      expect(container.textContent).toBe('replaced')
      expect(effect).not.toHaveBeenCalled()
    })

    it('waits for the registration while a boundary is hidden', async () => {
      let suspend!: (value: boolean) => void
      let finish!: (value: string) => void
      const loading = new Promise<string>((resolve) => (finish = resolve))
      function Status() {
        const [suspended, setSuspended] = useState(false)
        suspend = setSuspended
        return suspended ? use(loading) : ''
      }
      mount(() =>
        jsx(Suspense, {
          fallback: 'loading',
          children: [jsx(Slider), jsx(Status)]
        })
      )
      suspend(true)
      await vi.waitFor(() => expect(container.textContent).toBe('loading'))
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(items).toHaveLength(0)

      finish('ready')
      await vi.waitFor(() => expect(container.textContent).toBe('0ready'))
    })
  })

  it('coalesces ref detach and attach without a feedback loop', async () => {
    let count = 0
    function Dialog() {
      const [node, setNode] = useState<Element | null>(null)
      if (++count > 4) throw new Error('Unstable ref')
      return jsx('div', {
        ref: (el: Element | null) => setNode(el),
        children: node?.tagName
      })
    }
    mount(() => jsx(Dialog))
    await Promise.resolve()
    await Promise.resolve()
    expect(container.textContent).toBe('DIV')
    expect(count).toBe(2)
  })

  it('shows a fallback while a lazy page loads and commits only once', async () => {
    const effect = vi.fn()
    const Page = () => {
      useLayoutEffect(effect, [])
      return 'loaded'
    }
    let resolve!: (data: { default: typeof Page }) => void
    const load = vi.fn(
      () =>
        new Promise<{ default: typeof Page }>((next) => {
          resolve = next
        })
    )
    const Lazy = lazy(load)
    mount(() => jsx(Suspense, { fallback: 'loading', children: jsx(Lazy) }))
    expect(container.textContent).toBe('loading')
    expect(effect).not.toHaveBeenCalled()
    resolve({ default: Page })
    await vi.waitFor(() => expect(container.textContent).toBe('loaded'))
    expect(load).toHaveBeenCalledTimes(1)
    expect(effect).toHaveBeenCalledTimes(1)
  })

  it('unsubscribes external stores and supports synchronous reads', () => {
    let number = 1
    const unsubscribe = vi.fn()
    let update!: () => void
    const subscribe = (listener: () => void) => {
      update = listener
      return unsubscribe
    }
    const Subscriber = () => useSyncExternalStore(subscribe, () => number)
    mount(() => jsx(Subscriber))
    expect(container.textContent).toBe('1')
    flushSync(() => {
      number = 2
      update()
    })
    expect(container.textContent).toBe('2')
    dispose?.()
    dispose = undefined
    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })

  it.each(['render', 'effect', 'cleanup', 'unmount'])(
    'handles %s exceptions under a class boundary',
    async (phase) => {
      class Boundary extends Component {
        static getDerivedStateFromError() {
          return { failed: true }
        }
        render() {
          return this.state.failed ? 'handled' : this.props.children
        }
      }
      const [id, next] = createSignal(0)
      const ready = vi.fn()
      function Fault() {
        const value = id()
        useEffect(() => {
          if (phase === 'effect') throw new Error('unavailable')
          ready()
          return () => {
            if (phase === 'cleanup' || phase === 'unmount')
              throw new Error('unavailable')
          }
        }, [value])
        if (phase === 'render') throw new Error('unavailable')
        return 'content'
      }
      mount(() =>
        jsx(Boundary, {
          children: phase === 'unmount' && id() ? null : jsx(Fault)
        })
      )
      if (phase === 'cleanup' || phase === 'unmount') {
        await vi.waitFor(() => expect(ready).toHaveBeenCalled())
        next(1)
      }
      await vi.waitFor(() => expect(container.textContent).toBe('handled'))
    }
  )

  it('keeps one Solid lazy route while its parameters change', async () => {
    const [id, change] = createSignal('a')
    const load = vi.fn(async () => ({ default: (p: { id: string }) => p.id }))
    const Page = lazyRoute(load)
    mount(() =>
      jsx(Suspense, { fallback: 'waiting', children: jsx(Page, { id: id() }) })
    )
    expect(container.textContent).toBe('waiting')
    await vi.waitFor(() => expect(container.textContent).toBe('a'))
    change('b')
    expect(container.textContent).toBe('b')
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('cleans up layout effects before passive effects installed on an earlier render', () => {
    const order: string[] = []
    function PortalHost() {
      const [ready, setReady] = useState(false)
      useEffect(() => {
        setReady(true)
        return () => {
          order.push('passive')
        }
      }, [])
      useLayoutEffect(() => {
        if (ready)
          return () => {
            order.push('layout')
          }
      }, [ready])
      return null
    }
    act(() => mount(() => jsx(PortalHost)))
    dispose?.()
    dispose = undefined
    expect(order).toEqual(['layout', 'passive'])
  })

  it('runs shared cleanup callbacks for every registration', () => {
    const cleanup = vi.fn()
    function Listeners() {
      useLayoutEffect(() => cleanup, [])
      useLayoutEffect(() => cleanup, [])
      return null
    }
    mount(() => jsx(Listeners))
    dispose?.()
    dispose = undefined
    expect(cleanup).toHaveBeenCalledTimes(2)
  })

  it('requires the explicit HTML prop to insert markup', () => {
    const html = '<strong>content</strong>'
    mount(() => [
      jsx('section', { innerHTML: html }),
      jsx('aside', { dangerouslySetInnerHTML: { __html: html } })
    ])
    expect(container.querySelector('section strong')).toBeNull()
    expect(container.querySelector('aside strong')?.textContent).toBe('content')
  })

  it('keeps OpenSpace layers when chat updates on entry and becomes empty', () => {
    const Core = createContext({ connected: false, messages: [] as string[] })
    const [session, setSession] = createSignal({
      connected: false,
      messages: [] as string[]
    })
    function Chat() {
      const { messages } = useContext(Core)
      return jsx(Fragment, {
        children: messages.map((text) => jsx('span', { children: text }))
      })
    }
    function Floor() {
      const { connected } = useContext(Core)
      return jsx('div', {
        id: 'openspace',
        'data-connected': connected,
        children: jsx(Chat)
      })
    }
    mount(() => jsx(Core.Provider, { value: session(), children: jsx(Floor) }))
    const host = container.querySelector('#openspace')!
    // The OpenSpace controller creates these outside the JSX tree.
    const layers = ['canvas', 'div', 'div', 'canvas', 'div'].map((tag) =>
      document.createElement(tag)
    )
    host.append(...layers)
    setSession({ connected: true, messages: [] })
    expect(host.getAttribute('data-connected')).toBe('true')
    expect(Array.from(host.children)).toEqual(layers)
    setSession({ connected: true, messages: ['hello'] })
    expect(host.textContent).toBe('hello')
    setSession({ connected: true, messages: [] })
    expect(host.textContent).toBe('')
    expect(container.querySelector('#openspace')).toBe(host)
    expect(Array.from(host.children)).toEqual(layers)
  })

  it('preserves a nested portal when its host attributes change', () => {
    const [open, setOpen] = createSignal(false)
    function Drawer() {
      const [target, setTarget] = useState<Element | null>(null)
      return [
        jsx('div', { ref: setTarget, 'data-open': open() }),
        target && createPortal(jsx('button', { children: 'Inside' }), target)
      ]
    }
    mount(() => jsx(Drawer))
    flushSync()
    expect(container.textContent).toBe('Inside')
    setOpen(true)
    expect(container.firstElementChild?.getAttribute('data-open')).toBe('true')
    expect(container.textContent).toBe('Inside')
  })
})
