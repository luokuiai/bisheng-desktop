export const WORK_DELIVERABLE_MAX_FILES = 8
export const WORK_DELIVERABLE_MAX_FILE_NAME_BYTES = 255
export const WORK_DELIVERABLE_MAX_PATH_LENGTH = 4096
export const WORK_DELIVERABLE_MAX_ACTION_URL_LENGTH = 2048
export const WORK_DELIVERABLE_MAX_SPACE_KEYWORD_LENGTH = 200
export const WORK_DELIVERABLE_MAX_SPACE_ROWS = 200

const SESSION_ID = /^[\w.:-]{1,200}$/u
const SURFACE_TOKEN = /^[A-Za-z0-9_-]{43}$/u
const PROPOSAL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu
const WINDOWS_RESERVED_NAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/iu

export type WorkDeliverableErrorCode =
  | 'INVALID_REQUEST'
  | 'BODY_TOO_LARGE'
  | 'SURFACE_REQUIRED'
  | 'SURFACE_EXPIRED'
  | 'ACCOUNT_CHANGED'
  | 'SESSION_NOT_FOUND'
  | 'NOT_MAIN_SESSION'
  | 'PRESENT_UNAVAILABLE'
  | 'DELIVERABLE_NOT_FOUND'
  | 'FILE_NOT_FOUND'
  | 'FILE_NOT_REGULAR'
  | 'FILE_CHANGED'
  | 'WORKSPACE_UNAVAILABLE'
  | 'PROPOSAL_NOT_FOUND'
  | 'PROPOSAL_EXPIRED'
  | 'PROPOSAL_REPLACED'
  | 'SPACE_NOT_FOUND'
  | 'SPACE_NOT_WRITABLE'
  | 'DUPLICATE_NAME'
  | 'UPLOAD_FAILED'
  | 'REGISTRATION_FAILED'
  | 'INVALID_RESPONSE'
  | 'BUSY'
  | 'CANCELLED'
  | 'UNSUPPORTED'
  | 'INTERNAL_ERROR'

export class WorkDeliverableError extends Error {
  readonly code: WorkDeliverableErrorCode
  readonly status: number

  constructor(code: WorkDeliverableErrorCode, message: string, status = 400) {
    super(message)
    this.name = 'WorkDeliverableError'
    this.code = code
    this.status = status
  }
}

export function isWorkDeliverableError(value: unknown): value is WorkDeliverableError {
  return value instanceof WorkDeliverableError
}

export function workDeliverableErrorPayload(error: unknown): {
  error: string
  errorCode: WorkDeliverableErrorCode
} {
  if (isWorkDeliverableError(error)) return { error: error.message, errorCode: error.code }
  return {
    error: error instanceof Error ? error.message : 'The save request failed.',
    errorCode: 'INTERNAL_ERROR'
  }
}

export type WorkDeliverablePhase = 'uploading' | 'registering'
export type WorkDeliverableResultStatus = 'saved' | 'pending_approval' | 'failed' | 'cancelled'
export type WorkDeliverableParseStatus = 'pending' | 'parsing' | 'parsed' | 'unknown'

export interface WorkDeliverableCoordinate {
  seq: number
  index: number
}

export interface WorkDeliverableFileView {
  seq: number
  index: number
  name: string
  description?: string
  turn: number
  sizeBytes?: number
}

export interface WorkDeliverableSpace {
  id: number
  name: string
  description?: string
  icon?: string
}

export interface WorkDeliverableProposalView {
  proposalId: string
  sessionId: string
  files: WorkDeliverableFileView[]
  suggestedSpace?: WorkDeliverableSpace
  spaceHintStatus?: 'matched' | 'missing' | 'ambiguous'
  expiresAt: string
}

export interface WorkDeliverableFileResult {
  status: WorkDeliverableResultStatus
  parseStatus?: WorkDeliverableParseStatus
  errorCode?: WorkDeliverableErrorCode
  message?: string
}

export type WorkDeliverableSaveEvent =
  | { type: 'file-start', index: number, name: string }
  | { type: 'file-phase', index: number, name: string, phase: WorkDeliverablePhase }
  | { type: 'file-result', index: number, name: string } & WorkDeliverableFileResult
  | { type: 'done', completed: true }

export interface PrepareWorkDeliverableRequest {
  token: string
  sessionId: string
  actionUrl?: string
  files?: WorkDeliverableCoordinate[]
  spaceHint?: string
}

export interface ListWorkDeliverableSpacesRequest {
  token: string
  sessionId: string
  keyword?: string
}

export interface SaveWorkDeliverableRequest {
  token: string
  sessionId: string
  proposalId: string
  spaceId: number
}

export interface SurfaceAttachRequest {
  sessionId: string
}

export interface SurfaceDetachRequest {
  token: string
}

export interface SurfaceRenewRequest {
  token: string
  sessionId: string
}

export interface SurfaceVerifyRequest {
  token: string
  sessionId: string
}

export interface SurfaceStatusRequest {
  sessionId: string
}

export interface SurfaceLeaseView {
  leaseId: string
  sessionId: string
  connectionKey: string
  expiresAt: string
}

export interface WorkDeliverableUploadResult {
  filePath: string
  fileName: string
  repeat: boolean
  /** Present when the platform found an existing file that triggered `repeat`. */
  repeatFileName?: string
}

export interface WorkDeliverableRegistrationRecord {
  id: number
  fileName: string
  status?: number | string
  approvalStatus?: string
  approvalRequestId?: number
  approvalReason?: string
  isPendingApproval: boolean
}

export function isWorkDeliverableSessionId(value: unknown): value is string {
  return typeof value === 'string' && SESSION_ID.test(value)
}

export function isWorkDeliverableSurfaceToken(value: unknown): value is string {
  return typeof value === 'string' && SURFACE_TOKEN.test(value)
}

export function isWorkDeliverableProposalId(value: unknown): value is string {
  return typeof value === 'string' && PROPOSAL_ID.test(value)
}

export function parseWorkDeliverableSessionId(value: unknown): string {
  if (!isWorkDeliverableSessionId(value)) {
    throw new WorkDeliverableError('INVALID_REQUEST', 'The Work session identifier is invalid.')
  }
  return value
}

export function parseWorkDeliverableSurfaceToken(value: unknown): string {
  if (!isWorkDeliverableSurfaceToken(value)) {
    throw new WorkDeliverableError('SURFACE_REQUIRED', 'Reopen this Work task before saving files.', 403)
  }
  return value
}

export function parseWorkDeliverableProposalId(value: unknown): string {
  if (!isWorkDeliverableProposalId(value)) {
    throw new WorkDeliverableError('INVALID_REQUEST', 'The save proposal identifier is invalid.')
  }
  return value
}

export function parseWorkDeliverableSpaceId(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) <= 0) {
    throw new WorkDeliverableError('INVALID_REQUEST', 'Choose a valid knowledge space.')
  }
  return value as number
}

export function parseSurfaceAttachRequest(input: unknown): SurfaceAttachRequest {
  return { sessionId: parseWorkDeliverableSessionId(readRecord(input, ['sessionId']).sessionId) }
}

export function parseSurfaceDetachRequest(input: unknown): SurfaceDetachRequest {
  return { token: parseWorkDeliverableSurfaceToken(readRecord(input, ['token']).token) }
}

export function parseSurfaceRenewRequest(input: unknown): SurfaceRenewRequest {
  const value = readRecord(input, ['token', 'sessionId'])
  return {
    token: parseWorkDeliverableSurfaceToken(value.token),
    sessionId: parseWorkDeliverableSessionId(value.sessionId)
  }
}

export function parseSurfaceVerifyRequest(input: unknown): SurfaceVerifyRequest {
  return parseSurfaceRenewRequest(input)
}

export function parseSurfaceStatusRequest(input: unknown): SurfaceStatusRequest {
  return { sessionId: parseWorkDeliverableSessionId(readRecord(input, ['sessionId']).sessionId) }
}

export function parsePrepareWorkDeliverableRequest(input: unknown): PrepareWorkDeliverableRequest {
  const value = readRecord(input, ['token', 'sessionId', 'actionUrl', 'files', 'spaceHint'])
  const token = parseWorkDeliverableSurfaceToken(value.token)
  const sessionId = parseWorkDeliverableSessionId(value.sessionId)
  const hasAction = value.actionUrl !== undefined
  const hasFiles = value.files !== undefined
  if (hasAction === hasFiles) {
    throw new WorkDeliverableError('INVALID_REQUEST', 'Choose one deliverable source.')
  }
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

export function parseListWorkDeliverableSpacesRequest(input: unknown): ListWorkDeliverableSpacesRequest {
  const value = readRecord(input, ['token', 'sessionId', 'keyword'])
  return {
    token: parseWorkDeliverableSurfaceToken(value.token),
    sessionId: parseWorkDeliverableSessionId(value.sessionId),
    ...(value.keyword === undefined ? {} : { keyword: parseWorkDeliverableSpaceKeyword(value.keyword) })
  }
}

export function parseSaveWorkDeliverableRequest(input: unknown): SaveWorkDeliverableRequest {
  const value = readRecord(input, ['token', 'sessionId', 'proposalId', 'spaceId'])
  return {
    token: parseWorkDeliverableSurfaceToken(value.token),
    sessionId: parseWorkDeliverableSessionId(value.sessionId),
    proposalId: parseWorkDeliverableProposalId(value.proposalId),
    spaceId: parseWorkDeliverableSpaceId(value.spaceId)
  }
}

export function parseWorkDeliverableCoordinates(input: unknown): WorkDeliverableCoordinate[] {
  if (!Array.isArray(input) || input.length === 0 || input.length > WORK_DELIVERABLE_MAX_FILES) {
    throw new WorkDeliverableError(
      'INVALID_REQUEST',
      `Choose between 1 and ${WORK_DELIVERABLE_MAX_FILES} delivered files.`
    )
  }
  const seen = new Set<string>()
  return input.map((item) => {
    const value = readRecord(item, ['seq', 'index'])
    if (!Number.isSafeInteger(value.seq) || (value.seq as number) < 0 ||
        !Number.isSafeInteger(value.index) || (value.index as number) < 0 ||
        (value.index as number) > 10_000) {
      throw new WorkDeliverableError('INVALID_REQUEST', 'The delivered file coordinate is invalid.')
    }
    const coordinate = { seq: value.seq as number, index: value.index as number }
    const key = `${coordinate.seq}:${coordinate.index}`
    if (seen.has(key)) {
      throw new WorkDeliverableError('INVALID_REQUEST', 'The delivered file coordinate is repeated.')
    }
    seen.add(key)
    return coordinate
  })
}

export function parseWorkDeliverableActionUrl(input: unknown): string {
  if (typeof input !== 'string' || input.length === 0 ||
      input.length > WORK_DELIVERABLE_MAX_ACTION_URL_LENGTH || hasControlCharacters(input) ||
      input.startsWith('//') || /^[a-z][a-z0-9+.-]*:/iu.test(input)) {
    throw new WorkDeliverableError('INVALID_REQUEST', 'The delivered file action is invalid.')
  }
  let url: URL
  try {
    url = new URL(input, 'https://work.invalid')
  } catch {
    throw new WorkDeliverableError('INVALID_REQUEST', 'The delivered file action is invalid.')
  }
  if (url.origin !== 'https://work.invalid' || url.pathname !== '/api/present.open') {
    throw new WorkDeliverableError('INVALID_REQUEST', 'The delivered file action is invalid.')
  }
  const parameters = [...url.searchParams.keys()]
  if (parameters.length !== 3 || parameters.some(key => !['sessionId', 'seq', 'index'].includes(key))) {
    throw new WorkDeliverableError('INVALID_REQUEST', 'The delivered file action is invalid.')
  }
  parseWorkDeliverableSessionId(url.searchParams.get('sessionId'))
  const seq = url.searchParams.get('seq')
  const index = url.searchParams.get('index')
  if (seq === null || index === null || !/^\d{1,9}$/u.test(seq) || !/^\d{1,9}$/u.test(index)) {
    throw new WorkDeliverableError('INVALID_REQUEST', 'The delivered file action is invalid.')
  }
  return input
}

export function parseWorkDeliverablePath(input: unknown): string {
  if (typeof input !== 'string' || input.trim().length === 0 ||
      input.length > WORK_DELIVERABLE_MAX_PATH_LENGTH || hasControlCharacters(input)) {
    throw new WorkDeliverableError('INVALID_REQUEST', 'The delivered file path is invalid.')
  }
  return input
}

export function parseWorkDeliverablePaths(input: unknown): string[] {
  if (!Array.isArray(input) || input.length === 0 || input.length > WORK_DELIVERABLE_MAX_FILES) {
    throw new WorkDeliverableError(
      'INVALID_REQUEST',
      `Choose between 1 and ${WORK_DELIVERABLE_MAX_FILES} delivered files.`
    )
  }
  return [...new Set(input.map(parseWorkDeliverablePath))]
}

export function parseWorkDeliverableSpaceKeyword(input: unknown): string {
  if (typeof input !== 'string' || input.trim().length === 0 ||
      input.length > WORK_DELIVERABLE_MAX_SPACE_KEYWORD_LENGTH || hasControlCharacters(input)) {
    throw new WorkDeliverableError('INVALID_REQUEST', 'The knowledge space name is invalid.')
  }
  return input.trim()
}

export function parseWorkDeliverableSpace(input: unknown): WorkDeliverableSpace {
  const value = readObject(input)
  const id = parseWorkDeliverableSpaceId(value.id)
  if (typeof value.name !== 'string' || value.name.trim().length === 0 ||
      value.name.length > 500 || hasControlCharacters(value.name)) {
    throw new WorkDeliverableError('INVALID_RESPONSE', 'The knowledge space name is invalid.', 502)
  }
  const description = optionalText(value.description, 4000, 'INVALID_RESPONSE')
  const icon = optionalText(value.icon, 4000, 'INVALID_RESPONSE')
  return {
    id,
    name: value.name.trim(),
    ...(description === undefined ? {} : { description }),
    ...(icon === undefined ? {} : { icon })
  }
}

export function parseWorkDeliverableSpaces(input: unknown): WorkDeliverableSpace[] {
  const wrapped = readObject(input)
  const rows = wrapped.data
  if (!Array.isArray(rows) || rows.length > WORK_DELIVERABLE_MAX_SPACE_ROWS) {
    throw new WorkDeliverableError('INVALID_RESPONSE', 'The uploadable knowledge space list is invalid.', 502)
  }
  const seen = new Set<number>()
  return rows.map((row) => {
    const space = parseWorkDeliverableSpace(row)
    if (seen.has(space.id)) {
      throw new WorkDeliverableError('INVALID_RESPONSE', 'The uploadable knowledge space list repeats an id.', 502)
    }
    seen.add(space.id)
    return space
  })
}

export function parseWorkDeliverableUploadResult(input: unknown): WorkDeliverableUploadResult {
  const value = readObject(input)
  if (typeof value.file_path !== 'string' || value.file_path.length === 0 ||
      value.file_path.length > WORK_DELIVERABLE_MAX_PATH_LENGTH || hasControlCharacters(value.file_path)) {
    throw new WorkDeliverableError('INVALID_RESPONSE', 'The knowledge upload response is invalid.', 502)
  }
  const fileName = value.file_name === undefined
    ? fileNameFromPath(value.file_path)
    : parseSafeWorkDeliverableFileName(value.file_name)
  const repeatName = value.repeat_file_name ?? value.repeatFileName
  return {
    filePath: value.file_path,
    fileName,
    repeat: value.repeat === true,
    ...(isSafeWorkDeliverableFileName(repeatName) ? { repeatFileName: repeatName } : {})
  }
}

export function parseWorkDeliverableRegistrationRecords(input: unknown): WorkDeliverableRegistrationRecord[] {
  if (!Array.isArray(input) || input.length > 100) {
    throw new WorkDeliverableError('INVALID_RESPONSE', 'The knowledge registration response is invalid.', 502)
  }
  return input.map((row) => {
    const value = readObject(row)
    if (!Number.isSafeInteger(value.id) || (value.id as number) <= 0 ||
        typeof value.file_name !== 'string' || value.file_name.length === 0 ||
        value.file_name.length > 500 || hasControlCharacters(value.file_name)) {
      throw new WorkDeliverableError('INVALID_RESPONSE', 'The knowledge registration response is invalid.', 502)
    }
    const status = value.status
    if (status !== undefined && typeof status !== 'number' && typeof status !== 'string') {
      throw new WorkDeliverableError('INVALID_RESPONSE', 'The knowledge registration response is invalid.', 502)
    }
    const approvalRequestId = value.approval_request_id
    if (approvalRequestId !== undefined &&
        (!Number.isSafeInteger(approvalRequestId) || (approvalRequestId as number) <= 0)) {
      throw new WorkDeliverableError('INVALID_RESPONSE', 'The knowledge registration response is invalid.', 502)
    }
    return {
      id: value.id as number,
      fileName: value.file_name,
      ...(status === undefined ? {} : { status }),
      ...(optionalText(value.approval_status, 200, 'INVALID_RESPONSE') === undefined
        ? {}
        : { approvalStatus: optionalText(value.approval_status, 200, 'INVALID_RESPONSE') }),
      ...(approvalRequestId === undefined ? {} : { approvalRequestId: approvalRequestId as number }),
      ...(optionalText(value.approval_reason, 1000, 'INVALID_RESPONSE') === undefined
        ? {}
        : { approvalReason: optionalText(value.approval_reason, 1000, 'INVALID_RESPONSE') }),
      isPendingApproval: value.is_pending_approval === true
    }
  })
}

export function classifyWorkDeliverableRegistration(
  records: WorkDeliverableRegistrationRecord[],
  expectedName: string
): WorkDeliverableFileResult {
  if (records.length !== 1 || records[0]?.fileName !== expectedName) {
    return {
      status: 'failed',
      errorCode: 'INVALID_RESPONSE',
      message: 'The knowledge service did not return one matching file record.'
    }
  }
  const record = records[0]
  if (record.isPendingApproval || record.approvalStatus?.toLowerCase() === 'pending_review') {
    return { status: 'pending_approval' }
  }
  const normalizedStatus = typeof record.status === 'string'
    ? record.status.trim().toLowerCase()
    : record.status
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
  const parseStatus: WorkDeliverableParseStatus = normalizedStatus === 2 || normalizedStatus === 'success' ||
    normalizedStatus === 'parsed'
    ? 'parsed'
    : normalizedStatus === 1 || normalizedStatus === 4 || normalizedStatus === 5 ||
        normalizedStatus === 'processing' || normalizedStatus === 'rebuilding' ||
        normalizedStatus === 'waiting'
      ? 'parsing'
      : normalizedStatus === undefined ? 'pending' : 'unknown'
  return { status: 'saved', parseStatus }
}

export function isSafeWorkDeliverableFileName(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 ||
      new TextEncoder().encode(value).length > WORK_DELIVERABLE_MAX_FILE_NAME_BYTES ||
      hasControlCharacters(value) || value === '.' || value === '..' ||
      value.endsWith('.') || value.endsWith(' ') ||
      /[/\\]/u.test(value) || WINDOWS_RESERVED_NAME.test(value)) {
    return false
  }
  return true
}

export function parseSafeWorkDeliverableFileName(input: unknown): string {
  if (!isSafeWorkDeliverableFileName(input)) {
    throw new WorkDeliverableError('INVALID_REQUEST', 'The file name cannot be uploaded safely.')
  }
  return input
}

export function rotateWorkDeliverableFileName(name: string, attempt: number): string {
  const safe = parseSafeWorkDeliverableFileName(name)
  if (!Number.isSafeInteger(attempt) || attempt < 0) {
    throw new WorkDeliverableError('INVALID_REQUEST', 'The duplicate file attempt is invalid.')
  }
  if (attempt === 0) return safe
  const dot = safe.lastIndexOf('.')
  const base = dot > 0 ? safe.slice(0, dot) : safe
  const extension = dot > 0 ? safe.slice(dot) : ''
  return `${base}(${attempt})${extension}`
}

function readRecord(input: unknown, keys: string[]): Record<string, unknown> {
  if (!isRecord(input) || Object.keys(input).some((key) => !keys.includes(key))) {
    throw new WorkDeliverableError('INVALID_REQUEST', 'The request body is invalid.')
  }
  return input
}

function readObject(input: unknown): Record<string, unknown> {
  if (!isRecord(input)) {
    throw new WorkDeliverableError('INVALID_RESPONSE', 'The response body is invalid.', 502)
  }
  return input
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function optionalText(
  value: unknown,
  maxLength: number,
  code: WorkDeliverableErrorCode
): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string' || value.length > maxLength || hasControlCharacters(value)) {
    throw new WorkDeliverableError(code, 'The response contains an invalid text field.', code === 'INVALID_RESPONSE' ? 502 : 400)
  }
  return value
}

function hasControlCharacters(value: string): boolean {
  return /[\u0000-\u001f\u007f]/u.test(value)
}

function fileNameFromPath(value: string): string {
  const name = value.split(/[\\/]/u).pop()
  return name === undefined ? value : parseSafeWorkDeliverableFileName(name)
}
