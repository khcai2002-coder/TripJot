import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
  // @ts-expect-error Vitest reads test options from Vite config
  test: {
    exclude: ['node_modules/**', 'dist/**', 'firestore.rules.test.ts', 'firebaseLogic.test.ts', 'locale.test.ts', 'authHelpers.test.ts'],
  },
})
