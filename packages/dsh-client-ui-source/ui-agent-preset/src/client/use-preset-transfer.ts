import { useEffect, useRef, useState } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { exportPresetArchive, installPresetImport, normalizedPresetId, previewPresetImport, type PresetImportDraft } from './preset-transfer.ts'

/** Transfer state belongs to one mounted settings page; stale requests cannot publish. */
export function usePresetTransfer(t: TranslateNS<'settings.agentPreset'>) {
  const [draft, setDraft] = useState<PresetImportDraft | null>(null)
  const [id, setId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const file = useRef<File | null>(null)
  const request = useRef<AbortController | null>(null)
  const active = useRef(false)
  useEffect(() => {
    active.current = true
    return () => { active.current = false; request.current?.abort() }
  }, [])
  const messages = { invalidResponse: t('transferInvalidResponse'), httpError: (status: number) => t('transferHttpError', { status }) }
  const run = async (operation: (signal: AbortSignal) => Promise<void>) => {
    if (!active.current) return
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError(null)
    setNotice(null)
    try { await operation(controller.signal) } catch (failure) {
      if (active.current && !controller.signal.aborted) setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      if (active.current && request.current === controller) {
        setBusy(false)
        request.current = null
      }
    }
  }
  const previewImport = (selected: File) => run(async signal => {
    const preview = await previewPresetImport(selected, signal, messages)
    if (!active.current || signal.aborted) return
    file.current = selected
    setDraft(preview)
    setId(preview.agentPreset)
  })
  const confirmImport = () => run(async signal => {
    if (!file.current || !draft || (draft.conflict && normalizedPresetId(id) === draft.agentPreset)) return
    await installPresetImport(file.current, id, signal, messages)
    if (!active.current || signal.aborted) return
    file.current = null
    setDraft(null)
    setNotice(t('transferRestart'))
  })
  const exportPreset = (presetId: string) => run(async signal => {
    const blob = await exportPresetArchive(presetId, signal, messages)
    if (!active.current || signal.aborted) return
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${presetId}.dshpreset`
    try { anchor.click() } finally { setTimeout(() => URL.revokeObjectURL(url), 0) }
  })
  const closeImport = () => {
    if (busy) return
    file.current = null
    setDraft(null)
    setError(null)
  }
  return { draft, id, setId, busy, error, notice, previewImport, confirmImport, exportPreset, closeImport }
}
