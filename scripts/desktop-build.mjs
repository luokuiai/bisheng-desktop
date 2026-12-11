import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { ENTERPRISE_BUILD_INPUT, parseEnterpriseBuildOptions } from './enterprise-build-options.mjs'

const require = createRequire(import.meta.url)
const [command, ...args] = process.argv.slice(2)

function run(script, args) {
  const result = spawnSync(process.execPath, [script, ...args], { stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}

function build(login, viteArgs) {
  for (const task of ['workspace:prepare', 'reference-icons:prepare', 'office:prepare', 'ppt:build']) {
    run(process.env.npm_execpath, ['run', task])
  }
  const vite = join(dirname(require.resolve('electron-vite/package.json')), 'bin', 'electron-vite.js')
  // Electron Vite ignores trailing arguments after `--` when building. Its config
  // reads this payload from the same process, so each invocation has its own policy.
  const separator = viteArgs.includes('--') ? [] : ['--']
  run(vite, ['build', ...viteArgs, ...separator, ENTERPRISE_BUILD_INPUT + JSON.stringify(login)])
}

try {
  if (command === 'build') {
    const { login, forwarded } = parseEnterpriseBuildOptions(args)
    build(login, forwarded)
  } else if (command === 'package' || command === 'package-win') {
    const [mode, ...builderArgs] = args
    const { login, forwarded } = parseEnterpriseBuildOptions(builderArgs)
    // Local production packages select the DTT feed on both platforms. CI's
    // explicit product selection still wins; channel policies come from the builder.
    process.env.DESKTOP_ARTIFACT_PREFIX ??= 'tantan-ai'
    build(login, ['--mode', mode])
    const builder = command === 'package-win' ? require.resolve('./electron-builder-windows.mjs') : require.resolve('electron-builder/cli.js')
    const hasConfig = forwarded.some(arg => arg === '--config' || arg === '-c' || arg.startsWith('--config=') || arg.startsWith('-c='))
    run(builder, hasConfig ? forwarded : ['--config', 'electron-builder.release.cjs', ...forwarded])
  } else {
    throw new Error('Use an npm build or package script to build the desktop app.')
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
