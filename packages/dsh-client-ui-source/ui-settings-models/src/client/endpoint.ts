/** Match adapter endpoint restrictions before any settings or credential mutation. */
export function isHttpUrl(value: string, deepseek = false): boolean {
  try {
    const url = new URL(value)
    return value.trim() === value && (url.protocol === 'http:' || url.protocol === 'https:')
      && !url.username && !url.password && (!deepseek || (!url.search && !url.hash))
  } catch { return false }
}
