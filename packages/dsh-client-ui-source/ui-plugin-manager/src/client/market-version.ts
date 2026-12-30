/** Compare two dotted plugin versions; prerelease sorting follows semver. */
function splitVersion(value: string): { core: number[]; pre: string[] } {
  const [withoutBuild = ''] = value.trim().replace(/^v/iu, '').split('+')
  const [core = '', ...preParts] = withoutBuild.split('-')
  const numbers = core.split('.').map(part => {
    const parsed = Number.parseInt(part, 10)
    return Number.isFinite(parsed) ? parsed : 0
  })
  while (numbers.length < 3) numbers.push(0)
  return { core: numbers, pre: preParts.join('-').split('.').filter(Boolean) }
}

function comparePrerelease(left: readonly string[], right: readonly string[]): number {
  if (left.length === 0 && right.length === 0) return 0
  if (left.length === 0) return 1
  if (right.length === 0) return -1
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const a = left[index]
    const b = right[index]
    if (a === undefined) return -1
    if (b === undefined) return 1
    if (a === b) continue
    const aNumeric = /^\d+$/u.test(a)
    const bNumeric = /^\d+$/u.test(b)
    if (aNumeric && bNumeric) {
      const aText = a.replace(/^0+/u, '') || '0'
      const bText = b.replace(/^0+/u, '') || '0'
      if (aText.length !== bText.length) return aText.length < bText.length ? -1 : 1
      if (aText !== bText) return aText < bText ? -1 : 1
      continue
    }
    if (aNumeric) return -1
    if (bNumeric) return 1
    if (a < b) return -1
    if (a > b) return 1
  }
  return 0
}

/** Positive when `remote` is newer than `local`. */
export function compareMarketVersions(remote: string, local: string): number {
  const right = splitVersion(local)
  const left = splitVersion(remote)
  for (let index = 0; index < Math.max(left.core.length, right.core.length); index += 1) {
    const difference = (left.core[index] ?? 0) - (right.core[index] ?? 0)
    if (difference !== 0) return difference
  }
  return comparePrerelease(left.pre, right.pre)
}

export function marketUpdateAvailable(installed: { readonly version?: string; readonly version_id?: string } | undefined, version: { readonly id?: string; readonly version?: string } | undefined): boolean {
  if (installed === undefined || version === undefined) return false
  const local = installed.version?.trim()
  const remote = version.version?.trim()
  if (local && remote) return compareMarketVersions(remote, local) > 0
  return Boolean(local === undefined && installed.version_id !== undefined && version.id !== undefined && installed.version_id !== version.id)
}
