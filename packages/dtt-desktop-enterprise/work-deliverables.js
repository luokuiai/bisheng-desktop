import { randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { stat as statFile } from 'node:fs/promises'
import { request as httpRequest } from 'node:http'
import { basename, normalize, resolve } from 'node:path'
import { defineTool } from '@deepseek-ai/dsh-tools'

// The host plugin is loaded as JavaScript from the installed package, so it
// cannot import the TypeScript contract used by the Electron build. Keep this
// validation surface in lockstep with desktop/shared/work-deliverables.ts.
export const WORK_DELIVERABLE_ROUTE = '/api/enterprise.work-deliverables'
export const WORK_DELIVERABLE_BODY_LIMIT = 32 * 1024
export const WORK_DELIVERABLE_PROPOSAL_TTL_MS = 10 * 60 * 1000
export const WORK_DELIVERABLE_PROPOSAL_RETIRED_GRACE_MS = 60 * 1000
export const WORK_DELIVERABLE_MAX_FILES = 8
export const WORK_DELIVERABLE_MAX_FILE_NAME_BYTES = 255
export const WORK_DELIVERABLE_MAX_PATH_LENGTH = 4096
export const WORK_DELIVERABLE_MAX_ACTION_URL_LENGTH = 2048
export const WORK_DELIVERABLE_MAX_SPACE_KEYWORD_LENGTH = 200
export const WORK_DELIVERABLE_MAX_SPACE_ROWS = 200
export const WORK_DELIVERABLE_MAX_UPLOAD_ROTATIONS = 3

const SESSION_ID = /^[\w.:-]{1,200}$/u
const SURFACE_TOKEN = /^[A-Za-z0-9_-]{43}$/u
const PROPOSAL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu
const WINDOWS_RESERVED_NAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/iu
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/u

const ERROR_STATUS = Object.freeze({
  INVALID_REQUEST: 400,
  BODY_TOO_LARGE: 413,
  SURFACE_REQUIRED: 403,
  SURFACE_EXPIRED: 403,
  ACCOUNT_CHANGED: 403,
  SESSION_NOT_FOUND: 404,
  NOT_MAIN_SESSION: 403,
  PRESENT_UNAVAILABLE: 409,
  DELIVERABLE_NOT_FOUND: 404,
  FILE_NOT_FOUND: 404,
  FILE_NOT_REGULAR: 400,
  FILE_CHANGED: 409,
  WORKSPACE_UNAVAILABLE: 409,
  PROPOSAL_NOT_FOUND: 404,
  PROPOSAL_EXPIRED: 410,
  PROPOSAL_REPLACED: 409,
  SPACE_NOT_FOUND: 404,
  SPACE_NOT_WRITABLE: 403,
  DUPLICATE_NAME: 409,
  CONTENT_EXISTS: 409,
  UPLOAD_FAILED: 502,
  REGISTRATION_FAILED: 502,
  INVALID_RESPONSE: 502,
  BUSY: 409,
  CANCELLED: 409,
  UNSUPPORTED: 503,
  INTERNAL_ERROR: 500
})

const KNOWN_ERROR_CODES = new Set(Object.keys(ERROR_STATUS))

export class WorkDeliverableError extends Error {
  constructor(code, message, status = ERROR_STATUS[code] ?? 400) {
    super(message)
    this.name = 'WorkDeliverableError'
    this.code = code
    this.status = status
  }
}

export function isWorkDeliverableError(value) {
  return value instanceof WorkDeliverableError
}

export function workDeliverableErrorPayload(error) {
  if (isWorkDeliverableError(error)) return { error: error.message, errorCode: error.code }
  return { error: 'The save request failed.', errorCode: 'INTERNAL_ERROR' }
}

function fail(code, message, status) {
  return new WorkDeliverableError(code, message, status)
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasControlCharacters(value) {
  return CONTROL_CHARACTER.test(value)
}

function optionalText(value, maxLength, code = 'INVALID_RESPONSE') {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string' || value.length > maxLength || hasControlCharacters(value)) {
    throw fail(code, 'The response contains an invalid text field.')
  }
  return value
}

function readRecord(input, keys) {
  if (!isRecord(input) || Object.keys(input).some((key) => !keys.includes(key))) {
    throw fail('INVALID_REQUEST', 'The request body is invalid.')
  }
  return input
}

function readObject(input) {
  if (!isRecord(input)) throw fail('INVALID_RESPONSE', 'The response body is invalid.')
  return input
}

export function isWorkDeliverableSessionId(value) {
  return typeof value === 'string' && SESSION_ID.test(value)
}

export function parseWorkDeliverableSessionId(value) {
  if (!isWorkDeliverableSessionId(value)) {
    throw fail('INVALID_REQUEST', 'The Work session identifier is invalid.')
  }
  return value
}

export function isWorkDeliverableSurfaceToken(value) {
  return typeof value === 'string' && SURFACE_TOKEN.test(value)
}

export function parseWorkDeliverableSurfaceToken(value) {
  if (!isWorkDeliverableSurfaceToken(value)) {
    throw fail('SURFACE_REQUIRED', 'Reopen this Work task before saving files.')
  }
  return value
}

export function isWorkDeliverableProposalId(value) {
  return typeof value === 'string' && PROPOSAL_ID.test(value)
}

export function parseWorkDeliverableProposalId(value) {
  if (!isWorkDeliverableProposalId(value)) {
    throw fail('INVALID_REQUEST', 'The save proposal identifier is invalid.')
  }
  return value
}

function parseWorkDeliverableSpaceId(value) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw fail('INVALID_REQUEST', 'Choose a valid knowledge space.')
  }
  return value
}

export function parseWorkDeliverableCoordinates(input) {
  if (!Array.isArray(input) || input.length === 0 || input.length > WORK_DELIVERABLE_MAX_FILES) {
    throw fail('INVALID_REQUEST', `Choose between 1 and ${WORK_DELIVERABLE_MAX_FILES} delivered files.`)
  }
  const seen = new Set()
  return input.map((item) => {
    const value = readRecord(item, ['seq', 'index'])
    if (!Number.isSafeInteger(value.seq) || value.seq < 0 ||
        !Number.isSafeInteger(value.index) || value.index < 0 || value.index > 10_000) {
      throw fail('INVALID_REQUEST', 'The delivered file coordinate is invalid.')
    }
    const coordinate = { seq: value.seq, index: value.index }
    const key = `${coordinate.seq}:${coordinate.index}`
    if (seen.has(key)) throw fail('INVALID_REQUEST', 'The delivered file coordinate is repeated.')
    seen.add(key)
    return coordinate
  })
}

export function parseWorkDeliverableActionUrl(input) {
  if (typeof input !== 'string' || input.length === 0 ||
      input.length > WORK_DELIVERABLE_MAX_ACTION_URL_LENGTH || hasControlCharacters(input) ||
      input.startsWith('//') || /^[a-z][a-z0-9+.-]*:/iu.test(input)) {
    throw fail('INVALID_REQUEST', 'The delivered file action is invalid.')
  }
  let url
  try {
    url = new URL(input, 'https://work.invalid')
  } catch {
    throw fail('INVALID_REQUEST', 'The delivered file action is invalid.')
  }
  const keys = [...url.searchParams.keys()]
  if (url.origin !== 'https://work.invalid' || url.pathname !== '/api/present.open' ||
      url.hash || keys.length !== 3 || new Set(keys).size !== 3 ||
      !['sessionId', 'seq', 'index'].every((key) => keys.includes(key))) {
    throw fail('INVALID_REQUEST', 'The delivered file action is invalid.')
  }
  parseWorkDeliverableSessionId(url.searchParams.get('sessionId'))
  const seq = Number(url.searchParams.get('seq'))
  const index = Number(url.searchParams.get('index'))
  if (!Number.isSafeInteger(seq) || seq < 0 || !Number.isSafeInteger(index) || index < 0) {
    throw fail('INVALID_REQUEST', 'The delivered file action is invalid.')
  }
  return input
}

export function parseWorkDeliverablePath(input) {
  if (typeof input !== 'string' || input.trim().length === 0 ||
      input.length > WORK_DELIVERABLE_MAX_PATH_LENGTH || hasControlCharacters(input)) {
    throw fail('INVALID_REQUEST', 'The delivered file path is invalid.')
  }
  return input
}

export function parseWorkDeliverablePaths(input) {
  if (!Array.isArray(input) || input.length === 0 || input.length > WORK_DELIVERABLE_MAX_FILES) {
    throw fail('INVALID_REQUEST', `Choose between 1 and ${WORK_DELIVERABLE_MAX_FILES} delivered files.`)
  }
  return [...new Set(input.map(parseWorkDeliverablePath))]
}

export function parseWorkDeliverableSpaceKeyword(input) {
  if (typeof input !== 'string' || input.trim().length === 0 ||
      input.length > WORK_DELIVERABLE_MAX_SPACE_KEYWORD_LENGTH || hasControlCharacters(input)) {
    throw fail('INVALID_REQUEST', 'The knowledge space name is invalid.')
  }
  return input.trim()
}

export function parsePrepareWorkDeliverableRequest(input) {
  const value = readRecord(input, ['token', 'sessionId', 'actionUrl', 'files', 'spaceHint'])
  const token = parseWorkDeliverableSurfaceToken(value.token)
  const sessionId = parseWorkDeliverableSessionId(value.sessionId)
  const hasAction = value.actionUrl !== undefined
  const hasFiles = value.files !== undefined
  if (hasAction === hasFiles) throw fail('INVALID_REQUEST', 'Choose one deliverable source.')
  const spaceHint = value.spaceHint === undefined
    ? undefined
    : parseWorkDeliverableSpaceKeyword(value.spaceHint)
  if (hasAction) {
    return {
      token,
      sessionId,
      actionUrl: parseWorkDeliverableActionUrl(value.actionUrl),
      ...(spaceHint === undefined ? {} : { spaceHint })
    }
  }
  return {
    token,
    sessionId,
    files: parseWorkDeliverableCoordinates(value.files),
    ...(spaceHint === undefined ? {} : { spaceHint })
  }
}

export function parseListWorkDeliverableSpacesRequest(input) {
  const value = readRecord(input, ['token', 'sessionId', 'keyword'])
  return {
    token: parseWorkDeliverableSurfaceToken(value.token),
    sessionId: parseWorkDeliverableSessionId(value.sessionId),
    ...(value.keyword === undefined ? {} : { keyword: parseWorkDeliverableSpaceKeyword(value.keyword) })
  }
}

export function parseSaveWorkDeliverableRequest(input) {
  const value = readRecord(input, ['token', 'sessionId', 'proposalId', 'spaceId'])
  return {
    token: parseWorkDeliverableSurfaceToken(value.token),
    sessionId: parseWorkDeliverableSessionId(value.sessionId),
    proposalId: parseWorkDeliverableProposalId(value.proposalId),
    spaceId: parseWorkDeliverableSpaceId(value.spaceId)
  }
}

export function parseWorkDeliverableAvailabilityRequest(input) {
  const value = readRecord(input, ['token', 'sessionId'])
  if (value.token !== undefined && (typeof value.token !== 'string' || value.token.length > 256)) {
    throw fail('INVALID_REQUEST', 'The Work surface token is invalid.')
  }
  return {
    sessionId: parseWorkDeliverableSessionId(value.sessionId),
    ...(value.token === undefined ? {} : { token: value.token })
  }
}

export function parseWorkDeliverableSpace(input) {
  const value = readObject(input)
  const id = parseWorkDeliverableSpaceId(value.id)
  if (typeof value.name !== 'string' || value.name.trim().length === 0 ||
      value.name.length > 500 || hasControlCharacters(value.name)) {
    throw fail('INVALID_RESPONSE', 'The knowledge space name is invalid.')
  }
  const description = optionalText(value.description, 4000)
  const icon = optionalText(value.icon, 4000)
  return {
    id,
    name: value.name.trim(),
    ...(description === undefined ? {} : { description }),
    ...(icon === undefined ? {} : { icon })
  }
}

export function parseWorkDeliverableSpaces(input) {
  const wrapped = readObject(input)
  const rows = wrapped.spaces ?? wrapped.data
  if (!Array.isArray(rows) || rows.length > WORK_DELIVERABLE_MAX_SPACE_ROWS) {
    throw fail('INVALID_RESPONSE', 'The uploadable knowledge space list is invalid.')
  }
  const seen = new Set()
  return rows.map((row) => {
    const space = parseWorkDeliverableSpace(row)
    if (seen.has(space.id)) throw fail('INVALID_RESPONSE', 'The uploadable knowledge space list repeats an id.')
    seen.add(space.id)
    return space
  })
}

export function isSafeWorkDeliverableFileName(value) {
  if (typeof value !== 'string' || value.length === 0 ||
      new TextEncoder().encode(value).length > WORK_DELIVERABLE_MAX_FILE_NAME_BYTES ||
      hasControlCharacters(value) || value === '.' || value === '..' ||
      value.endsWith('.') || value.endsWith(' ') ||
      /[/\\]/u.test(value) || WINDOWS_RESERVED_NAME.test(value)) {
    return false
  }
  return true
}

export function parseSafeWorkDeliverableFileName(input) {
  if (!isSafeWorkDeliverableFileName(input)) {
    throw fail('INVALID_REQUEST', 'The file name cannot be uploaded safely.')
  }
  return input
}

export function rotateWorkDeliverableFileName(name, attempt) {
  const safe = parseSafeWorkDeliverableFileName(name)
  if (!Number.isSafeInteger(attempt) || attempt < 0) {
    throw fail('INVALID_REQUEST', 'The duplicate file attempt is invalid.')
  }
  if (attempt === 0) return safe
  const dot = safe.lastIndexOf('.')
  const base = dot > 0 ? safe.slice(0, dot) : safe
  const extension = dot > 0 ? safe.slice(dot) : ''
  return `${base}(${attempt})${extension}`
}

export function parseWorkDeliverableUploadResult(input) {
  const value = readObject(input)
  const upload = isRecord(value.upload) ? value.upload : value
  if (value.file_path !== undefined && value.filePath !== undefined && value.file_path !== value.filePath) {
    throw fail('INVALID_RESPONSE', 'The knowledge upload response is invalid.')
  }
  const filePath = upload.file_path ?? upload.filePath
  if (typeof filePath !== 'string' || filePath.length === 0 ||
      filePath.length > WORK_DELIVERABLE_MAX_PATH_LENGTH || hasControlCharacters(filePath)) {
    throw fail('INVALID_RESPONSE', 'The knowledge upload response is invalid.')
  }
  if (upload.file_name !== undefined && upload.fileName !== undefined && upload.file_name !== upload.fileName) {
    throw fail('INVALID_RESPONSE', 'The knowledge upload response is invalid.')
  }
  const rawFileName = upload.file_name ?? upload.fileName
  const fileName = rawFileName === undefined
    ? fileNameFromPath(filePath)
    : parseSafeWorkDeliverableFileName(rawFileName)
  const repeatName = upload.repeat_file_name ?? upload.repeatFileName
  return {
    filePath,
    fileName,
    repeat: upload.repeat === true,
    ...(isSafeWorkDeliverableFileName(repeatName) ? { repeatFileName: repeatName } : {})
  }
}

export function parseWorkDeliverableRegistrationRecords(input) {
  const value = isRecord(input) ? readObject(input) : undefined
  const rows = Array.isArray(input) ? input : value?.records
  if (!Array.isArray(rows) || rows.length > 100) {
    throw fail('INVALID_RESPONSE', 'The knowledge registration response is invalid.')
  }
  const seen = new Set()
  return rows.map((row) => {
    const record = readObject(row)
    if (!Number.isSafeInteger(record.id) || record.id <= 0) {
      throw fail('INVALID_RESPONSE', 'The knowledge registration response is invalid.')
    }
    if (seen.has(record.id)) throw fail('INVALID_RESPONSE', 'The knowledge registration response repeats a file.')
    seen.add(record.id)
    if (record.file_name !== undefined && record.fileName !== undefined &&
        record.file_name !== record.fileName) {
      throw fail('INVALID_RESPONSE', 'The knowledge registration response is invalid.')
    }
    const fileName = record.file_name ?? record.fileName
    if (typeof fileName !== 'string' || fileName.length === 0 ||
        fileName.length > 500 || hasControlCharacters(fileName)) {
      throw fail('INVALID_RESPONSE', 'The knowledge registration response is invalid.')
    }
    const status = record.status
    if (status !== undefined && typeof status !== 'number' && typeof status !== 'string') {
      throw fail('INVALID_RESPONSE', 'The knowledge registration response is invalid.')
    }
    const approvalRequestId = record.approval_request_id ?? record.approvalRequestId
    if (approvalRequestId !== undefined &&
        (!Number.isSafeInteger(approvalRequestId) || approvalRequestId <= 0)) {
      throw fail('INVALID_RESPONSE', 'The knowledge registration response is invalid.')
    }
    if (record.approval_status !== undefined && record.approvalStatus !== undefined &&
        record.approval_status !== record.approvalStatus) {
      throw fail('INVALID_RESPONSE', 'The knowledge registration response is invalid.')
    }
    if (record.approval_reason !== undefined && record.approvalReason !== undefined &&
        record.approval_reason !== record.approvalReason) {
      throw fail('INVALID_RESPONSE', 'The knowledge registration response is invalid.')
    }
    const approvalStatus = optionalText(record.approval_status ?? record.approvalStatus, 200)
    const approvalReason = optionalText(record.approval_reason ?? record.approvalReason, 1000)
    return {
      id: record.id,
      fileName,
      ...(status === undefined ? {} : { status }),
      ...(approvalStatus === undefined ? {} : { approvalStatus }),
      ...(approvalRequestId === undefined ? {} : { approvalRequestId }),
      ...(approvalReason === undefined ? {} : { approvalReason }),
      isPendingApproval: record.is_pending_approval === true || record.isPendingApproval === true
    }
  })
}

export function classifyWorkDeliverableRegistration(records, expectedName) {
  if (records.length !== 1 || records[0].fileName !== expectedName) {
    return {
      status: 'failed',
      errorCode: 'INVALID_RESPONSE',
      message: 'The knowledge service did not return one matching file record.'
    }
  }
  const record = records[0]
  if (record.isPendingApproval ||
      record.approvalStatus?.trim().toLowerCase() === 'pending_review') {
    return { status: 'pending_approval' }
  }
  const textStatus = typeof record.status === 'string'
    ? record.status.trim().toLowerCase()
    : record.status
  const normalizedStatus = typeof textStatus === 'string' && /^[0-9]+$/u.test(textStatus)
    ? Number(textStatus)
    : textStatus
  if (normalizedStatus === 3 || normalizedStatus === 6 || normalizedStatus === 7 ||
      normalizedStatus === 'failed' || normalizedStatus === 'failure' ||
      normalizedStatus === 'timeout' || normalizedStatus === 'violation' ||
      normalizedStatus === 'rejected' || normalizedStatus === 'cancelled') {
    return {
      status: 'failed',
      errorCode: 'REGISTRATION_FAILED',
      message: record.approvalReason || 'The knowledge service rejected the file.'
    }
  }
  const parseStatus = normalizedStatus === 2 || normalizedStatus === 'success' ||
    normalizedStatus === 'parsed'
    ? 'parsed'
    : normalizedStatus === 1 || normalizedStatus === 4 || normalizedStatus === 5 ||
        normalizedStatus === 'processing' || normalizedStatus === 'rebuilding' ||
        normalizedStatus === 'waiting'
      ? 'parsing'
      : normalizedStatus === undefined ? 'pending' : 'unknown'
  return { status: 'saved', parseStatus }
}

function fileNameFromPath(value) {
  const name = value.split(/[\\/]/u).pop()
  return name === undefined ? value : parseSafeWorkDeliverableFileName(name)
}

function pathKey(value) {
  const normalized = normalize(value)
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized
}

function displayFileName(absolutePath) {
  return parseSafeWorkDeliverableFileName(basename(absolutePath))
}

function mapStatError(error) {
  if (isWorkDeliverableError(error)) return error
  const code = typeof error?.code === 'string' ? error.code : ''
  if (code === 'workspace-file/not-found' || code === 'ENOENT') {
    return fail('FILE_NOT_FOUND', 'A delivered file no longer exists.')
  }
  if (code === 'workspace-file/not-regular-file' || code === 'EISDIR') {
    return fail('FILE_NOT_REGULAR', 'A delivered path is not a regular file.')
  }
  return fail('WORKSPACE_UNAVAILABLE', 'The Work workspace could not read a delivered file.')
}

function validateStat(value, expectedPath) {
  if (!isRecord(value) || typeof value.absolutePath !== 'string' || value.absolutePath.length === 0 ||
      typeof value.version !== 'string' || value.version.length === 0) {
    throw fail('INVALID_RESPONSE', 'The workspace file response is invalid.')
  }
  if (value.type !== undefined && value.type !== 'file') {
    throw fail('FILE_NOT_REGULAR', 'A delivered path is not a regular file.')
  }
  if (value.bytes !== undefined && (!Number.isSafeInteger(value.bytes) || value.bytes < 0)) {
    throw fail('INVALID_RESPONSE', 'The workspace file response is invalid.')
  }
  const actualPath = value.absolutePath
  if (expectedPath !== undefined && pathKey(actualPath) !== pathKey(expectedPath)) {
    throw fail('FILE_CHANGED', 'A delivered file changed while it was being prepared.')
  }
  return actualPath
}

function presentFileName(path) {
  return parseSafeWorkDeliverableFileName(basename(path))
}

function describePresentedFile({ seq, index, turn, file, absolutePath, stat, description }) {
  return {
    seq,
    index,
    name: presentFileName(absolutePath),
    ...(description === undefined ? {} : { description }),
    turn,
    ...(stat.bytes === undefined ? {} : { sizeBytes: stat.bytes }),
    absolutePath,
    version: stat.version,
    ...(stat.bytes === undefined ? {} : { bytes: stat.bytes })
  }
}

export function createWorkDeliverableResolver(ctx) {
  const sessions = ctx?.sessions
  const agents = ctx?.agents
  const sessionQuery = ctx?.sessionQuery
  const sessionProjections = ctx?.sessionProjections
  const workspaceFiles = ctx?.workspaceFiles
  const tools = ctx?.tools

  const requireDependency = (value, name) => {
    if (!value) throw fail('UNSUPPORTED', `${name} is unavailable in this Work runtime.`)
    return value
  }

  const liveSession = (sessionId) => {
    requireDependency(sessions, 'Session storage')
    const session = sessions.get(sessionId)
    if (!session) throw fail('SESSION_NOT_FOUND', 'This Work task is no longer available.')
    if ((session.header?.delegationDepth ?? 0) !== 0) {
      throw fail('NOT_MAIN_SESSION', 'Save files from the main Work task, not a delegated task.')
    }
    return session
  }

  const workspaceRoot = (session) => {
    if (typeof session.header?.cwd !== 'string' || session.header.cwd.length === 0) {
      throw fail('WORKSPACE_UNAVAILABLE', 'This Work task has no workspace directory.')
    }
    return session.header.cwd
  }

  const presentAvailable = (session) => {
    if (!tools || !agents) return false
    const agent = agents.get?.(session.id)
    if (!agent) return false
    try {
      return Boolean(tools.get?.('present', agent))
    } catch {
      return false
    }
  }

  const readPresentEvent = async (sessionId, seq, signal) => {
    requireDependency(sessionQuery, 'Session history')
    signal?.throwIfAborted()
    let window
    try {
      window = await sessionQuery.readEvent({ sessionId, seq, before: 0, after: 0 }, signal)
    } catch (error) {
      if (signal?.aborted) throw error
      if (error?.code === 'SESSION_QUERY_EVENT_NOT_FOUND') {
        throw fail('DELIVERABLE_NOT_FOUND', 'The delivered file no longer exists.')
      }
      throw fail('UNSUPPORTED', 'Session history is unavailable.')
    }
    signal?.throwIfAborted()
    if (window?.session?.id !== undefined && window.session.id !== sessionId) {
      throw fail('DELIVERABLE_NOT_FOUND', 'The delivered file belongs to another Work task.')
    }
    const target = window?.target
    if (!target || target.seq !== seq || target.type !== 'deliverables/presented') {
      throw fail('DELIVERABLE_NOT_FOUND', 'The requested file is not a delivered file in this Work task.')
    }
    const data = target.data
    if (!isRecord(data) || !Number.isSafeInteger(data.turn) || data.turn < 0 || !Array.isArray(data.files)) {
      throw fail('INVALID_RESPONSE', 'The delivered file record is invalid.')
    }
    const files = data.files.map((file, index) => {
      if (!isRecord(file) || typeof file.path !== 'string' || file.path.length === 0 ||
          (file.description !== undefined && typeof file.description !== 'string')) {
        throw fail('INVALID_RESPONSE', 'The delivered file record is invalid.')
      }
      return {
        index,
        path: parseWorkDeliverablePath(file.path),
        ...(file.description === undefined ? {} : { description: file.description })
      }
    })
    return { seq, turn: data.turn, files }
  }

  const statPath = async (session, path, signal) => {
    requireDependency(workspaceFiles, 'Workspace files')
    const root = workspaceRoot(session)
    signal?.throwIfAborted()
    let stat
    try {
      stat = await workspaceFiles.stat({ sessionId: session.id, workspaceRoot: root }, path, signal)
    } catch (error) {
      if (signal?.aborted) throw error
      throw mapStatError(error)
    }
    signal?.throwIfAborted()
    validateStat(stat, path)
    return stat
  }

  const materialize = async (session, presented, index, signal) => {
    if (!Number.isSafeInteger(index) || index < 0 || index >= presented.files.length) {
      throw fail('DELIVERABLE_NOT_FOUND', 'The delivered file index is out of range.')
    }
    const file = presented.files[index]
    const stat = await statPath(session, file.path, signal)
    return describePresentedFile({
      seq: presented.seq,
      index,
      turn: presented.turn,
      file,
      absolutePath: stat.absolutePath,
      stat,
      description: file.description
    })
  }

  const resolveCoordinate = async (sessionId, coordinate, signal) => {
    const session = liveSession(sessionId)
    const presented = await readPresentEvent(sessionId, coordinate.seq, signal)
    return materialize(session, presented, coordinate.index, signal)
  }

  const resolveCoordinates = async (sessionId, coordinates, signal) => {
    const files = []
    const seen = new Set()
    for (const coordinate of coordinates) {
      const file = await resolveCoordinate(sessionId, coordinate, signal)
      const key = pathKey(file.absolutePath)
      if (!seen.has(key)) {
        seen.add(key)
        files.push(file)
      }
    }
    if (files.length === 0) throw fail('DELIVERABLE_NOT_FOUND', 'No delivered files were selected.')
    return files
  }

  const resolveActionUrl = async (sessionId, actionUrl, signal) => {
    const parsed = parseWorkDeliverableActionUrl(actionUrl)
    const url = new URL(parsed, 'https://work.invalid')
    const actionSessionId = url.searchParams.get('sessionId')
    if (actionSessionId !== sessionId) {
      throw fail('DELIVERABLE_NOT_FOUND', 'The delivered file belongs to another Work task.')
    }
    return resolveCoordinate(sessionId, {
      seq: Number(url.searchParams.get('seq')),
      index: Number(url.searchParams.get('index'))
    }, signal)
  }

  const listPresentedEvents = async (sessionId, signal) => {
    requireDependency(sessionQuery, 'Session history')
    signal?.throwIfAborted()
    let records
    try {
      records = await sessionQuery.listEvents(sessionId)
    } catch {
      if (signal?.aborted) throw signal.reason ?? new Error('Aborted')
      throw fail('UNSUPPORTED', 'Session history is unavailable.')
    }
    signal?.throwIfAborted()
    if (!Array.isArray(records)) throw fail('INVALID_RESPONSE', 'Session history is invalid.')
    const presentedSeqs = []
    for (const record of records) {
      if (!isRecord(record) || !Number.isSafeInteger(record.seq) || record.seq < 0) {
        throw fail('INVALID_RESPONSE', 'Session history is invalid.')
      }
      if (record.sessionId !== undefined && record.sessionId !== sessionId) {
        throw fail('DELIVERABLE_NOT_FOUND', 'Session history contains another Work task.')
      }
      if (record.type === 'deliverables/presented') presentedSeqs.push(record.seq)
    }
    const presented = []
    for (const seq of presentedSeqs) {
      presented.push(await readPresentEvent(sessionId, seq, signal))
    }
    return presented
  }

  const currentTurn = (session) => {
    requireDependency(sessionProjections, 'Session projections')
    let boundary
    try {
      boundary = sessionProjections.stateOf(session, 'turnBoundary')
    } catch {
      throw fail('UNSUPPORTED', 'Turn information is unavailable.')
    }
    if (!boundary || !Number.isSafeInteger(boundary.lastTurn) || boundary.lastTurn < 0) {
      throw fail('UNSUPPORTED', 'Turn information is unavailable.')
    }
    return boundary.lastTurn
  }

  const resolveCurrentTurn = async (sessionId, signal) => {
    const session = liveSession(sessionId)
    const turn = currentTurn(session)
    const presented = await listPresentedEvents(sessionId, signal)
    const files = []
    const seen = new Set()
    for (const event of presented) {
      if (event.turn !== turn) continue
      for (let index = 0; index < event.files.length; index += 1) {
        const file = await materialize(session, event, index, signal)
        if (seen.has(pathKey(file.absolutePath))) continue
        seen.add(pathKey(file.absolutePath))
        files.push(file)
      }
    }
    if (files.length === 0) throw fail('DELIVERABLE_NOT_FOUND', 'No files were presented in the current turn.')
    if (files.length > WORK_DELIVERABLE_MAX_FILES) {
      throw fail('INVALID_REQUEST', `Choose at most ${WORK_DELIVERABLE_MAX_FILES} delivered files.`)
    }
    return { files, turn }
  }

  const resolvePaths = async (sessionId, paths, signal) => {
    const session = liveSession(sessionId)
    const root = workspaceRoot(session)
    const wanted = new Map(paths.map((path) => [pathKey(resolve(root, path)), path]))
    const presented = await listPresentedEvents(sessionId, signal)
    const matches = new Map()
    for (const event of presented) {
      for (let index = 0; index < event.files.length; index += 1) {
        const key = pathKey(event.files[index].path)
        if (!wanted.has(key) || matches.has(key)) continue
        matches.set(key, { event, index })
      }
    }
    const files = []
    for (const [key] of wanted) {
      const match = matches.get(key)
      if (!match) {
        throw fail('DELIVERABLE_NOT_FOUND', 'One or more files were not presented in this Work task.')
      }
      files.push(await materialize(session, match.event, match.index, signal))
    }
    return files
  }

  return {
    liveSession,
    workspaceRoot,
    presentAvailable,
    readPresentEvent,
    statPath,
    resolveCoordinate,
    resolveCoordinates,
    resolveActionUrl,
    resolveCurrentTurn,
    resolvePaths,
    currentTurn
  }
}

export function createWorkDeliverableProposalStore(options = {}) {
  const now = options.now ?? Date.now
  const ttlMs = options.ttlMs ?? WORK_DELIVERABLE_PROPOSAL_TTL_MS
  if (!Number.isSafeInteger(ttlMs) || ttlMs <= 0) {
    throw new Error('The Work deliverable proposal duration is invalid.')
  }
  const currentBySession = new Map()
  const byId = new Map()
  const retired = new Map()

  const pruneRetired = () => {
    const currentTime = now()
    for (const [id, entry] of retired) {
      if (currentTime >= entry.expiresAtMs) retired.delete(id)
    }
  }

  const retire = (proposal, reason) => {
    pruneRetired()
    retired.set(proposal.proposalId, {
      sessionId: proposal.sessionId,
      reason,
      expiresAtMs: Math.max(proposal.expiresAtMs, now() + WORK_DELIVERABLE_PROPOSAL_RETIRED_GRACE_MS)
    })
  }

  const remove = (proposal) => {
    byId.delete(proposal.proposalId)
    if (currentBySession.get(proposal.sessionId) === proposal) {
      currentBySession.delete(proposal.sessionId)
    }
  }

  const pruneExpired = () => {
    const currentTime = now()
    for (const proposal of [...byId.values()]) {
      if (currentTime < proposal.expiresAtMs) continue
      retire(proposal, 'expired')
      remove(proposal)
    }
    pruneRetired()
  }

  const get = (proposalId, expected = {}) => {
    pruneExpired()
    const proposal = byId.get(proposalId)
    const expectedSessionId = expected.sessionId
    if (!proposal || (expectedSessionId !== undefined && proposal.sessionId !== expectedSessionId)) {
      const prior = retired.get(proposalId)
      if (prior && (expectedSessionId === undefined || prior.sessionId === expectedSessionId)) {
        throw fail(
          prior.reason === 'replaced' ? 'PROPOSAL_REPLACED' : 'PROPOSAL_EXPIRED',
          prior.reason === 'replaced'
            ? 'A newer save proposal replaced this one. Confirm the latest proposal.'
            : 'This save proposal expired. Start the save again.'
        )
      }
      throw fail('PROPOSAL_NOT_FOUND', 'This save proposal is no longer available.')
    }
    const active = currentBySession.get(proposal.sessionId)
    if (active !== proposal) {
      retire(proposal, 'replaced')
      remove(proposal)
      throw fail('PROPOSAL_REPLACED', 'A newer save proposal replaced this one. Confirm the latest proposal.')
    }
    if (now() >= proposal.expiresAtMs) {
      retire(proposal, 'expired')
      remove(proposal)
      throw fail('PROPOSAL_EXPIRED', 'This save proposal expired. Start the save again.')
    }
    if (expected.connectionKey !== undefined && proposal.connectionKey !== expected.connectionKey) {
      retire(proposal, 'expired')
      remove(proposal)
      throw fail('ACCOUNT_CHANGED', 'The enterprise account changed. Start the save again.')
    }
    if (expected.leaseId !== undefined && proposal.leaseId !== expected.leaseId) {
      retire(proposal, 'expired')
      remove(proposal)
      throw fail('PROPOSAL_EXPIRED', 'This Work surface changed. Start the save again.')
    }
    if (expected.session !== undefined && proposal.session !== expected.session) {
      retire(proposal, 'expired')
      remove(proposal)
      throw fail('PROPOSAL_EXPIRED', 'This Work task changed. Start the save again.')
    }
    return proposal
  }

  const create = (input) => {
    pruneExpired()
    const sessionId = input.session.id
    const previous = currentBySession.get(sessionId)
    if (previous) {
      retire(previous, 'replaced')
      remove(previous)
    }
    const expiresAtMs = now() + ttlMs
    const proposal = {
      proposalId: randomUUID(),
      sessionId,
      session: input.session,
      connectionKey: input.connectionKey,
      leaseId: input.leaseId,
      leaseExpiresAtMs: input.leaseExpiresAtMs,
      files: input.files,
      suggestedSpace: input.suggestedSpace,
      spaceHintStatus: input.spaceHintStatus,
      expiresAtMs,
      expiresAt: new Date(expiresAtMs).toISOString()
    }
    currentBySession.set(sessionId, proposal)
    byId.set(proposal.proposalId, proposal)
    return proposal
  }

  const consume = (proposalId, expected = {}) => {
    const proposal = get(proposalId, expected)
    remove(proposal)
    return proposal
  }

  const clearSession = (sessionId) => {
    const proposal = currentBySession.get(sessionId)
    if (proposal) remove(proposal)
    for (const [id, entry] of retired) {
      if (entry.sessionId === sessionId) retired.delete(id)
    }
  }

  const clear = () => {
    currentBySession.clear()
    byId.clear()
    retired.clear()
  }

  return {
    create,
    get,
    consume,
    remove: (proposalId) => {
      const proposal = byId.get(proposalId)
      if (proposal) remove(proposal)
    },
    clearSession,
    clear,
    size: () => {
      pruneExpired()
      return byId.size
    }
  }
}

export function proposalView(proposal) {
  return {
    proposalId: proposal.proposalId,
    sessionId: proposal.sessionId,
    files: proposal.files.map((file) => ({
      seq: file.seq,
      index: file.index,
      name: file.name,
      ...(file.description === undefined ? {} : { description: file.description }),
      turn: file.turn,
      ...(file.bytes === undefined ? {} : { sizeBytes: file.bytes })
    })),
    ...(proposal.suggestedSpace === undefined ? {} : { suggestedSpace: proposal.suggestedSpace }),
    ...(proposal.spaceHintStatus === undefined ? {} : { spaceHintStatus: proposal.spaceHintStatus }),
    expiresAt: proposal.expiresAt
  }
}

export function assertWorkDeliverableFileUnchanged(file, stat) {
  if (stat.version !== file.version ||
      (file.bytes !== undefined && stat.bytes !== undefined && stat.bytes !== file.bytes)) {
    throw fail('FILE_CHANGED', 'A delivered file changed after the save was prepared. Start the save again.')
  }
}

export function findWorkDeliverableSpaceByName(spaces, hint) {
  const normalizedHint = hint.trim().normalize('NFKC').toLocaleLowerCase('en-US')
  const matches = spaces.filter((space) =>
    space.name.trim().normalize('NFKC').toLocaleLowerCase('en-US') === normalizedHint)
  if (matches.length === 1) return { status: 'matched', space: matches[0] }
  return { status: matches.length === 0 ? 'missing' : 'ambiguous' }
}

export function createWorkDeliverableSpaceMemory() {
  const entries = new Map()
  return {
    get(sessionId, session, connectionKey) {
      const entry = entries.get(sessionId)
      if (!entry) return undefined
      if (entry.session !== session || entry.connectionKey !== connectionKey) {
        entries.delete(sessionId)
        return undefined
      }
      return entry.space
    },
    set(sessionId, session, connectionKey, space) {
      entries.set(sessionId, { session, connectionKey, space })
    },
    clearSession(sessionId) {
      entries.delete(sessionId)
    },
    clear() {
      entries.clear()
    },
    size() {
      return entries.size
    }
  }
}

export function createWorkDeliverableLeaseClient({ brokerJson, state }) {
  const call = async (path, body, signal, fallbackCode) => {
    if (typeof brokerJson !== 'function') {
      throw fail('UNSUPPORTED', 'The enterprise knowledge service is unavailable.')
    }
    try {
      return await brokerJson(path, body, signal)
    } catch (error) {
      if (signal?.aborted) throw error
      return Promise.reject(mapBrokerError(error, fallbackCode))
    }
  }

  const parseLease = (value, request) => {
    if (!isRecord(value) || typeof value.leaseId !== 'string' || value.leaseId.length === 0 ||
        value.sessionId !== request.sessionId ||
        typeof value.connectionKey !== 'string' || value.connectionKey.length === 0) {
      throw fail('INVALID_RESPONSE', 'The Work surface verification response is invalid.')
    }
    const expiresAtMs = typeof value.expiresAt === 'string' ? Date.parse(value.expiresAt) : undefined
    if (value.expiresAt !== undefined && !Number.isFinite(expiresAtMs)) {
      throw fail('INVALID_RESPONSE', 'The Work surface verification response is invalid.')
    }
    if (expiresAtMs !== undefined && Date.now() >= expiresAtMs) {
      throw fail('SURFACE_EXPIRED', 'This Work surface expired. Reopen this Work task before saving files.')
    }
    const account = state()
    if (!account?.connected || !account.connectionKey) {
      throw fail('ACCOUNT_CHANGED', 'The enterprise account is not connected.')
    }
    if (account.connectionKey !== value.connectionKey) {
      throw fail('ACCOUNT_CHANGED', 'The enterprise account changed. Reopen this Work task before saving files.')
    }
    return {
      leaseId: value.leaseId,
      sessionId: value.sessionId,
      connectionKey: value.connectionKey,
      ...(expiresAtMs === undefined ? {} : { expiresAtMs })
    }
  }

  return {
    async verify(token, sessionId, signal) {
      const request = { token, sessionId }
      const value = await call('/v1/work-deliverables/surface/verify', request, signal, 'SURFACE_EXPIRED')
      const lease = parseLease(value, request)
      const account = state()
      if (!account?.connected || account.connectionKey !== lease.connectionKey) {
        throw fail('ACCOUNT_CHANGED', 'The enterprise account changed. Reopen this Work task before saving files.')
      }
      return lease
    },
    async hasLease(sessionId, signal) {
      if (typeof brokerJson !== 'function') return false
      let value
      try {
        value = await brokerJson('/v1/work-deliverables/surface/status', { sessionId }, signal)
      } catch {
        if (signal?.aborted) throw signal.reason ?? new Error('Aborted')
        return false
      }
      if (!isRecord(value)) return false
      if (value.active === true) return true
      if (typeof value.leaseId !== 'string' || value.sessionId !== sessionId) return false
      const account = state()
      return Boolean(account?.connected && account.connectionKey &&
        value.connectionKey === account.connectionKey)
    }
  }
}

function mapBrokerError(error, fallbackCode) {
  if (isWorkDeliverableError(error)) return error
  const status = Number(error?.status)
  const requestedCode = typeof error?.errorCode === 'string' && KNOWN_ERROR_CODES.has(error.errorCode)
    ? error.errorCode
    : undefined
  let code = requestedCode ?? fallbackCode
  if (status === 401 || status === 403) {
    if (fallbackCode === 'SURFACE_EXPIRED') code = 'SURFACE_EXPIRED'
    else if (fallbackCode === 'SPACE_NOT_WRITABLE') code = 'SPACE_NOT_WRITABLE'
  }
  // The desktop broker already replaces upstream text with its own sanitized
  // messages. Prefer those when the code alone cannot explain the failure;
  // otherwise a bare 500 reads as "the request failed" with no phase.
  const upstreamMessage = typeof error?.message === 'string' &&
    error.message.length > 0 &&
    !/^Enterprise request failed \(\d+\)\.$/u.test(error.message)
    ? error.message
    : undefined
  const message = status === 503
    ? 'The enterprise knowledge service is unavailable.'
    : code === 'SPACE_NOT_WRITABLE'
      ? 'The selected knowledge space is not writable or is unavailable.'
      : code === 'SURFACE_EXPIRED'
        ? 'This Work surface expired. Reopen this Work task before saving files.'
        : code === 'UPLOAD_FAILED'
          ? 'The file could not be uploaded to the knowledge space.'
          : code === 'REGISTRATION_FAILED'
            ? 'The uploaded file could not be registered in the knowledge space.'
            : code === 'BODY_TOO_LARGE'
              ? 'The file is too large to upload.'
              : code === 'INVALID_RESPONSE'
                ? 'The knowledge service returned an invalid response.'
                : upstreamMessage ?? 'The enterprise knowledge service request failed.'
  return fail(code, message)
}

async function probeWorkDeliverableName(probe, input, signal) {
  try {
    const value = await probe(input, signal)
    if (!isRecord(value)) return false
    if (value.exists === true) return true
    if (isRecord(value.data) && value.data.exists === true) return true
    return false
  } catch {
    // Probe is an optimization. Upload repeat remains authoritative.
    return false
  }
}

export async function runWorkDeliverableUpload(options) {
  const {
    baseName,
    probe,
    upload,
    signal,
    maxRotations = WORK_DELIVERABLE_MAX_UPLOAD_ROTATIONS,
    maxProbeCandidates = 64
  } = options
  const safeName = parseSafeWorkDeliverableFileName(baseName)
  if (!Number.isSafeInteger(maxRotations) || maxRotations < 0 ||
      !Number.isSafeInteger(maxProbeCandidates) || maxProbeCandidates < 1) {
    throw new Error('The duplicate file policy is invalid.')
  }
  let cursor = 0
  let uploads = 0
  while (uploads <= maxRotations) {
    signal?.throwIfAborted()
    let candidate
    for (let ordinal = cursor; ordinal < cursor + maxProbeCandidates; ordinal += 1) {
      const name = rotateWorkDeliverableFileName(safeName, ordinal)
      const exists = await probeWorkDeliverableName(probe, name, signal)
      cursor = ordinal + 1
      if (!exists) {
        candidate = name
        break
      }
    }
    if (!candidate) {
      throw fail('DUPLICATE_NAME', 'Could not find an available file name in the knowledge space.')
    }
    const raw = await upload(candidate, signal)
    const result = parseWorkDeliverableUploadResult(raw)
    uploads += 1
    if (!result.repeat) return { fileName: candidate, upload: result }
    // The platform reports repeat when either the name or the contents already
    // exist. Rotating the name only helps a name collision; identical bytes
    // keep colliding, so surface that instead of retrying four times.
    if (result.repeatFileName && result.repeatFileName !== candidate) {
      throw fail('CONTENT_EXISTS', 'The same file content already exists in the knowledge space.', 409)
    }
    if (uploads > maxRotations) break
  }
  throw fail('DUPLICATE_NAME', 'The knowledge space already contains files with these names.')
}

export function createWorkDeliverableBrokerUpload({ origin, capability, timeoutMs = 10 * 60 * 1000 }) {
  let parsedOrigin
  try {
    parsedOrigin = new URL(origin)
  } catch {
    throw new Error('The enterprise broker origin is invalid.')
  }
  if (parsedOrigin.protocol !== 'http:' || typeof capability !== 'string' || capability.length === 0) {
    throw new Error('The enterprise broker upload configuration is invalid.')
  }

  return async function brokerUpload(input, signal) {
    signal?.throwIfAborted()
    const { absolutePath, connectionKey, spaceId, fileName, sessionId, surfaceToken, expectedBytes } = input
    if (typeof absolutePath !== 'string' || absolutePath.length === 0 ||
        typeof connectionKey !== 'string' || connectionKey.length === 0 ||
        !Number.isSafeInteger(spaceId) || spaceId <= 0 ||
        typeof sessionId !== 'string' || sessionId.length === 0 ||
        !isWorkDeliverableSurfaceToken(surfaceToken)) {
      throw fail('INVALID_REQUEST', 'The knowledge upload request is invalid.')
    }
    const safeName = parseSafeWorkDeliverableFileName(fileName)
    let info
    try {
      info = await statFile(absolutePath)
    } catch {
      throw fail('FILE_NOT_FOUND', 'The delivered file no longer exists.')
    }
    if (!info.isFile()) throw fail('FILE_NOT_REGULAR', 'A delivered path is not a regular file.')
    if (expectedBytes !== undefined && info.size !== expectedBytes) {
      throw fail('FILE_CHANGED', 'A delivered file changed after the save was prepared. Start the save again.')
    }
    const url = new URL('/v1/work-deliverables/upload', parsedOrigin)
    url.searchParams.set('connectionKey', connectionKey)
    url.searchParams.set('spaceId', String(spaceId))
    url.searchParams.set('fileName', safeName)
    url.searchParams.set('sessionId', sessionId)
    const source = createReadStream(absolutePath)
    return await new Promise((resolvePromise, rejectPromise) => {
      let settled = false
      let responseStatus = 0
      const chunks = []
      let responseBytes = 0
      const finish = (callback, value) => {
        if (settled) return
        settled = true
        source.destroy()
        signal?.removeEventListener('abort', onAbort)
        callback(value)
      }
      const onAbort = () => {
        source.destroy()
        request.destroy()
        finish(rejectPromise, signal?.reason ?? Object.assign(new Error('Cancelled.'), { name: 'AbortError' }))
      }
      const request = httpRequest(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${capability}`,
          'content-type': 'application/octet-stream',
          'content-length': String(info.size),
          'x-dsh-work-deliverable-surface': surfaceToken,
          accept: 'application/json'
        }
      }, (response) => {
        responseStatus = response.statusCode ?? 0
        response.on('data', (chunk) => {
          responseBytes += chunk.length
          if (responseBytes > 1024 * 1024) {
            response.destroy()
            finish(rejectPromise, fail('INVALID_RESPONSE', 'The knowledge upload response is too large.'))
            return
          }
          chunks.push(chunk)
        })
        response.on('error', (error) => {
          if (settled) return
          finish(rejectPromise, mapBrokerError(error, 'UPLOAD_FAILED'))
        })
        response.on('aborted', () => {
          if (!settled) finish(rejectPromise, fail('UPLOAD_FAILED', 'The knowledge upload was interrupted.'))
        })
        response.on('end', () => {
          if (settled) return
          let payload = {}
          if (chunks.length > 0) {
            try {
              payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
            } catch {
              finish(rejectPromise, fail('INVALID_RESPONSE', 'The knowledge upload response is invalid.'))
              return
            }
          }
          if (responseStatus < 200 || responseStatus >= 300) {
            const error = isRecord(payload) ? payload : {}
            finish(rejectPromise, mapBrokerError({
              status: responseStatus,
              errorCode: typeof error.errorCode === 'string' ? error.errorCode : undefined
            }, 'UPLOAD_FAILED'))
            return
          }
          finish(resolvePromise, payload)
        })
      })
      request.setTimeout(timeoutMs, () => {
        request.destroy()
        finish(rejectPromise, fail('UPLOAD_FAILED', 'The knowledge upload timed out.'))
      })
      request.on('error', (error) => {
        if (settled) return
        finish(rejectPromise, signal?.aborted
          ? signal.reason ?? Object.assign(new Error('Cancelled.'), { name: 'AbortError' })
          : mapBrokerError(error, 'UPLOAD_FAILED'))
      })
      source.on('error', () => {
        if (settled) return
        request.destroy()
        finish(rejectPromise, fail('FILE_NOT_FOUND', 'The delivered file could not be read.'))
      })
      if (signal) signal.addEventListener('abort', onAbort, { once: true })
      source.pipe(request)
    })
  }
}

function jsonResponse(body, status = 200) {
  return Response.json(body, {
    status,
    headers: { 'cache-control': 'no-store' }
  })
}

function errorResponse(error) {
  const payload = workDeliverableErrorPayload(error)
  const status = isWorkDeliverableError(error)
    ? error.status
    : 500
  return jsonResponse(payload, status)
}

function readOperationBody(input) {
  if (!isRecord(input)) throw fail('INVALID_REQUEST', 'The save operation is invalid.')
  const value = input
  if (typeof value.operation !== 'string' || value.operation.length === 0) {
    throw fail('INVALID_REQUEST', 'The save operation is invalid.')
  }
  const { operation, ...payload } = value
  return { operation, payload }
}

async function readRouteBody(request) {
  let text
  try {
    text = await request.text()
  } catch {
    throw fail('INVALID_REQUEST', 'The save request body could not be read.')
  }
  if (Buffer.byteLength(text) > WORK_DELIVERABLE_BODY_LIMIT) {
    throw fail('BODY_TOO_LARGE', 'The save request body is too large.', 413)
  }
  try {
    return JSON.parse(text)
  } catch {
    throw fail('INVALID_REQUEST', 'The save request body must be valid JSON.')
  }
}

function combineAbortSignals(signals) {
  const controller = new AbortController()
  const listeners = []
  const abort = (source) => {
    if (!controller.signal.aborted) controller.abort(source?.reason)
  }
  for (const signal of signals) {
    if (!signal) continue
    if (signal.aborted) {
      abort(signal)
      break
    }
    const listener = () => abort(signal)
    signal.addEventListener('abort', listener, { once: true })
    listeners.push([signal, listener])
  }
  return {
    signal: controller.signal,
    dispose() {
      for (const [signal, listener] of listeners) signal.removeEventListener('abort', listener)
    }
  }
}

function normalizeToolError(error) {
  if (isWorkDeliverableError(error)) {
    return Object.assign(new Error(`${error.code}: ${error.message}`), { code: error.code })
  }
  return Object.assign(new Error('INTERNAL_ERROR: The knowledge save request failed.'), {
    code: 'INTERNAL_ERROR'
  })
}

function toolFileView(file) {
  return {
    seq: file.seq,
    index: file.index,
    name: file.name,
    ...(file.description === undefined ? {} : { description: file.description }),
    turn: file.turn,
    ...(file.bytes === undefined ? {} : { sizeBytes: file.bytes })
  }
}

const FATAL_SAVE_CODES = new Set([
  'CANCELLED',
  'ACCOUNT_CHANGED',
  'SURFACE_EXPIRED',
  'SURFACE_REQUIRED',
  'SESSION_NOT_FOUND',
  'NOT_MAIN_SESSION',
  'PROPOSAL_EXPIRED',
  'PROPOSAL_REPLACED',
  'SPACE_NOT_FOUND',
  'SPACE_NOT_WRITABLE'
])

function fileResultFailure(error) {
  if (isWorkDeliverableError(error)) {
    return {
      status: 'failed',
      errorCode: error.code,
      message: error.message
    }
  }
  return {
    status: 'failed',
    errorCode: 'INTERNAL_ERROR',
    message: 'The file could not be saved.'
  }
}

export function applyWorkDeliverables(ctx, options = {}) {
  const state = options.state ?? (() => ({ connected: false }))
  const refreshState = options.refreshState ?? (async () => undefined)
  const brokerJson = options.brokerJson
  const brokerUpload = options.brokerUpload
  const now = options.now ?? Date.now
  const resolver = createWorkDeliverableResolver(ctx)
  const proposals = createWorkDeliverableProposalStore({ now })
  const memory = createWorkDeliverableSpaceMemory()
  const knownSpaces = new Map()
  const leases = createWorkDeliverableLeaseClient({ brokerJson, state })
  const activeSaves = new Map()
  let stopped = false

  const requireAccount = () => {
    const account = state()
    if (!account?.connected || !account.connectionKey) {
      throw fail('SURFACE_REQUIRED', 'Connect your enterprise account in Settings before saving files.')
    }
    return account
  }

  const refreshAccount = async () => {
    try {
      await refreshState()
    } catch {
      throw fail('UNSUPPORTED', 'The enterprise account state is unavailable.')
    }
  }

  const callBroker = async (path, body, signal, fallbackCode) => {
    if (typeof brokerJson !== 'function') {
      throw fail('UNSUPPORTED', 'The enterprise knowledge service is unavailable.')
    }
    try {
      return await brokerJson(path, body, signal)
    } catch (error) {
      if (signal?.aborted) throw error
      throw mapBrokerError(error, fallbackCode)
    }
  }

  const listSpaces = async (connectionKey, keyword, signal) => {
    const value = await callBroker('/v1/work-deliverables/spaces', {
      connectionKey,
      ...(keyword === undefined ? {} : { keyword })
    }, signal, 'UNSUPPORTED')
    return parseWorkDeliverableSpaces(value)
  }

  const rememberSpaces = (session, connectionKey, spaces) => {
    const previous = knownSpaces.get(session.id)
    const sameOwner = previous?.session === session && previous.connectionKey === connectionKey
    const byId = new Map(sameOwner ? previous.byId : [])
    for (const space of spaces) byId.set(space.id, space)
    knownSpaces.set(session.id, { session, connectionKey, byId })
  }

  const knownSpace = (session, connectionKey, spaceId) => {
    const entry = knownSpaces.get(session.id)
    if (!entry || entry.session !== session || entry.connectionKey !== connectionKey) {
      if (entry) knownSpaces.delete(session.id)
      return undefined
    }
    return entry.byId.get(spaceId)
  }

  const forgetKnownSpace = (session, connectionKey, spaceId) => {
    const entry = knownSpaces.get(session.id)
    if (!entry || entry.session !== session || entry.connectionKey !== connectionKey) return
    entry.byId.delete(spaceId)
  }

  const rememberTarget = (session, account, space) => {
    memory.set(session.id, session, account.connectionKey, space)
  }

  const rememberedTarget = async (session, account, signal) => {
    const remembered = memory.get(session.id, session, account.connectionKey)
    if (!remembered) return undefined
    let rows
    try {
      rows = await listSpaces(account.connectionKey, remembered.name, signal)
    } catch {
      memory.clearSession(session.id)
      return undefined
    }
    rememberSpaces(session, account.connectionKey, rows)
    const match = rows.find((space) => space.id === remembered.id)
    if (!match) {
      memory.clearSession(session.id)
      return undefined
    }
    return match
  }

  const hintedTarget = async (session, connectionKey, hint, signal) => {
    const rows = await listSpaces(connectionKey, hint, signal)
    rememberSpaces(session, connectionKey, rows)
    return findWorkDeliverableSpaceByName(rows, hint)
  }

  const requirePresent = (session) => {
    if (!resolver.presentAvailable(session)) {
      throw fail(
        'PRESENT_UNAVAILABLE',
        'Deliverable saving is unavailable because this Work task does not provide the present tool.'
      )
    }
  }

  const assertActiveSaveCurrent = (active, proposal) => {
    if (stopped || active.controller.signal.aborted) throw fail('CANCELLED', 'The save was cancelled.')
    const account = state()
    if (!account?.connected || account.connectionKey !== proposal.connectionKey) {
      throw fail('ACCOUNT_CHANGED', 'The enterprise account changed. The save was cancelled.')
    }
    const live = ctx.sessions?.get?.(proposal.sessionId)
    if (live !== proposal.session) {
      throw fail('SESSION_NOT_FOUND', 'This Work task closed before the save completed.')
    }
    if ((live.header?.delegationDepth ?? 0) !== 0) {
      throw fail('NOT_MAIN_SESSION', 'Save files from the main Work task, not a delegated task.')
    }
    if (proposal.leaseExpiresAtMs !== undefined && now() >= proposal.leaseExpiresAtMs) {
      throw fail('SURFACE_EXPIRED', 'This Work surface expired. Reopen this Work task before saving files.')
    }
  }

  const resolvePrepareFiles = async (input, session, signal) => {
    if (input.actionUrl !== undefined) {
      return [await resolver.resolveActionUrl(session.id, input.actionUrl, signal)]
    }
    return resolver.resolveCoordinates(session.id, input.files, signal)
  }

  const prepare = async (payload, signal) => {
    const input = parsePrepareWorkDeliverableRequest(payload)
    await refreshAccount()
    const account = requireAccount()
    const lease = await leases.verify(input.token, input.sessionId, signal)
    const session = resolver.liveSession(input.sessionId)
    requirePresent(session)
    const files = await resolvePrepareFiles(input, session, signal)
    let suggestedSpace
    let spaceHintStatus
    if (input.spaceHint !== undefined) {
      const match = await hintedTarget(session, lease.connectionKey, input.spaceHint, signal)
      spaceHintStatus = match.status
      suggestedSpace = match.space
    } else {
      suggestedSpace = await rememberedTarget(session, account, signal)
    }
    const proposal = proposals.create({
      session,
      connectionKey: lease.connectionKey,
      leaseId: lease.leaseId,
      leaseExpiresAtMs: lease.expiresAtMs,
      files,
      suggestedSpace,
      spaceHintStatus
    })
    return proposalView(proposal)
  }

  const spaces = async (payload, signal) => {
    const input = parseListWorkDeliverableSpacesRequest(payload)
    await refreshAccount()
    const account = requireAccount()
    const lease = await leases.verify(input.token, input.sessionId, signal)
    const session = resolver.liveSession(input.sessionId)
    const rows = await listSpaces(lease.connectionKey, input.keyword, signal)
    rememberSpaces(session, lease.connectionKey, rows)
    if (input.keyword === undefined && rows.length < WORK_DELIVERABLE_MAX_SPACE_ROWS) {
      const remembered = memory.get(session.id, session, account.connectionKey)
      if (remembered && !rows.some((space) => space.id === remembered.id)) {
        memory.clearSession(session.id)
      }
    }
    return { spaces: rows }
  }

  const availability = async (payload, signal) => {
    const input = parseWorkDeliverableAvailabilityRequest(payload)
    let connectionReady = false
    try {
      await refreshState()
      const account = state()
      connectionReady = Boolean(account?.connected && account.connectionKey)
    } catch {
      // Availability is a read-only preflight; report each capability false.
    }
    let presentAvailable = false
    let filesAvailable = false
    let session
    try {
      session = resolver.liveSession(input.sessionId)
      presentAvailable = resolver.presentAvailable(session)
      if (presentAvailable) {
        try {
          const current = await resolver.resolveCurrentTurn(input.sessionId, signal)
          filesAvailable = current.files.length > 0
        } catch {
          filesAvailable = false
        }
      }
    } catch {
      presentAvailable = false
    }
    let surfaceActive = false
    if (session && connectionReady && input.token !== undefined &&
        isWorkDeliverableSurfaceToken(input.token)) {
      try {
        await leases.verify(input.token, input.sessionId, signal)
        surfaceActive = true
      } catch {
        surfaceActive = false
      }
    }
    return {
      presentAvailable,
      surfaceActive,
      hasLease: surfaceActive,
      connectionReady,
      filesAvailable
    }
  }

  const findTargetSpace = async (input, proposal, session, account, signal) => {
    const rows = await listSpaces(account.connectionKey, undefined, signal)
    rememberSpaces(session, account.connectionKey, rows)
    const direct = rows.find((space) => space.id === input.spaceId)
    if (direct) return direct
    const rememberedName = memory.get(session.id, session, account.connectionKey)?.name
    const suggestedName = proposal.suggestedSpace?.id === input.spaceId
      ? proposal.suggestedSpace.name
      : undefined
    const cachedName = knownSpace(session, account.connectionKey, input.spaceId)?.name
    const names = [...new Set([cachedName, rememberedName, suggestedName]
      .filter((name) => typeof name === 'string' && name.length > 0))]
    for (const name of names) {
      const searched = await listSpaces(account.connectionKey, name, signal)
      rememberSpaces(session, account.connectionKey, searched)
      const match = searched.find((space) => space.id === input.spaceId)
      if (match) return match
    }
    memory.clearSession(session.id)
    forgetKnownSpace(session, account.connectionKey, input.spaceId)
    throw fail('SPACE_NOT_FOUND', 'The selected knowledge space is no longer available for upload.')
  }

  const reserveSave = (input) => {
    if (activeSaves.has(input.sessionId)) {
      throw fail('BUSY', 'Wait for the current save in this Work task to finish.')
    }
    const active = { controller: new AbortController() }
    activeSaves.set(input.sessionId, active)
    return active
  }

  const prepareSave = async (payload, requestSignal) => {
    const input = parseSaveWorkDeliverableRequest(payload)
    const active = reserveSave(input)
    let abortCombined
    try {
      if (typeof brokerUpload !== 'function') {
        throw fail('UNSUPPORTED', 'Knowledge file upload is unavailable in this runtime.')
      }
      await refreshAccount()
      const account = requireAccount()
      const lease = await leases.verify(input.token, input.sessionId, requestSignal)
      const session = resolver.liveSession(input.sessionId)
      requirePresent(session)
      const proposal = proposals.get(input.proposalId, {
        sessionId: input.sessionId,
        session,
        connectionKey: account.connectionKey,
        leaseId: lease.leaseId
      })
      const space = await findTargetSpace(input, proposal, session, account, requestSignal)
      rememberTarget(session, account, space)
      proposals.remove(proposal.proposalId)
      abortCombined = combineAbortSignals([requestSignal, active.controller.signal])
      return { input, proposal, space, account, active, signal: abortCombined.signal }
    } catch (error) {
      activeSaves.delete(input.sessionId)
      abortCombined?.dispose()
      throw error
    }
  }

  const saveStream = ({ input, proposal, space, account, active, signal }) => {
    const encoder = new TextEncoder()
    let streamController
    let closed = false
    const write = (event) => {
      if (closed) return false
      try {
        streamController.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
        return true
      } catch {
        closed = true
        active.controller.abort()
        return false
      }
    }
    const writeFailure = (index, name, error) => {
      const result = fileResultFailure(error)
      if (signal.aborted || result.errorCode === 'CANCELLED') {
        write({ type: 'file-result', index, name, status: 'cancelled' })
        return
      }
      write({ type: 'file-result', index, name, ...result })
    }
    const cancelRemaining = (start) => {
      for (let index = start; index < proposal.files.length; index += 1) {
        const file = proposal.files[index]
        write({ type: 'file-start', index, name: file.name })
        write({ type: 'file-result', index, name: file.name, status: 'cancelled' })
      }
    }
    const processFile = async (file, index) => {
      assertActiveSaveCurrent(active, proposal)
      const stat = await resolver.statPath(proposal.session, file.absolutePath, signal)
      assertWorkDeliverableFileUnchanged(file, stat)
      if (!write({ type: 'file-phase', index, name: file.name, phase: 'uploading' })) {
        throw fail('CANCELLED', 'The save result stream closed.')
      }
      const uploaded = await runWorkDeliverableUpload({
        baseName: file.name,
        signal,
        probe: (name, probeSignal) => {
          assertActiveSaveCurrent(active, proposal)
          return callBroker('/v1/work-deliverables/probe', {
            connectionKey: account.connectionKey,
            spaceId: space.id,
            name
          }, probeSignal, 'UNSUPPORTED')
        },
        upload: (name, uploadSignal) => {
          assertActiveSaveCurrent(active, proposal)
          return brokerUpload({
            absolutePath: file.absolutePath,
            connectionKey: account.connectionKey,
            spaceId: space.id,
            fileName: name,
            sessionId: input.sessionId,
            surfaceToken: input.token,
            expectedBytes: file.bytes
          }, uploadSignal)
        }
      })
      assertActiveSaveCurrent(active, proposal)
      if (!write({ type: 'file-phase', index, name: file.name, phase: 'registering' })) {
        throw fail('CANCELLED', 'The save result stream closed.')
      }
      const registration = await callBroker('/v1/work-deliverables/register', {
        connectionKey: account.connectionKey,
        spaceId: space.id,
        filePath: uploaded.upload.filePath
      }, signal, 'REGISTRATION_FAILED')
      const records = parseWorkDeliverableRegistrationRecords(registration)
      const classification = classifyWorkDeliverableRegistration(records, uploaded.fileName)
      // A duplicate-name rotation is invisible to the user unless the result
      // carries the name that was actually registered in the space.
      return uploaded.fileName === file.name ? classification : { ...classification, fileName: uploaded.fileName }
    }
    const run = async () => {
      try {
        for (let index = 0; index < proposal.files.length; index += 1) {
          const file = proposal.files[index]
          if (signal.aborted) {
            cancelRemaining(index)
            break
          }
          if (!write({ type: 'file-start', index, name: file.name })) break
          try {
            const result = await processFile(file, index)
            write({ type: 'file-result', index, name: file.name, ...result })
          } catch (error) {
            const mapped = isWorkDeliverableError(error)
              ? error
              : signal.aborted
                ? fail('CANCELLED', 'The save was cancelled.')
                : fail('INTERNAL_ERROR', 'The file could not be saved.')
            writeFailure(index, file.name, mapped)
            if (FATAL_SAVE_CODES.has(mapped.code) || signal.aborted) {
              cancelRemaining(index + 1)
              break
            }
          }
        }
        write({ type: 'done', completed: true })
      } finally {
        activeSaves.delete(input.sessionId)
        if (!closed) {
          closed = true
          try {
            streamController.close()
          } catch {
            // The consumer already cancelled the response stream.
          }
        }
      }
    }
    const stream = new ReadableStream({
      start(controller) {
        streamController = controller
        void run().catch((error) => {
          if (!closed) {
            try {
              streamController.error(error)
            } catch {
              // The consumer closed the stream first.
            }
          }
        })
      },
      cancel() {
        closed = true
        active.controller.abort()
      }
    })
    return new Response(stream, {
      status: 200,
      headers: {
        'content-type': 'application/x-ndjson; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff'
      }
    })
  }

  const route = async (request) => {
    try {
      const body = await readRouteBody(request)
      const { operation, payload } = readOperationBody(body)
      if (operation === 'availability') return jsonResponse(await availability(payload, request.signal))
      if (operation === 'prepare') return jsonResponse(await prepare(payload, request.signal))
      if (operation === 'spaces') return jsonResponse(await spaces(payload, request.signal))
      if (operation === 'save') {
        const prepared = await prepareSave(payload, request.signal)
        return saveStream(prepared)
      }
      throw fail('INVALID_REQUEST', 'Unknown save operation.')
    } catch (error) {
      return errorResponse(error)
    }
  }

  const tool = defineTool({
    name: 'bisheng_knowledge_save',
    description: 'Prepare a save proposal for files already presented in this Work task. Use only after the user explicitly asks to save, upload, or place deliverables in an enterprise knowledge space; the user must confirm before upload. Omit paths to use the current turn deliverables, or pass exact presented paths for earlier files in this Work task.',
    parameters: {
      paths: {
        type: 'array',
        description: 'Exact paths of files already presented in this Work task. Omit to use the current turn. At most 8.',
        items: { type: 'string' }
      },
      spaceHint: {
        type: 'string',
        description: 'The exact knowledge space name the user mentioned, when any.'
      }
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          files: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                seq: { type: 'integer', required: true },
                index: { type: 'integer', required: true },
                name: { type: 'string', required: true },
                description: { type: 'string' },
                turn: { type: 'integer', required: true },
                sizeBytes: { type: 'integer' }
              }
            }
          },
          count: { type: 'integer', required: true },
          turn: { type: 'integer', required: true },
          spaceHint: { type: 'string' }
        }
      },
      render: (_args, value) => [{
        type: 'text',
        text: `Save proposal ready for user confirmation.\n${JSON.stringify(value)}`
      }],
      presentationMeta: (_args, value) => ({
        kind: 'work-deliverable-save',
        ...value
      })
    },
    timeoutMs: 30_000,
    isConcurrencySafe: () => false,
    presentCall: (args) => ({
      card: 'generic',
      kind: 'work-deliverable-save',
      title: 'Save to knowledge space',
      rawInput: args
    }),
    async execute(args, exec) {
      try {
        const session = exec.agent?.session
        if (!session || (session.header?.delegationDepth ?? 0) !== 0 ||
            ctx.sessions?.get?.(session.id) !== session) {
          throw fail('SESSION_NOT_FOUND', 'An active main Work task is required.')
        }
        if (!resolver.presentAvailable(session)) {
          throw fail(
            'PRESENT_UNAVAILABLE',
            'Deliverable saving is unavailable because this Work task does not provide the present tool.'
          )
        }
        if (!(await leases.hasLease(session.id, exec.signal))) {
          throw fail('SURFACE_REQUIRED', 'Open this Work task in the app before saving deliverables.')
        }
        const files = args.paths === undefined
          ? (await resolver.resolveCurrentTurn(session.id, exec.signal)).files
          : await resolver.resolvePaths(session.id, parseWorkDeliverablePaths(args.paths), exec.signal)
        const spaceHint = args.spaceHint === undefined
          ? undefined
          : parseWorkDeliverableSpaceKeyword(args.spaceHint)
        return {
          files: files.map(toolFileView),
          count: files.length,
          turn: files.reduce((latest, file) => Math.max(latest, file.turn), 0),
          ...(spaceHint === undefined ? {} : { spaceHint })
        }
      } catch (error) {
        throw normalizeToolError(error)
      }
    }
  })

  if (typeof ctx.connection?.fetch?.register === 'function') {
    ctx.connection.fetch.register({
      path: WORK_DELIVERABLE_ROUTE,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: route
    })
  }
  if (typeof ctx.tools?.register === 'function') ctx.tools.register(tool)
  if (typeof ctx.systemPrompt?.context === 'function') {
    ctx.systemPrompt.context({
      name: 'desktop:work-deliverable-save',
      order: 116,
      text: ({ scope }) => {
        const session = scope?.session
        if (!session || (session.header?.delegationDepth ?? 0) !== 0) return ''
        if (ctx.sessions?.get?.(session.id) !== session) return ''
        if (!state()?.connected) return ''
        return [
          'Enterprise knowledge saving:',
          '- Use bisheng_knowledge_save only when the user explicitly asks to save, upload, or place Work deliverables in an enterprise knowledge space. Merely generating or editing files is not save intent.',
          '- Save only files already presented in the current Work task. If the user wants to save an undeclared file, call present first. Do not invent file coordinates or scan the workspace.',
          '- If the user does not name files, omit paths so the tool uses the current turn deliverables. If the user points to an earlier deliverable in this task, pass its exact path or paths explicitly.',
          '- The file-card save action and bisheng_knowledge_save use the same confirmation flow. The tool only prepares a proposal; never claim a file was saved before the user confirms and the save result reports it.',
          '- If the present tool is unavailable, tell the user that this Work task does not support deliverable saving. Do not ask for arbitrary local paths.',
          '- When the user names a knowledge space, pass the exact name as spaceHint. Do not guess a different space when the name is missing or ambiguous.'
        ].join('\n')
      }
    })
  }

  if (typeof ctx.on === 'function') {
    ctx.on('session/disposed', (session) => {
      proposals.clearSession(session.id)
      memory.clearSession(session.id)
      knownSpaces.delete(session.id)
      const active = activeSaves.get(session.id)
      if (active) {
        activeSaves.delete(session.id)
        active.controller.abort()
      }
    })
  }

  const clear = () => {
    proposals.clear()
    memory.clear()
    knownSpaces.clear()
    for (const active of activeSaves.values()) active.controller.abort()
    activeSaves.clear()
  }
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => () => {
      stopped = true
      clear()
    })
  }
  return { clear }
}
