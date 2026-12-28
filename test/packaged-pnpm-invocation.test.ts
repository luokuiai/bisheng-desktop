import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  PACKAGED_PNPM_ENTRY_ENV,
  PACKAGED_PNPM_RUNNER_ENV,
  buildPackagedPnpmInvocation
} from '../build/packaged-pnpm-invocation.mjs'
import { projectRoot } from './patch-path'

describe('packaged pnpm invocation', () => {
  it('points plugin manager at the Electron executable and the lock-recovery runner', () => {
    const invocation = buildPackagedPnpmInvocation({
      [PACKAGED_PNPM_ENTRY_ENV]: 'C:\\app\\pnpm.cjs',
      [PACKAGED_PNPM_RUNNER_ENV]: 'C:\\app\\pnpm-runner.mjs'
    }, 'C:\\app\\DSH Desktop.exe', () => true)

    expect(invocation).toEqual({
      command: 'C:\\app\\DSH Desktop.exe',
      args: ['C:\\app\\pnpm-runner.mjs', 'C:\\app\\pnpm.cjs'],
      env: { ELECTRON_RUN_AS_NODE: '1' }
    })
  })

  it('omits a runner that is not on disk and still avoids PATH pnpm', () => {
    const invocation = buildPackagedPnpmInvocation({
      [PACKAGED_PNPM_ENTRY_ENV]: 'C:\\app\\pnpm.cjs',
      [PACKAGED_PNPM_RUNNER_ENV]: 'C:\\missing\\pnpm-runner.mjs'
    }, 'C:\\app\\DSH Desktop.exe', (path) => path === 'C:\\app\\pnpm.cjs')

    expect(invocation).toEqual({
      command: 'C:\\app\\DSH Desktop.exe',
      args: ['C:\\app\\pnpm.cjs'],
      env: { ELECTRON_RUN_AS_NODE: '1' }
    })
  })

  it('leaves plugin manager on PATH pnpm when the desktop did not inject an entry', () => {
    expect(buildPackagedPnpmInvocation({}, 'C:\\app\\DSH Desktop.exe', () => true)).toBeUndefined()
    expect(buildPackagedPnpmInvocation({
      [PACKAGED_PNPM_ENTRY_ENV]: 'C:\\missing\\pnpm.cjs'
    }, 'C:\\app\\DSH Desktop.exe', () => false)).toBeUndefined()
  })
})

describe('DSH entry dispatch', () => {
  /**
   * Harness 0.1.5 moved the CLI behind `if (import.meta.main)` and exports
   * `runCli`. The Node entry imports the CLI rather than being it, so a plain
   * import loads the module, runs nothing, and lets the process exit 0 with no
   * diagnostics — the desktop then reports only "Harness stopped unexpectedly
   * (exit code 0)". Lock both halves of the contract.
   */
  it('finds the runCli export the packaged CLI gates behind import.meta.main', async () => {
    const bin = await readFile(join(projectRoot, 'node_modules/@deepseek-ai/dsh/lib/bin.js'), 'utf8')

    // Upstream still gates on import.meta.main and still exports runCli, so
    // the entry has to call it rather than rely on import side effects.
    expect(bin).toContain('import.meta.main')
    expect(bin).toMatch(/export \{[^}]*\brunCli\b/)
  })
})
