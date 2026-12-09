delete process.env.ELECTRON_RUN_AS_NODE
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'
import { readEnterprisePlatformOrigin } from './scripts/enterprise-login-config.mjs'

const require = createRequire(import.meta.url)
const { packagedImportsPlugin } = require('./scripts/packaged-imports.cjs') as {
  packagedImportsPlugin(dependencies: Record<string, string>, preload?: boolean): import('rollup').Plugin
}
const { dependencies } = require('./package.json') as { dependencies: Record<string, string> }

export default defineConfig(({ command, mode }) => ({
  main: {
    define: {
      __DSH_ENTERPRISE_PLATFORM_ORIGIN__: JSON.stringify(
        command === 'build' && mode !== 'development' && mode !== 'delivery-test'
          ? readEnterprisePlatformOrigin(resolve('enterprise-login.config.json'))
          : ''
      )
    },
    plugins: [externalizeDepsPlugin(), packagedImportsPlugin(dependencies)]
  },
  preload: {
    plugins: [externalizeDepsPlugin(), packagedImportsPlugin(dependencies, true)],
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/preload/index.ts'),
          'enterprise-chat': resolve('src/preload/enterprise-chat.ts')
        },
        output: {
          format: 'cjs',
          entryFileNames: '[name].cjs'
        },
        // Sandboxed preloads can only require a small set of builtins. Keep
        // `electron` external and never split preload entries, otherwise the
        // generated `chunks/*.cjs` import fails before any bridge is exposed.
        external: ['electron']
      }
    }
  }
}))
