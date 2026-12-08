import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'

const require = createRequire(import.meta.url)
export const conversationSource = readFileSync('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js', 'utf8')

export function ownedConversationFixture(globals = {}, captureShell = false, modules = {}) {
  const marker = 'return module.exports}})'
  if (!conversationSource.includes(marker)) throw new Error('Expected Desktop-owned conversation client')
  let result
  const shared = {
    '@deepseek-ai/cordis': require('@deepseek-ai/cordis'),
    '@deepseek-ai/dsh-client-ui-primitives': {},
    '@deepseek-ai/dsh-client-ui-slots': {},
    '@deepseek-ai/dsh-client-store': { defineStore: value => value },
    ...modules,
  }
  const source = captureShell ? conversationSource.replace('new SessionInputShell({', 'new CaptureShell({') : conversationSource
  const referenceChip = /function (ReferenceChip\d*)\(/u.exec(source)?.[1]
  if (!referenceChip) throw new Error('Owned ReferenceChip is missing')
  runInNewContext(source.replace(marker, `return Object.assign({}, module.exports, { InputHub, SessionInputShell, TodoPanel, TodoDock, DefaultConversationViews, ReferenceChip: ${referenceChip}, parseStoredDraft, snapshotDraft, UserTextDocument, UserText, sessionReferenceRule, ConversationMainPanel, ConversationContent })}})`), {
    console, setTimeout, clearTimeout, AbortController, AbortSignal, Error,
    document: { querySelector: () => true },
    ...globals,
    window: { ...globals.window, __ModuleLoader__: { load({ factory }) {
      result = factory(name => name in shared ? shared[name] : require(name))
    } } },
  })
  return result
}

export function conversationInputDeps(actx, session, sink) {
  let deps
  const captured = new Error('Captured shell dependencies')
  const { InputHub } = ownedConversationFixture({ CaptureShell: class {
    constructor(value) { deps = value; throw captured }
  } }, true)
  const hub = new InputHub({}, key => key)
  hub.sink = sink
  try { hub.shellFor({ session: { ...session, projections: { faceOf: () => ({ getSnapshot: () => undefined }) } }, ctx: actx }) } catch (error) { if (error !== captured) throw error }
  if (!deps) throw new Error('InputHub did not construct its shell')
  return deps
}
