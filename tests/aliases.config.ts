import { defineConfig } from 'vitest/config'
import { solidReactCompat } from '@oviceinc/solid-react-compat/vite'
import {
  productionSolid,
  testingAliases
} from '@oviceinc/solid-react-compat/vitest'

export default defineConfig({
  plugins: [solidReactCompat()],
  resolve: { alias: [...testingAliases, ...productionSolid] },
  test: { environment: 'happy-dom', include: ['aliases.test.mjs'] }
})
