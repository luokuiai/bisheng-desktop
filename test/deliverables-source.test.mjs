import { expect, it, vi } from 'vitest'
import { producedFileMentions } from '../packages/dsh-client-ui-source/ui-deliverables/src/client/turn-deliverables.ts'

it('opens known produced files before heuristic paths and sends folders to the system opener', () => {
  const open = vi.fn()
  const mentions = producedFileMentions(['/work/project.Upper'], open, (path, kind) => `${kind}: ${path}`)
  const known = mentions.resolve('/work/project.Upper')
  expect(known.kind).toBe('file')
  known.open()
  expect(open).toHaveBeenLastCalledWith('/work/project.Upper')
  const folder = mentions.resolve('./project/')
  expect(folder.kind).toBe('folder')
  folder.open()
  expect(open).toHaveBeenLastCalledWith('./project/', { revealInFileManager: true })
  expect(mentions.resolve('origin/main')).toBeUndefined()
})

it('resolves literal operation arguments without guessing ambiguous basenames', () => {
  const open = vi.fn()
  const mentions = producedFileMentions(['/one/report.md', '/two/report.md'], open, path => path,
    [{ path: '/canonical/generated', argumentPath: 'generated' }])
  expect(mentions.resolve('report.md')).toBeUndefined()
  mentions.resolve('generated').open()
  expect(open).toHaveBeenLastCalledWith('/canonical/generated')
  expect(mentions.resolve('/one/report.md').title).toBe('/one/report.md')
})
