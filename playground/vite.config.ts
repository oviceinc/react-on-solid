import { cpSync } from 'node:fs'
import { defineConfig } from 'vite'
import babel from '@rolldown/plugin-babel'
import { reactCompilerPreset } from '@vitejs/plugin-react'
import { solidReactCompat } from '@oviceinc/solid-react-compat/vite'

export default defineConfig({
  base: './',
  build: { license: { fileName: 'licenses.md' } },
  plugins: [
    solidReactCompat(),
    babel({
      presets: [reactCompilerPreset()],
      include: /[/\\]src[/\\]react[/\\]/,
      exclude: /[/\\]node_modules[/\\]/
    }),
    {
      name: 'excalidraw-fonts',
      writeBundle() {
        cpSync(
          'node_modules/@excalidraw/excalidraw/dist/prod/fonts',
          'dist/fonts',
          {
            recursive: true
          }
        )
      }
    }
  ]
})
