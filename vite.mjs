import { existsSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import solid from 'vite-plugin-solid'

const packageName = '@oviceinc/solid-react-compat'

// Native Solid views start with this pragma, which TypeScript needs as well.
// Every other .tsx file is a React-style view, whatever its name or location.
const solidPragma = /^\s*\/\*\*?\s*@jsxImportSource\s+solid-js\s*\*\//

function solidViews() {
  const plugin = solid({
    include: /\.tsx$/,
    solid: { moduleName: packageName + '/web' }
  })
  const { transform } = plugin
  return {
    ...plugin,
    transform(source, ...args) {
      if (!solidPragma.test(source)) return null
      return transform.call(this, source, ...args)
    }
  }
}

const compatibilityDeps = [
  packageName,
  packageName + '/web',
  packageName + '/testing',
  'react',
  'react-dom',
  'react-dom/client',
  'react/compiler-runtime',
  'react/jsx-runtime',
  'react/jsx-dev-runtime'
]

/** @returns {import('vite').PluginOption} */
export function solidReactCompat({ liveSource = false } = {}) {
  // In this checkout the test projects run against the same source modules
  // they import directly. Installed packages always contain compiled JS.
  const source =
    liveSource && existsSync(new URL('./src/index.ts', import.meta.url))
  const file = (name) =>
    fileURLToPath(
      new URL(
        source ? './src/' + name + '.ts' : './dist/' + name + '.js',
        import.meta.url
      )
    )
  const runtime = (name) => file('compat/' + name)

  return [
    solidViews(),
    {
      name: 'ovice-solid-react-compat',
      generateBundle(_, bundle) {
        for (const chunk of Object.values(bundle)) {
          if (chunk.type !== 'chunk') continue
          for (const id of Object.keys(chunk.modules)) {
            if (
              /(?:^|[/\\])node_modules[/\\](react|react-dom|react-reconciler)[/\\]/.test(
                id
              )
            ) {
              this.error('React runtime reached the Solid bundle through ' + id)
            }
          }
        }
      },
      config(_, { mode }) {
        // Prebundle all entries together or keep all of them live. Mixing
        // the two would give app code and libraries separate hook owners.
        const optimizeDeps = liveSource
          ? { exclude: compatibilityDeps }
          : { include: compatibilityDeps }
        return {
          optimizeDeps: mode === 'test' ? {} : optimizeDeps,
          // An externalized Vitest import would select Solid's server build
          // instead of the browser runtime shared by the app and its tests.
          ssr: { noExternal: [packageName] },
          resolve: {
            dedupe: ['solid-js'],
            alias: [
              ...(source
                ? [
                    {
                      find: /^@oviceinc\/solid-react-compat$/,
                      replacement: file('index')
                    },
                    {
                      find: /^@oviceinc\/solid-react-compat\/testing$/,
                      replacement: file('testing')
                    },
                    {
                      find: /^@oviceinc\/solid-react-compat\/test-utils$/,
                      replacement: file('test-utils')
                    }
                  ]
                : []),
              {
                find: /^@oviceinc\/solid-react-compat\/web$/,
                replacement: file('web')
              },
              { find: /^react$/, replacement: runtime('react') },
              {
                find: /^react\/compiler-runtime$/,
                replacement: runtime('compiler-runtime')
              },
              {
                find: /^react\/jsx(-dev)?-runtime$/,
                replacement: runtime('elements')
              },
              {
                find: /^react-dom(\/client|\/profiling)?$/,
                replacement: runtime('dom')
              }
            ]
          }
        }
      }
    }
  ]
}
