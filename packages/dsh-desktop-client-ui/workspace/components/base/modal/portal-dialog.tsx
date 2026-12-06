"use client";

import { useEffect, useRef, useState, type MouseEvent, type ReactNode, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import { cx } from "@/utils/cx";
import { CloseButton } from "@/components/base/buttons/close-button";

export interface PortalDialogProps {
  /** Controls whether the dialog is open. */
  isOpen: boolean;
  /** Called by the close button, backdrop, and platform close request. */
  onClose: () => void;
  /** Portal target. Defaults to document.body for standalone web usage. */
  portal?: Element | null;
  /** Accessible name when the dialog has no visible heading. */
  "aria-label"?: string;
  /** ID of the visible heading that names the dialog. */
  "aria-labelledby"?: string;
  /** Optional title bar rendered above the dialog content. */
  title?: ReactNode;
  /** Accessible name for the title bar close button. */
  closeLabel?: string;
  /** Optional action row rendered below the dialog content. */
  footer?: ReactNode;
  /** Additional classes on the full-screen native dialog. */
  className?: string;
  /** Additional classes on the animated dialog surface. */
  panelClassName?: string;
  children: ReactNode;
}

/**
 * A controlled, portal-mounted modal for web and Electron.
 *
 * The native dialog supplies top-layer rendering, modal focus handling,
 * Escape handling, and inertness for the page behind it. The two-phase mount
 * state keeps the exit animation visible before the dialog is removed.
 */
export function PortalDialog({
  isOpen,
  onClose,
  portal,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  title,
  closeLabel = "关闭",
  footer,
  className,
  panelClassName,
  children,
}: PortalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (isOpen) {
      if (closeTimer.current) clearTimeout(closeTimer.current);
      setMounted(true);
      return;
    }

    setVisible(false);
    closeTimer.current = setTimeout(() => {
      if (dialogRef.current?.open) dialogRef.current.close();
      setMounted(false);
    }, 320);

    return () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    };
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!isOpen || !mounted || !dialog) return;
    if (!dialog.open) dialog.showModal();
    const firstFrame = requestAnimationFrame(() => {
      requestAnimationFrame(() => setVisible(true));
    });
    return () => cancelAnimationFrame(firstFrame);
  }, [isOpen, mounted]);

  useEffect(() => () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
  }, []);

  const requestClose = () => {
    if (isOpen) onClose();
  };

  const handleCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault();
    requestClose();
  };

  const handleClick = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target !== event.currentTarget) return;
    const dialog = event.currentTarget;
    const bounds = dialog.querySelector<HTMLElement>("[data-portal-dialog-panel]")?.getBoundingClientRect();
    if (!bounds) return requestClose();
    const outside = event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom;
    if (outside) requestClose();
  };

  if (!mounted || typeof document === "undefined") return null;

  return createPortal(
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      onCancel={handleCancel}
      onClick={handleClick}
      className={cx(
        "fixed inset-0 m-0 h-full w-full max-h-none max-w-none items-center justify-center border-0 bg-transparent p-4 outline-none [open]:flex",
        "[&::backdrop]:overflow-hidden [&::backdrop]:overscroll-contain [&::backdrop]:bg-black/70",
        className,
      )}
    >
      <div
        data-portal-dialog-panel
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        className={cx(
          "relative transform-gpu transition-[opacity,transform,filter] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] will-change-[opacity,transform,filter]",
          visible ? "scale-100 opacity-100 blur-0" : "scale-[0.85] opacity-0 blur-[4px]",
          panelClassName,
        )}
      >
        {(title != null || footer != null) && (
          <div className="flex shrink-0 items-center justify-between gap-4 border-b border-separator-border px-5 py-4">
            {title != null ? <h2 className="min-w-0 flex-1 truncate text-title-3-medium text-text-primary">{title}</h2> : <span />}
            <CloseButton size="sm" aria-label={closeLabel} onClick={requestClose} />
          </div>
        )}
        {children}
        {footer != null && <div className="flex shrink-0 justify-end gap-2 border-t border-separator-border px-5 py-4">{footer}</div>}
      </div>
    </dialog>,
    portal ?? document.body,
  );
}
