import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./packages/dsh-desktop-client-ui/workspace', import.meta.url)) }
  },
  test: {
    include: ['test/**/*.{test,spec}.{ts,js,mjs}'],
    // Keep pnpm diagnostics visible even when `npm test` suppresses the npm argument banner.
    env: process.env.npm_config_loglevel === 'silent' ? { npm_config_loglevel: 'warn' } : {},
    // ARM64 and Rosetta x64 CI workers share the same Mac. Serialize files in
    // both jobs so ARM64 tests leave CPU and disk headroom for the Intel worker.
    // Windows integration suites also need serialization to avoid EBUSY locks.
    fileParallelism: !(
      process.env.CI &&
      (process.platform === 'darwin' || process.platform === 'win32')
    ),
    testTimeout: 60_000
  }
})
