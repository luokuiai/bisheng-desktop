import { describe, expect, it } from 'vitest'
import {
  parseSafeWorkDeliverableFileName,
  rotateWorkDeliverableFileName,
  runWorkDeliverableUpload
} from '../packages/dsh-desktop-enterprise/work-deliverables.js'

describe('Work deliverable file naming', () => {
  it('keeps extensions intact for multi-dot, no-extension, and Unicode names', () => {
    expect(rotateWorkDeliverableFileName('report.final.v2.pdf', 0)).toBe('report.final.v2.pdf')
    expect(rotateWorkDeliverableFileName('report.final.v2.pdf', 1)).toBe('report.final.v2(1).pdf')
    expect(rotateWorkDeliverableFileName('README', 2)).toBe('README(2)')
    expect(rotateWorkDeliverableFileName('季度报告.pdf', 3)).toBe('季度报告(3).pdf')
    expect(parseSafeWorkDeliverableFileName('季度报告.pdf')).toBe('季度报告.pdf')
  })

  it('rejects names that cannot be sent as one safe leaf name', () => {
    for (const name of ['', '.', '..', '../x', 'folder/x', 'folder\\x', 'x.', 'x ', 'CON', 'lpt9.txt']) {
      expect(() => parseSafeWorkDeliverableFileName(name)).toThrow('safely')
    }
  })

  it('probes name.ext, name(1).ext, and onward before uploading', async () => {
    const probes = []
    const uploads = []
    const result = await runWorkDeliverableUpload({
      baseName: 'report.pdf',
      probe: async (name) => {
        probes.push(name)
        return { exists: name === 'report.pdf' || name === 'report(1).pdf' }
      },
      upload: async (name) => {
        uploads.push(name)
        return { upload: { filePath: `/tmp/${name}`, fileName: name, repeat: false } }
      }
    })
    expect(probes).toEqual(['report.pdf', 'report(1).pdf', 'report(2).pdf'])
    expect(uploads).toEqual(['report(2).pdf'])
    expect(result.fileName).toBe('report(2).pdf')
  })

  it('continues after an advisory probe failure and treats upload repeat as authoritative', async () => {
    const uploads = []
    const result = await runWorkDeliverableUpload({
      baseName: 'report.pdf',
      probe: async () => {
        throw new Error('browse unavailable')
      },
      upload: async (name) => {
        uploads.push(name)
        return { upload: { filePath: '/tmp/x', fileName: name, repeat: true } }
      }
    }).catch((error) => error)
    expect(result).toMatchObject({ code: 'DUPLICATE_NAME' })
    expect(uploads).toEqual(['report.pdf', 'report(1).pdf', 'report(2).pdf', 'report(3).pdf'])
  })

  it('rotates at most three times after repeat=true and never retries indefinitely', async () => {
    let uploads = 0
    const error = await runWorkDeliverableUpload({
      baseName: 'report.pdf',
      probe: async () => ({ exists: false }),
      upload: async (name) => {
        uploads += 1
        return { file_path: `/tmp/${name}`, file_name: name, repeat: true }
      }
    }).catch((failure) => failure)
    expect(error).toMatchObject({ code: 'DUPLICATE_NAME' })
    expect(uploads).toBe(4)
  })

  it('stops rotating when the repeat is identical content, not a name clash', async () => {
    const uploads = []
    const error = await runWorkDeliverableUpload({
      baseName: 'report.pdf',
      probe: async () => ({ exists: false }),
      upload: async (name) => {
        uploads.push(name)
        return { upload: { filePath: `/tmp/${name}`, fileName: name, repeat: true, repeat_file_name: 'report.pdf' } }
      }
    }).catch((failure) => failure)
    expect(error).toMatchObject({ code: 'CONTENT_EXISTS' })
    expect(uploads).toEqual(['report.pdf', 'report(1).pdf'])
  })

  it('stops after the first upload when rotations are disabled', async () => {
    let uploads = 0
    const error = await runWorkDeliverableUpload({
      baseName: 'report.pdf',
      maxRotations: 0,
      probe: async () => ({ exists: false }),
      upload: async () => {
        uploads += 1
        return { upload: { filePath: '/tmp/x', fileName: 'report.pdf', repeat: true } }
      }
    }).catch((failure) => failure)
    expect(error).toMatchObject({ code: 'DUPLICATE_NAME' })
    expect(uploads).toBe(1)
  })
})
