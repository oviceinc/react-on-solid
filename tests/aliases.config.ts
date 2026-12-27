import { defineConfig } from 'vitest/config'
import { reactOnSolid } from '@oviceinc/react-on-solid/vite'
import {
  productionSolid,
  testingAliases
} from '@oviceinc/react-on-solid/vitest'

export default defineConfig({
  plugins: [reactOnSolid()],
  resolve: { alias: [...testingAliases, ...productionSolid] },
  test: { environment: 'happy-dom', include: ['aliases.test.mjs'] }
})
