import { fileURLToPath } from 'node:url'

const entry = (name) =>
  fileURLToPath(import.meta.resolve('solid-js/package.json')).replace(
    /package\.json$/,
    name
  )

/**
 * Aliases to the build of Solid that the apps ship. Vitest resolves the
 * development build otherwise, which behaves differently: for example, only
 * that one gives each component its own owner.
 */
export const productionSolid = [
  { find: /^solid-js$/, replacement: entry('dist/solid.js') },
  { find: /^solid-js\/web$/, replacement: entry('web/dist/web.js') },
  { find: /^solid-js\/store$/, replacement: entry('store/dist/store.js') }
]

// Import these in a compatibility test project only. Resolving the CommonJS
// store shim directly in Node would bypass Vite's React aliases.
export const testingAliases = [
  {
    find: /^@testing-library\/react$/,
    replacement: '@oviceinc/solid-react-compat/test-utils'
  },
  {
    find: /^use-sync-external-store\/shim\/with-selector$/,
    replacement: 'use-sync-external-store/with-selector'
  },
  {
    find: /^use-sync-external-store\/shim$/,
    replacement: fileURLToPath(
      new URL('./dist/compat/react.js', import.meta.url)
    )
  }
]
