import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:5179'
export default defineConfig({
  testDir: 'tests/e2e', testMatch: '**/*.e2e.ts',
  use: { baseURL, channel: 'chromium' },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5179 --strictPort',
    url: baseURL,
  },
})
