import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createComputed,
  createEffect,
  createMemo,
  createSignal,
  onMount,
  type JSX
} from 'solid-js'
import { insert, render } from 'solid-js/web'
import { createComponent } from '../web.js'
import { Component } from './component.js'
import { jsx, Suspense } from './elements.js'
import {
  use,
  useEffect,
  useLayoutEffect,
  useSyncExternalStore
} from './hooks.js'
import { asReact, createHook, renderView } from './render.js'

let dispose: (() => void) | undefined
function mount(view: () => JSX.Element) {
  dispose = render(view, document.createElement('div'))
}
function unmount() {
  dispose?.()
  dispose = undefined
}
afterEach(unmount)

// Wait like the app does. The act helper could hide an effect that is late.
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

const legacy = (component: () => unknown) => renderView(() => jsx(component))
const native = (hook: () => void) =>
  createComponent(() => {
    createHook(hook)()
    return null
  }, {})

function host(...children: JSX.Element[]) {
  const node = document.createElement('div')
  insert(node, children)
  return node
}

describe('a Solid effect that updates a hook of its own view', () => {
  function setup(
    child: (log: string[]) => JSX.Element,
    trigger: (write: () => void) => void = createEffect
  ) {
    const log: string[] = []
    const [size, setSize] = createSignal(0)
    mount(() => {
      createHook(() => {
        const value = size()
        useEffect(() => void log.push('parent ' + value), [value])
      })()
      trigger(() => void setSize(1))
      return host(child(log))
    })
    return log
  }

  const effects = (log: string[]) => () => {
    useLayoutEffect(() => {
      log.push('layout')
      return () => log.push('layout cleanup')
    }, [])
    useEffect(() => {
      log.push('effect')
      return () => log.push('effect cleanup')
    }, [])
    return null
  }
  const children = {
    'native view': (log: string[]) => native(effects(log)),
    'React-style component': (log: string[]) => legacy(effects(log)),
    'nested component': (log: string[]) =>
      legacy(() => {
        useEffect(() => {}, [])
        return jsx('p', { children: jsx(effects(log)) })
      })
  }

  for (const [name, child] of Object.entries(children)) {
    for (const trigger of [createEffect, onMount]) {
      it(`runs the effects of a ${name} once after ${trigger.name}`, async () => {
        const log = setup(child, trigger)
        await settle()
        expect(log).toEqual(['layout', 'effect', 'parent 1'])
        unmount()
        expect(log.slice(3)).toEqual(['layout cleanup', 'effect cleanup'])
      })
    }
  }

  it('subscribes a child to its external store', async () => {
    const unsubscribe = vi.fn()
    const subscribe = vi.fn(() => unsubscribe)
    setup(() =>
      legacy(() => {
        useSyncExternalStore(subscribe, () => 1)
        return null
      })
    )
    await settle()
    expect(subscribe).toHaveBeenCalledOnce()
    unmount()
    expect(unsubscribe).toHaveBeenCalledOnce()
  })

  it('keeps the effects of a child when the view has several hooks', async () => {
    const log: string[] = []
    const [size, setSize] = createSignal(0)
    mount(() => {
      createHook(() => useEffect(() => void log.push('first'), []))()
      createHook(() => {
        size()
        useEffect(() => void log.push('second'), [])
      })()
      createEffect(() => setSize(1))
      return host(native(effects(log)))
    })
    await settle()
    // As in React, the children come first, then the hooks in their order.
    expect(log).toEqual(['layout', 'effect', 'first', 'second'])
  })

  it('keeps the effects of a child when a layout effect elsewhere updates the view', async () => {
    const log: string[] = []
    const [size, setSize] = createSignal(0)
    mount(() => {
      const sibling = legacy(() => {
        useLayoutEffect(() => void setSize(1), [])
        return null
      })
      const view = createComponent(() => {
        createHook(() => {
          size()
          useEffect(() => void log.push('parent'), [])
        })()
        return host(native(effects(log)))
      }, {})
      return [sibling, view]
    })
    await settle()
    expect(log).toEqual(['layout', 'effect', 'parent'])
  })
})

describe('a commit cancelled after its component has mounted', () => {
  // A Solid effect created in the same update puts the value back before the
  // commit of the view runs.
  function setup(child: (value: () => number, log: string[]) => JSX.Element) {
    const log: string[] = []
    const [value, setValue] = createSignal(0)
    mount(() => {
      createHook(() => {
        const current = value()
        useEffect(() => void log.push('parent ' + current), [current])
      })()
      const view = host(child(value, log))
      createComputed(() => {
        if (value() === 1) createEffect(() => setValue(0))
      })
      return view
    })
    return { log, setValue }
  }

  it('runs the effects of a new child when the view has none left to run', async () => {
    const [step, setStep] = createSignal(0)
    const { log, setValue } = setup((value, log) => {
      const [shown, show] = createSignal(false)
      return [
        renderView(() => {
          if (value() === 1) show(true)
          return null
        }),
        renderView(
          () =>
            shown() &&
            jsx(() => {
              const current = step()
              useEffect(() => void log.push('child ' + current), [current])
              return null
            })
        )
      ]
    })
    await settle()
    setValue(1)
    await settle()
    expect(log).toEqual(['parent 0', 'child 0'])

    // The cancelled commit must not collect effects of later renders either.
    setStep(1)
    await settle()
    expect(log).toEqual(['parent 0', 'child 0', 'child 1'])
  })

  it('leaves a child with the effect of its latest render', async () => {
    let active: number | undefined
    const [value, setValue] = createSignal(0)
    mount(() => {
      createHook(() => {
        value()
        useEffect(() => {})
      })()
      const view = host(
        native(() => {
          const current = value()
          useLayoutEffect(() => {
            active = current
          }, [current])
        })
      )
      createComputed(() => {
        if (value() === 1) createEffect(() => setValue(0))
      })
      return view
    })
    await settle()
    setValue(1)
    await settle()
    expect(active).toBe(0)
  })

  it('does not repeat an effect of a child that rendered again as well', async () => {
    const run = vi.fn()
    const [value, setValue] = createSignal(0)
    mount(() => {
      createHook(() => {
        value()
        useEffect(() => {}, [])
      })()
      createEffect(() => setValue(1))
      return host(
        native(() => {
          value()
          useLayoutEffect(run, [])
        })
      )
    })
    await settle()
    expect(run).toHaveBeenCalledOnce()
  })

  it('runs the effects of a new view while its parent has two commits pending', async () => {
    const log: string[] = []
    const [value, setValue] = createSignal(0)
    const [open, setOpen] = createSignal(false)
    const [step, setStep] = createSignal(0)
    const Reset = asReact(() => {
      createHook(() => useEffect(() => void log.push('new'), []))()
      onMount(() => setValue(0))
      return null
    })
    mount(() => {
      createHook(() => {
        step()
        useEffect(() => {})
      })()
      const child = createComponent(() => {
        createHook(() => {
          const current = value()
          step()
          useLayoutEffect(() => void log.push('child ' + current), [current])
        })()
        return host(renderView(() => (open() ? jsx(Reset) : null)))
      }, {})
      createEffect(() => {
        setValue(1)
        setOpen(true)
      })
      return host(child)
    })
    await settle()
    setStep(1)
    await settle()
    expect(value()).toBe(0)
    expect(log.sort()).toEqual(['child 0', 'new'])
  })

  it('mounts a class component whose first commit is cancelled', async () => {
    const log: string[] = []
    class View extends Component {
      componentDidMount() {
        log.push('mount')
      }
      componentDidUpdate() {
        log.push('update')
      }
      componentWillUnmount() {
        log.push('unmount')
      }
    }
    const [size, setSize] = createSignal(0)
    mount(() => {
      const view = renderView(() => jsx(View, { size: size() }))
      createEffect(() => setSize(1))
      return host(view)
    })
    await settle()
    expect(log).toEqual(['mount'])
    setSize(2)
    await settle()
    unmount()
    expect(log).toEqual(['mount', 'update', 'unmount'])
  })

  it('does not unmount a class component that never mounted', async () => {
    const log: string[] = []
    class View extends Component {
      componentDidMount() {
        log.push('mount')
      }
      componentWillUnmount() {
        log.push('unmount')
      }
      render() {
        log.push('render')
        return null
      }
    }
    const [shown, setShown] = createSignal(true)
    mount(() => {
      const view = renderView(() => (shown() ? jsx(View) : null))
      createEffect(() => setShown(false))
      return host(view)
    })
    await settle()
    unmount()
    expect(log).toEqual(['render'])
  })

  it('leaves nothing behind for a view without hooks in the same owner', async () => {
    const run = vi.fn()
    const [plain, setPlain] = createSignal(false)
    const [step, setStep] = createSignal(0)
    mount(() => {
      // A plain call, so that both views have the memo as their owner.
      const view = createMemo(() => {
        if (!plain()) {
          createHook(() => useEffect(() => {}, []))()
          return null
        }
        return host(
          native(() => {
            const current = step()
            useEffect(() => run(current), [current])
          })
        )
      })
      createEffect(() => setPlain(true))
      return view as unknown as JSX.Element
    })
    await settle()
    expect(run.mock.calls).toEqual([[0]])
    setStep(1)
    await settle()
    expect(run.mock.calls).toEqual([[0], [1]])
  })

  it('runs the effects of a child once the view has stopped suspending', async () => {
    const run = vi.fn()
    let resolve = () => {}
    const ready = new Promise<void>((done) => {
      resolve = done
    })
    const [loading, setLoading] = createSignal(false)
    const View = asReact(() => {
      createHook(() => {
        useEffect(() => {}, [])
        if (loading()) use(ready)
      })()
      createEffect(() => setLoading(true))
      return host(native(() => useEffect(run, [])))
    })
    mount(() =>
      renderView(() =>
        jsx(Suspense, { fallback: 'Loading', children: jsx(View) })
      )
    )
    await settle()
    expect(run).not.toHaveBeenCalled()
    resolve()
    await settle()
    expect(run).toHaveBeenCalledOnce()
  })
})
