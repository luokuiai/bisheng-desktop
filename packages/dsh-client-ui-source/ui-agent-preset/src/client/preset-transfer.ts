/** Requests for the existing authenticated Desktop preset-transfer routes. */
export interface PresetImportDraft {
  agentPreset: string
  name: string
  fileCount: number
  conflict: boolean
  warnings: readonly string[]
  sourceDshVersion?: string
}

export interface TransferMessages {
  invalidResponse: string
  httpError: (status: number) => string
}

export function normalizedPresetId(value: string): string {
  return value.trim().toLowerCase()
}

export function validPresetId(value: string): boolean {
  return /^[a-z0-9][a-z0-9-]*$/u.test(normalizedPresetId(value))
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

async function checkedResponse(response: Response, messages: TransferMessages): Promise<Response> {
  if (response.ok) return response
  let body: unknown
  try { body = await response.json() } catch { throw new Error(messages.httpError(response.status)) }
  throw new Error(record(body) && typeof body.error === 'string' ? body.error : messages.httpError(response.status))
}

async function importRequest(file: File, signal: AbortSignal, messages: TransferMessages, id?: string): Promise<unknown> {
  const params = new URLSearchParams()
  if (id !== undefined) {
    params.set('agentPreset', normalizedPresetId(id))
    params.set('install', '1')
  }
  const query = params.toString()
  const response = await checkedResponse(await fetch(`/api/agent-preset.import${query ? `?${query}` : ''}`, {
    method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/vnd.dsh.preset+zip' }, body: file, signal,
  }), messages)
  try { return await response.json() } catch { throw new Error(messages.invalidResponse) }
}

export async function previewPresetImport(file: File, signal: AbortSignal, messages: TransferMessages): Promise<PresetImportDraft> {
  const body = await importRequest(file, signal, messages)
  if (!record(body) || body.ok !== true || typeof body.agentPreset !== 'string' || !validPresetId(body.agentPreset)
    || typeof body.name !== 'string' || typeof body.fileCount !== 'number' || !Number.isSafeInteger(body.fileCount) || body.fileCount < 0
    || typeof body.conflict !== 'boolean'
    || (body.warnings !== undefined && (!Array.isArray(body.warnings) || !body.warnings.every(value => typeof value === 'string')))
    || (body.sourceDshVersion !== undefined && body.sourceDshVersion !== null && typeof body.sourceDshVersion !== 'string')) {
    throw new Error(messages.invalidResponse)
  }
  return { agentPreset: body.agentPreset, name: body.name, fileCount: body.fileCount, conflict: body.conflict,
    warnings: body.warnings ?? [], sourceDshVersion: typeof body.sourceDshVersion === 'string' ? body.sourceDshVersion : undefined }
}

export async function installPresetImport(file: File, id: string, signal: AbortSignal, messages: TransferMessages): Promise<void> {
  if (!validPresetId(id)) throw new Error(messages.invalidResponse)
  const body = await importRequest(file, signal, messages, id)
  if (!record(body) || body.ok !== true || body.installed !== true || body.agentPreset !== normalizedPresetId(id)) {
    throw new Error(messages.invalidResponse)
  }
}

export async function exportPresetArchive(id: string, signal: AbortSignal, messages: TransferMessages): Promise<Blob> {
  const response = await checkedResponse(await fetch(`/api/agent-preset.export?agentPreset=${encodeURIComponent(id)}`, {
    credentials: 'same-origin', signal,
  }), messages)
  return response.blob()
}
