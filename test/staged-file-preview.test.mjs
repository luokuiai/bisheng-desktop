import { FileUploads } from '@deepseek-ai/dsh-client-file-upload'
import { expect, it } from 'vitest'

it('finds staged previews only in their exact ordinary session and rejects subagents', () => {
  const uploads = Object.create(FileUploads.prototype)
  uploads.stagedFiles = new WeakMap()
  const agent = { session: { header: { origin: 'user' } } }
  const foreign = { session: { header: { origin: 'user' } } }
  const subagent = { session: { header: { origin: 'subagent' } } }
  const file = { attachmentId: 'fixture-file', name: 'fixture.md', bytes: 4 }
  uploads.stagedFiles.set(agent.session, new Map([['receipt', { file }]]))
  expect(uploads.findStagedFile(agent, 'fixture-file')).toBe(file)
  expect(uploads.findStagedFile(agent, 'unknown')).toBeUndefined()
  expect(uploads.findStagedFile(foreign, 'fixture-file')).toBeUndefined()
  uploads.stagedFiles.set(subagent.session, new Map([['receipt', { file }]]))
  expect(() => uploads.findStagedFile(subagent, 'fixture-file')).toThrow(/subagent conversations do not accept file uploads/)
})
