delete process.env.ELECTRON_RUN_AS_NODE
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import { desktopProduct } from './build/bisheng-product'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'
import { ENTERPRISE_BUILD_INPUT } from './scripts/enterprise-build-options.mjs'

const require = createRequire(import.meta.url)
const { packagedImportsPlugin } = require('./scripts/release/packaged-imports.cjs') as {
  packagedImportsPlugin(dependencies: Record<string, string>, preload?: boolean): import('rollup').Plugin
}
const { dependencies } = require('./package.json') as { dependencies: Record<string, string> }
const buildInput = process.argv.at(-1)

// The official package is the transplanted shell. Host is a second main entry:
// electron-vite has no separate target, and this process is spawned with ELECTRON_RUN_AS_NODE.
export default defineConfig({
  main: {
    define: {
      __DSH_ENTERPRISE_LOGIN_BUILD__: buildInput?.startsWith(ENTERPRISE_BUILD_INPUT)
        ? buildInput.slice(ENTERPRISE_BUILD_INPUT.length)
        : '{}'
    },
    plugins: [
      desktopProduct(),
      externalizeDepsPlugin(),
      packagedImportsPlugin(dependencies),
      {
        name: 'enterprise-splash',
        enforce: 'pre',
        transform(source, id) {
          if (resolve(id) !== resolve('src/main/shell/app.ts')) return
          const original = "packagedPagePath('splash.html')"
          if (!source.includes(original)) this.error('Desktop splash entry changed. Check the enterprise splash mapping.')
          return {
            code: source.replace(original, "packagedPagePath(app.isPackaged ? 'splash.html' : 'bisheng-splash.html')"),
            map: null
          }
        }
      }
    ],
    build: {
      rollupOptions: {
        input: {
          index: resolve('packages/dsh-desktop-enterprise/desktop/main.ts'),
          host: resolve('src/host/index.ts'),
          'operation-report-worker': resolve('src/main/shell/operation-report-worker.ts')
        }
      }
    }
  },
  preload: {
    resolve: {
      alias: {
        '../../build/brand-mark.svg?raw': resolve('packages/dtt-desktop-enterprise/desktop/update-brand.ts')
      }
    },
    plugins: [desktopProduct(), externalizeDepsPlugin(), packagedImportsPlugin(dependencies, true)],
    build: {
      rollupOptions: {
        input: {
          app: resolve('packages/dsh-desktop-enterprise/desktop/preload.ts'),
          'enterprise-chat': resolve('packages/dsh-desktop-enterprise/desktop/preload/enterprise-chat.ts')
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
})
