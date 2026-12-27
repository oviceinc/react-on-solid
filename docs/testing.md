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
| `npm test` | Vitest against both development and production builds of Solid |
| `npm run test:package` | The installed tarball's exports, types, hook state, compiler cache and example page in both a production preview and a development server |
| `npm run test:ci` | Tag validation, Vite alias and bundle checks, type checking, both Vitest builds and the installed package |
| `npm run check` | Both required checks, `npm run lint` followed by `npm run test:ci` |

The [Package workflow](https://github.com/oviceinc/solid-react-compat/actions/workflows/package.yml) runs two independent jobs. The `lint` job runs `npm run lint`. The `test` job runs `npm run test:ci`. Both must pass before merging into `main` or publishing a tag. If one fails, run its command locally to reproduce the failure.

Development and production differ in how Solid creates component owners. Running both protects the order in which child and parent effects run. An installed-package check also catches missing exports and type declarations that a test using relative source imports could miss.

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
