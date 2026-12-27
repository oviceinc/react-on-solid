/** @jsxImportSource solid-js */
import {
  createEffect,
  createSignal,
  For,
  lazy,
  type JSX,
  Show,
  Suspense
} from 'solid-js'
import { Dynamic, render } from 'solid-js/web'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { jsx } from './elements.js'
import { useEffect, useLayoutEffect } from './hooks.js'
import { asReact, createHook, fromReact, renderView } from './render.js'

let log: string[] = []
let dispose: (() => void) | undefined
beforeEach(() => {
  log = []
})
afterEach(() => {
  dispose?.()
  dispose = undefined
})

const settle = () => new Promise((resolve) => setTimeout(resolve, 20))
async function mount(view: () => JSX.Element) {
  dispose = render(view, document.createElement('div'))
  await settle()
}

const useLog = (name: string) => {
  useLayoutEffect(() => {
    log.push(name)
    return () => log.push('-' + name)
  }, [name])
  useEffect(() => void log.push(name.toLowerCase()), [name])
}

function View(props: { name: string; children?: JSX.Element }) {
  createHook(() => useLog(props.name))
  return <div>{props.children}</div>
}
const Legacy = fromReact((props: { name: string }) => {
  useLog(props.name)
  return null
})

const layouts = () => log.filter((name) => name === name.toUpperCase())
const passives = () => log.filter((name) => name !== name.toUpperCase())
function expectOrder(...names: string[]) {
  expect(layouts()).toEqual(names)
  expect(passives()).toEqual(names.map((name) => name.toLowerCase()))
}

// React runs the effects of children first, and those of siblings in order.
describe('the effects of native views', () => {
  it('run in order for siblings', async () => {
    await mount(() => (
      <>
        <View name="A" />
        <View name="B" />
        <View name="C" />
      </>
    ))
    expectOrder('A', 'B', 'C')
  })

  it('run in children before their parent', async () => {
    await mount(() => (
      <View name="PARENT">
        <View name="A">
          <View name="A1" />
        </View>
        <View name="B" />
      </View>
    ))
    expectOrder('A1', 'A', 'B', 'PARENT')
  })

  it('run in the subtree of a view before its next sibling', async () => {
    await mount(() => (
      <>
        <View name="A">
          <View name="A1" />
          <Legacy name="A2" />
        </View>
        <View name="B">
          <View name="B1" />
          <Legacy name="B2" />
        </View>
      </>
    ))
    expectOrder('A1', 'A2', 'A', 'B1', 'B2', 'B')
  })

  it('run in order for the hooks of one view, after its children', async () => {
    function Several() {
      createHook(() => useLog('FIRST'))
      createHook(() => useLog('SECOND'))
      return <View name="A" />
    }
    await mount(() => (
      <>
        <Several />
        <View name="B" />
      </>
    ))
    expectOrder('A', 'FIRST', 'SECOND', 'B')
  })

  it('run in children under control flow before the parent', async () => {
    await mount(() => (
      <View name="PARENT">
        <Show when={true}>
          <View name="SHOW" />
          <View name="SHOW2" />
        </Show>
        <For each={['ROW1', 'ROW2']}>
          {(name) => (
            <View name={name}>
              <View name={name + 'A'} />
            </View>
          )}
        </For>
        <Suspense>
          <View name="SUSPENSE" />
        </Suspense>
        <Dynamic component={View} name="DYNAMIC" />
      </View>
    ))
    expectOrder(
      'SHOW',
      'SHOW2',
      'ROW1A',
      'ROW1',
      'ROW2A',
      'ROW2',
      'SUSPENSE',
      'DYNAMIC',
      'PARENT'
    )
  })

  it('run once a suspended sibling is ready', async () => {
    const Page = lazy(async () => ({ default: () => <View name="PAGE" /> }))
    await mount(() => (
      <View name="PARENT">
        <Suspense>
          <Page />
          <View name="A" />
        </Suspense>
      </View>
    ))
    expect(layouts().toString()).toBe('PARENT,PAGE,A')
  })

  it('run in native views inside React-style ones before these', async () => {
    const Native = asReact(View)
    await mount(() =>
      renderView(() =>
        jsx(() => {
          useLog('ROOT')
          return [
            jsx(
              Native,
              { name: 'A', children: jsx(Native, { name: 'A1' }) },
              'a'
            ),
            jsx(Native, { name: 'B' }, 'b')
          ]
        }, {})
      )
    )
    expectOrder('A1', 'A', 'B', 'ROOT')
  })

  it('survive a sibling that renders again before its commit', async () => {
    const [value, setValue] = createSignal(0)
    function Cancelled() {
      createHook(() => {
        value()
        useLog('CANCELLED')
      })
      createEffect(() => setValue(1))
      return <View name="CHILD" />
    }
    await mount(() => (
      <View name="PARENT">
        <View name="A" />
        <Cancelled />
        <View name="B">
          <View name="B1" />
        </View>
      </View>
    ))
    expect(
      log
        .toString()
        .match(/[A-Z]\w*/gi)
        ?.sort()
    ).toEqual(
      ['A', 'B', 'B1', 'CANCELLED', 'CHILD', 'PARENT']
        .flatMap((name) => [name, name.toLowerCase()])
        .sort()
    )
    expect(layouts().pop()).toBe('PARENT')
  })

  it('are cleaned up only for the view that is removed', async () => {
    const [shown, show] = createSignal(true)
    await mount(() => (
      <>
        <View name="A" />
        <Show when={shown()}>
          <View name="B" />
        </Show>
        <View name="C" />
      </>
    ))
    log = []
    show(false)
    await settle()
    expect(log).toEqual(['-B'])
  })
})
