# Test the runtime and your app

## Check this repository

Use Node.js 24 and a local installation of Google Chrome. For a different Chromium executable, set `CHROME_PATH` to its full path.

```sh
npm ci
npm run check
```

| Command | What it checks |
| --- | --- |
| `npm run lint` | Oxlint across the repository, with zero warnings allowed |
| `npm run typecheck` | TypeScript source and test types |
| `npm test` | All Vitest projects without coverage collection |
| `npm run test:parity` | The same scenarios against React DOM and both Solid builds |
| `npm run test:memory` | Garbage collection after updates and unmounts, plus cleanup when a callback throws, in both Solid builds |
| `npm run test:coverage` | All Vitest projects with V8 coverage thresholds for the compatibility runtime |
| `npm run test:package` | The installed tarball's exports, types, hook state, compiler cache and example page in both a production preview and a development server |
| `npm run test:ci` | Tag validation, Vite alias and bundle checks, type checking, the coverage suite and the installed package |
| `npm run check` | Both required checks, `npm run lint` followed by `npm run test:ci` |

The [Package workflow](https://github.com/oviceinc/solid-react-compat/actions/workflows/package.yml) runs two independent jobs. The `lint` job runs `npm run lint`. The `test` job runs `npm run test:ci`. Both must pass before merging into `main` or publishing a tag. If one fails, run its command locally to reproduce the failure.

Development and production differ in how Solid creates component owners. Running both protects the order in which child and parent effects run. An installed-package check also catches missing exports and type declarations that a test using relative source imports could miss.

## Compare behavior with React DOM

Each `.spec.ts` or `.spec.tsx` file under `tests/parity/` runs in three isolated Vitest projects using happy-dom. The `react-dom` project loads the real React and React DOM packages without the compatibility plugin. The `development` and `production` projects redirect the same imports to source modules backed by the corresponding Solid build. Tests under `src/` only run in those two Solid projects.

For example, [the keyed input test](https://github.com/oviceinc/solid-react-compat/blob/main/tests/parity/elements.spec.tsx) edits a field and reverses the rows. All three renderers must keep the edit on the original row. To reproduce a failure, run the same test in the reference and compatibility projects.

```sh
npm run test:parity -- --project react-dom -t "mapped input nodes"
npm run test:parity -- --project development -t "mapped input nodes"
npm run test:parity -- --project production -t "mapped input nodes"
```

Use public imports and the shared `mount` helper. Keep the assertions identical across renderers. Test visible results such as DOM identity, callback arguments and cleanup. Keep intentional differences in [compatibility limits](runtime.md#compatibility-limits) and cover them in Solid-specific tests.

## Check for memory leaks

Run `npm run test:memory` to isolate the memory tests. Both `npm test` and the required CI `test` job include them. Vitest starts the Solid workers in Node processes with `--expose-gc`. Missing GC support fails the suite.

The tests keep a live view, an unmounted root handle or a detached button reachable, depending on the scenario. They use `WeakRef` to check that the objects each scenario should release can be collected. These include old props, hook state, class instances, DOM nodes and portal content. A mounted view must still handle clicks with its latest props.

When adding a probe, release strong references before awaiting collection. A mock's call history can retain an entire DOM tree. The helper yields to the next event loop turn before each collection because reading a weak reference keeps its target alive for the current job.

The suite also exercises a failing ref, effect or class cleanup. `root.unmount()` should detach the remaining listeners and run the remaining cleanup callbacks before propagating the first error.

Run `npm test -- tests/parity/cleanup.spec.tsx` to compare subscription cleanup, event delivery and root disposal with React DOM. These checks cover specific JavaScript references and behaviors. Browser-native allocations and application-specific leaks need separate profiling.

## Coverage and dependency checks

The required `test` job runs `npm run test:coverage`. It fails if aggregate coverage of `src/compat/**/*.{ts,tsx}` drops below any of these thresholds. Test files are excluded, and untested implementation files count toward the total.

| Lines | Statements | Branches | Functions |
| ---: | ---: | ---: | ---: |
| 98% | 95% | 90% | 95% |

Open `coverage/index.html` locally to inspect uncovered paths. The installed-package check separately builds a fresh app outside the repository. It rejects React and React DOM in runtime, peer or optional dependencies and verifies that the app cannot resolve either package. The sample uses Vite, the Solid plugin, TypeScript types and React Compiler during the build.

## Test an app that consumes the package

Use a separate Vitest project for the compatibility runtime if other tests need the React DOM renderer. The plugin keeps the compatibility package in the Vite module graph. Third-party libraries executed directly by Node can bypass aliases. If one imports the original React, inline that dependency in the compatibility project's Vitest configuration.

Install these optional dependencies in the [consumer app](getting-started.md).

```sh
npm install -D vitest@^5.1.2 @testing-library/dom@^10.4.2 happy-dom@21
```

```ts
// vitest.config.ts
import { defineConfig } from 'vitest/config'
import { solidReactCompat } from '@oviceinc/solid-react-compat/vite'

export default defineConfig({
  plugins: [solidReactCompat()],
  test: { environment: 'happy-dom' }
})
```

This minimal configuration tests runtime semantics. Add the same [compiler pass and source filters](compiler.md#configure-a-mixed-app) as the application when testing compiler behavior.

### Render a React-style component

Use React-style TSX for this test. The helpers render a React element description, so leave off the Solid pragma.

```tsx
// src/counter.spec.tsx
import { useState } from 'react'
import { expect, it } from 'vitest'
import { fireEvent, render } from '@oviceinc/solid-react-compat/test-utils'

function Counter() {
  const [count, setCount] = useState(0)
  return <button onClick={() => setCount(n => n + 1)}>{count}</button>
}

it('keeps the counter state through a click', () => {
  const { getByRole } = render(<Counter />)
  fireEvent.click(getByRole('button'))
  expect(getByRole('button').textContent).toBe('1')
})
```

Run `npx vitest run src/counter.spec.tsx`. The `/test-utils` entry installs cleanup after each test and re-exports DOM Testing Library. It includes `render`, `renderHook`, `cleanup` and an async `act` helper. Await the helper for callbacks that start asynchronous work.

### Test existing suites and both Solid builds

Import the optional aliases from `/vitest` in the compatibility project. `testingAliases` redirects existing `@testing-library/react` imports to the adapter and handles the `use-sync-external-store/shim` entry points. The selector variant still needs the library's `use-sync-external-store/with-selector` module. Import `/test-utils` directly in new tests so TypeScript sees exactly the helpers available.

Use `productionSolid` to exercise the Solid build shipped to browsers. For example, this config lets you repeat the same test with `SOLID_RUNTIME=production npx vitest run`.

```ts
import { defineConfig } from 'vitest/config'
import { solidReactCompat } from '@oviceinc/solid-react-compat/vite'
import { productionSolid, testingAliases } from '@oviceinc/solid-react-compat/vitest'

export default defineConfig({
  plugins: [solidReactCompat()],
  resolve: {
    alias: [
      ...testingAliases,
      ...(process.env.SOLID_RUNTIME === 'production' ? productionSolid : [])
    ]
  },
  test: { environment: 'happy-dom' }
})
```

### Flush synchronous effects

The smaller `/testing` entry exports a synchronous `act` helper. It runs the callback, flushes pending updates and effects, then returns the callback's result. Await promises and advance timers separately.

```ts
import { act } from '@oviceinc/solid-react-compat/testing'

act(() => button.click())
```

## Browser verification

DOM emulators cannot cover every editor or focus interaction. For each new dependency, build a small page and serve its production output. Change an internal state value, update a prop from Solid and remount the view. Verify focus, portal cleanup and keyboard shortcuts after disposal. Check [the emitted modules](runtime.md#bundle-check) and [compiler cache behavior](compiler.md#verify-cache-reuse) separately.
