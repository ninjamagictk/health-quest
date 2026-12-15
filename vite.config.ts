import { defineConfig } from "vitest/config"
import type { Plugin } from "vite"
import react from '@vitejs/plugin-react'
import { writeFileSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/** ビルド成果物の一覧を Service Worker のプリキャッシュに埋め込む */
function swPrecache(): Plugin {
  return {
    name: 'sw-precache',
    apply: 'build',
    writeBundle(opts, bundle) {
      const dir = opts.dir!
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map'))
      const swPath = resolve(dir, 'sw.js')
      const version = Date.now().toString(36)
      const sw = readFileSync(swPath, 'utf8')
        .replace('__PRECACHE__', JSON.stringify(['./', ...files, 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png']))
        .replace('__VERSION__', version)
      writeFileSync(swPath, sw)
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), swPrecache()],
  test: { include: ['tests/**/*.test.ts'] },
})
