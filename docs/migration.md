# Moving a React screen to SolidJS one component at a time

A whiteboard is a difficult place to start a UI rewrite. People expect to keep their selection and undo history when the surrounding page changes. If a toolbar toggle remounts the editor, the migration has already changed the product.

At oVice we wanted to move UI code to SolidJS while keeping existing React components, hooks and editor integrations usable. We extracted the adapter into [solid-react-compat](https://github.com/oviceinc/solid-react-compat). The smallest useful experiment is to move ownership of one prop to Solid and check what happens to state inside the component.

## Start with a counter that can lose state

Use the [mixed Vite configuration](compiler.md) and put the two components in separate files. Keep the React component in the directory handled by React Compiler.

```tsx
// src/react/Counter.tsx
import { useState } from 'react'

export function Counter({ step }: { step: number }) {
  const [total, setTotal] = useState(0)
  return (
    <button onClick={() => setTotal(value => value + step)}>
      Add {step} · total {total}
    </button>
  )
}
```

The parent now owns the step. The counter still owns its running total.

```tsx
/** @jsxImportSource solid-js */
// src/Panel.tsx
import { createSignal } from 'solid-js'
import { fromReact } from '@oviceinc/solid-react-compat'
import { Counter } from './react/Counter'

const StepCounter = fromReact(Counter)

export function Panel() {
  const [step, setStep] = createSignal(1)
  return (
    <>
      <button onClick={() => setStep(value => value + 1)}>Increase step</button>
      <StepCounter step={step()} />
    </>
  )
}
```

Click **Add 1**, **Increase step**, then **Add 2**. The total should be three. If it falls back to zero when the step changes, check whether you created a new component instance. If the button still says **Add 1**, check how props cross the boundary. Keeping the adapter outside the component gives it a stable identity.

## Follow one update

Vite handles the distinction between the two source files. The JSX pragma selects the Solid transform for the parent. React JSX in the child calls a JSX runtime that the plugin redirects to the adapter. Imports of hooks, React DOM and compiler helpers are redirected too. Precompiled libraries enter at the import resolution step.

When the parent changes the signal, the adapter supplies fresh props to the child. Hook state belongs to that mounted instance. Solid owns the work that updates the DOM and disposes the instance. The [runtime guide](runtime.md) describes the boundaries, including children, refs, effects and portals.

This approach changes the rendering environment for dependencies throughout that Vite build. Before adopting it, look for libraries that bundle their own React, depend on React internals or use a custom reconciler. Try the smallest integration in a separate entry point or app first. Keep a React DOM test project available for comparison.

## Why keep React Compiler?

Removing React Compiler can pass every visible UI assertion while making a child recompute a derived value on every parent update. Application code still benefits from the compiler's memoization. The runtime alias provides the cache used by compiled code. It cannot generate those optimizations on its own.

The [playground](playground.md) puts two parents side by side. One uses the compiler and the other opts out. Update both parents with the same child input and compare committed child updates. Then change the input. A prebuilt dependency can still use the adapter without an extra compiler pass over its distribution.

## Measure the editor separately

We ran the [same public Excalidraw package](excalidraw.md) with React DOM and with the adapter. The scene holds 120 rectangles. The editor reached its mount callback sooner with Solid in this run. Moving a shape and changing zoom reached their callbacks sooner with React DOM. Heap usage after collection was similar.

These samples measure callbacks. For a drawing tool, the time until the next painted frame and input latency on target devices deserve separate measurements. The [raw data](excalidraw-samples.csv) lets you inspect the spread and repeat the experiment.

## What to test before moving the next screen

- Change a prop while an input has focus. Check its value, selection and cursor.
- Open a portaled menu, select an item with the keyboard and verify focus returns.
- Unmount the component, dispatch another event and check subscriptions and listeners. Run the [cleanup and memory tests](testing.md) in both Solid builds.
- Build the release bundle and inspect what was included. The plugin can detect identifiable React modules, but a prebundled dependency can hide its own copy.

Our first target is browser applications on Solid 1.x. If a screen depends on React server rendering, hydration, exact scheduling or profiling callbacks, check the [compatibility table](runtime.md#compatibility-limits) before planning its migration.
