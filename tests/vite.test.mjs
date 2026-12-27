import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync } from 'node:fs'
import { solidReactCompat } from '../vite.mjs'

test('linked source adapters and React aliases share a single runtime', () => {
  const [, plugin] = solidReactCompat({ liveSource: true })
  const { resolve } = plugin.config({}, { mode: 'development' })
  const name = '@oviceinc/solid-react-compat'
  for (const id of [
    name,
    name + '/web',
    name + '/testing',
    name + '/test-utils',
    'react',
    'react-dom/client',
    'react/compiler-runtime',
    'react/jsx-runtime'
  ]) {
    const path = resolve.alias.find((alias) => alias.find.test(id))?.replacement
    assert.ok(path && path.endsWith('.ts') && existsSync(path), id)
  }
})

test('checks lazy chunks for React without rejecting similarly named packages', () => {
  const [, plugin] = solidReactCompat()
  const build = (id) =>
    plugin.generateBundle.call(
      {
        error(message) {
          throw new Error(message)
        }
      },
      {},
      {
        main: {
          type: 'chunk',
          modules: { 'node_modules/react-is/index.js': {} }
        },
        lazy: { type: 'chunk', modules: { [id]: {} } }
      }
    )
  build('node_modules/solid-js/dist/solid.js')
  for (const name of ['react', 'react-dom', 'react-reconciler']) {
    assert.throws(
      () => build('node_modules/' + name + '/index.js'),
      /React runtime/
    )
  }
})
