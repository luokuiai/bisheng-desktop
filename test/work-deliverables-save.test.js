import { createServer } from 'node:http'
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  WORK_DELIVERABLE_ROUTE,
  WorkDeliverableError,
  applyWorkDeliverables,
  createWorkDeliverableBrokerUpload
} from '../packages/dsh-desktop-enterprise/work-deliverables.js'

const token = 'a'.repeat(43)
const cleanups = []

afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()()
})

function fixture(options = {}) {
  const workspaceRoot = resolve(process.cwd(), 'workspace')
  const firstPath = resolve(workspaceRoot, 'report.pdf')
  const secondPath = resolve(workspaceRoot, 'notes.txt')
  const session = { id: 'session-1', header: { cwd: workspaceRoot, delegationDepth: 0 } }
  const versions = new Map([[firstPath, 'v1'], [secondPath, 'v1']])
  const sizes = new Map([[firstPath, 120], [secondPath, 20]])
  const events = new Map([[4, {
    seq: 4,
    type: 'deliverables/presented',
    time: 4,
    data: {
      turn: 2,
      callId: 'call-1',
      files: [{ path: firstPath, description: 'Report' }, { path: secondPath, description: 'Notes' }]
    }
  }]])
  let account = { connected: true, connectionKey: 'account-a' }
  let present = true
  let brokerError
  let probeResult = { exists: false }
  let registerResult = (name) => ({
    records: [{
      id: name === 'report.pdf' ? 1 : 2,
      fileName: name,
      status: 2,
      isPendingApproval: false
    }]
  })
  let spaceHandler = (body) => body.keyword === 'Special'
    ? { spaces: [{ id: 99, name: 'Special' }] }
    : { spaces: [{ id: 7, name: 'Policies' }] }
  let uploadHandler = async (input) => ({
    upload: {
      filePath: `/tmp/${input.fileName}`,
      fileName: input.fileName,
      repeat: false
    }
  })
  let registeredRoute
  const calls = { verify: [], spaces: [], probe: [], register: [], upload: [] }
  const brokerJson = vi.fn(async (path, body) => {
    if (brokerError) throw brokerError
    if (path === '/v1/work-deliverables/surface/verify') {
      calls.verify.push(body)
      return {
        leaseId: 'lease-a',
        sessionId: body.sessionId,
        connectionKey: 'account-a',
        expiresAt: new Date(Date.now() + 60_000).toISOString()
      }
    }
    if (path === '/v1/work-deliverables/spaces') {
      calls.spaces.push(body)
      return spaceHandler(body)
    }
    if (path === '/v1/work-deliverables/probe') {
      calls.probe.push(body)
      return typeof probeResult === 'function' ? probeResult(body) : probeResult
    }
    if (path === '/v1/work-deliverables/register') {
      calls.register.push(body)
      const name = String(body.filePath).split('/').pop()
      return registerResult(name, body)
    }
    if (path === '/v1/work-deliverables/surface/status') {
      return { active: true }
    }
    throw new Error(`Unexpected broker path: ${path}`)
  })
  const ctx = {
    sessions: { get: (id) => id === session.id ? session : undefined },
    agents: { get: (id) => id === session.id ? { session } : undefined },
    tools: {
      get: (name, agent) => name === 'present' && present && agent?.session === session
        ? { name: 'present' }
        : undefined,
      register: () => () => undefined
    },
    sessionQuery: {
      async listEvents(sessionId) {
        return [...events.values()].map((event) => ({
          sessionId,
          seq: event.seq,
          type: event.type,
          time: event.time,
          surface: 'current'
        }))
      },
      async readEvent({ sessionId, seq }) {
        const target = events.get(seq)
        if (!target) throw Object.assign(new Error('not found'), { code: 'SESSION_QUERY_EVENT_NOT_FOUND' })
        return { session: { id: sessionId }, target, events: [target], startSeq: seq, endSeq: seq }
      }
    },
    sessionProjections: {
      stateOf: (target) => target === session
        ? { openTurnStartSeq: 4, lastStepStartSeq: 5, lastStepBoundary: {}, lastTurn: 2 }
        : undefined
    },
    workspaceFiles: {
      async stat({ workspaceRoot: root }, path) {
        expect(root).toBe(workspaceRoot)
        if (!versions.has(path)) {
          throw Object.assign(new Error('not found'), { code: 'workspace-file/not-found' })
        }
        return {
          absolutePath: path,
          version: versions.get(path),
          bytes: sizes.get(path),
          type: 'file'
        }
      }
    },
    connection: {
      fetch: {
        register: (route) => {
          registeredRoute = route
          return () => undefined
        }
      }
    },
    systemPrompt: { context: () => () => undefined },
    on: () => () => undefined,
    effect: (callback) => {
      callback()
      return () => undefined
    }
  }
  const handle = applyWorkDeliverables(ctx, {
    state: () => account,
    refreshState: async () => undefined,
    brokerJson,
    brokerUpload: async (input, signal) => {
      calls.upload.push({ input, signal })
      return uploadHandler(input, signal)
    }
  })
  const post = (body, signal) => registeredRoute.fetch(new Request(
    `http://127.0.0.1${WORK_DELIVERABLE_ROUTE}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal
    }
  ))
  const prepare = async () => {
    const response = await post({
      operation: 'prepare',
      token,
      sessionId: session.id,
      files: [{ seq: 4, index: 0 }, { seq: 4, index: 1 }]
    })
    expect(response.status).toBe(200)
    return response.json()
  }
  return {
    calls,
    ctx,
    handle,
    post,
    prepare,
    session,
    firstPath,
    secondPath,
    versions,
    sizes,
    setAccount(value) { account = value },
    setBrokerError(value) { brokerError = value },
    setPresent(value) { present = value },
    setProbe(value) { probeResult = value },
    setRegister(value) { registerResult = value },
    setSpaces(value) { spaceHandler = value },
    setUpload(value) { uploadHandler = value }
  }
}

async function readResponse(response) {
  const text = await response.text()
  const type = response.headers.get('content-type') ?? ''
  if (type.includes('application/x-ndjson')) {
    return {
      status: response.status,
      events: text.trim() === '' ? [] : text.trim().split('\n').map((line) => JSON.parse(line)),
      text
    }
  }
  return { status: response.status, value: text === '' ? undefined : JSON.parse(text), text }
}

describe('Work deliverable save stream', () => {
  it('emits NDJSON file order, phases, results, and done without exposing local paths', async () => {
    const value = fixture()
    const proposal = await value.prepare()
    const saved = await readResponse(await value.post({
      operation: 'save',
      token,
      sessionId: value.session.id,
      proposalId: proposal.proposalId,
      spaceId: 7
    }))
    expect(saved.status).toBe(200)
    expect(saved.events).toEqual([
      { type: 'file-start', index: 0, name: 'report.pdf' },
      { type: 'file-phase', index: 0, name: 'report.pdf', phase: 'uploading' },
      { type: 'file-phase', index: 0, name: 'report.pdf', phase: 'registering' },
      { type: 'file-result', index: 0, name: 'report.pdf', status: 'saved', parseStatus: 'parsed' },
      { type: 'file-start', index: 1, name: 'notes.txt' },
      { type: 'file-phase', index: 1, name: 'notes.txt', phase: 'uploading' },
      { type: 'file-phase', index: 1, name: 'notes.txt', phase: 'registering' },
      { type: 'file-result', index: 1, name: 'notes.txt', status: 'saved', parseStatus: 'parsed' },
      { type: 'done', completed: true }
    ])
    expect(saved.text).not.toContain(value.firstPath)
    expect(saved.text).not.toContain(value.secondPath)
    expect(value.calls.probe[0]).toEqual({
      connectionKey: 'account-a',
      spaceId: 7,
      name: 'report.pdf'
    })
    expect(value.calls.register[0]).toEqual({
      connectionKey: 'account-a',
      spaceId: 7,
      filePath: '/tmp/report.pdf'
    })
    expect(value.calls.upload[0].input).toMatchObject({
      absolutePath: value.firstPath,
      connectionKey: 'account-a',
      spaceId: 7,
      fileName: 'report.pdf',
      sessionId: 'session-1',
      surfaceToken: token,
      expectedBytes: 120
    })
    const replay = await readResponse(await value.post({
      operation: 'save',
      token,
      sessionId: value.session.id,
      proposalId: proposal.proposalId,
      spaceId: 7
    }))
    expect(replay).toMatchObject({ status: 404, value: { errorCode: 'PROPOSAL_NOT_FOUND' } })
  })

  it('continues after a single-file upload failure and does not retry it', async () => {
    const value = fixture()
    let uploadCount = 0
    value.setUpload(async (input) => {
      uploadCount += 1
      if (input.fileName === 'report.pdf') {
        throw new WorkDeliverableError('UPLOAD_FAILED', 'Upload failed.', 502)
      }
      return { upload: { filePath: '/tmp/notes.txt', fileName: input.fileName, repeat: false } }
    })
    const proposal = await value.prepare()
    const saved = await readResponse(await value.post({
      operation: 'save',
      token,
      sessionId: value.session.id,
      proposalId: proposal.proposalId,
      spaceId: 7
    }))
    expect(saved.events).toContainEqual({
      type: 'file-result',
      index: 0,
      name: 'report.pdf',
      status: 'failed',
      errorCode: 'UPLOAD_FAILED',
      message: 'Upload failed.'
    })
    expect(saved.events).toContainEqual({
      type: 'file-result',
      index: 1,
      name: 'notes.txt',
      status: 'saved',
      parseStatus: 'parsed'
    })
    expect(saved.events.at(-1)).toEqual({ type: 'done', completed: true })
    expect(uploadCount).toBe(2)
  })

  it('marks a changed file as FILE_CHANGED and keeps processing later files', async () => {
    const value = fixture()
    const proposal = await value.prepare()
    value.versions.set(value.firstPath, 'v2')
    const saved = await readResponse(await value.post({
      operation: 'save',
      token,
      sessionId: value.session.id,
      proposalId: proposal.proposalId,
      spaceId: 7
    }))
    expect(saved.events).toContainEqual({
      type: 'file-result',
      index: 0,
      name: 'report.pdf',
      status: 'failed',
      errorCode: 'FILE_CHANGED',
      message: 'A delivered file changed after the save was prepared. Start the save again.'
    })
    expect(saved.events).toContainEqual({
      type: 'file-result',
      index: 1,
      name: 'notes.txt',
      status: 'saved',
      parseStatus: 'parsed'
    })
  })

  it('rejects a second save while the first save is active', async () => {
    const value = fixture()
    let release
    const released = new Promise((resolveRelease) => { release = resolveRelease })
    let uploadCount = 0
    let uploadEntered
    const uploadEnteredPromise = new Promise((resolveStarted) => { uploadEntered = resolveStarted })
    value.setUpload(async (input) => {
      uploadCount += 1
      if (uploadCount === 1) {
        uploadEntered()
        await released
      }
      return { upload: { filePath: `/tmp/${input.fileName}`, fileName: input.fileName, repeat: false } }
    })
    const proposal = await value.prepare()
    const first = await value.post({
      operation: 'save',
      token,
      sessionId: value.session.id,
      proposalId: proposal.proposalId,
      spaceId: 7
    })
    await uploadEnteredPromise
    const second = await readResponse(await value.post({
      operation: 'save',
      token,
      sessionId: value.session.id,
      proposalId: proposal.proposalId,
      spaceId: 7
    }))
    expect(second).toMatchObject({ status: 409, value: { errorCode: 'BUSY' } })
    release()
    const firstResult = await readResponse(first)
    expect(firstResult.events.at(-1)).toEqual({ type: 'done', completed: true })
  })

  it('uses a space selected through keyword search when revalidating save', async () => {
    const value = fixture()
    const spaces = await value.post({
      operation: 'spaces',
      token,
      sessionId: value.session.id,
      keyword: 'Special'
    })
    expect((await spaces.json()).spaces).toEqual([{ id: 99, name: 'Special' }])
    const proposal = await value.prepare()
    const saved = await readResponse(await value.post({
      operation: 'save',
      token,
      sessionId: value.session.id,
      proposalId: proposal.proposalId,
      spaceId: 99
    }))
    expect(saved.events.at(-1)).toEqual({ type: 'done', completed: true })
    expect(saved.events).toContainEqual({
      type: 'file-result',
      index: 0,
      name: 'report.pdf',
      status: 'saved',
      parseStatus: 'parsed'
    })
    expect(value.calls.spaces).toContainEqual({ connectionKey: 'account-a', keyword: 'Special' })
  })

  it('rejects a target that disappeared from the uploadable list before any upload', async () => {
    const value = fixture()
    const proposal = await value.prepare()
    value.setSpaces(() => ({ spaces: [] }))

    const saved = await readResponse(await value.post({
      operation: 'save',
      token,
      sessionId: value.session.id,
      proposalId: proposal.proposalId,
      spaceId: 7
    }))

    expect(saved.status).toBe(404)
    expect(saved.value).toMatchObject({ errorCode: 'SPACE_NOT_FOUND' })
    expect(value.calls.upload).toHaveLength(0)
    expect(value.calls.register).toHaveLength(0)
  })

  it('offers the confirmed space again for the same session without skipping confirmation', async () => {
    const value = fixture()
    const proposal = await value.prepare()
    const saved = await readResponse(await value.post({
      operation: 'save',
      token,
      sessionId: value.session.id,
      proposalId: proposal.proposalId,
      spaceId: 7
    }))
    expect(saved.events.at(-1)).toEqual({ type: 'done', completed: true })
    const uploadsAfterSave = value.calls.upload.length
    const registrationsAfterSave = value.calls.register.length

    const next = await value.post({
      operation: 'prepare',
      token,
      sessionId: value.session.id,
      files: [{ seq: 4, index: 0 }]
    })
    expect(next.status).toBe(200)
    const nextProposal = await next.json()
    expect(nextProposal.suggestedSpace).toEqual({ id: 7, name: 'Policies' })
    expect(nextProposal.proposalId).toBeTruthy()
    expect(value.calls.upload).toHaveLength(uploadsAfterSave)
    expect(value.calls.register).toHaveLength(registrationsAfterSave)
  })

  it('cancels the active file and marks remaining files cancelled when the session is cleared', async () => {
    const value = fixture()
    let uploadStarted
    const started = new Promise((resolveStarted) => { uploadStarted = resolveStarted })
    value.setUpload((input, signal) => {
      uploadStarted()
      return new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason ?? new Error('aborted')), { once: true })
      })
    })
    const proposal = await value.prepare()
    const response = await value.post({
      operation: 'save',
      token,
      sessionId: value.session.id,
      proposalId: proposal.proposalId,
      spaceId: 7
    })
    await started
    value.handle.clear()
    const saved = await readResponse(response)
    expect(saved.events).toContainEqual({
      type: 'file-result',
      index: 0,
      name: 'report.pdf',
      status: 'cancelled'
    })
    expect(saved.events).toContainEqual({
      type: 'file-result',
      index: 1,
      name: 'notes.txt',
      status: 'cancelled'
    })
    expect(saved.events.at(-1)).toEqual({ type: 'done', completed: true })
  })

  it('treats a missing or duplicate registration result as a failed file', async () => {
    const value = fixture()
    value.setRegister(() => ({ records: [] }))
    const proposal = await value.prepare()
    const saved = await readResponse(await value.post({
      operation: 'save',
      token,
      sessionId: value.session.id,
      proposalId: proposal.proposalId,
      spaceId: 7
    }))
    const result = saved.events.find((event) => event.type === 'file-result' && event.index === 0)
    expect(result).toMatchObject({
      status: 'failed',
      errorCode: 'INVALID_RESPONSE'
    })
    expect(saved.events.at(-1)).toEqual({ type: 'done', completed: true })
  })

  it('reports the registered name when a duplicate probe rotates the file name', async () => {
    const value = fixture()
    value.setProbe(({ name }) => ({ exists: name === 'report.pdf' }))
    const proposal = await value.prepare()
    const saved = await readResponse(await value.post({
      operation: 'save',
      token,
      sessionId: value.session.id,
      proposalId: proposal.proposalId,
      spaceId: 7
    }))
    expect(saved.status).toBe(200)
    const result = saved.events.find((event) => event.type === 'file-result' && event.index === 0)
    expect(result).toMatchObject({
      name: 'report.pdf',
      fileName: 'report(1).pdf',
      status: 'saved',
      parseStatus: 'parsed'
    })
  })
})

describe('Work deliverable broker upload transport', () => {
  it('streams a file with capability, surface, length, and query headers', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'work-deliverable-upload-'))
    cleanups.push(() => rm(directory, { recursive: true, force: true }))
    const filePath = join(directory, 'report.pdf')
    const bytes = Buffer.alloc(256 * 1024, 0x41)
    await writeFile(filePath, bytes)
    const info = await stat(filePath)
    let requestInfo
    const server = createServer((request, response) => {
      const chunks = []
      request.on('data', (chunk) => chunks.push(chunk))
      request.on('end', () => {
        requestInfo = {
          url: new URL(request.url, 'http://127.0.0.1'),
          headers: request.headers,
          bytes: Buffer.concat(chunks)
        }
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(JSON.stringify({
          upload: { filePath: '/tmp/report.pdf', fileName: 'report.pdf', repeat: false }
        }))
      })
    })
    await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen))
    cleanups.push(() => new Promise((resolveClose) => server.close(resolveClose)))
    const address = server.address()
    expect(typeof address).toBe('object')
    const origin = `http://127.0.0.1:${address.port}`
    const upload = createWorkDeliverableBrokerUpload({ origin, capability: 'capability-secret' })
    const result = await upload({
      absolutePath: filePath,
      connectionKey: 'account-a',
      spaceId: 7,
      fileName: 'report.pdf',
      sessionId: 'session-1',
      surfaceToken: token,
      expectedBytes: info.size
    }, new AbortController().signal)
    expect(result).toEqual({
      upload: { filePath: '/tmp/report.pdf', fileName: 'report.pdf', repeat: false }
    })
    expect(requestInfo.url.pathname).toBe('/v1/work-deliverables/upload')
    expect(requestInfo.url.searchParams.get('connectionKey')).toBe('account-a')
    expect(requestInfo.url.searchParams.get('spaceId')).toBe('7')
    expect(requestInfo.url.searchParams.get('fileName')).toBe('report.pdf')
    expect(requestInfo.url.searchParams.get('sessionId')).toBe('session-1')
    expect(requestInfo.headers.authorization).toBe('Bearer capability-secret')
    expect(requestInfo.headers['x-dsh-work-deliverable-surface']).toBe(token)
    expect(requestInfo.headers['content-type']).toBe('application/octet-stream')
    expect(requestInfo.headers['content-length']).toBe(String(bytes.length))
    expect(requestInfo.bytes).toEqual(bytes)
  })

  it('rejects an aborted upload and a changed local size before sending', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'work-deliverable-upload-'))
    cleanups.push(() => rm(directory, { recursive: true, force: true }))
    const filePath = join(directory, 'report.pdf')
    await writeFile(filePath, Buffer.from('hello'))
    const upload = createWorkDeliverableBrokerUpload({
      origin: 'http://127.0.0.1:1',
      capability: 'capability-secret'
    })
    const controller = new AbortController()
    controller.abort()
    await expect(upload({
      absolutePath: filePath,
      connectionKey: 'account-a',
      spaceId: 7,
      fileName: 'report.pdf',
      sessionId: 'session-1',
      surfaceToken: token
    }, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    await expect(upload({
      absolutePath: filePath,
      connectionKey: 'account-a',
      spaceId: 7,
      fileName: 'report.pdf',
      sessionId: 'session-1',
      surfaceToken: token,
      expectedBytes: 99
    })).rejects.toMatchObject({ code: 'FILE_CHANGED' })
  })
})
