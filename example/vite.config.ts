// vite.config.ts
import { defineConfig } from 'vite'
import babel from '@rolldown/plugin-babel'
import { reactCompilerPreset } from '@vitejs/plugin-react'
import { solidReactCompat } from '@oviceinc/solid-react-compat/vite'

export default defineConfig({
  plugins: [
    solidReactCompat(),
    babel({
      presets: [reactCompilerPreset()],
      include: /[/\\]src[/\\]react[/\\]/,
      exclude: /[/\\]node_modules[/\\]/
    })
  ]
})
