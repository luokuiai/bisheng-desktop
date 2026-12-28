/**
 * Remote Chat renders its composer overlays (model picker, effort menu) inside
 * the embedded document. A click on the desktop rail never reaches that
 * document, so its own outside-press handler cannot fire and a non-modal
 * surface stays open after the host navigates or hides the view. Replay the
 * pointer/Escape signals a real outside click would produce before the host
 * changes the route. The deployed web build only listens for pointerdown, so
 * the DOM event is what has to work without a matching frontend release.
 *
 * The closed layers leave the DOM only when their exit animation settles. The
 * host keeps the view visible until this script resolves, because hiding the
 * native view drops those animations and React then never unmounts the layer;
 * the detached popover would reappear over the next page. Finishing the
 * animations here is what lets the unmount complete in place.
 */
export function closeTransientOverlaysScript(): string {
  return `(async () => {
    const target = document.body ?? document.documentElement;
    if (!target) return { dismissed: false, settled: 0 };
    const pointerInit = {
      bubbles: true, cancelable: true, composed: true,
      clientX: 1, clientY: 1, button: 0, buttons: 0,
      pointerId: 1, pointerType: 'mouse', isPrimary: true
    };
    const mouseInit = {
      bubbles: true, cancelable: true, composed: true,
      clientX: 1, clientY: 1, button: 0, buttons: 0
    };
    // Menus and listboxes are portaled too, not only dialogs.
    const hadSurface = Boolean(document.querySelector(
      '[role="dialog"], [role="listbox"], [role="menu"], [data-exiting="true"], [data-trigger], [data-rac]'
    ));
    // Untrusted pointerdown does not synthesize compatibility mouse events, so
    // replay both families for pickers that listen on mousedown/click only.
    target.dispatchEvent(new PointerEvent('pointerdown', pointerInit));
    document.dispatchEvent(new PointerEvent('pointerdown', pointerInit));
    document.dispatchEvent(new MouseEvent('mousedown', mouseInit));
    document.dispatchEvent(new MouseEvent('mouseup', mouseInit));
    document.dispatchEvent(new MouseEvent('click', mouseInit));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
    window.dispatchEvent(new CustomEvent('luokui:close-transient-overlays', { detail: { source: 'desktop-navigation' } }));
    if (!hadSurface) return { dismissed: true, settled: 0 };
    let settled = 0;
    let masked = 0;
    // React commits the closed state on a later task, so poll for the exit
    // layers instead of sampling once.
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const exiting = [...document.querySelectorAll('[data-exiting="true"]')];
      const remaining = document.querySelector('[role="dialog"], [role="listbox"], [role="menu"]');
      if (exiting.length === 0 && (settled > 0 || !remaining)) break;
      let finishedNow = 0;
      for (const node of exiting) {
        if (typeof node.getAnimations !== 'function') continue;
        for (const animation of node.getAnimations({ subtree: true })) {
          try { animation.finish(); settled += 1; finishedNow += 1 } catch { /* infinite animations cannot finish */ }
        }
      }
      // A view that stopped painting drops its animations outright: nothing can
      // ever complete that unmount. Keep the closed layer out of sight and out
      // of the accessibility tree instead of letting it float over the page.
      if (exiting.length > 0 && finishedNow === 0 && attempt >= 2) {
        for (const node of exiting) {
          node.style.display = 'none';
          node.setAttribute('aria-hidden', 'true');
          masked += 1;
        }
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 8));
    }
    return { dismissed: true, settled, masked };
  })()`
}
