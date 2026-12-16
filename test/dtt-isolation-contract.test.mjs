import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'

const root = path.resolve(import.meta.dirname, '..')
const read = (rel) => readFileSync(path.join(root, rel), 'utf8')
const profileConfigTags = [{ tag: 'tag:yaml.org,2002:js', resolve: (value) => value }]

function hasGitRef(ref) {
  try {
    execFileSync('git', ['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`], { cwd: root, stdio: 'pipe' })
    return true
  } catch {
    return false
  }
}

describe('DTT secondary customization isolation contract', () => {
  it.skipIf(!hasGitRef('v1.4.2'))('keeps patches/ and packages/dsh-desktop-client-ui/ at exact v1.4.2 zero drift', () => {
    const patchesDiff = execFileSync('git', ['diff', '--name-only', 'v1.4.2', '--', 'patches/'], { cwd: root, encoding: 'utf8' }).trim()
    const clientUiDiff = execFileSync('git', ['diff', '--name-only', 'v1.4.2', '--', 'packages/dsh-desktop-client-ui/'], { cwd: root, encoding: 'utf8' }).trim()
    const untrackedInPatches = execFileSync('git', ['ls-files', '--others', '--exclude-standard', '--', 'patches/'], { cwd: root, encoding: 'utf8' }).trim()
    const untrackedInClientUi = execFileSync('git', ['ls-files', '--others', '--exclude-standard', '--', 'packages/dsh-desktop-client-ui/'], { cwd: root, encoding: 'utf8' }).trim()

    expect(patchesDiff).toBe('')
    expect(clientUiDiff).toBe('')
    expect(untrackedInPatches).toBe('')
    expect(untrackedInClientUi).toBe('')
  })

  it('tracks every patches-dtt/ overlay patch with a matching sha256 manifest', () => {
    const dir = path.join(root, 'patches-dtt')
    const manifest = JSON.parse(read('patches-dtt/manifest.json'))
    const filesOnDisk = readdirSync(dir).filter(name => name.endsWith('.patch')).sort()
    const manifestFiles = manifest.patches.map(entry => entry.file).sort()
    expect(manifestFiles).toEqual(filesOnDisk)
    for (const entry of manifest.patches) {
      const digest = createHash('sha256').update(readFileSync(path.join(dir, entry.file))).digest('hex')
      expect(entry.sha256, entry.file).toBe(digest)
    }
  })

  it('mounts dtt-desktop-ui only in normal desktop profile and never in safe mode or web runtime', () => {
    const manifest = JSON.parse(read('package.json'))
    expect(manifest.dshDesktopHostPlugins).toEqual(['dtt-desktop-ui', 'dsh-desktop-enterprise'])
    expect(manifest.build?.extraMetadata?.dshDesktopHostPlugins).toEqual(['dtt-desktop-ui', 'dsh-desktop-enterprise'])
    expect(manifest.dshDesktopHostPlugins).not.toContain('dtt-desktop-enterprise')

    const desktopPatch = parseYaml(read('build/dsh-desktop.patch.yml'), { customTags: profileConfigTags })
    const safePatch = parseYaml(read('build/dsh-desktop-safe.patch.yml'), { customTags: profileConfigTags })
    const webPatch = parseYaml(read('build/web-runtime/cordis.patch.yml'), { customTags: profileConfigTags })

    const insertedNames = (rows) => rows.flatMap(r => r.insert?.map(item => item.name) ?? [])
    expect(insertedNames(desktopPatch)).toContain('dtt-desktop-ui')
    expect(insertedNames(desktopPatch)).not.toContain('dtt-desktop-enterprise')
    expect(insertedNames(safePatch)).not.toContain('dtt-desktop-ui')
    expect(insertedNames(safePatch)).not.toContain('dtt-desktop-enterprise')
    expect(insertedNames(webPatch)).not.toContain('dtt-desktop-ui')
    expect(insertedNames(webPatch)).not.toContain('dtt-desktop-enterprise')
  })

  it('exposes only plain-JS/JSON bare exports from dtt-desktop-enterprise so TS stays bundled', () => {
    const pkg = JSON.parse(read('packages/dtt-desktop-enterprise/package.json'))
    expect(pkg.exports['./work-deliverables']).toBe('./work-deliverables.js')
    for (const [subpath, target] of Object.entries(pkg.exports)) {
      expect(target, subpath).not.toMatch(/\.[mc]?ts$/u)
      expect(existsSync(path.join(root, 'packages/dtt-desktop-enterprise', target)), target).toBe(true)
    }
  })

  it('separates upstream release.yml (no push trigger) from dtt-release.yml (dtt-v*)', () => {
    const upstream = parseYaml(read('.github/workflows/release.yml'))
    const dtt = parseYaml(read('.github/workflows/dtt-release.yml'))
    expect(upstream.on?.push).toBeUndefined()
    expect(upstream.on?.workflow_dispatch).toBeDefined()
    expect(dtt.on?.push?.tags).toEqual(['dtt-v*'])
  })
})
