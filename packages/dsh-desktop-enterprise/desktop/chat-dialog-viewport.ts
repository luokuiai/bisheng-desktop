interface ContentBounds {
  x: number
  y: number
  width: number
  height: number
  windowWidth: number
  windowHeight: number
  background: string
  crop?: number
  radius?: number
  keepDialogsInSeat?: boolean
  /** Expand the native view from the content seat instead of moving it to (0, 0). */
  anchorOrigin?: boolean
  landingComposerWidth?: number
  landingComposerCenter?: number
}

/** The app keeps its chat-region geometry while body portals use the full native window. */
export function chatDialogViewportScript(bounds: ContentBounds | undefined): string {
  const crop = bounds?.crop ?? 0
  const css = bounds ? `
    html[data-dsh-chat-viewport] {
      --dsh-chat-viewport-width: ${bounds.width}px;
      --dsh-chat-viewport-height: ${bounds.height}px;
      --dsh-chat-viewport-top: ${bounds.y}px;
      /* Match the plugin panel's window-relative gutters, even in a smaller native view. */
      --dsh-chat-window-width: ${bounds.windowWidth}px;
    }
    html[data-dsh-chat-viewport], html[data-dsh-chat-viewport] body { background: transparent !important; }
    html[data-dsh-chat-viewport] #root {
      position: fixed;
      left: clamp(0px, calc(100vw - ${bounds.width}px), ${bounds.x}px);
      top: clamp(0px, calc(100dvh - ${bounds.height}px), ${bounds.y}px);
      width: ${bounds.width}px; height: ${bounds.height}px; overflow: hidden; background: ${bounds.background};
    }
    html[data-dsh-chat-viewport] .dsh-web-chat { width: var(--dsh-chat-viewport-width) !important; }
    html[data-dsh-chat-viewport] body > :is([role="dialog"], [role="alertdialog"], [data-state][class*="inset-0"]) {
      animation: none !important;
      transition: none !important;
    }
    ${bounds.anchorOrigin ? `
    /* Keep the native view anchored at the content seat while it grows to the
       full window. Moving its origin would briefly reveal the previous frame at
       the new position; expanding in place leaves every pixel where it was. */
    html[data-dsh-chat-viewport] #root {
      left: ${-crop}px;
      top: 0px;
    }
    @media (min-width: ${bounds.windowWidth - 2}px) and (min-height: ${bounds.windowHeight - 2}px) {
      html[data-dsh-chat-viewport] body > :not(#root, script, style, link) {
        translate: ${-(bounds.x + crop)}px ${-bounds.y}px;
      }
    }
    ` : ''}
    ${bounds.landingComposerWidth === undefined ? '' : `
    /* The Chat hero includes two 16px insets outside the Work card's measured width. */
    html[data-bisheng-surface="desktop"][data-dsh-chat-viewport] .dsh-chat-surface .dsh-chat-landing {
      --dsh-welcome-max-width: ${bounds.landingComposerWidth + 32}px;
    }
    html[data-bisheng-surface="desktop"][data-dsh-chat-viewport] .dsh-chat-surface .dsh-chat-landing :is(.dsh-chat-hero, .dsh-chat-welcome-hero, .chat-welcome-examples) {
      max-width: min(100%, var(--dsh-welcome-max-width));
    }
    ${bounds.landingComposerCenter === undefined ? '' : `
    /* The last measured Work center can outlive a narrower native view. */
    @media (min-width: ${bounds.landingComposerCenter + bounds.landingComposerWidth / 2}px) {
      html[data-bisheng-surface="desktop"][data-dsh-chat-viewport] .dsh-chat-surface .dsh-chat-landing {
        overflow-x: hidden;
      }
      html[data-bisheng-surface="desktop"][data-dsh-chat-viewport] .dsh-chat-surface .dsh-chat-landing > .dsh-chat-welcome-grid {
        /* The outer insets may extend past the seat while the card still fits. */
        width: max(100%, var(--dsh-welcome-max-width));
        position: relative;
        left: calc(${bounds.landingComposerCenter}px - max(50%, var(--dsh-welcome-max-width) / 2));
      }
    }
    `}
    `}
    /* A portal must not paint once in the content region before native expansion.
       Fractional zoom or DPI can round the renderer viewport one CSS pixel below
       the owner content size in the expanded state, so keep a small tolerance:
       otherwise the modal overlay stays hidden and #root fills the window. */
    @media (max-width: ${bounds.windowWidth - 2}px), (max-height: ${bounds.windowHeight - 2}px) {
      /* The content view resizes before the next presentation script arrives.
         The sidebar crop keeps the existing card geometry while the native edge moves. */
      html[data-dsh-chat-viewport] {
        --dsh-chat-viewport-width: ${crop ? `${bounds.width}px` : '100vw'};
        --dsh-chat-viewport-height: ${crop ? `${bounds.height}px` : '100dvh'};
      }
      html[data-dsh-chat-viewport] #root {
        left: ${-crop}px; top: 0px;
        width: var(--dsh-chat-viewport-width); height: var(--dsh-chat-viewport-height);
        ${crop ? `border-radius: ${bounds.radius ?? 0}px;` : ''}
      }
      ${bounds.keepDialogsInSeat ? '' : `
      html[data-dsh-chat-viewport][data-dsh-modal-open] body > :not(#root, script, style, link) {
        opacity: 0 !important;
        animation: none !important;
        transition: none !important;
      }
      `}
    }
  ` : ''
  return `(() => {
    const root = document.documentElement;
    const css = ${JSON.stringify(css)};
    let style = document.getElementById('dsh-window-dialog-viewport');
    if (css) {
      if (!style) { style = document.createElement('style'); style.id = 'dsh-window-dialog-viewport'; document.head.appendChild(style); }
      if (style.textContent !== css) style.textContent = css;
      root.dataset.dshChatViewport = 'ready';
    } else {
      delete root.dataset.dshChatViewport;
      style?.remove();
    }
  })()`
}

/** An async delivery can reach a later page or arrive after a newer resize. */
export function guardChatDialogViewportScript(script: string, pathname: string, revision: number): string {
  return `(() => {
    if (location.pathname !== ${JSON.stringify(pathname)}) return;
    const root = document.documentElement;
    const previous = Number(root.dataset.dshChatViewportRevision || 0);
    if (previous >= ${revision}) return;
    root.dataset.dshChatViewportRevision = String(${revision});
    ${script}
  })()`
}
