import { writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { defineConfig, type Plugin } from 'vitest/config'
import { svelte } from '@sveltejs/vite-plugin-svelte'

// dist/.gitkeep is tracked so that the Go side (main.go embeds frontend/dist) builds and tests on a
// fresh clone. Vite empties the folder before each build; this puts the placeholder back.
function keepPlaceholder(): Plugin {
  let outDir = ''
  return {
    name: 'keep-dist-placeholder',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir
    },
    closeBundle() {
      if (basename(outDir) === 'dist') writeFileSync(join(outDir, '.gitkeep'), '')
    },
  }
}

// One frontend, two targets:
//   `vite build`            -> dist/      embedded in the Wails desktop binary
//   `vite build --mode web` -> dist-web/  static site for hosting online
// `base: './'` keeps asset URLs relative so the web build works from any sub-path.
export default defineConfig({
  base: './',
  plugins: [svelte(), keepPlaceholder()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
