import { readFileSync } from 'node:fs'

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), {
    name: 'steam-vn-alias-buckets',
    generateBundle() {
      const { data, ...source } = JSON.parse(readFileSync('public/steam-vn-aliases.json', 'utf8'))
      const buckets = Array.from({ length: 16 }, () => ({} as Record<string, unknown>))
      for (const [hash, id] of Object.entries(data)) buckets[parseInt(hash[0], 16)][hash] = id
      buckets.forEach((data, i) => this.emitFile({
        type: 'asset', fileName: 'steam-vn-aliases-' + i.toString(16) + '.json',
        source: JSON.stringify({ ...source, data }),
      }))
    },
  }],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'firebase-firestore', test: /\/node_modules\/@firebase\/firestore/ },
            { name: 'firebase-auth', test: /\/node_modules\/@firebase\/auth/ },
            { name: 'firebase', test: /\/node_modules\/(?:@firebase|firebase)\// },
            { name: 'motion', test: /\/node_modules\/framer-motion\// },
            { name: 'react-vendor', test: /\/node_modules\/(?:react|react-dom|react-router|react-router-dom)\// },
          ],
        },
      },
    },
  },
  server: {
    host: '0.0.0.0',
  }
})
