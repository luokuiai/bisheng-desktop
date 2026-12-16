export const ENTERPRISE_BUILD_INPUT: string

export function parseEnterpriseBuildOptions(args: readonly string[]): {
  login: { configuredBase?: string; defaultBase?: string }
  forwarded: string[]
}
