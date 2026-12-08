/** The enterprise gateway generates manifests from the uploaded installers. */
export function enterpriseUpdateFeed(base: string | undefined): string {
  if (!base) throw new Error('Configure the enterprise login URL before checking for updates.')
  const url = new URL(base)
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('The enterprise update URL must be an HTTPS directory without credentials, query or fragment.')
  }
  return new URL('/gateway/desktop-updates/', url).href
}
