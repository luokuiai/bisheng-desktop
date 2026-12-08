// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FileCard } from '../packages/dsh-client-ui-source/ui-attachment/src/FileCard'
import { ComposerAttachments } from '../packages/dsh-client-ui-source/ui-attachment/src/client/ComposerAttachments'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => ({
  fileExtension: name => name.split('.').at(-1), fileSizeText: bytes => `${bytes} B`,
  FileTypeIcon: () => null, IconCloseFillRegular: () => null,
  IconChevronLeftOutlineRegular: () => null, IconChevronRightOutlineRegular: () => null,
  ImageLightbox: ({ src, onClose }) => React.createElement('button', { 'data-image-preview': src, onClick: onClose }, 'Close preview'),
}))
let root, host
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals() })
const render = element => act(async () => root.render(element))
it('keeps opening, removing and retrying independent, including upload progress bounds', async () => {
  const props = { name: 'fixture.txt', bytes: 5, state: 'ready', labels: { label: 'Open file', remove: 'Remove file', uploading: 'Uploading', failed: 'Failed', retry: 'Retry' },
    onOpen: vi.fn(), onRemove: vi.fn(), onRetry: vi.fn() }
  await render(React.createElement(FileCard, props))
  await act(async () => { host.querySelector('[aria-label="Open file"]').click(); host.querySelector('[aria-label="Remove file"]').click() })
  expect(props.onOpen).toHaveBeenCalledTimes(1)
  expect(props.onRemove).toHaveBeenCalledTimes(1)
  await render(React.createElement(FileCard, { ...props, state: 'error' }))
  await act(async () => host.querySelector('[aria-label="Retry"]').click())
  expect(props.onRetry).toHaveBeenCalledTimes(1)
  expect(props.onOpen).toHaveBeenCalledTimes(1)
  await render(React.createElement(FileCard, { ...props, onOpen: undefined, state: 'uploading', progress: 4 }))
  expect(host.querySelector('[style]')?.style.width).toBe('100%')
  expect(host.querySelector('[aria-label="Open file"]').tagName).toBe('SPAN')
})
it('opens only ready uploaded files and clears a preview when its draft attachment is removed', async () => {
  const file = { id: 'local-file', kind: 'file', file: new File(['fixture'], 'fixture.txt') }
  const image = { id: 'local-image', kind: 'image', file: new File(['fixture'], 'fixture.png', { type: 'image/png' }), previewUrl: 'blob:fixture' }
  const props = { attachments: [file, image], uploads: {}, canAcceptDrop: false, t: key => key,
    onAddFiles: vi.fn(), onRemoveAttachment: vi.fn(), onRetryFile: vi.fn(), onOpenUploadedFile: vi.fn(), dropLimits: {} }
  await render(React.createElement(ComposerAttachments, props))
  expect(host.querySelector('[data-dsh-composer-attachments]')).not.toBeNull()
  expect(host.querySelector('[aria-label="file.pending"]')?.tagName).not.toBe('BUTTON')
  props.uploads = { 'local-file': { status: 'ready', file: { attachmentId: 'durable-file' } } }
  await render(React.createElement(ComposerAttachments, props))
  const fileButton = [...host.querySelectorAll('button')].find(button => button.textContent.includes('fixture.txt'))
  await act(async () => fileButton.click())
  expect(props.onOpenUploadedFile).toHaveBeenCalledExactlyOnceWith('durable-file')
  await act(async () => host.querySelector('[data-dsh-composer-image] button').click())
  expect(host.querySelector('[data-image-preview]').getAttribute('data-image-preview')).toBe('blob:fixture')
  props.attachments = [file]
  await render(React.createElement(ComposerAttachments, props))
  expect(host.querySelector('[data-image-preview]')).toBeNull()
})
