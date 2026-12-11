interface UpdateDownloadRetryContext {
  cancelled(): boolean
  closeConnections(): Promise<void>
  retrying(): void
}

/** Reset only the updater's connection pool after Chromium aborts a download stream. */
export async function retryUpdateDownload<T>(
  download: (retry: boolean) => Promise<T>,
  context: UpdateDownloadRetryContext
): Promise<T> {
  try {
    return await download(false)
  } catch (error) {
    if (context.cancelled() || !(error instanceof Error) ||
        !/(?:^|\s)net::ERR_(?:HTTP2_PROTOCOL_ERROR|CONNECTION_RESET)(?:$|\s)/u.test(error.message)) throw error
    // A failed pooled connection must not be reused by the retry. This session
    // belongs to electron-updater, not the application or enterprise web views.
    await context.closeConnections()
    if (context.cancelled()) throw error
    context.retrying()
    // Retry once. Authentication, checksum, signature and persistent transport
    // failures must still reach the original caller instead of looping forever.
    return download(true)
  }
}
