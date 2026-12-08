export function ownedWorkspaceFixture(options?: {
  modules?: Record<string, unknown>
  globals?: Record<string, unknown>
  names?: string[]
}): Promise<Record<string, unknown> & { source: string; createWorkspaceViewStore: () => unknown }>
