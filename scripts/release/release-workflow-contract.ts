import path from 'node:path'

export type ReleaseWorkflowMode = 'dtt' | 'bisheng'

export interface ReleaseWorkflowContract {
  mode: ReleaseWorkflowMode
  workflowPath: string
  artifactPrefix: 'tantan-ai' | 'bisheng'
  productName: 'TanTan-AI' | 'BISHENG'
  updateStrategy: 'policy' | 'feed'
}

export function resolveReleaseWorkflowPath(
  mode: ReleaseWorkflowMode = 'dtt',
  rootDir = process.cwd()
): string {
  const relative = mode === 'bisheng'
    ? '.github/workflows/bisheng-release.yml'
    : '.github/workflows/release.yml'
  return path.join(rootDir, relative)
}

export function resolveReleaseWorkflowContract(
  mode: ReleaseWorkflowMode = 'dtt',
  rootDir = process.cwd()
): ReleaseWorkflowContract {
  return {
    mode,
    workflowPath: resolveReleaseWorkflowPath(mode, rootDir),
    artifactPrefix: mode === 'bisheng' ? 'bisheng' : 'tantan-ai',
    productName: mode === 'bisheng' ? 'BISHENG' : 'TanTan-AI',
    updateStrategy: mode === 'bisheng' ? 'feed' : 'policy'
  }
}
