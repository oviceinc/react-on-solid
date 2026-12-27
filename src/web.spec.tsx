/** @jsxImportSource solid-js */
import {
  createContext,
  createSignal,
  DEV,
  ErrorBoundary,
  getOwner,
  lazy,
  type JSX,
  onCleanup,
  type Owner,
  Suspense,
  useContext
} from 'solid-js'
import { render } from 'solid-js/web'
import { afterEach, expect, it, vi } from 'vitest'

const container = document.createElement('div')
let dispose: (() => void) | undefined
function mount(view: () => JSX.Element) {
  dispose = render(view, container)
}
function unmount() {
  dispose?.()
  dispose = undefined
}
afterEach(unmount)

it('uses the requested Solid build', ({ task }) => {
  expect(Boolean(DEV)).toBe(task.file.projectName === 'development')
})

it('gives each component its own owner', () => {
  const owners: (Owner | null)[] = []
  const View = (props: { children?: JSX.Element }) => {
    owners.push(getOwner())
    return <>{props.children}</>
  }
  mount(() => (
    <View>
      <View />
      <View />
    </View>
  ))
  expect(new Set(owners).size).toBe(3)
  expect(owners[1]?.owner).toBe(owners[2]?.owner)
})

it('runs the body of a component once, whatever it reads', () => {
  const [value, setValue] = createSignal(0)
  const body = vi.fn()
  const View = (props: { value: number }) => {
    body(props.value, value())
    return <p>{props.value}</p>
  }
  mount(() => <View value={value()} />)
  setValue(1)
  expect(container.textContent).toBe('1')
  expect(body.mock.calls).toEqual([[0, 0]])
})

it('follows props that are spread and children that are read lazily', () => {
  const [name, setName] = createSignal('a')
  const [shown, show] = createSignal(false)
  const child = vi.fn(() => 'child')
  const Child = () => <i>{child()}</i>
  const Inner = (props: { name: string; children?: JSX.Element }) => (
    <p title={props.name}>{shown() && props.children}</p>
  )
  const Outer = (props: { name: string; children?: JSX.Element }) => (
    <Inner {...props} />
  )
  mount(() => (
    <Outer name={name()}>
      <Child />
    </Outer>
  ))
  expect(child).not.toHaveBeenCalled()
  setName('b')
  show(true)
  expect(container.innerHTML).toBe('<p title="b"><i>child</i></p>')
})

it('renders functions, lists, text and nothing', () => {
  const [value, setValue] = createSignal('x')
  const Getter = () => value as unknown as JSX.Element
  const first = <b>1</b>
  const last = <b>2</b>
  const List = () => [first, value(), last]
  const Text = () => 'text'
  const Nothing = () => undefined
  mount(() => (
    <>
      <Getter />
      <List />
      <Text />
      <Nothing />
    </>
  ))
  expect(container.innerHTML).toBe('x<b>1</b>x<b>2</b>text')
  setValue('y')
  expect(container.innerHTML).toBe('y<b>1</b>x<b>2</b>text')
})

it('limits a context to the children of its provider', () => {
  const Name = createContext('default')
  const View = () => <i>{useContext(Name)}</i>
  mount(() => (
    <>
      <Name.Provider value="outer">
        <View />
        <Name.Provider value="inner">
          <View />
        </Name.Provider>
        <View />
      </Name.Provider>
      <View />
    </>
  ))
  expect(container.textContent).toBe('outerinnerouterdefault')
})

it('shows the nearest error boundary and recovers on reset', () => {
  const [broken, setBroken] = createSignal(true)
  const View = () => {
    if (broken()) throw new Error('broken')
    return <p>works</p>
  }
  let reset = () => {}
  mount(() => (
    <ErrorBoundary fallback="outer">
      <b>before</b>
      <ErrorBoundary
        fallback={(error: Error, retry) => {
          reset = retry
          return error.message
        }}
      >
        <View />
      </ErrorBoundary>
    </ErrorBoundary>
  ))
  expect(container.innerHTML).toBe('<b>before</b>broken')
  setBroken(false)
  reset()
  expect(container.innerHTML).toBe('<b>before</b><p>works</p>')
})

it('throws an error that no boundary handles', () => {
  const View = (): JSX.Element => {
    throw new Error('unhandled')
  }
  expect(() => mount(() => <View />)).toThrow('unhandled')
})

it('suspends for a lazy component', async () => {
  const View = lazy(async () => ({
    default: (props: { name: string }) => <p>{props.name}</p>
  }))
  mount(() => (
    <Suspense fallback="loading">
      <View name="ready" />
    </Suspense>
  ))
  expect(container.innerHTML).toBe('loading')
  await vi.waitFor(() => expect(container.innerHTML).toBe('<p>ready</p>'))
})

it('cleans up children before their parent', () => {
  const log: string[] = []
  const View = (props: { name: string; children?: JSX.Element }) => {
    const view = <>{props.children}</>
    onCleanup(() => log.push(props.name))
    return view
  }
  mount(() => (
    <View name="parent">
      <View name="a" />
      <View name="b" />
    </View>
  ))
  unmount()
  expect(log).toEqual(['b', 'a', 'parent'])
})
