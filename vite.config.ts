import { defineConfig } from 'vite'
import { cardVersion } from './scripts/card-version.ts'
import { devtools } from '@tanstack/devtools-vite'

import { tanstackStart } from '@tanstack/react-start/plugin/vite'

import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const config = defineConfig({
  define: { 'import.meta.env.SNUBBED_CARD_VERSION': JSON.stringify(cardVersion) },
  optimizeDeps: { exclude: ['@napi-rs/canvas'] },
  ssr: { external: ['@napi-rs/canvas'] },
  environments: {
    client: {
      build: {
        rolldownOptions: {
          output: {
            codeSplitting: { groups: [{ name: 'react', test: /node_modules\/(react|react-dom|scheduler)\// }] },
          },
        },
      },
    },
  },
  server: {
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.snubbed.local/**', '**/src/data/**', '**/scripts/.cache/**', '**/scripts/schedule.lock.json'] },
  },
  resolve: { tsconfigPaths: true },
  plugins: [!process.env.SNUBBED_BROWSER_TEST && devtools(), tailwindcss(), tanstackStart(), viteReact()],
})

export default config
