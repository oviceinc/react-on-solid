import { defineConfig } from 'vitest/config'
import { productionSolid } from './vitest.mjs'
import { solidReactCompat } from './vite.mjs'

const parity = 'tests/parity/**/*.spec.{ts,tsx}'
const suite = {
  environment: 'happy-dom',
  pool: 'forks' as const,
  execArgv: ['--expose-gc'],
  include: ['src/**/*.spec.{ts,tsx}', parity]
}

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/compat/**/*.{ts,tsx}'],
      exclude: ['**/*.spec.*'],
      reporter: ['text', 'html', 'json-summary'],
      thresholds: {
        lines: 98,
        statements: 95,
        branches: 90,
        functions: 95
      }
    },
    projects: [
      {
        // Keep the reference project free of Vite aliases and Solid transforms.
        test: { name: 'react-dom', environment: 'happy-dom', include: [parity] }
      },
      {
        plugins: [solidReactCompat({ liveSource: true })],
        test: { ...suite, name: 'development' }
      },
      {
        plugins: [solidReactCompat({ liveSource: true })],
        resolve: { alias: productionSolid },
        test: { ...suite, name: 'production' }
      }
    ]
  }
})
