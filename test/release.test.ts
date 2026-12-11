import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const projectRoot = path.resolve(import.meta.dirname, '..')

it('prepares only the PPT runtime before focused Windows regressions', async () => {
  const packageJson = JSON.parse(
    await readFile(path.join(projectRoot, 'package.json'), 'utf8')
  ) as { scripts: Record<string, string> }

  expect(packageJson.scripts['pretest:windows']).toBe('npm run ppt:build')
  expect(packageJson.scripts.pretest).toBe('npm run workspace:prepare && npm run reference-icons:prepare && npm run office:prepare && npm run ppt:build')
  expect(packageJson.scripts.build).toBe('node scripts/desktop-build.mjs build')
  const buildScript = await readFile(path.join(projectRoot, 'scripts/desktop-build.mjs'), 'utf8')
  expect(buildScript).toContain("['workspace:prepare', 'reference-icons:prepare', 'office:prepare', 'ppt:build']")
})

it('defaults Windows to focused regressions and makes recovery UI an explicit dispatch check', async () => {
  const yaml = createRequire(import.meta.url)('js-yaml') as {
    load: (source: string) => {
      on: { workflow_dispatch: { inputs: Record<string, { default: boolean }> } }
      jobs: Record<string, { steps: Array<{ name?: string; if?: string; run?: string }> }>
    }
  }
  const workflow = yaml.load(await readFile(path.join(projectRoot, '.github/workflows/release.yml'), 'utf8'))
  const steps = workflow.jobs['windows-x64']?.steps ?? []
  const focused = steps.find(step => step.name === 'Run focused Windows regressions')
  const complete = steps.find(step => step.name === 'Run complete Windows test suite')
  const recovery = steps.find(step => step.name === 'Check recovery UI on native Windows at three display scales')
  expect(focused?.run).toBe('npx --no-install vitest run --config vitest.windows.config.ts')
  expect(complete?.run).toBe('npx --no-install vitest run')
  const buildIndex = steps.findIndex(step => step.name === 'Build Windows application once')
  expect(buildIndex).toBeGreaterThan(-1)
  expect(buildIndex).toBeLessThan(steps.findIndex(step => step === focused))
  expect(buildIndex).toBeLessThan(steps.findIndex(step => step === complete))
  expect(workflow.on.workflow_dispatch.inputs.windows_full_tests?.default).toBe(false)
  expect(workflow.on.workflow_dispatch.inputs.windows_recovery_ui?.default).toBe(false)
  const evaluate = (expression: string | undefined, event: string, inputs: Record<string, boolean>) =>
    new Function('github', 'inputs', `return (${expression})`)({ event_name: event }, inputs) as boolean
  for (const event of ['push', 'workflow_dispatch']) {
    expect(evaluate(focused?.if, event, {})).toBe(true)
    expect(evaluate(complete?.if, event, {})).toBe(false)
    expect(evaluate(recovery?.if, event, {})).toBe(false)
  }
  expect(evaluate(focused?.if, 'workflow_dispatch', { windows_full_tests: true })).toBe(false)
  expect(evaluate(complete?.if, 'workflow_dispatch', { windows_full_tests: true })).toBe(true)
  expect(evaluate(recovery?.if, 'workflow_dispatch', { windows_recovery_ui: true })).toBe(true)
  expect(evaluate(recovery?.if, 'push', { windows_recovery_ui: true })).toBe(false)
})

it('builds Windows only for release tags or an explicit manual platform selection', async () => {
  const yaml = createRequire(import.meta.url)('js-yaml') as {
    load: (source: string) => {
      on: { pull_request?: unknown; workflow_dispatch: { inputs: { target: { default: string } } } }
      jobs: Record<string, { if: string }>
    }
  }
  const workflow = yaml.load(await readFile(path.join(projectRoot, '.github/workflows/release.yml'), 'utf8'))
  expect(workflow.on.pull_request).toBeUndefined()
  expect(workflow.on.workflow_dispatch.inputs.target.default).toBe('macos')
  const evaluate = new Function('github', 'inputs', 'startsWith', `return (${workflow.jobs['windows-x64']?.if})`) as
    (github: { event_name: string; ref_type: string }, inputs: { target: string },
     startsWith: (value: string, prefix: string) => boolean) => boolean
  for (const [event, ref, target, expected] of [
    ['pull_request', 'refs/pull/1/merge', 'all', false],
    ['push', 'refs/heads/main', 'all', false],
    ['push', 'refs/tags/v1.0.2', '', true],
    ['push', 'refs/tags/dtt-v1.0.2', '', true],
    ['workflow_dispatch', 'refs/heads/main', 'macos', false],
    ['workflow_dispatch', 'refs/heads/main', 'windows', true],
    ['workflow_dispatch', 'refs/heads/main', 'all', true]
  ] as const) {
    const refType = ref.startsWith('refs/tags/') ? 'tag' : 'branch'
    expect(evaluate({ event_name: event, ref_type: refType }, { target }, (value, prefix) => value.startsWith(prefix))).toBe(expected)
  }
})

const releaseAssets = [
  'luokui-ai-mac-arm64.dmg',
  'luokui-ai-mac-x64.dmg',
  'luokui-ai-windows-x64-setup.exe'
]

/** The exact Harness build every `@deepseek-ai/dsh-*` production dep is pinned to. */
const HARNESS_VERSION = '0.2.1-rc.2'

describe('GitHub release contract', () => {
  it('keeps the package and lockfile versions aligned', async () => {
    const packageJson = JSON.parse(
      await readFile(path.join(projectRoot, 'package.json'), 'utf8')
    ) as { version: string }
    const packageLock = JSON.parse(
      await readFile(path.join(projectRoot, 'package-lock.json'), 'utf8')
    ) as { version: string; packages: Record<string, { version?: string }> }

    expect(packageLock.version).toBe(packageJson.version)
    expect(packageLock.packages['']?.version).toBe(packageJson.version)
  })

  it('declares required DSH peer packages as production dependencies', async () => {
    const packageLock = JSON.parse(
      await readFile(path.join(projectRoot, 'package-lock.json'), 'utf8')
    ) as {
      packages: Record<string, { dev?: boolean; peer?: boolean }>
    }

    // A lock location is a path, so nested installs read as
    // `node_modules/<host>/node_modules/<name>`. Only the segment after the
    // last `node_modules/` names the package: without that, a third-party peer
    // that npm nested under a DSH package (rc.8 gives ui-trajectory its own
    // React 19) reads as a DSH package and trips this guard.
    const packageNameOf = (location: string): string =>
      location.slice(location.lastIndexOf('node_modules/') + 'node_modules/'.length)

    const peerOnlyRuntimePackages = Object.entries(packageLock.packages)
      .filter(
        ([location, metadata]) =>
          packageNameOf(location).startsWith('@deepseek-ai/') &&
          metadata.peer === true &&
          metadata.dev !== true
      )
      .map(([location]) => packageNameOf(location))

    expect(peerOnlyRuntimePackages).toEqual([])
  })

  it('vendors upstream-new closure packages as file: production deps with no registry resolution', async () => {
    const packageJson = JSON.parse(
      await readFile(path.join(projectRoot, 'package.json'), 'utf8')
    ) as { dependencies: Record<string, string> }
    const packageLockRaw = await readFile(
      path.join(projectRoot, 'package-lock.json'),
      'utf8'
    )
    const packageLock = JSON.parse(packageLockRaw) as {
      packages: Record<string, { resolved?: string; integrity?: string }>
    }

    // alpha.3 introduced these as transitive deps of shipped packages; they are
    // explicit production deps so the lockfile pins them like the rest of the
    // closure instead of letting a transitive range float.
    const promotedClosurePackages = [
      '@deepseek-ai/dsh-client-ui-schedule',
      '@deepseek-ai/dsh-deque',
      '@deepseek-ai/dsh-session-turn-outline',
      '@deepseek-ai/dsh-util-time',
      '@deepseek-ai/dsh-util-values'
    ]

    for (const packageName of promotedClosurePackages) {
      expect(packageJson.dependencies[packageName]).toBe(HARNESS_VERSION)
    }

    // Upstream publishes the official CI build to the registry, so every
    // `@deepseek-ai/dsh-*` dep is pinned to one exact version and every
    // resolution carries an integrity hash — `npm ci` stays reproducible
    // without vendoring tarballs into the repository.
    const harnessDeps = Object.entries(packageJson.dependencies).filter(
      ([name]) => name.startsWith('@deepseek-ai/dsh')
    )
    expect(harnessDeps.length).toBeGreaterThan(200)
    for (const [name, range] of harnessDeps) {
      expect(range, name).toBe(HARNESS_VERSION)
      const entry = packageLock.packages[`node_modules/${name}`]
      expect(entry?.resolved, name).toMatch(/^https?:\/\//)
      expect(entry?.integrity, name).toMatch(/^sha\d+-/)
    }

    // The vendored-tarball layout is gone; nothing may resolve from it.
    expect(packageLockRaw).not.toMatch(/file:packages\/harness-/)
  })

  it('keeps the official Harness closure at one version without promoting optional providers or test support', async () => {
    const packageJson = JSON.parse(
      await readFile(path.join(projectRoot, 'package.json'), 'utf8')
    ) as { dependencies: Record<string, string> }
    const packageLock = JSON.parse(
      await readFile(path.join(projectRoot, 'package-lock.json'), 'utf8')
    ) as { packages: Record<string, { version?: string }> }

    for (const [location, metadata] of Object.entries(packageLock.packages)) {
      const name = location.slice(location.lastIndexOf('node_modules/') + 'node_modules/'.length)
      if (/^@deepseek-ai\/dsh(?:-|$)/.test(name)) {
        expect(metadata.version, location).toBe(HARNESS_VERSION)
      }
    }

    const excludedHarnessPackages = [
      '@deepseek-ai/cordis-plugin-logger-console',
      '@deepseek-ai/dsh-agent-loop-testkit',
      '@deepseek-ai/dsh-client-test-runtime',
      '@deepseek-ai/dsh-client-web',
      // upstream 0.1.2-rc.1 moved this to packages/experimental/ (out of the
      // dsh family tarball set); desktop continues not to bundle it.
      '@deepseek-ai/dsh-code-runtime-python',
      '@deepseek-ai/dsh-e2b',
      '@deepseek-ai/dsh-fs-e2b',
      '@deepseek-ai/dsh-llm-mock-server',
      '@deepseek-ai/dsh-llm-replay',
      '@deepseek-ai/dsh-loader-smoke',
      '@deepseek-ai/dsh-lsp',
      '@deepseek-ai/dsh-lsp-stdio',
      '@deepseek-ai/dsh-sdk-client',
      // NOTE: @deepseek-ai/dsh-session-persistence-sqlite was removed upstream in
      // 0.1.2-alpha.3, so its exclusion assertion is gone. dsh-storage-sqlite is
      // likewise no longer in the closure but its guard is kept defensively.
      '@deepseek-ai/dsh-session-snapshot',
      '@deepseek-ai/dsh-storage-sqlite',
      '@deepseek-ai/dsh-subagent-acp',
      '@deepseek-ai/dsh-subagent-claude-code',
      '@deepseek-ai/dsh-subagent-codex',
      '@deepseek-ai/dsh-subagent-dsh-sdk',
      '@deepseek-ai/dsh-subprocess-e2b',
      '@deepseek-ai/dsh-tool-lsp',
      '@deepseek-ai/dsh-web-search-exa',
      '@deepseek-ai/dsh-web-search-perplexity'
    ]

    for (const packageName of excludedHarnessPackages) {
      expect(packageJson.dependencies[packageName]).toBeUndefined()
      expect(packageLock.packages[`node_modules/${packageName}`]).toBeUndefined()
    }
    // Official bundles own these, including the rc.2 retrieval API and model badge.
    for (const packageName of [
      '@deepseek-ai/dsh-tool-terminal',
      '@deepseek-ai/dsh-tool-session-query',
      '@deepseek-ai/dsh-session-title-all-prompts-llm',
      '@deepseek-ai/dsh-web-deepseek-api',
      '@deepseek-ai/dsh-client-ui-deepseek-model-label-1017'
    ]) {
      expect(packageJson.dependencies[packageName]).toBeUndefined()
      expect(packageLock.packages[`node_modules/${packageName}`]).toBeDefined()
    }
    expect(packageLock.packages['node_modules/@anthropic-ai/claude-agent-sdk']).toBeUndefined()
    expect(packageLock.packages['node_modules/@openai/codex']).toBeUndefined()
  })

  it('uses stable platform-specific artifact names', async () => {
    const packageJson = JSON.parse(
      await readFile(path.join(projectRoot, 'package.json'), 'utf8')
    ) as {
      build: {
        artifactName: string
        dmg: { title: string }
        extraResources: Array<{ from: string; to: string }>
        win: { target: Array<{ target: string; arch: string[] }>; requestedExecutionLevel?: string }
        nsis: { artifactName: string; include: string }
        portable?: unknown
      }
    }
    const harnessNodeEntry = await readFile(
      path.join(projectRoot, 'build', 'harness-node-entry.mjs'),
      'utf8'
    )
    const windowsHiddenConsole = await readFile(
      path.join(projectRoot, 'build', 'windows-hidden-console.mjs'),
      'utf8'
    )
    const windowsHideConsoleImport = await readFile(
      path.join(projectRoot, 'build', 'windows-hide-console-import.mjs'),
      'utf8'
    )

    expect(packageJson.build.artifactName).toBe('luokui-ai-${os}-${arch}.${ext}')
    expect(packageJson.build.dmg.title).toBe('${productName} v${version}')
    expect(packageJson.build.extraResources).toContainEqual({
      from: 'build/app-icon.png',
      to: 'icon.png'
    })
    expect(packageJson.build.extraResources).toContainEqual({
      from: 'build/windows-hidden-console.mjs',
      to: 'windows-hidden-console.mjs'
    })
    expect(harnessNodeEntry).toContain("await import('./windows-hidden-console.mjs')")
    // A top-level import: leaving this out of the package does not degrade the
    // host peer fallback, it stops the Harness entry from loading at all.
    expect(packageJson.build.extraResources).toContainEqual({
      from: 'build/host-module-fallback.mjs',
      to: 'host-module-fallback.mjs'
    })
    expect(harnessNodeEntry).toContain("from './host-module-fallback.mjs'")
    expect(packageJson.build.extraResources).toContainEqual({
      from: 'build/packaged-pnpm-invocation.mjs',
      to: 'packaged-pnpm-invocation.mjs'
    })
    expect(harnessNodeEntry).toContain("from './packaged-pnpm-invocation.mjs'")
    expect(packageJson.build.extraResources).toContainEqual({
      from: 'build/office-engine-resolution.mjs',
      to: 'office-engine-resolution.mjs'
    })
    expect(harnessNodeEntry).toContain("from './office-engine-resolution.mjs'")
    expect(windowsHiddenConsole).toContain('export function createHiddenConsole')
    expect(packageJson.build.extraResources).toContainEqual({
      from: 'build/windows-child-process-hide.mjs',
      to: 'windows-child-process-hide.mjs'
    })
    expect(windowsHideConsoleImport).toContain("await import('./windows-hidden-console.mjs')")
    expect(windowsHideConsoleImport).toContain('enforceWindowsChildProcessHide')
    expect(packageJson.build.extraResources).toContainEqual({
      from: 'build/windows-hide-console-import.mjs',
      to: 'windows-hide-console-import.mjs'
    })
    expect(packageJson.build.extraResources).toContainEqual({
      from: 'build/splash.html',
      to: 'splash.html'
    })
    expect(packageJson.build.extraResources).not.toContainEqual(
      expect.objectContaining({ to: expect.stringMatching(/dsh-loader.*\.gif$/) })
    )
    expect(packageJson.build.extraResources).toContainEqual({
      from: 'build/dsh-desktop.patch.yml',
      to: 'dsh-desktop.patch.yml'
    })
    expect(packageJson.build.extraResources).toContainEqual({
      from: 'build/dsh-desktop-safe.patch.yml',
      to: 'dsh-desktop-safe.patch.yml'
    })
    expect(packageJson.build.extraResources).toContainEqual({
      from: 'build/web-import.html',
      to: 'web-import.html'
    })
    expect(packageJson.build.nsis.artifactName).toBe(
      'luokui-ai-windows-${arch}-setup.${ext}'
    )
    expect(packageJson.build.nsis.include).toBe('build/installer.nsh')
    expect(packageJson.build.win.target).toEqual([{ target: 'nsis', arch: ['x64'] }])
    expect(packageJson.build.win.requestedExecutionLevel).toBe('asInvoker')
    expect(packageJson.build.portable).toBeUndefined()
  })

  it('keeps update metadata on the latest channel for pre-release versions', async () => {
    const packageJson = JSON.parse(
      await readFile(path.join(projectRoot, 'package.json'), 'utf8')
    ) as { build: { detectUpdateChannel?: boolean } }

    // A version like 0.8.0-rc.1 would otherwise make electron-builder write
    // rc-mac.yml / rc.yml instead of latest-mac.yml / latest.yml, which every
    // downstream release step expects by name.
    expect(packageJson.build.detectUpdateChannel).toBe(false)
  })

  it('publishes update metadata for installed desktop builds', async () => {
    const packageJson = JSON.parse(
      await readFile(path.join(projectRoot, 'package.json'), 'utf8')
    ) as {
      dependencies: Record<string, string>
      build: {
        appId: string
        productName: string
        protocols: Array<{ name: string; schemes: string[] }>
        publish: Array<{ provider: string; url?: string; owner?: string; repo?: string }>
        win: { executableName: string; signExecutable: boolean; verifyUpdateCodeSignature: boolean; signtoolOptions?: unknown }
      }
    }
    const workflow = await readFile(
      path.join(projectRoot, '.github', 'workflows', 'release.yml'),
      'utf8'
    )

    expect(packageJson.dependencies['electron-updater']).toBeTruthy()
    expect(packageJson.build.appId).toBe('com.tantanai.eai')
    expect(packageJson.build.productName).toBe('TanTan-AI')
    expect(packageJson.build.win.executableName).toBe('TanTan-AI')
    expect(packageJson.build.protocols).toEqual([
      { name: 'TanTan-AI Enterprise Login', schemes: ['tantanai'] }
    ])
    expect(packageJson.build.publish).toEqual([
      {
        provider: 'generic',
        url: '${env.BISHENG_UPDATE_URL}'
      }
    ])
    expect(packageJson.build.win.verifyUpdateCodeSignature).toBe(false)
    expect(packageJson.build.win.signExecutable).toBe(false)
    expect(packageJson.build.win.signtoolOptions).toBeUndefined()
    for (const asset of [
      'latest-mac-arm64.yml',
      'latest-mac-x64.yml',
      'latest-mac.yml',
      'latest.yml',
      'luokui-ai-mac-arm64.zip.blockmap',
      'luokui-ai-mac-x64.zip.blockmap',
      'luokui-ai-windows-x64-setup.exe.blockmap'
    ]) {
      expect(workflow).toContain(asset)
    }
    expect(workflow).toContain('merge-mac-update-metadata.mjs')
    expect(workflow).toContain('Verify release assets before publication')
    expect(workflow).toContain('verify-release-assets.mjs release-assets')
    expect(workflow).toContain('Configure isolated macOS output')
    expect(workflow).toContain('ENTERPRISE_PLATFORM_ORIGIN: ${{ vars.ENTERPRISE_PLATFORM_ORIGIN }}')
    expect(workflow).toContain('--ENTERPRISE_PLATFORM_ORIGIN="$ENTERPRISE_PLATFORM_ORIGIN"')
    expect(workflow).toContain('--ENTERPRISE_PLATFORM_ORIGIN="$env:ENTERPRISE_PLATFORM_ORIGIN"')
    expect(workflow).toContain(
      'MACOS_OUTPUT_DIR=$RUNNER_TEMP/luokui-ai-macos-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT-${{ matrix.arch }}'
    )
    expect(workflow).toContain(
      'scripts/package-signed-macos.sh "${{ matrix.arch }}" electron-builder.release.cjs "$MACOS_OUTPUT_DIR"'
    )
    expect(workflow).toContain(
      'scripts/package-signed-macos.sh "${{ matrix.arch }}" electron-builder.dev.cjs "$MACOS_OUTPUT_DIR"'
    )
    expect(workflow).toContain(
      'stage-development-assets.mjs ${{ matrix.arch }} "$MACOS_OUTPUT_DIR"'
    )
    expect(workflow).not.toContain('dist/${{ matrix.app-directory }}/BISHENG.app')
    expect(workflow).toContain('dist\\win-unpacked\\TanTan-AI.exe')
    expect(workflow).toContain('--title "$release_title $release_tag"')
  })

  it('keeps builder jobs from attempting implicit tag publishing', async () => {
    const packageJson = JSON.parse(
      await readFile(path.join(projectRoot, 'package.json'), 'utf8')
    ) as { scripts: Record<string, string> }

    for (const script of [
      'package:mac',
      'package:mac:arm64',
      'package:mac:x64',
      'package:win',
      'package:dev:mac:arm64',
      'package:dev:mac:x64',
      'package:dev:win'
    ]) {
      expect(packageJson.scripts[script]).toContain('--publish never')
    }
  })

  it('packages branch builds with the production installation identity', async () => {
    const packageJson = JSON.parse(
      await readFile(path.join(projectRoot, 'package.json'), 'utf8')
    ) as { scripts: Record<string, string> }
    const developmentConfig = createRequire(import.meta.url)('../electron-builder.dev.cjs') as {
      appId: string
      productName: string
      protocols: Array<{ name: string; schemes: string[] }>
      directories: { output: string }
      extraMetadata: { productName: string; name?: string; dshDesktopChannel?: string }
      artifactName: string
      nsis: { artifactName: string }
    }

    expect(packageJson.scripts['package:dev:dir']).toContain('npm run build')
    expect(packageJson.scripts['package:dev:dir']).toContain('electron-builder.dev.cjs')
    expect(packageJson.scripts['package:dev:mac:arm64']).toContain('verify-target.mjs darwin arm64')
    expect(packageJson.scripts['package:dev:mac:arm64']).toContain('electron-builder.dev.cjs')
    expect(packageJson.scripts['package:dev:mac:x64']).toContain('verify-target.mjs darwin x64')
    expect(packageJson.scripts['package:dev:mac:x64']).toContain('electron-builder.dev.cjs')
    expect(packageJson.scripts['package:dev:win']).toContain('verify-target.mjs win32 x64')
    expect(packageJson.scripts['package:dev:win']).toContain('electron-builder.dev.cjs')
    expect(packageJson.scripts['package:dev:win']).toContain('--publish never')
    expect(developmentConfig.appId).toBe('com.tantanai.eai')
    expect(developmentConfig.productName).toBe('TanTan-AI')
    expect(developmentConfig.extraMetadata.productName).toBe('TanTan-AI')
    expect(developmentConfig.protocols).toEqual([
      { name: 'TanTan-AI Enterprise Login', schemes: ['tantanai'] }
    ])
    expect(developmentConfig.directories.output).toBe('dist-dev')
    expect(developmentConfig.extraMetadata.name).toBeUndefined()
    expect(developmentConfig.extraMetadata.dshDesktopChannel).toBeUndefined()
    expect(developmentConfig.artifactName).toBe('luokui-ai-${os}-${arch}.${ext}')
    expect(developmentConfig.nsis.artifactName).toBe('luokui-ai-windows-${arch}-setup.${ext}')
  })

  it('builds and publishes every supported platform', async () => {
    const workflow = await readFile(
      path.join(projectRoot, '.github', 'workflows', 'release.yml'),
      'utf8'
    )

    expect(workflow).toContain('runner: macos-15')
    expect(workflow).toContain('runner: macos-15-intel')
    expect(workflow).toContain('runs-on: ${' + '{ matrix.runner }}')
    expect(workflow).toContain('runs-on: ubuntu-24.04')
    expect(workflow).toContain('runs-on: windows-2022')
    expect(workflow).toContain('node scripts/electron-builder-windows.mjs --win --x64 --publish never --config electron-builder.dev.cjs')
    expect(workflow).toContain('Smoke test packaged Windows Harness')
    expect(workflow).toContain('$sourceExecutable = Get-Item $env:SMOKE_EXE')
    expect(workflow).toContain("$isolatedApp = Join-Path $env:RUNNER_TEMP")
    expect(workflow).toContain('$executable = Join-Path $isolatedApp $sourceExecutable.Name')
    expect(workflow).toContain('-WorkingDirectory $isolatedApp')
    expect(workflow).toContain('Packaged koffi native binding failed (exit code')
    expect(workflow).toContain("'dist-dev\\win-unpacked\\TanTan-AI.exe'")
    expect(workflow).toContain('if (-not [string]::IsNullOrEmpty($log))')
    expect(workflow).toContain("dsh web: (http://127\\.0\\.0\\.1:\\d+/\\?token=[^\\s]+)")
    expect(workflow).toContain('-SessionVariable harnessSession')
    expect(workflow).toContain('-WebSession $harnessSession')
    expect(workflow).toContain('Packaged Windows Harness smoke test passed.')
    expect(workflow).toContain('payload = @{ args = @{ request = $request } }')
    expect(workflow).toContain("Invoke-HarnessRpc 'workspace/create'")
    expect(workflow).toContain("Invoke-HarnessRpc 'session/create'")
    expect(workflow).toContain('Harness process exited after workspace and session creation.')
    expect(workflow).toContain('& taskkill.exe /PID $desktop.Id /T /F')
    expect(workflow).toContain('Remove-Item -Recurse -Force $isolatedApp')
    expect(workflow).toContain('Failed to remove packaged Windows smoke copy')
    expect(workflow).toContain('prerelease_tag:')
    expect(workflow).toContain('signed_version:')
    expect(workflow).toContain('mode:')
    expect(workflow).toContain('--prerelease')
    expect(workflow).toContain('Store windows-x64-dev in draft release')
    expect(workflow).toContain('node scripts/stage-development-assets.mjs windows')
    for (const asset of releaseAssets) expect(workflow).toContain(asset)
    expect(
      workflow.match(
        /npm version --no-git-tag-version --allow-same-version "\$\{GITHUB_REF_NAME#dtt-\}"/g
      )
    ).toHaveLength(2)
  })

  it('requires Developer ID signing for every macOS release and development package', async () => {
    const packageJson = JSON.parse(await readFile(path.join(projectRoot, 'package.json'), 'utf8')) as {
      build: { mac: { identity: string; forceCodeSigning: boolean; notarize: boolean }; afterSign?: string }
    }
    expect(packageJson.build.mac).toMatchObject({ identity: '-', forceCodeSigning: true, notarize: false })
    expect(packageJson.build.afterSign).toBeUndefined()
    const { jobs } = createRequire(import.meta.url)('js-yaml').load(await readFile(path.join(projectRoot, '.github/workflows/release.yml'), 'utf8')) as {
      jobs: { macos: { steps: Array<{ name?: string; if?: string; run?: string; env?: Record<string, string> }> } }
    }
    const { steps } = jobs.macos
    const signIndex = steps.findIndex(step => step.name === 'Build signed ${{ matrix.label }} release package')
    const sign = steps[signIndex]
    const developmentIndex = steps.findIndex(step => step.name === 'Build signed ${{ matrix.label }} development package')
    const development = steps[developmentIndex]
    const stageIndex = steps.findIndex(step => step.name === 'Stage ${{ matrix.label }} assets in draft release')
    expect(signIndex).toBeGreaterThanOrEqual(0)
    expect(developmentIndex).toBeGreaterThanOrEqual(0)
    expect(stageIndex).toBeGreaterThan(signIndex)
    expect(sign?.run).toContain('scripts/package-signed-macos.sh "${{ matrix.arch }}" electron-builder.release.cjs "$MACOS_OUTPUT_DIR"')
    expect(development?.run).toContain('scripts/package-signed-macos.sh "${{ matrix.arch }}" electron-builder.dev.cjs "$MACOS_OUTPUT_DIR"')
    const signingEnv = {
      CSC_LINK: '${{ secrets.DTT_MAC_CSC_LINK }}',
      CSC_KEY_PASSWORD: '${{ secrets.DTT_MAC_CSC_KEY_PASSWORD }}',
      APPLE_ID: '${{ secrets.DTT_APPLE_ID }}',
      APPLE_APP_SPECIFIC_PASSWORD: '${{ secrets.DTT_APPLE_APP_SPECIFIC_PASSWORD }}',
      APPLE_TEAM_ID: '${{ secrets.DTT_APPLE_TEAM_ID }}'
    }
    expect(sign?.env).toEqual(signingEnv)
    expect(development?.env).toEqual(signingEnv)
    expect(steps.filter(step => Object.values(step.env ?? {}).some(value => /\bsecrets\.DTT_(?:MAC|APPLE)_/.test(value)))).toEqual([sign, development])
    const evaluate = (expression: string | undefined) => new Function('github', 'inputs', `return (${expression})`)
    const shouldSign = evaluate(sign?.if)
    const shouldBuildDevelopment = evaluate(development?.if)
    const shouldStage = evaluate(steps[stageIndex]?.if)
    for (const [ref, mode, signed, developmentBuild] of [
      ['refs/tags/dtt-v1.2.3', '', true, false],
      ['refs/tags/v1.2.3', '', true, false],
      ['refs/heads/dtt', 'signed', true, false],
      ['refs/heads/dtt-develop', 'prerelease', true, false],
      ['refs/heads/develop', 'signed', true, false],
      ['refs/heads/main', 'prerelease', true, false],
      ['refs/heads/dtt-develop', 'development', false, true]
    ] as const) {
      const github = { ref, ref_type: mode ? 'branch' : 'tag', event_name: mode ? 'workflow_dispatch' : 'push' }
      expect(shouldSign(github, { mode }), ref).toBe(signed)
      expect(shouldBuildDevelopment(github, { mode }), ref).toBe(developmentBuild)
      expect(shouldStage(github, { mode }), ref).toBe(signed)
    }
  })

  it('signs and stages Windows installers directly before publication', async () => {
    const workflow = await readFile(path.join(projectRoot, '.github/workflows/release.yml'), 'utf8')
    expect(workflow).toContain('Stage Windows assets in draft release')
    expect(workflow).toContain('Install ssign for Windows signing')
    expect(workflow).toContain('ssign-windows-x86_64.zip')
    expect(workflow).toContain('DESKTOP_WINDOWS_SIGNING: certum')
    expect(workflow).toContain('CERTUM_OTP: ${{ secrets.CERTUM_OTP }}')
    expect(workflow).toContain('Verify Windows Authenticode signatures')
    expect(workflow).toContain('Get-AuthenticodeSignature')
    expect(workflow).toContain('dist/$env:DESKTOP_ARTIFACT_PREFIX-windows-x64-setup.exe')
    expect(workflow).toContain('dist/$env:DESKTOP_ARTIFACT_PREFIX-windows-x64-setup.exe.blockmap')
    expect(workflow).toContain('dist/latest.yml')
    expect(workflow).not.toMatch(/sign-windows:|DESKTOP_WINDOWS_SIGNING_PIN|JSIGN_JAR|win-unpacked\.tar\.gz/)
    expect(workflow).toContain('verify-release-staging.mjs')
    expect(workflow).toContain("if (Test-Path $packagedNode) { throw 'Standalone Windows node.exe must not be packaged.' }")
  })

  it('gates publication on ARM64 and Windows, with Intel optional', async () => {
    const { jobs } = createRequire(import.meta.url)('js-yaml').load(await readFile(path.join(projectRoot, '.github/workflows/release.yml'), 'utf8')) as {
      jobs: Record<string, { needs?: string | string[]; if?: string; steps?: Array<{ run?: string }> }>
    }
    expect(jobs['sign-windows']).toBeUndefined()
    for (const name of ['publish', 'publish-prerelease', 'publish-signed']) {
      expect(jobs[name]?.needs).toEqual(['macos', 'macos-x64', 'windows-x64'])
      expect(jobs[name]?.if).toContain("needs.windows-x64.result == 'success'")
      expect(jobs[name]?.if).toContain("needs.macos-x64.result == 'skipped'")
    }
    for (const name of ['publish', 'publish-prerelease']) {
      const download = jobs[name]?.steps?.find((step) => step.run?.includes('gh release download'))
      expect(download?.run).toContain(name === 'publish' ? '--pattern "$DESKTOP_ARTIFACT_PREFIX-*"' : "--pattern 'luokui-ai-*'")
    }
    expect(jobs['windows-x64']?.needs).toBe('windows-preflight')
    expect(jobs['windows-preflight']?.if).not.toContain('needs.macos')
  })

  it('does not change Windows security settings during installation', async () => {
    const installer = await readFile(path.join(projectRoot, 'build', 'installer.nsh'), 'utf8')
    expect(installer).not.toMatch(/Add-MpPreference|HKLM|ExecShell\s+"runas"/)
  })

  it('routes stable downloads through the website and previews through GitHub', async () => {
    const readmes = await Promise.all(
      ['README.md', 'README.zh.md', 'README.ja.md', 'README.ru.md', 'README.es.md', 'README.pt.md'].map((file) =>
        readFile(path.join(projectRoot, file), 'utf8')
      )
    )

    for (const readme of readmes) {
      expect(readme).toMatch(/https:\/\/(?:www\.)?dshdesktop\.com\/(?:#download|zh\/)/)
      expect(readme).not.toContain('| Platform | Package | Download |')
      expect(readme).not.toContain('| 平台 | 安装包 | 下载 |')
      expect(readme).not.toContain('Coming soon')
      expect(readme).not.toContain('即将发布')
      expect(readme).toContain('https://github.com/dataelement/dsh-desktop/releases')
      expect(readme).toContain('**Pre-release**')
      for (const asset of releaseAssets) {
        expect(readme).not.toContain(`releases/latest/download/${asset}`)
      }
    }
  })
})

describe('prerelease parity workflow', () => {
  const load = () =>
    readFile(path.join(projectRoot, '.github/workflows/release.yml'), 'utf8')

  it('replaces the windows-only prerelease input with a general one', async () => {
    const yml = await load()
    expect(yml).toContain('prerelease_tag:')
    expect(yml).not.toContain('windows_prerelease_tag')
    expect(yml).not.toContain('Publish validated Windows development pre-release')
  })

  it('gates both publish jobs so prerelease and release never overlap', async () => {
    const yml = await load()
    const windowsIf = yml.slice(
      yml.indexOf('\n  windows-x64:'),
      yml.indexOf('runs-on: windows-2022')
    )
    const publishJob = yml.slice(
      yml.indexOf('\n  publish:'),
      yml.indexOf('\n  publish-prerelease:')
    )
    const publishPrerelease = yml.slice(
      yml.indexOf('\n  publish-prerelease:'),
      yml.indexOf('\n  publish-signed:')
    )

    expect(yml).toContain('publish-prerelease:')
    expect(yml).toContain('  - development')
    expect(yml).toContain('  - signed')
    expect(yml).toContain('  - prerelease')
    expect(yml).toContain('validate-dispatch:')
    expect(yml).toContain('signed mode requires signed_version')
    expect(windowsIf).toContain("inputs.target == 'all' || inputs.target == 'windows'")
    expect(windowsIf).not.toContain('prerelease_tag')
    expect(yml).not.toContain('  sign-windows:')
    expect(publishJob).toContain("github.ref_type == 'tag'")
    expect(publishJob).toContain("inputs.prerelease_tag == ''")
    expect(publishPrerelease).toContain("inputs.mode == 'prerelease'")
    expect(publishPrerelease).toContain("inputs.target == 'all'")
    expect(publishPrerelease).toContain("inputs.prerelease_tag != ''")
    expect(
      yml.match(
        /npm version --no-git-tag-version --allow-same-version "\$\{\{ inputs\.signed_version \}\}"/g
      )
    ).toHaveLength(2)
  })

  it('publishes prereleases to their separate ModelScope path', async () => {
    const yml = await load()
    const prereleaseJob = yml.slice(
      yml.indexOf('\n  publish-prerelease:'),
      yml.indexOf('\n  publish-signed:')
    )
    expect(prereleaseJob).toContain('Mirror pre-release assets to ModelScope')
    expect(prereleaseJob).toContain('MODELSCOPE_TOKEN')
    expect(prereleaseJob).toContain('releases/prerelease/latest')
    expect(prereleaseJob).toContain('--draft=false --prerelease')
    expect(prereleaseJob).not.toContain('releases/test/')
  })

  it('exports formal artifacts independently of the existing pre-release channels', async () => {
    const yml = await load()
    const publishJob = yml.slice(
      yml.indexOf('\n  publish:'),
      yml.indexOf('\n  publish-prerelease:')
    )
    const prereleaseJob = yml.slice(
      yml.indexOf('\n  publish-prerelease:'),
      yml.indexOf('\n  publish-signed:')
    )
    const signedJob = yml.slice(yml.indexOf('\n  publish-signed:'))
    expect(yml).toContain('Require ModelScope token for published releases')
    expect(publishJob).toContain('actions/upload-artifact@v7')
    expect(publishJob).toContain('release-assets/latest-mac.yml')
    expect(publishJob).toContain('release-assets/latest.yml')
    expect(publishJob).not.toMatch(/MODELSCOPE|ModelScope|modelscope|dshdesktop\.com/)
    expect(prereleaseJob).toContain('releases/prerelease/{tag}')
    expect(prereleaseJob).not.toContain('"releases/latest"')
    expect(signedJob).toContain('Mirror test assets to ModelScope')
    expect(signedJob).toContain('releases/test/{tag}')
    expect(signedJob).toContain('releases/test/latest')
    expect(signedJob).not.toContain('releases/prerelease/')
    expect(signedJob).not.toContain('"releases/latest"')
    expect(signedJob).not.toContain('--draft=false')
    expect(signedJob).not.toContain('--prerelease')
    expect(publishJob).not.toContain('releases/test/')
  })

  it('parametrises the Windows smoke test executable', async () => {
    const yml = await load()
    expect(yml).toContain('SMOKE_EXE')
    expect(yml).toContain('SMOKE_USERDATA')
  })
})

describe('TanTan-AI release publication', () => {
  it('does not configure the DSH version index or rollout', async () => {
    const yml = await readFile(
      path.join(projectRoot, '.github/workflows/release.yml'),
      'utf8'
    )
    expect(yml).not.toContain('releases/versions.json')
    expect(yml).not.toContain('CRASH_ADMIN_TOKEN')
  })
})

describe('AI-organized GitHub release body', () => {
  const load = () =>
    readFile(path.join(projectRoot, '.github/workflows/release.yml'), 'utf8')

  it('drops --generate-notes for the real release and uses a notes file', async () => {
    const yml = await load()
    const publishJob = yml.slice(
      yml.indexOf('\n  publish:'),
      yml.indexOf('\n  publish-prerelease:')
    )
    expect(publishJob).not.toContain('--generate-notes')
    expect(publishJob).toContain('--notes-file')
    expect(publishJob).toContain('github_release_notes.py')
    expect(publishJob).toContain('github-release-notes.md')
  })

  it('generates pre-release notes when creating its draft', async () => {
    const yml = await load()
    const validationJob = yml.slice(yml.indexOf('\n  validate-dispatch:'), yml.indexOf('\n  macos-apple-silicon:'))
    expect(validationJob).toContain('note_args=(--generate-notes)')
  })

  it('ships a RELEASE_NOTES.md style reference', async () => {
    const notes = await readFile(path.join(projectRoot, 'RELEASE_NOTES.md'), 'utf8')
    expect(notes.startsWith('# ')).toBe(true)
  })
})
