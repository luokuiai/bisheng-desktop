// The layout restores its compiled product name on navigation. Only the title
// element is chrome. Never inspect or rewrite rendered conversations or files.
export function mountProductTitle(document: Document): () => void {
  const title = document.head.querySelector('title')
  if (!title) return () => {}
  const apply = (): void => {
    const current = document.title
    const next = current.replace(/(^| — )(?:DeepSeek Harness|DSH Desktop|BiSheng)$/iu, '$1TanTan-AI')
    if (current !== next) document.title = next
  }
  const observer = new MutationObserver(apply)
  observer.observe(title, { childList: true, characterData: true, subtree: true })
  apply()
  return () => observer.disconnect()
}
