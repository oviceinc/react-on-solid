# From JSX to the DOM

Vite handles source transformation and import resolution. The compatibility modules implement the React APIs a component calls. Solid supplies the reactive graph, component lifetimes and browser renderer.

## Follow one prop update

In [the mixed example](../example/src/main.tsx), `fromReact(LayerSummary)` creates a component that Solid can mount. Follow a click on **Toggle mode**.

1. The Solid event handler updates the `readOnly` signal.
2. The adapter reads current props in a memo. A shallow comparison skips a render if all prop values are equal.
3. The changed prop runs the React function again. It retains state through hook slots owned by this instance. [React Compiler](compiler.md) can reuse results for unchanged inputs.
4. The JSX runtime describes the next elements. The compatibility renderer updates the corresponding nodes in the Solid tree. The adapter adds no wrapper and creates no separate React root.
5. When the Solid parent disposes the subtree, the compatibility runtime detaches refs and runs effect cleanup.

A **Solid owner** is the scope that connects reactive computations, context and cleanup to a component's lifetime. The `/web` entry supplies Solid's DOM helpers with an owner per component in production. That keeps effects in different components isolated across both development and production builds.

## What Vite resolves

Register `solidReactCompat()` from `@oviceinc/solid-react-compat/vite` once in a client build. Files that start with `/** @jsxImportSource solid-js */` use the Solid transform. Other React-style TSX produces JSX runtime calls. A prebuilt library already contains these calls or calls to `createElement`. Vite redirects their imports too.

| Original import | Implementation in the browser |
| --- | --- |
| `react` | Components, context, element helpers and hooks backed by Solid primitives |
| `react/jsx-runtime`, `react/jsx-dev-runtime` | JSX element descriptions for the compatibility renderer |
| `react-dom`, `react-dom/client`, `react-dom/profiling` | Portals, roots, batching and synchronous updates |
| `react/compiler-runtime` | Memoization slots for React Compiler's default target |
| `@oviceinc/solid-react-compat/web` | Solid DOM helpers for native Solid TSX, selected by the plugin |

The aliases apply to the whole Vite build. If a separate application or test suite needs React DOM, keep its build configuration and module graph separate. A type declaration from `@types/react` remains useful for the input component's public API.

## Adapter guide

Import these functions from `@oviceinc/solid-react-compat`.

| Goal | Function | Result |
| --- | --- | --- |
| Use a React component in Solid | `fromReact(Component)` | Solid component with reactive props |
| Place Solid children under a React provider | `fromReactWithChildren(Provider)` | Solid parent that evaluates children inside the provider |
| Use a React hook from Solid | `createHook(() => useSomething())` | Accessor that reads the latest hook result |
| Place a Solid view in React-style JSX | `asReact(View)` | React-shaped component for the compatibility renderer |
| Customize a Solid mount | `toReact(read => …)` | A view with a props accessor that can be read in reactive expressions |
| Render existing element descriptions | `renderView(() => value)` | Solid-rendered output from the required accessor, which can return a description or a list |
| Load a route | `lazyRoute(load)` | A compatibility component that loads a default export under Solid Suspense |

`asReact` and `toReact` require the compatibility renderer. Calling their results through the original React DOM renderer cannot mount the Solid subtree. In a Storybook project, apply the plugin to the preview that renders these components and check that the preview's other addons support the same aliases.

### Keep a hook while migrating the view

Keep React hooks in the React Compiler input directories. Save this hook in `src/react/useCounter.ts`.

```ts
import { useState } from 'react'

export function useCounter() {
  const [count, setCount] = useState(0)
  return { count, increment: () => setCount(n => n + 1) }
}
```

A Solid component can own that hook's lifetime. In `src/Counter.tsx`, create the accessor once in component setup.

```tsx
/** @jsxImportSource solid-js */
import { createHook } from '@oviceinc/solid-react-compat'
import { useCounter } from './react/useCounter'

export function Counter() {
  const counter = createHook(useCounter)
  return (
    <button onClick={() => counter()?.increment()}>
      Count: {counter()?.count}
    </button>
  )
}
```

Read `counter()` in the JSX expression and event handler. Destructuring its result once during setup would capture the initial count. A hook's call order must remain stable across updates.

### Keep a provider's context

Use `fromReactWithChildren` when a provider needs Solid children. Taking a snapshot of `props.children` before the provider mounts can make the child read the default context value.

```tsx
/** @jsxImportSource solid-js */
import { createContext, useContext } from 'react'
import { createHook, fromReactWithChildren } from '@oviceinc/solid-react-compat'

const Theme = createContext('light')
const ThemeProvider = fromReactWithChildren(Theme.Provider)

function Label() {
  const theme = createHook(() => useContext(Theme))
  return <span>{theme()}</span>
}

export function Example() {
  return <ThemeProvider value="dark"><Label /></ThemeProvider>
}
```

The label should display `dark`. The provider and consumer must import the same context instance.

## Bundle check

During a Vite production build the plugin inspects the module IDs of output chunks, including lazy imports. It fails if it sees modules in `node_modules/react`, `node_modules/react-dom` or `node_modules/react-reconciler`. A dependency tree or lockfile may still include React for a peer requirement.

This check only sees module IDs the bundler reports. A library that embeds React in its own prebuilt file, loads it from a CDN or uses an unsupported entry point needs a separate check. Inspect the emitted files and the browser's network panel when evaluating such a dependency.

## Compatibility limits

| Area | Scope |
| --- | --- |
| Components | Function components, `Component`, `PureComponent`, selected lifecycle methods, refs, context and memoization |
| Hooks | State, reducers, effects, memoization, refs and external store subscriptions |
| DOM | Keyed children, controlled inputs, portals, `createRoot` and `flushSync` |
| Async UI | Lazy components and Suspense use Solid's scheduler. Timing can differ from React. |
| `StrictMode` and `Profiler` | Render children without React's development checks or profiling callbacks. |
| `Activity` | Hides content with CSS. Effects stay active while hidden. |
| `useDeferredValue` | Returns the current value immediately. |
| Server rendering | React DOM server rendering, hydration and React Server Components are outside the current scope. |

Evaluate libraries using React internals, a particular scheduler or their own renderer individually. Start with a small production build and test focus, events, portals and cleanup in a browser.

## Troubleshooting

| Symptom | First check |
| --- | --- |
| `Hooks require a component owner` | Call React hooks from an adapted component or `createHook`, never directly during plain Solid setup. Check for duplicate copies of the compatibility runtime and Solid. |
| A Solid component behaves like React JSX | Check the first-line JSX pragma and remove duplicate Solid transforms. |
| A child sees a default context value | Use `fromReactWithChildren` and let the provider evaluate its children. |
| Interactions slow down after a build change | Check whether Babel still includes the affected files. Compare [cache reuse](compiler.md#verify-cache-reuse) in a production build. |
| A test suite cannot mount the DOM | Use the [browser-like Vitest configuration](testing.md) and check whether dependencies bypass Vite's aliases. |
| The bundle check reports a React module | Trace the module to the importing library. Check deep imports, CommonJS entry points and plugins that override aliases. |
