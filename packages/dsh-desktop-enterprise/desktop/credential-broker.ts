import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { SlidingWindowLimiter } from './enterprise-rate-limit'
import type { EnterpriseService } from './enterprise-service'
import { createEnterpriseAuthBroker } from './enterprise-auth-broker'
import {
  WorkDeliverableError,
  parseSurfaceStatusRequest,
  parseSurfaceVerifyRequest,
  parseWorkDeliverableSurfaceToken,
  type SurfaceLeaseView,
  type SurfaceStatusRequest,
  type SurfaceVerifyRequest
} from '../../dtt-desktop-enterprise/desktop/shared/work-deliverables'
import {
  WORK_DELIVERABLE_MAX_UPLOAD_BYTES,
  parseWorkDeliverableProbeRequest,
  parseWorkDeliverableRegisterRequest,
  parseWorkDeliverableSpacesRequest,
  parseWorkDeliverableUploadQuery,
  type WorkDeliverableUploadQuery
} from '../../dtt-desktop-enterprise/desktop/work-deliverables'

export const ENTERPRISE_BROKER_HOST = '127.0.0.1'
export const ENTERPRISE_BROKER_JSON_LIMIT = 256 * 1024
export const ENTERPRISE_BROKER_CHAT_LIMIT = 32 * 1024 * 1024
export const ENTERPRISE_BROKER_WORK_DELIVERABLE_LIMIT = WORK_DELIVERABLE_MAX_UPLOAD_BYTES
export const ENTERPRISE_BROKER_URL_ENV = 'DSH_DESKTOP_ENTERPRISE_BROKER_URL'
export const ENTERPRISE_BROKER_CAPABILITY_ENV = 'DSH_DESKTOP_ENTERPRISE_BROKER_CAPABILITY'
export const ENTERPRISE_ALLOW_INSECURE_LOOPBACK_ENV = 'DSH_DESKTOP_ENTERPRISE_ALLOW_INSECURE_LOOPBACK'

const JSON_ROUTES = new Map<string, 'GET' | 'POST'>([
  ['/v1/state', 'GET'],
  ['/v1/profile/refresh', 'POST'],
  ['/v1/cloud', 'POST'],
  ['/v1/login/start', 'POST'],
  ['/v1/login/manual', 'POST'],
  ['/v1/refresh', 'POST'],
  ['/v1/models/refresh', 'POST'],
  ['/v1/logout', 'POST'],
  ['/v1/chat', 'POST'],
  ['/v1/responses', 'POST'],
  ['/v1/audit/conversations/title', 'POST'],
  ['/v1/audit/message-feedback', 'POST'],
  ['/v1/usage/events', 'POST'],
  ['/v1/market', 'POST'],
  ['/v1/workbench/verify', 'POST'],
  ['/v1/workbench/materialize', 'POST'],
  ['/v1/workbench/release', 'POST'],
  ['/v1/work-resources', 'POST'],
  ['/v1/work-skills', 'POST'],
  ['/v1/work-mcp', 'POST'],
  ['/v1/work-deliverables/surface/verify', 'POST'],
  ['/v1/work-deliverables/surface/status', 'POST'],
  ['/v1/work-deliverables/spaces', 'POST'],
  ['/v1/work-deliverables/probe', 'POST'],
  ['/v1/work-deliverables/register', 'POST']
])

export interface WorkDeliverableSurfaceStatusResponse {
  active: boolean
  expiresAt?: string
}

/**
 * Host-owned Work surface leases. The broker never mints or inspects tokens
 * itself; it only asks this gate and then binds the result to the upload query.
 */
export interface WorkDeliverableSurfaceGate {
  verify(request: SurfaceVerifyRequest): SurfaceLeaseView | Promise<SurfaceLeaseView>
  status(
    request: SurfaceStatusRequest
  ): WorkDeliverableSurfaceStatusResponse | Promise<WorkDeliverableSurfaceStatusResponse>
}

export interface EnterpriseCredentialBrokerOptions {
  allowInsecureLoopback?: boolean
  workDeliverableSurface?: WorkDeliverableSurfaceGate
  note?: (line: string) => void
}

export interface EnterpriseCredentialBroker {
  readonly url: string
  readonly capability: string
  environment(): NodeJS.ProcessEnv
  rotateCapability(): void
  stop(): Promise<void>
}

export async function startEnterpriseCredentialBroker(
  service: EnterpriseService,
  options: EnterpriseCredentialBrokerOptions = {}
): Promise<EnterpriseCredentialBroker> {
  let capability = createCapability()
  const authBroker = createEnterpriseAuthBroker(service, readJsonBody, sendJson)
  const workDeliverableSurface = options.workDeliverableSurface
  const loginLimit = new SlidingWindowLimiter(10, 60_000)
  const refreshLimit = new SlidingWindowLimiter(30, 60_000)
  const logoutLimit = new SlidingWindowLimiter(20, 60_000)
  // The broker is the last layer before the renderer sees a Work deliverable
  // failure. Keep a sanitized trace here: upstream errors below the service
  // never reach its notes, and a bare 500 would otherwise be unattributable.
  const failWorkDeliverable = (response: ServerResponse, error: unknown): void => {
    const status = error instanceof WorkDeliverableError ? error.status : readBrokerErrorStatus(error)
    if (status === 499) return
    const code = error instanceof WorkDeliverableError
      ? error.code
      : error instanceof SyntaxError
        ? 'INVALID_REQUEST'
        : 'INTERNAL_ERROR'
    options.note?.(`[enterprise] work_deliverable_broker_failed code=${code} status=${status ?? 'none'}`)
    sendWorkDeliverableFailure(response, error)
  }
  const server = createServer((request, response) => {
    void handleBrokerRequest(request, response)
  })
  server.maxConnections = 16
  server.headersTimeout = 5_000
  server.requestTimeout = 31 * 60 * 1000
  server.keepAliveTimeout = 5_000

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, ENTERPRISE_BROKER_HOST, () => resolve())
  })
  const address = server.address()
  if (!address || typeof address === 'string') {
    server.close()
    throw new Error('Enterprise credential broker did not receive a TCP port.')
  }
  const port = address.port
  const url = `http://${ENTERPRISE_BROKER_HOST}:${port}`
  const expectedHost = `${ENTERPRISE_BROKER_HOST}:${port}`

  function requireWorkDeliverableSurface(): WorkDeliverableSurfaceGate {
    if (!workDeliverableSurface) {
      throw new WorkDeliverableError('UNSUPPORTED', 'Work file saving is unavailable.', 503)
    }
    return workDeliverableSurface
  }

  async function handleWorkDeliverableJson(
    request: IncomingMessage,
    response: ServerResponse,
    path: string,
    body: unknown
  ): Promise<void> {
    const surface = requireWorkDeliverableSurface()
    if (path === '/v1/work-deliverables/surface/verify') {
      const parsed = parseSurfaceVerifyRequest(body)
      const lease = await surface.verify(parsed)
      if (!isWorkDeliverableLease(lease)) {
        throw new WorkDeliverableError('INTERNAL_ERROR', 'The Work surface lease is unavailable.', 500)
      }
      sendJson(response, 200, {
        leaseId: lease.leaseId,
        sessionId: lease.sessionId,
        connectionKey: lease.connectionKey,
        expiresAt: lease.expiresAt
      })
      return
    }
    if (path === '/v1/work-deliverables/surface/status') {
      const parsed = parseSurfaceStatusRequest(body)
      const status = await surface.status(parsed)
      if (!isWorkDeliverableSurfaceStatus(status)) {
        throw new WorkDeliverableError('INTERNAL_ERROR', 'The Work surface status is unavailable.', 500)
      }
      sendJson(response, 200, {
        active: status.active,
        ...(status.expiresAt === undefined ? {} : { expiresAt: status.expiresAt })
      })
      return
    }
    await withWorkDeliverableAbort(request, response, async (signal) => {
      if (path === '/v1/work-deliverables/spaces') {
        sendJson(response, 200, await service.workDeliverableSpaces(parseWorkDeliverableSpacesRequest(body), signal))
        return
      }
      if (path === '/v1/work-deliverables/probe') {
        sendJson(response, 200, await service.workDeliverableProbe(parseWorkDeliverableProbeRequest(body), signal))
        return
      }
      if (path === '/v1/work-deliverables/register') {
        sendJson(response, 200, await service.workDeliverableRegister(parseWorkDeliverableRegisterRequest(body), signal))
        return
      }
      throw new WorkDeliverableError('INVALID_REQUEST', 'The Work deliverable request is invalid.')
    })
  }

  async function handleWorkDeliverableUpload(
    request: IncomingMessage,
    response: ServerResponse,
    brokerUrl: string
  ): Promise<void> {
    const surface = requireWorkDeliverableSurface()
    if (!isOctetStreamContentType(request.headers['content-type'])) {
      sendJson(response, 415, { error: 'A binary upload body is required.' })
      drainRequest(request)
      return
    }
    let declared: number
    try {
      declared = parseWorkDeliverableContentLength(request)
    } catch (error) {
      failWorkDeliverable(response, error)
      drainRequest(request)
      return
    }
    let query: WorkDeliverableUploadQuery
    try {
      query = parseWorkDeliverableUploadQuery(new URL(request.url ?? '/', brokerUrl).searchParams)
    } catch (error) {
      failWorkDeliverable(response, error)
      drainRequest(request)
      return
    }
    const controller = new AbortController()
    const abort = () => {
      if (!response.writableFinished) {
        controller.abort(new WorkDeliverableError('CANCELLED', 'The save request was cancelled.', 499))
      }
    }
    request.once('aborted', abort)
    response.once('close', abort)
    try {
      const tokenHeader = request.headers['x-dsh-work-deliverable-surface']
      if (typeof tokenHeader !== 'string') {
        throw new WorkDeliverableError('SURFACE_REQUIRED', 'Reopen this Work task before saving files.', 403)
      }
      const lease = await surface.verify({
        token: parseWorkDeliverableSurfaceToken(tokenHeader),
        sessionId: query.sessionId
      })
      assertWorkDeliverableLease(lease, query)
      const result = await service.workDeliverableUpload(
        {
          connectionKey: query.connectionKey,
          spaceId: query.spaceId,
          fileName: query.fileName,
          sizeBytes: declared
        },
        incomingWorkDeliverableBody(request, declared, controller.signal),
        controller.signal
      )
      sendJson(response, 200, result)
    } catch (error) {
      failWorkDeliverable(response, error)
    } finally {
      request.off('aborted', abort)
      response.off('close', abort)
      drainRequest(request)
    }
  }

  async function withWorkDeliverableAbort<T>(
    request: IncomingMessage,
    response: ServerResponse,
    work: (signal: AbortSignal) => Promise<T>
  ): Promise<T> {
    const controller = new AbortController()
    const abort = () => {
      if (!response.writableFinished) {
        controller.abort(new WorkDeliverableError('CANCELLED', 'The save request was cancelled.', 499))
      }
    }
    request.once('aborted', abort)
    response.once('close', abort)
    try {
      return await work(controller.signal)
    } finally {
      request.off('aborted', abort)
      response.off('close', abort)
    }
  }

  async function handleBrokerRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (hasBrowserHeaders(request) || request.headers.host !== expectedHost || !isLoopbackAddress(request.socket.remoteAddress)) {
      sendJson(response, 403, { error: 'Forbidden.' })
      return
    }
    let path: string
    try {
      path = new URL(request.url ?? '/', url).pathname
    } catch {
      sendJson(response, 400, { error: 'Invalid request.' })
      return
    }
    if (path.startsWith('/v1/auth/')) {
      await authBroker.handle(request, response, path, authorize(request, capability))
      return
    }
    if (path === '/v1/work-deliverables/upload') {
      if (request.method !== 'POST') {
        sendJson(response, 405, { error: 'Method not allowed.' })
        return
      }
      if (!authorize(request, capability)) {
        sendJson(response, 401, { error: 'Unauthorized.' })
        return
      }
      try {
        await handleWorkDeliverableUpload(request, response, url)
      } catch (error) {
        failWorkDeliverable(response, error)
      }
      return
    }
    const allowedMethod = JSON_ROUTES.get(path)
    if (!allowedMethod) {
      sendJson(response, 404, { error: 'Not found.' })
      return
    }
    if (request.method !== allowedMethod) {
      sendJson(response, 405, { error: 'Method not allowed.' })
      return
    }
    if (!authorize(request, capability)) {
      sendJson(response, 401, { error: 'Unauthorized.' })
      return
    }
    if (request.method === 'POST' && !isJsonContentType(request.headers['content-type'])) {
      sendJson(response, 415, { error: 'JSON body required.' })
      return
    }
    try {
      if (path === '/v1/cloud') {
        const body = await readJsonBody(request, ENTERPRISE_BROKER_JSON_LIMIT)
        // Launch tickets are consumed only by the main-process view controller.
        if ((body as { operation?: unknown }).operation === 'launch') {
          sendJson(response, 403, { error: 'Use the native cloud workbench view.' })
          return
        }
        sendJson(response, 200, await service.cloudRequest(body))
        return
      }
      if (path === '/v1/state') {
        sendJson(response, 200, await service.readState())
        return
      }
      if (path === '/v1/chat' || path === '/v1/responses') {
        const body = await readJsonBody(request, ENTERPRISE_BROKER_CHAT_LIMIT)
        const controller = new AbortController()
        const abortIfClientGone = () => {
          if (!response.writableFinished) controller.abort()
        }
        request.on('aborted', abortIfClientGone)
        response.on('close', abortIfClientGone)
        try {
          if (path === '/v1/chat') await service.proxyChat(body, response, controller.signal)
          else await service.proxyResponses(body, response, controller.signal)
        } finally {
          request.off('aborted', abortIfClientGone)
          response.off('close', abortIfClientGone)
        }
        return
      }
      const bodyLimit = path === '/v1/audit/conversations/title'
        ? 8192
        : path === '/v1/audit/message-feedback' ? 16384 : ENTERPRISE_BROKER_JSON_LIMIT
      const body = await readJsonBody(request, bodyLimit)
      if (path === '/v1/audit/conversations/title' || path === '/v1/audit/message-feedback' || path === '/v1/usage/events') {
        const controller = new AbortController()
        const abort = () => { if (!response.writableFinished) controller.abort() }
        request.on('aborted', abort)
        response.on('close', abort)
        try {
          sendJson(response, 200, await (path === '/v1/usage/events'
            ? service.reportUsageEvents(body, controller.signal)
            : path === '/v1/audit/message-feedback'
            ? service.reportAuditFeedback(body, controller.signal)
            : service.reportAuditTitle(body, controller.signal)))
        }
        finally { request.off('aborted', abort); response.off('close', abort) }
        return
      }
      if (path === '/v1/work-skills') {
        const controller = new AbortController()
        const abort = () => { if (!response.writableFinished) controller.abort() }
        request.on('aborted', abort)
        response.on('close', abort)
        try {
          const result = await service.workSkills(body, controller.signal)
          response.writeHead(200, { 'content-type': result.binary ? 'application/zip' : 'application/json', 'cache-control': 'no-store' })
          response.end(result.bytes)
        } finally { request.off('aborted', abort); response.off('close', abort) }
        return
      }
      if (path.startsWith('/v1/work-deliverables/')) {
        await handleWorkDeliverableJson(request, response, path, body)
        return
      }
      if (path === '/v1/work-resources' || path === '/v1/work-mcp') {
        const controller = new AbortController()
        const abort = () => { if (!response.writableFinished) controller.abort() }
        request.on('aborted', abort)
        response.on('close', abort)
        try { sendJson(response, 200, await (path === '/v1/work-mcp'
          ? service.workMcp(body, controller.signal) : service.workResources(body, controller.signal))) }
        finally { request.off('aborted', abort); response.off('close', abort) }
        return
      }
      if (path === '/v1/market') {
        const result = await service.marketRequest(body)
        response.writeHead(200, { 'content-type': result.binary ? 'application/octet-stream' : 'application/json', 'cache-control': 'no-store' })
        response.end(result.bytes)
        return
      }
      if (path === '/v1/workbench/verify') {
        if (!isWorkbenchVerifyBody(body)) {
          sendJson(response, 400, { error: 'A workbench artifact verification request is required.' })
          return
        }
        sendJson(response, 200, await service.verifyWorkbenchArtifact(body))
        return
      }
      if (path === '/v1/workbench/materialize') {
        if (!isWorkbenchVerifyBody(body)) {
          sendJson(response, 400, { error: 'A workbench artifact verification request is required.' })
          return
        }
        sendJson(response, 200, await service.materializeWorkbenchArtifact(body))
        return
      }
      if (path === '/v1/workbench/release') {
        if (!isWorkbenchReleaseBody(body)) {
          sendJson(response, 400, { error: 'A workbench artifact release request is required.' })
          return
        }
        sendJson(response, 200, await service.releaseWorkbenchArtifact(body))
        return
      }
      if (path === '/v1/login/start') {
        if (!loginLimit.allow()) {
          sendJson(response, 429, { error: 'Too many login attempts.' })
          return
        }
        if (!isLoginStartBody(body)) {
          sendJson(response, 400, { error: 'A platform address is required.' })
          return
        }
        const started = await service.startLogin(body.base, {
          confirmInsecurePrivateHttp: body.confirmInsecurePrivateHttp === true
        })
        sendJson(response, 200, started)
        return
      }
      if (path === '/v1/login/manual') {
        if (!loginLimit.allow()) {
          sendJson(response, 429, { error: 'Too many login attempts.' })
          return
        }
        if (
          !isExactObject(body, ['identityTicket'])
          || typeof body.identityTicket !== 'string'
        ) {
          sendJson(response, 400, { error: 'A one-time login code is required.' })
          return
        }
        sendJson(response, 200, await service.submitManualTicket(body.identityTicket))
        return
      }
      if (path === '/v1/profile/refresh') {
        const reason = (body as { reason?: unknown } | null)?.reason
        if (!isExactObject(body, ['reason']) || (reason !== 'account' && reason !== 'foreground' && reason !== 'image')) {
          sendJson(response, 400, { error: 'Invalid profile refresh reason.' })
          return
        }
        sendJson(response, 200, await service.refreshProfile(reason))
        return
      }
      if (path === '/v1/refresh' || path === '/v1/models/refresh') {
        if (!refreshLimit.allow()) {
          sendJson(response, 429, { error: 'Too many refresh attempts.' })
          return
        }
        // F016: a catalog refresh may also reread the credit balance, e.g. right after a Chat turn.
        const includeUsage = path === '/v1/models/refresh'
          && isExactObject(body, ['includeUsage']) && body.includeUsage === true
        if (!includeUsage && !isExactObject(body, [])) {
          sendJson(response, 400, { error: 'Refresh does not accept a body.' })
          return
        }
        sendJson(response, 200, path === '/v1/models/refresh' ? await service.refreshModels(includeUsage) : await service.refresh())
        return
      }
      if (path === '/v1/logout') {
        if (!logoutLimit.allow()) {
          sendJson(response, 429, { error: 'Too many logout attempts.' })
          return
        }
        if (!isExactObject(body, [])) {
          sendJson(response, 400, { error: 'Logout does not accept a body.' })
          return
        }
        sendJson(response, 200, await service.logout())
        return
      }
    } catch (error) {
      if (path.startsWith('/v1/work-deliverables/')) {
        failWorkDeliverable(response, error)
        return
      }
      const status = Number((error as { status?: number }).status)
      const code = (error as { code?: unknown }).code
      sendJson(response, Number.isInteger(status) && status >= 400 && status < 600 ? status : 400, {
        error: error instanceof Error ? error.message : 'Enterprise request failed.',
        ...(typeof code === 'string' && code.length > 0 ? { errorCode: code } : {})
      })
    }
  }

  return {
    url,
    get capability() {
      return capability
    },
    environment() {
      return {
        [ENTERPRISE_BROKER_URL_ENV]: url,
        [ENTERPRISE_BROKER_CAPABILITY_ENV]: capability,
        ...(options.allowInsecureLoopback ? { [ENTERPRISE_ALLOW_INSECURE_LOOPBACK_ENV]: '1' } : {})
      }
    },
    rotateCapability() {
      authBroker.revokeAll()
      capability = createCapability()
    },
    async stop() {
      authBroker.revokeAll()
      capability = createCapability()
      if (!server.listening) return
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  }
}

function createCapability(): string {
  return randomBytes(32).toString('base64url')
}

function authorize(request: IncomingMessage, capability: string): boolean {
  const header = request.headers.authorization
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return false
  const provided = Buffer.from(header.slice(7))
  const expected = Buffer.from(capability)
  return provided.length === expected.length && timingSafeEqual(provided, expected)
}

function hasBrowserHeaders(request: IncomingMessage): boolean {
  if (request.headers.origin !== undefined) return true
  // Node fetch sends Sec-Fetch-Mode; browsers also send Site/Dest.
  return request.headers['sec-fetch-site'] !== undefined || request.headers['sec-fetch-dest'] !== undefined
}

function isJsonContentType(value?: string | string[]): boolean {
  const header = Array.isArray(value) ? value[0] : value
  return typeof header === 'string' && header.split(';')[0]?.trim().toLowerCase() === 'application/json'
}

function isOctetStreamContentType(value?: string | string[]): boolean {
  const header = Array.isArray(value) ? value[0] : value
  return typeof header === 'string' && header.split(';')[0]?.trim().toLowerCase() === 'application/octet-stream'
}

function parseWorkDeliverableContentLength(request: IncomingMessage): number {
  const header = request.headers['content-length']
  if (typeof header !== 'string' || !/^(?:0|[1-9]\d*)$/u.test(header)) {
    throw new WorkDeliverableError('INVALID_REQUEST', 'A Content-Length header is required.', 411)
  }
  const declared = Number(header)
  if (!Number.isSafeInteger(declared) || declared > ENTERPRISE_BROKER_WORK_DELIVERABLE_LIMIT) {
    throw new WorkDeliverableError('BODY_TOO_LARGE', 'The upload exceeds the allowed size.', 413)
  }
  return declared
}

function incomingWorkDeliverableBody(
  request: IncomingMessage,
  declared: number,
  signal: AbortSignal
): AsyncIterable<Uint8Array> {
  return {
    async *[Symbol.asyncIterator]() {
      let received = 0
      for await (const chunk of request) {
        signal.throwIfAborted()
        const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array)
        if (bytes.byteLength === 0) continue
        received += bytes.byteLength
        if (received > declared) {
          throw new WorkDeliverableError('BODY_TOO_LARGE', 'The upload exceeds its declared size.', 413)
        }
        yield bytes
      }
      signal.throwIfAborted()
      if (received !== declared) {
        throw new WorkDeliverableError('INVALID_REQUEST', 'The upload ended before its declared size.')
      }
    }
  }
}

function assertWorkDeliverableLease(lease: SurfaceLeaseView, query: WorkDeliverableUploadQuery): void {
  const expiresAt = Date.parse(lease.expiresAt)
  if (
    typeof lease.leaseId !== 'string' ||
    !Number.isFinite(expiresAt) ||
    expiresAt <= Date.now() ||
    lease.sessionId !== query.sessionId ||
    lease.connectionKey !== query.connectionKey
  ) {
    throw new WorkDeliverableError('SURFACE_REQUIRED', 'Reopen this Work task before saving files.', 403)
  }
}

function isWorkDeliverableLease(value: unknown): value is SurfaceLeaseView {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const lease = value as Record<string, unknown>
  return typeof lease.leaseId === 'string' &&
    typeof lease.sessionId === 'string' &&
    typeof lease.connectionKey === 'string' &&
    typeof lease.expiresAt === 'string' &&
    Number.isFinite(Date.parse(lease.expiresAt))
}

function isWorkDeliverableSurfaceStatus(value: unknown): value is WorkDeliverableSurfaceStatusResponse {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const status = value as Record<string, unknown>
  return typeof status.active === 'boolean' &&
    (status.expiresAt === undefined || typeof status.expiresAt === 'string')
}

function sendWorkDeliverableFailure(response: ServerResponse, error: unknown): void {
  if (response.destroyed || response.writableEnded) return
  if (error instanceof WorkDeliverableError) {
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600
      ? error.status
      : 400
    sendJson(response, status, { error: error.message, errorCode: error.code })
    return
  }
  const status = readBrokerErrorStatus(error)
  if (status === 409) {
    sendJson(response, 409, { error: 'The enterprise account changed.', errorCode: 'ACCOUNT_CHANGED' })
    return
  }
  if (status === 413) {
    sendJson(response, 413, { error: 'The upload exceeds the allowed size.', errorCode: 'BODY_TOO_LARGE' })
    return
  }
  if (status === 499) return
  if (error instanceof SyntaxError) {
    sendJson(response, 400, { error: 'The request body is invalid.', errorCode: 'INVALID_REQUEST' })
    return
  }
  // Never forward an arbitrary upstream error: it can contain paths or headers.
  sendJson(response, 500, { error: 'The knowledge operation failed.', errorCode: 'INTERNAL_ERROR' })
}

function readBrokerErrorStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const status = (error as { status?: unknown }).status
  return typeof status === 'number' && Number.isInteger(status) && status >= 400 && status < 600
    ? status
    : undefined
}

function drainRequest(request: IncomingMessage): void {
  if (!request.complete && !request.destroyed) request.resume()
}

function isLoopbackAddress(address?: string): boolean {
  return address === '127.0.0.1' || address === '::1' || address === ':ffff:127.0.0.1'
}

function isExactObject(value: unknown, keys: string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && Object.keys(value).every((key) => keys.includes(key))
    && keys.every((key) => Object.prototype.hasOwnProperty.call(value, key) || keys.length === 0)
}

function isWorkbenchVerifyBody(value: unknown): value is { connectionKey: string, id: string, versionId: string, sha256: string, sizeBytes: number } {
  if (!isExactObject(value, ['connectionKey', 'id', 'versionId', 'sha256', 'sizeBytes'])) return false
  const sizeBytes = value.sizeBytes
  return typeof value.connectionKey === 'string' && value.connectionKey.length > 0
    && typeof value.id === 'string' && /^[a-f0-9]{32}$/u.test(value.id)
    && typeof value.versionId === 'string' && /^[a-f0-9]{32}$/u.test(value.versionId)
    && typeof value.sha256 === 'string' && /^[a-f0-9]{64}$/u.test(value.sha256)
    && typeof sizeBytes === 'number' && Number.isSafeInteger(sizeBytes) && sizeBytes > 0
}

function isWorkbenchReleaseBody(value: unknown): value is { connectionKey: string, ticket: string } {
  if (!isExactObject(value, ['connectionKey', 'ticket'])) return false
  return typeof value.connectionKey === 'string' && value.connectionKey.length > 0
    && typeof value.ticket === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(value.ticket)
}

function isLoginStartBody(
  value: unknown
): value is { base: string, confirmInsecurePrivateHttp?: boolean } {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const body = value as Record<string, unknown>
  if (typeof body.base !== 'string') return false
  if (
    body.confirmInsecurePrivateHttp !== undefined
    && body.confirmInsecurePrivateHttp !== true
    && body.confirmInsecurePrivateHttp !== false
  ) {
    return false
  }
  return Object.keys(body).every((key) => key === 'base' || key === 'confirmInsecurePrivateHttp')
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(payload)
  })
  response.end(payload)
}

async function readJsonBody(request: IncomingMessage, limit: number): Promise<unknown> {
  const text = (await readLimitedBody(request, limit)).toString('utf8')
  if (!text) return {}
  const parsed = JSON.parse(text) as unknown
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw Object.assign(new Error('Request body must be a JSON object.'), { status: 400 })
  }
  return parsed
}

async function readLimitedBody(request: IncomingMessage, limit: number): Promise<Buffer> {
  const declared = Number(request.headers['content-length'])
  if (Number.isFinite(declared) && declared > limit) {
    throw Object.assign(new Error('Request body is too large.'), { status: 413 })
  }
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += bytes.length
    if (size > limit) throw Object.assign(new Error('Request body is too large.'), { status: 413 })
    chunks.push(bytes)
  }
  return Buffer.concat(chunks)
}

export function assertPublicBrokerPayload(value: unknown): asserts value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) {
    throw new Error('Enterprise broker payload is not an object.')
  }
  const text = JSON.stringify(value)
  if (/access_token|refresh_token|identity_ticket|code_verifier|codeVerifier/iu.test(text)) {
    throw new Error('Enterprise broker payload leaked a credential field.')
  }
}
