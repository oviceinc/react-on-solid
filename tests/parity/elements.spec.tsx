import {
  Children,
  Component,
  cloneElement,
  createElement,
  createRef,
  isValidElement,
  type ReactNode
} from 'react'
import { createPortal } from 'react-dom'
import { expect, it } from 'vitest'
import { mount } from './mount'

it('clones without mutating the original and replaces supplied props and children', () => {
  const source = createElement('button', {
    key: '42',
    title: 'old',
    children: 'first'
  })
  const copy = cloneElement(source, { title: 'new' }, 'second', '!')
  expect(copy.key).toBe('42')
  expect(copy.props.title).toBe('new')
  expect(copy.props.children).toEqual(['second', '!'])
  expect(source.props).toMatchObject({ title: 'old', children: 'first' })
  expect(cloneElement(source, { key: 'changed' }).key).toBe('changed')
  expect(cloneElement(<span />).key).toBeNull()
  expect(cloneElement(<span key="key" />, { key: null }).key).toBe('null')
})

it('keeps key and ref when a clone receives undefined, and detaches an explicitly cleared ref', () => {
  const ref = createRef<HTMLInputElement>()
  const input = <input key="name" ref={ref} />
  const copy = cloneElement(input, { key: undefined, ref: undefined })
  expect(copy.key).toBe(input.key)
  const { container, rerender } = mount(copy)
  const node = container.querySelector('input')
  expect(ref.current).toBe(node)
  rerender(cloneElement(input, { ref: null }))
  expect(ref.current).toBeNull()
  expect(container.querySelector('input')).toBe(node)
})

it('Children.only accepts an element, including a fragment, but rejects a one-item list', () => {
  const fragment = (
    <>
      <span />
      <span />
    </>
  )
  expect(Children.only(fragment)).toBe(fragment)
  expect(() => Children.only([fragment])).toThrow()
  expect(() => Children.only('text')).toThrow()
})

it('counts empty positions, visits nested children in order and drops empty entries in toArray', () => {
  const children = [false, ['text', null, 0], undefined, true, 4n]
  const visits: [number, ReactNode][] = []
  Children.forEach(children, (child, index) => visits.push([index, child]))
  expect(Children.count(children)).toBe(7)
  expect(visits).toEqual(
    [null, 'text', null, 0, null, null, 4n].map((v, i) => [i, v])
  )
  expect(Children.toArray(children)).toEqual(['text', 0, 4n])
  expect(Children.count(null)).toBe(0)
  expect(Children.map(undefined, () => 1)).toBeUndefined()
})

it('visits iterable children in insertion order', () => {
  const items = new Set(['one', 'two'])
  const labels = Children.map(items, (value, index) => '#' + index + value)
  expect(labels).toEqual(['#0one', '#1two'])
  expect(Children.count(items)).toBe(2)
})

it('keeps element boundaries and scopes duplicate keys to their nested lists', () => {
  const row = <input key="field" />
  const children = Children.toArray([
    [row],
    [row],
    <>
      <i />
      <i />
    </>
  ])
  expect(children).toHaveLength(3)
  const keys = children.filter(isValidElement).map((child) => child.key)
  expect(keys.every((key) => key !== null)).toBe(true)
  expect(new Set(keys).size).toBe(3)
  expect(row.key).toBe('field')
})

it('keeps mapped input nodes with their source keys when rows change order', () => {
  const list = (ids: string[]) =>
    Children.map(
      ids.map((id) => <span key={id}>{id}</span>),
      (child) => <input defaultValue={child.props.children} />
    )
  const { container, rerender } = mount(<div>{list(['a', 'b'])}</div>)
  const [first, second] = Array.from(container.querySelectorAll('input'))
  first.value = 'edited'
  rerender(<div>{list(['b', 'a'])}</div>)
  const fields = container.querySelectorAll('input')
  expect(fields[0]).toBe(second)
  expect(fields[1]).toBe(first)
  expect(fields[1].value).toBe('edited')
})

it('combines source and returned keys when mapping to arrays of elements', () => {
  const pairs: ReactNode[] = Children.map(
    [<i key="a" />, <i key="b" />],
    () => [<span key="left" />, null, <span key="right" />]
  )!
  expect(pairs).toHaveLength(4)
  expect(
    new Set(pairs.map((child) => isValidElement(child) && child.key)).size
  ).toBe(4)
})

it('rejects plain objects passed as children', () => {
  expect(() =>
    Children.toArray({ unexpected: 1 } as unknown as ReactNode)
  ).toThrow()
})

it('keeps the same mapped node until its returned key changes', () => {
  const row = <span key="a/b:c=d" />
  const list = (id: string) => Children.map(row, () => <input key={id} />)
  const { container, rerender } = mount(<div>{list('left/right')}</div>)
  const field = container.querySelector('input')
  rerender(<div>{list('left/right')}</div>)
  expect(container.querySelector('input')).toBe(field)
  rerender(<div>{list('left')}</div>)
  expect(container.querySelector('input')).not.toBe(field)
})

it('distinguishes an empty mapped key from an omitted key', () => {
  const source = <span key="field" />
  const { container, rerender } = mount(
    <div>
      {Children.map(source, () => (
        <input key="" />
      ))}
    </div>
  )
  const input = container.querySelector('input')!
  input.value = 'draft'
  rerender(
    <div>
      {Children.map(source, () => (
        <input />
      ))}
    </div>
  )
  expect(container.querySelector('input')!.value).toBe('')
})

it('ignores an undefined ref override when the source has no ref prop', () => {
  const copy = cloneElement(<input />, { ref: undefined })
  expect(Object.keys(copy.props)).not.toContain('ref')
})

it('keeps explicit undefined overrides when cloning defaulted props', () => {
  class Label extends Component<{ text?: string }> {
    static defaultProps = { text: 'placeholder' }
  }
  const original = createElement(Label)
  expect(original.props.text).toBe('placeholder')
  expect(cloneElement(original, { text: undefined }).props.text).toBeUndefined()
})

it('applies class defaults at mount and update without rewriting cloned props', () => {
  class Label extends Component<{ text?: string }> {
    static defaultProps = { text: 'Guest' }
    initial = this.props.text
    render() {
      return this.props.text
    }
  }
  const ref = createRef<Label>()
  const named = createElement(Label, { text: 'Ada', ref })
  const copy = cloneElement(named, { text: undefined })
  const { container, rerender } = mount(copy)
  expect(ref.current!.initial).toBe('Guest')
  expect(container.textContent).toBe('Guest')
  rerender(named)
  expect(container.textContent).toBe('Ada')
  rerender(copy)
  expect(container.textContent).toBe('Guest')
  expect(copy.props.text).toBeUndefined()
})

it('preserves portal identity and edits when mapping children', () => {
  const target = document.createElement('div')
  const popup = createPortal(<input />, target, 'popup')
  const { rerender } = mount(<div>{[popup]}</div>)
  const first = target.querySelector('input')!
  first.value = 'draft'
  rerender(<div>{Children.toArray([popup])}</div>)
  expect(target.querySelector('input')).toBe(first)
  expect(Children.map([popup], (child) => [child])![0]).toBe(popup)
  expect(first.value).toBe('draft')
  expect(isValidElement(popup)).toBe(false)
})
