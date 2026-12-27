import { defineConfig } from 'vitest/config'
import { productionSolid } from './vitest.mjs'
import { solidReactCompat } from './vite.mjs'

const suite = {
  environment: 'happy-dom',
  include: ['src/**/*.spec.{ts,tsx}']
}

export default defineConfig({
  test: {
    projects: [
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
