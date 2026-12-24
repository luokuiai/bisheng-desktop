/** Reusable user contents inside a caller-owned message row. */
import { Fragment, useState } from 'react'
import type { FactoryComponentPropsOf } from '@deepseek-ai/dsh-client-ui-slots/client'
import { fileExtension, FileTypeIcon, fileSizeText, JsonBlock, UserMessageBubble } from '@deepseek-ai/dsh-client-ui-primitives/client'
import css from './MessageItem.module.css'

const EMPTY_LABELS: readonly string[] = []

/**
 * Render prepared text, ordered attachments, and references without message chrome.
 * The caller owns row identity, pending/echo state, time, and message actions.
 * @param props - prepared content, facts, authorized image loader, and framework Factory/locale seats.
 * @returns the content stack using the existing user-message layout.
 */
export function UserContent({ content, loadImage, facts, interactive = false, ellipsis = false, renderSlot, renderFactorySlot, t, footer = null, onOpenUploadedFile }:
FactoryComponentPropsOf<'conversation.chat.user.content'> & { onOpenUploadedFile?: (attachmentId: string) => Promise<void> }) {
  const [openError, setOpenError] = useState<string | null>(null)
  const { text, attachments, extraBlocks, referenceLabels = EMPTY_LABELS } = content
  const compactImages = attachments.length > 1
  const truncated = (total: number): string => t('json.truncated', { total })
  const showBubble = text !== '' || extraBlocks.length > 0 || footer != null
  return (
    <div className={css.userStack}>
      {attachments.length > 0 && (
        <div className={css.attachmentRow} data-message-attachments>
          {attachments.map((attachment, index) => attachment.type === 'image'
            ? (
              <Fragment key={`image:${index}`}>
                {renderSlot('conversation.chat.user.images', {
                  images: [attachment.image], loadImage, align: 'end', compact: compactImages,
                })}
              </Fragment>
            )
            : (() => {
              const attachmentId = attachment.file.attachmentId
              const clickable = onOpenUploadedFile !== undefined && attachmentId !== undefined
              const Element = clickable ? 'button' : 'span'
              return <Element key={`file:${index}`} className={`${css.fileCard}${clickable ? ' dshUploadedFileButton' : ''}`} title={attachment.file.name}
                type={clickable ? 'button' : undefined}
                style={clickable ? { cursor: 'pointer', font: 'inherit', color: 'inherit', textAlign: 'left' } : undefined}
                onClick={clickable ? () => {
                  if (onOpenUploadedFile === undefined || attachmentId === undefined) return
                  void onOpenUploadedFile(attachmentId).catch(error => {
                    setOpenError(error instanceof Error ? error.message || t('fileOpen.unknown') : String(error))
                  })
                } : undefined}>
                <FileTypeIcon path={attachment.file.name} className={css.fileIcon} />
                <span className={css.fileContent}>
                  <span className={css.fileName}>{attachment.file.name}</span>
                  <span className={css.fileMeta}>
                    {[fileExtension(attachment.file.name).toUpperCase().slice(0, 8), fileSizeText(attachment.file.bytes)]
                      .filter(Boolean).join(' ')}
                  </span>
                </span>
              </Element>
            })())}
        </div>
      )}
      {showBubble && <UserMessageBubble data-message-bubble="" data-text-interaction-source="">
        {renderFactorySlot('conversation.user.text', { text, facts, interactive, ellipsis })}
        {extraBlocks.map((block, index) => (
          <JsonBlock key={index} label={t('message.extraBlock')} payload={block} truncatedLabel={truncated} />
        ))}
        {footer}
      </UserMessageBubble>}
      {openError !== null && <div role="alert">{openError}</div>}
      {referenceLabels.length > 0 && (
        <div className={css.referenceSummary}>
          {t('message.referenceSummary', { labels: referenceLabels.join(t('message.referenceSeparator')) })}
        </div>
      )}
    </div>
  )
}
