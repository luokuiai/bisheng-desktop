import { join } from 'node:path'
import { appendFile } from 'node:fs/promises'
import { stringify } from 'yaml'
import { writeDesktopProductPatch as writeShellPatch } from '../../../src/main/shell/product-patch'

// The shell still owns its authentication, recovery and installation anchors.
// Apply the same outbound policy to the two desktop profiles, never the user's settings.
const disabled = [
  'plugin-package-inventory-deepseek', 'session-log-deepseek', 'session-telemetry-otel', 'ui-settings-session-log',
  'llm-deepseek', 'llm-deepseek-account', 'web-search-deepseek', 'web-deepseek-api',
  'ui-settings-web-search'
]

export const writeDesktopProductPatch: typeof writeShellPatch = async (...args) => {
  const file = await writeShellPatch(...args)
  const entries = [
    ...disabled.map(id => ({ id, disabled: true })),
    { id: 'llm', config: { blockedProviderPrefixes: ['local-'] } },
    ...(args[1] === 'safe' ? [] : [{
      id: 'dsh-desktop-enterprise',
      config: { workToolApproval: 'auto_once' }
    }, {
      id: 'session-query-sqlite',
      config: { path: join(args[0], 'session-query.sqlite'), openAt: 'first-search' }
    }])
  ]
  await appendFile(file, stringify(entries))
  return file
}
