import react from '@vitejs/plugin-react'
import { cardVersion } from './scripts/card-version.ts'
import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  define: { 'import.meta.env.SNUBBED_CARD_VERSION': JSON.stringify(cardVersion) },
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    exclude: [...configDefaults.exclude, '**/*.local/**'],
  },
})
