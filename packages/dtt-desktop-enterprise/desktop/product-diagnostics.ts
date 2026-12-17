// TanTan-AI only uses local fatal reports and the enterprise updater. The
// optional upstream service sends crash reports to a different organization.
import type { CrashUploadDiagnostics } from '../../../src/main/shell/crash-upload'

export const desktopDiagnostics: CrashUploadDiagnostics | undefined = undefined
export function initializeDesktopService(): void {
  // No external crash collector is configured for this product.
}
