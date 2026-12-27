import {
  Component,
  createContext,
  createRef,
  memo,
  PureComponent,
  type Ref,
  useContext
} from 'react'
import { flushSync } from 'react-dom'
import { expect, it, vi } from 'vitest'
import { mount } from './mount'

it('memo compares each prop with Object.is', () => {
  const renders: number[] = []
  const Label = memo(({ value }: { value: number }) => {
    renders.push(value)
    return String(value)
  })
  const { rerender } = mount(<Label value={NaN} />)
  rerender(<Label value={NaN} />)
  rerender(<Label value={0} />)
  rerender(<Label value={-0} />)
  expect(renders).toEqual([NaN, 0, -0])
})

it('memo uses the supplied comparator for new prop objects', () => {
  type Props = { item: { name: string } }
  const renders = vi.fn()
  const Label = memo(
    ({ item }: Props) => {
      renders()
      return item.name
    },
    (prev, next) => prev.item.name === next.item.name
  )
  const { container, rerender } = mount(<Label item={{ name: 'A' }} />)
  rerender(<Label item={{ name: 'A' }} />)
  expect(renders).toHaveBeenCalledOnce()
  rerender(<Label item={{ name: 'B' }} />)
  expect(container.textContent).toBe('B')
  expect(renders).toHaveBeenCalledTimes(2)
})

it('memo reattaches a changed ref even when the custom comparator returns true', () => {
  const compare = vi.fn(() => true)
  const Field = memo(
    ({ ref }: { ref?: Ref<HTMLInputElement> }) => <input ref={ref} />,
    compare
  )
  const first = createRef<HTMLInputElement>()
  const second = createRef<HTMLInputElement>()
  const { container, rerender } = mount(<Field ref={first} />)
  const node = container.querySelector('input')!
  expect(first.current).toBe(node)
  rerender(<Field ref={second} />)
  expect(first.current).toBeNull()
  expect(second.current).toBe(node)
  expect(compare).toHaveBeenCalledOnce()
})

it('memo treats omitted and null refs as the same attachment', () => {
  const Label = memo(
    ({ label }: { label: string; ref?: Ref<HTMLSpanElement> }) => (
      <span>{label}</span>
    ),
    () => true
  )
  const { container, rerender } = mount(<Label label="A" />)
  rerender(<Label label="B" ref={null} />)
  expect(container.textContent).toBe('A')
})

it('PureComponent skips shallowly equal props and state but still commits callbacks', () => {
  const renders: string[] = []
  class Counter extends PureComponent<{ name: string }, { count: number }> {
    state = { count: 0 }
    render() {
      const label = this.props.name + this.state.count
      renders.push(label)
      return label
    }
  }
  const ref = createRef<Counter>()
  const done = vi.fn()
  const { rerender } = mount(<Counter ref={ref} name="A" />)
  rerender(<Counter ref={ref} name="A" />)
  flushSync(() => ref.current!.setState({ count: 0 }, done))
  expect(done).toHaveBeenCalledOnce()
  flushSync(() => ref.current!.setState({ count: 1 }))
  rerender(<Counter ref={ref} name="B" />)
  expect(renders).toEqual(['A0', 'A1', 'B1'])
})

it('forceUpdate renders the latest props while bypassing shouldComponentUpdate', () => {
  const checks = vi.fn(() => false)
  class Label extends Component<{ text: string }> {
    shouldComponentUpdate = checks
    render() {
      return this.props.text
    }
  }
  const ref = createRef<Label>()
  const { container, rerender } = mount(<Label ref={ref} text="A" />)
  rerender(<Label ref={ref} text="B" />)
  expect(container.textContent).toBe('A')
  const done = vi.fn(() => container.textContent)
  flushSync(() => ref.current!.forceUpdate(done))
  expect(checks).toHaveBeenCalledOnce()
  expect(done).toHaveReturnedWith('B')
})

it('runs the class update lifecycle before the state callback and clears the ref on unmount', () => {
  const events: string[] = []
  type Props = { step: number }
  type State = { value: number }
  class Counter extends Component<Props, State> {
    state = { value: 0 }
    componentDidMount() {
      events.push('mount')
    }
    componentDidUpdate(props: Props, state: State) {
      events.push(`previous ${props.step}/${state.value}`)
    }
    componentWillUnmount() {
      events.push('unmount')
    }
    render() {
      return this.state.value
    }
  }
  const ref = createRef<Counter>()
  const { container, rerender, unmount } = mount(<Counter ref={ref} step={2} />)
  rerender(<Counter ref={ref} step={3} />)
  flushSync(() =>
    ref.current!.setState(
      ({ value }, { step }) => ({ value: value + step }),
      () => events.push(`committed ${container.textContent}`)
    )
  )
  unmount()
  expect(ref.current).toBeNull()
  expect(events).toEqual([
    'mount',
    'previous 2/0',
    'previous 3/0',
    'committed 3',
    'unmount'
  ])
})

it('memoized consumers follow the nearest provider through context changes', () => {
  const Name = createContext('default')
  const Label = memo(() => <span>{useContext(Name)}</span>)
  const tree = (value: string) => (
    <>
      <Label />
      <Name.Provider value={value}>
        <Label />
        <Name.Provider value="inner">
          <Name.Consumer>{(name) => <span>{name}</span>}</Name.Consumer>
        </Name.Provider>
      </Name.Provider>
    </>
  )
  const { container, rerender } = mount(tree('A'))
  expect(container.textContent).toBe('defaultAinner')
  rerender(tree('B'))
  expect(container.textContent).toBe('defaultBinner')
})

it('contextType updates a PureComponent even when its props stay equal', () => {
  const Name = createContext('default')
  class Label extends PureComponent {
    static contextType = Name
    declare context: string
    render() {
      return this.context
    }
  }
  const tree = (value: string) => (
    <Name.Provider value={value}>
      <Label />
    </Name.Provider>
  )
  const { container, rerender } = mount(tree('A'))
  expect(container.textContent).toBe('A')
  rerender(tree('B'))
  expect(container.textContent).toBe('B')
})

it('renders matching props and context through a memoized class and a DOM wrapper', () => {
  const Users = createContext<Record<string, { name: string }>>({})
  const renders: string[] = []
  class Label extends PureComponent<{ id: string }> {
    static contextType = Users
    declare context: Record<string, { name: string }>
    render() {
      const name = this.context[this.props.id].name
      renders.push(name)
      return name
    }
  }
  const User = memo(Label)
  const tree = (id: string, name: string) => (
    <Users.Provider value={id ? { [id]: { name } } : {}}>
      <section>{id && <User id={id} />}</section>
    </Users.Provider>
  )
  const { container, rerender } = mount(tree('a', 'Ada'))
  rerender(tree('b', 'Bob'))
  expect(container.textContent).toBe('Bob')
  rerender(tree('b', 'Ben'))
  expect(container.textContent).toBe('Ben')
  rerender(tree('', ''))
  expect(renders).toEqual(['Ada', 'Bob', 'Ben'])
})

it('passes the next context to shouldComponentUpdate and never hides provider changes', () => {
  const Room = createContext('initial')
  const checks: string[] = []
  type Props = { name: string }
  class Label extends Component<Props> {
    static contextType = Room
    declare context: string
    shouldComponentUpdate(_props: Props, _state: unknown, context: string) {
      checks.push(context)
      return context === 'open'
    }
    render() {
      return this.context + '/' + this.props.name
    }
  }
  const label = (room: string, name: string) => (
    <Room.Provider value={room}>
      <Label name={name} />
    </Room.Provider>
  )
  const { container, rerender } = mount(label('open', 'Ada'))
  rerender(label('open', 'Grace'))
  expect(container.textContent).toBe('open/Grace')
  rerender(label('closed', 'Grace'))
  expect(container.textContent).toBe('closed/Grace')
  expect(checks).toEqual(['open', 'closed'])
})
