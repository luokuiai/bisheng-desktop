import type { WebContents } from 'electron'

const modules = new Set(['/workspace/knowledge', '/workspace/channel', '/workspace/apps', '/workspace/capabilities'])
type ModuleContents = Pick<WebContents, 'executeJavaScript'>
const pending = new WeakMap<ModuleContents, Promise<string | undefined>>()

/** Knowledge and subscriptions select the first available item on entry. */
export function moduleRoot(path: string): string | undefined {
  if (modules.has(path)) return path
  if (/^\/workspace\/knowledge\/space\/[\w-]+(?:\/folder\/[\w-]+)?$/u.test(path)) return '/workspace/knowledge'
  if (/^\/workspace\/channel\/(?!create$)[\w-]+$/u.test(path)) return '/workspace/channel'
  return undefined
}

export function switchingModule(contents: ModuleContents): boolean {
  return pending.has(contents)
}

/** During a burst the router may already have changed the URL while its next
 * listener is still mounting. Let that screen finish once, then recheck the
 * host's request and view before dispatching the latest click. */
export async function tryModuleNavigation(
  contents: ModuleContents, target: string, currentPath: () => string | undefined
): Promise<boolean> {
  if (!modules.has(target)) return false
  const previous = pending.get(contents)
  if (previous) {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const committed = await Promise.race([
        previous,
        new Promise<undefined>(resolve => { timer = setTimeout(() => resolve(undefined), 250) })
      ])
      if (!committed || moduleRoot(currentPath() ?? '') !== committed) return false
      if (committed === target) return true
    } finally {
      if (timer) clearTimeout(timer)
    }
  } else if (!moduleRoot(currentPath() ?? '')) return false
  const next = requestModule(contents, target)
  pending.set(contents, next)
  try {
    return await next === target
  } finally {
    pending.delete(contents)
  }
}

/** Only the mounted destination, inside its permission gate and lazy boundary,
 * can acknowledge the switch. Older web clients keep full-document navigation. */
async function requestModule(contents: ModuleContents, target: string): Promise<string | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const result: unknown = await Promise.race([
      contents.executeJavaScript(`new Promise(resolve => {
        const path = ${JSON.stringify(target.slice('/workspace'.length))};
        const finish = value => {
          clearTimeout(timer);
          window.removeEventListener('dsh:module-committed', committed);
          resolve(value);
        };
        const committed = event => {
          if (event.detail?.path === path) finish('committed');
        };
        const timer = setTimeout(() => finish(false), 1500);
        window.addEventListener('dsh:module-committed', committed);
        const request = new CustomEvent('dsh:open-module', { detail: { path }, cancelable: true });
        if (window.dispatchEvent(request)) finish(false);
      })`),
      // The document timer cannot run if its renderer has stopped responding.
      new Promise<false>(resolve => { timer = setTimeout(() => resolve(false), 1800) })
    ])
    return result === 'committed' ? target : undefined
  } catch {
    // A renderer replacement may reject the script. Let the host check identity
    // before it falls back to loading the authenticated entry URL.
    return undefined
  } finally {
    if (timer) clearTimeout(timer)
  }
}
