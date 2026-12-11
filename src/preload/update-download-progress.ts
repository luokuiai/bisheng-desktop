import type { UpdateStatus } from '../shared/contracts'
import type { UpdateLocale } from './update-view'

export function createUpdateDownloadProgress(document: Document, status: UpdateStatus, locale: UpdateLocale): HTMLElement | null {
  if (status.phase !== 'downloading') return null
  const progress = document.createElement('div')
  progress.className = 'download-progress'
  progress.setAttribute('role', 'progressbar')
  progress.setAttribute('aria-label', locale === 'zh' ? '更新下载进度' : 'Update download progress')
  progress.setAttribute('aria-valuemin', '0')
  progress.setAttribute('aria-valuemax', '100')
  const fill = document.createElement('div')
  fill.className = 'download-progress-fill'
  if (typeof status.downloadPercent === 'number' && Number.isFinite(status.downloadPercent)) {
    const percent = Math.min(100, Math.max(0, status.downloadPercent))
    progress.setAttribute('aria-valuenow', String(Math.round(percent * 10) / 10))
    fill.style.width = `${percent}%`
  } else {
    // No invented percentage while the request is connecting or size is unknown.
    progress.classList.add('indeterminate')
  }
  progress.appendChild(fill)
  return progress
}

export const UPDATE_DOWNLOAD_PROGRESS_STYLES = `
  .download-progress {
    position: absolute;
    inset: auto 0 0;
    height: 4px;
    overflow: hidden;
    background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.16));
  }
  .download-progress-fill {
    height: 100%;
    background: var(--dsw-alias-button-primary-fill, #4d6bfe);
  }
  .download-progress.indeterminate .download-progress-fill {
    width: 32%;
    animation: update-download-pending 1.4s ease-in-out infinite;
  }
  @keyframes update-download-pending {
    from { transform: translateX(-100%); }
    to { transform: translateX(412.5%); }
  }
  @media (prefers-reduced-motion: reduce) {
    .download-progress.indeterminate .download-progress-fill {
      animation: none;
      margin-inline: auto;
    }
  }
`
