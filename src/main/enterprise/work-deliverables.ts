import { randomBytes } from 'node:crypto'
import {
  WorkDeliverableError,
  parseSafeWorkDeliverableFileName,
  parseWorkDeliverablePath,
  parseWorkDeliverableRegistrationRecords,
  parseWorkDeliverableSessionId,
  parseWorkDeliverableSpaceId,
  parseWorkDeliverableSpaceKeyword,
  parseWorkDeliverableSpaces,
  parseWorkDeliverableUploadResult,
  type WorkDeliverableRegistrationRecord,
  type WorkDeliverableSpace,
  type WorkDeliverableUploadResult
} from '../../shared/work-deliverables'

/** The platform upload and the local relay share one hard body limit. */
export const WORK_DELIVERABLE_MAX_UPLOAD_BYTES = 1024 * 1024 * 1024
export const WORK_DELIVERABLE_INFO_MAX_BYTES = 2 * 1024 * 1024
export const WORK_DELIVERABLE_PROBE_PAGE_SIZE = 200
export const WORK_DELIVERABLE_MULTIPART_FIELD = 'file'

const MAX_CONNECTION_KEY_LENGTH = 256
const MAX_PROBE_ROWS = 5000
const MAX_TENANT_HEADER_LENGTH = 256
const MULTIPART_BOUNDARY = /^[A-Za-z0-9]{1,70}$/u

export interface WorkDeliverableSpacesRequest {
  connectionKey: string
  keyword?: string
}

export interface WorkDeliverableProbeRequest {
  connectionKey: string
  spaceId: number
  name: string
}

export interface WorkDeliverableRegisterRequest {
  connectionKey: string
  spaceId: number
  filePath: string
}

export interface WorkDeliverableUploadQuery {
  connectionKey: string
  spaceId: number
  fileName: string
  sessionId: string
}

export interface WorkDeliverableUploadRequest {
  connectionKey: string
  spaceId: number
  fileName: string
  sizeBytes: number
}

export interface WorkDeliverableMultipart {
  boundary: string
  contentType: string
  contentLength: number
  body: AsyncIterable<Uint8Array>
}

export function parseWorkDeliverableSpacesRequest(input: unknown): WorkDeliverableSpacesRequest {
  const value = readExactRecord(input, ['connectionKey', 'keyword'], 'The knowledge space request is invalid.')
  return {
    connectionKey: parseConnectionKey(value.connectionKey),
    ...(value.keyword === undefined ? {} : { keyword: parseWorkDeliverableSpaceKeyword(value.keyword) })
  }
}

export function parseWorkDeliverableProbeRequest(input: unknown): WorkDeliverableProbeRequest {
  const value = readExactRecord(input, ['connectionKey', 'spaceId', 'name'], 'The knowledge space probe is invalid.')
  return {
    connectionKey: parseConnectionKey(value.connectionKey),
    spaceId: parseWorkDeliverableSpaceId(value.spaceId),
    name: parseSafeWorkDeliverableFileName(value.name)
  }
}

export function parseWorkDeliverableRegisterRequest(input: unknown): WorkDeliverableRegisterRequest {
  const value = readExactRecord(input, ['connectionKey', 'spaceId', 'filePath'], 'The knowledge registration request is invalid.')
  return {
    connectionKey: parseConnectionKey(value.connectionKey),
    spaceId: parseWorkDeliverableSpaceId(value.spaceId),
    filePath: parseWorkDeliverablePath(value.filePath)
  }
}

export function parseWorkDeliverableUploadRequest(input: unknown): WorkDeliverableUploadRequest {
  const value = readExactRecord(
    input,
    ['connectionKey', 'spaceId', 'fileName', 'sizeBytes'],
    'The knowledge upload request is invalid.'
  )
  const sizeBytes = value.sizeBytes
  if (!Number.isSafeInteger(sizeBytes) || (sizeBytes as number) < 0 ||
      (sizeBytes as number) > WORK_DELIVERABLE_MAX_UPLOAD_BYTES) {
    throw new WorkDeliverableError('BODY_TOO_LARGE', 'The file is too large to upload.', 413)
  }
  return {
    connectionKey: parseConnectionKey(value.connectionKey),
    spaceId: parseWorkDeliverableSpaceId(value.spaceId),
    fileName: parseSafeWorkDeliverableFileName(value.fileName),
    sizeBytes: sizeBytes as number
  }
}

/** The upload query is fixed; callers cannot add or replay fields. */
export function parseWorkDeliverableUploadQuery(searchParams: URLSearchParams): WorkDeliverableUploadQuery {
  const keys = [...searchParams.keys()]
  if (keys.length !== 4 || new Set(keys).size !== 4 ||
      keys.some((key) => !['connectionKey', 'spaceId', 'fileName', 'sessionId'].includes(key)) ||
      ['connectionKey', 'spaceId', 'fileName', 'sessionId']
        .some((key) => searchParams.getAll(key).length !== 1)) {
    throw new WorkDeliverableError('INVALID_REQUEST', 'The knowledge upload request is invalid.')
  }
  return {
    connectionKey: parseConnectionKey(searchParams.get('connectionKey')),
    spaceId: parseQuerySpaceId(searchParams.get('spaceId')),
    fileName: parseSafeWorkDeliverableFileName(searchParams.get('fileName')),
    sessionId: parseWorkDeliverableSessionId(searchParams.get('sessionId'))
  }
}

export function parseWorkDeliverableSpacesResponse(input: unknown): { spaces: WorkDeliverableSpace[] } {
  try {
    return { spaces: parseWorkDeliverableSpaces(input) }
  } catch (error) {
    throw invalidResponse(error)
  }
}

export function parseWorkDeliverableUploadResponse(input: unknown): { upload: WorkDeliverableUploadResult } {
  try {
    return { upload: parseWorkDeliverableUploadResult(input) }
  } catch (error) {
    throw invalidResponse(error)
  }
}

export function parseWorkDeliverableRegistrationResponse(
  input: unknown
): { records: WorkDeliverableRegistrationRecord[] } {
  try {
    return { records: parseWorkDeliverableRegistrationRecords(input) }
  } catch (error) {
    throw invalidResponse(error)
  }
}

/**
 * The children endpoint has returned both bare arrays and `{data|list}` wrappers.
 * Probe is best-effort, but a structurally unusable response still fails closed
 * here so the caller can deliberately fall back to the upload `repeat` flag.
 */
export function parseWorkDeliverableChildNames(input: unknown): string[] {
  const rows = Array.isArray(input)
    ? input
    : isRecord(input) && Array.isArray(input.data)
      ? input.data
      : isRecord(input) && Array.isArray(input.list)
        ? input.list
        : undefined
  if (!rows || rows.length > MAX_PROBE_ROWS) {
    throw new WorkDeliverableError('INVALID_RESPONSE', 'The knowledge space file list is invalid.', 502)
  }
  const names: string[] = []
  for (const row of rows) {
    if (!isRecord(row)) continue
    const name = typeof row.name === 'string'
      ? row.name
      : typeof row.file_name === 'string'
        ? row.file_name
        : undefined
    if (name !== undefined && name.length <= 500 && !/[\u0000-\u001f\u007f]/u.test(name)) names.push(name)
  }
  return names
}

/** Info bodies are not used for uploads, but malformed envelopes indicate an incompatible platform. */
export function parseWorkDeliverableInfoBody(text: string): void {
  if (text.trim() === '') return
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new WorkDeliverableError('INVALID_RESPONSE', 'The knowledge space information response is invalid.', 502)
  }
  if (!isRecord(parsed)) {
    throw new WorkDeliverableError('INVALID_RESPONSE', 'The knowledge space information response is invalid.', 502)
  }
  if (parsed.status_code !== undefined && parsed.status_code !== 200) {
    throw new WorkDeliverableError('INVALID_RESPONSE', 'The knowledge space information response is invalid.', 502)
  }
}

/** Older platforms omit the management tenant; an unsafe header value is ignored rather than replayed. */
export function parseWorkDeliverableTenantHeader(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > MAX_TENANT_HEADER_LENGTH ||
      /[\u0000-\u001f\u007f]/u.test(value)) {
    return undefined
  }
  return value
}

export async function readWorkDeliverableResponseText(
  response: Response,
  limit = WORK_DELIVERABLE_INFO_MAX_BYTES
): Promise<string> {
  const reader = response.body?.getReader()
  if (!reader) return ''
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const next = await reader.read()
      if (next.done) break
      size += next.value.byteLength
      if (size > limit) {
        throw new WorkDeliverableError('INVALID_RESPONSE', 'The knowledge service response is too large.', 502)
      }
      chunks.push(next.value)
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined)
    throw error
  } finally {
    reader.releaseLock()
  }
  return Buffer.concat(chunks).toString('utf8')
}

/**
 * Streams one multipart file without materialising it. The declared length is
 * both advertised to the platform and enforced while bytes are pulled; a short
 * or long source aborts the upstream request instead of sending a truncated file.
 */
export function createWorkDeliverableMultipart(options: {
  fileName: string
  sizeBytes: number
  body: AsyncIterable<Uint8Array>
  boundary?: string
  signal?: AbortSignal
}): WorkDeliverableMultipart {
  const fileName = parseSafeWorkDeliverableFileName(options.fileName)
  const sizeBytes = options.sizeBytes
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 0 || sizeBytes > WORK_DELIVERABLE_MAX_UPLOAD_BYTES) {
    throw new WorkDeliverableError('BODY_TOO_LARGE', 'The file is too large to upload.', 413)
  }
  const boundary = options.boundary ?? randomBytes(24).toString('hex')
  if (!MULTIPART_BOUNDARY.test(boundary)) {
    throw new WorkDeliverableError('INVALID_REQUEST', 'The multipart boundary is invalid.')
  }
  const header = Buffer.from(
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="${WORK_DELIVERABLE_MULTIPART_FIELD}"; ` +
    `filename="${escapeMultipartFileName(fileName)}"\r\n` +
    'Content-Type: application/octet-stream\r\n\r\n',
    'utf8'
  )
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8')
  const contentLength = header.byteLength + sizeBytes + footer.byteLength
  if (!Number.isSafeInteger(contentLength)) {
    throw new WorkDeliverableError('BODY_TOO_LARGE', 'The file is too large to upload.', 413)
  }

  async function* chunks(): AsyncGenerator<Uint8Array> {
    let sent = 0
    options.signal?.throwIfAborted()
    yield header
    for await (const chunk of options.body) {
      options.signal?.throwIfAborted()
      if (!(chunk instanceof Uint8Array)) {
        throw new WorkDeliverableError('INVALID_REQUEST', 'The upload stream is invalid.')
      }
      if (chunk.byteLength === 0) continue
      sent += chunk.byteLength
      if (sent > sizeBytes) {
        throw new WorkDeliverableError('BODY_TOO_LARGE', 'The uploaded file is larger than its declared size.', 413)
      }
      yield chunk
    }
    options.signal?.throwIfAborted()
    if (sent !== sizeBytes) {
      throw new WorkDeliverableError('INVALID_REQUEST', 'The uploaded file ended before its declared size.', 400)
    }
    yield footer
  }

  return {
    boundary,
    contentType: `multipart/form-data; boundary=${boundary}`,
    contentLength,
    body: chunks()
  }
}

function parseConnectionKey(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_CONNECTION_KEY_LENGTH ||
      /[\u0000-\u001f\u007f]/u.test(value)) {
    throw new WorkDeliverableError('INVALID_REQUEST', 'The enterprise connection is invalid.')
  }
  return value
}

function parseQuerySpaceId(value: string | null): number {
  if (value === null || !/^[1-9]\d{0,15}$/u.test(value)) {
    throw new WorkDeliverableError('INVALID_REQUEST', 'Choose a valid knowledge space.')
  }
  const spaceId = Number(value)
  if (!Number.isSafeInteger(spaceId)) {
    throw new WorkDeliverableError('INVALID_REQUEST', 'Choose a valid knowledge space.')
  }
  return parseWorkDeliverableSpaceId(spaceId)
}

function readExactRecord(input: unknown, keys: string[], message: string): Record<string, unknown> {
  if (!isRecord(input) || Object.keys(input).some((key) => !keys.includes(key))) {
    throw new WorkDeliverableError('INVALID_REQUEST', message)
  }
  return input
}

function invalidResponse(error: unknown): WorkDeliverableError {
  if (error instanceof WorkDeliverableError && error.code === 'INVALID_RESPONSE') return error
  return new WorkDeliverableError('INVALID_RESPONSE', 'The knowledge service returned an invalid response.', 502)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function escapeMultipartFileName(value: string): string {
  // RFC 7578 permits percent-encoding a quote inside a quoted filename.
  return value.replace(/"/gu, '%22')
}
