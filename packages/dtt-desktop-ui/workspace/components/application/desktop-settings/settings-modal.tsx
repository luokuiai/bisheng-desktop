"use client";

import { useDirection } from "@/components/foundations/direction/direction";
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  RiCheckboxCircleFill,
  RiCloseLine,
  RiPaletteLine,
  RiSettings6Line,
  RiStore2Line,
  RiToolsFill,
} from "@remixicon/react";
import { cx } from "@/utils/cx";
import { SharedPortalProvider } from "@/host/shared-portal";
import { SettingsAppearance, type AppearanceTheme } from "./settings-appearance";
import { SettingsProfile } from "./settings-profile";
import { SettingsStorage } from "./settings-storage";

/**
 * Figma sources: Board UI → "Settings/Profile" (node 4081:13943) and
 * "Settings/General" (node 4079:13037).
 *
 * The app-wide settings modal, opened from any sidebar's "Settings" item.
 *
 * Shell (1:1 with Figma):
 *   backdrop  color/bg_separator — black at 20%.
 *   panel     871×614 (max-height 614), radius/3xl (24px), white, shadow/xs.
 *   rail      240px desktop / 192px compact, bg background/secondary, 1px right border, p 10 —
 *             same group/item recipe as the board-team dropdown menus
 *             (label pl-8, items p-8 radius/2lg icon-20 + body-medium),
 *             selected row bg background/secondary/hover.
 *   content   px 32, title row fixed,
 *             the page itself scrolls when taller than the shell (General).
 *
 * Open/close animation: the panel fades + blurs in from scale 0.85 (300ms),
 * the backdrop cross-fades; the same transition plays in reverse on close,
 * and the modal unmounts only after the exit transition finishes.
 */

export type SettingsPage = "general" | "profile" | "appearance" | "storage" | "tools" | "marketplace";

export interface SettingsModalProps {
  /** Controlled open state, owned by the host page, sidebar, or menu. */
  isOpen: boolean;
  /** Called by the backdrop, close button, and Escape key. */
  onClose: () => void;
  /** Page selected each time the modal opens. */
  defaultPage?: SettingsPage;
  /** Controls provided by the desktop host and its authenticated tool catalog. */
  theme?: AppearanceTheme;
  general?: ReactNode;
  tools?: ReactNode;
  /** Optional marketplace pane, including its own fixed header and scroll region. */
  marketplace?: ReactNode;
}

type IconComponent = ComponentType<{
  className?: string;
  "aria-hidden"?: boolean | "true" | "false";
}>;

interface NavEntry {
  label: string;
  icon: IconComponent;
  /** Only pages that exist are navigable; the rest render as static rows. */
  page?: SettingsPage;
}

const NAV_GROUPS: { label: string; items: NavEntry[] }[] = [
  {
    label: "工作台",
    items: [
      { label: "常规", icon: RiSettings6Line, page: "general" },
      { label: "外观与主题", icon: RiPaletteLine, page: "appearance" },
    ],
  },
  {
    label: "能力与数据",
    items: [
      { label: "工具与连接", icon: RiToolsFill, page: "tools" },
      { label: "应用市场", icon: RiStore2Line, page: "marketplace" },
    ],
  },
];

const PAGE_TITLES: Record<SettingsPage, string> = {
  general: "常规",
  profile: "个人资料",
  appearance: "外观与主题",
  storage: "存储与文件",
  tools: "工具与连接",
  marketplace: "应用市场",
};

const PAGE_DESCRIPTIONS: Record<SettingsPage, string> = {
  general: "管理会话偏好、交互快捷键与版本更新",
  profile: "维护个人账号名片、工作邮箱与登录设备安全",
  appearance: "设置明暗模式、品牌主题色与字号",
  tools: "查看当前企业账号已授权的工具",
  storage: "上传本地资料并管理工作台已缓存的文件列表",
  marketplace: "浏览与管理当前可接入的工作台扩展能力",
};

export function SettingsModal({
  isOpen,
  onClose,
  defaultPage,
  theme,
  general,
  tools,
  marketplace,
}: SettingsModalProps) {
  const initialPage = defaultPage ?? (general ? "general" : "appearance");
  const direction = useDirection();
  const [page, setPage] = useState<SettingsPage>(initialPage);

  // Mount/visible two-phase state so both the enter and the exit play the
  // full fade + blur + scale transition before the DOM goes away.
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const unmountTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // "Saved" toast — floats half-out of the panel's bottom edge for ~2s
  // whenever a profile field commits a change (Enter / blur). Three phases
  // so the motion is directional: it rises in from below ("hidden" starting
  // offset) and keeps drifting upward while fading out ("leaving" offset).
  const [savedPhase, setSavedPhase] = useState<"hidden" | "shown" | "leaving">("hidden");
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showSavedToast = () => {
    if (savedTimer.current) clearTimeout(savedTimer.current);
    setSavedPhase("shown");
    savedTimer.current = setTimeout(() => {
      setSavedPhase("leaving");
      // Reset to the below-the-edge start once the fade-out finished, so the
      // next save rises in from the bottom again (invisible: opacity 0 → 0).
      savedTimer.current = setTimeout(() => setSavedPhase("hidden"), 220);
    }, 2000);
  };

  // Top fade over the scrolling page so rows dissolve under the title row
  // instead of cutting sharply (same recipe as the medical alerts feed).
  const [contentScrolled, setContentScrolled] = useState(false);

  useEffect(() => {
    if (isOpen) {
      if (unmountTimer.current) clearTimeout(unmountTimer.current);
      setPage(initialPage);
      setMounted(true);
      // Double rAF: the panel must commit its hidden state before the
      // transition to visible starts, or the browser skips the animation.
      requestAnimationFrame(() => requestAnimationFrame(() => setVisible(true)));
    } else {
      setVisible(false);
      setSavedPhase("hidden");
      unmountTimer.current = setTimeout(() => setMounted(false), 320);
    }
    return () => {
      if (unmountTimer.current) clearTimeout(unmountTimer.current);
      if (savedTimer.current) clearTimeout(savedTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- defaultPage only matters at the open transition
  }, [isOpen]);

  // Escape closes; focus moves into the dialog on open.
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented ||
        document.querySelector('[data-shortcut-modal="shortcuts"]')) return;
      // Close an open shared select/dropdown before dismissing the settings
      // dialog itself, matching the pre-UI settings shell behavior.
      if (document.querySelector(".dshWorkspacePortal [role='listbox'], .dshWorkspacePortal [role='dialog']")) {
        event.preventDefault();
        event.stopPropagation();
        document.body.dispatchEvent(new PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          pointerType: "mouse",
        }));
        return;
      }
      onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    panelRef.current?.focus();
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!mounted || typeof document === "undefined") return null;

  return createPortal(
    <SharedPortalProvider>
    <div className="dshSettingsControl dshDesktopSettingsOverlay">
    {/* Host shortcut and prompt dialogs open above this panel at z-index 1000. */}
    <div dir={direction} className="fixed inset-0 z-[990] flex items-center justify-center p-4" role="presentation" data-dsh-settings-overlay="">
      {/* Backdrop — dark-mode modal reference uses black at 70%. */}
      <button
        type="button"
        aria-label="关闭设置"
        tabIndex={-1}
        onClick={onClose}
        className={cx(
          "absolute inset-0 cursor-default bg-black/45 backdrop-blur-xs transition-opacity duration-300 ease-out",
          visible ? "opacity-100" : "opacity-0",
        )}
      />

      {/* Animated wrapper — carries the open/close transition for the panel
          AND the saved toast, which straddles the panel's bottom edge and so
          must live outside the panel's overflow-clip. */}
      <div
        className={cx(
          "relative",
          // Kept light on purpose: an 8px blur over the full 871×614 panel
          // forces a huge re-filter every frame of the scale-down, which is
          // what made the close stutter. 4px + GPU promotion stays smooth.
          "transform-gpu transition-[opacity,transform,filter] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] will-change-[opacity,transform,filter]",
          visible ? "scale-100 opacity-100 blur-0" : "scale-[0.85] opacity-0 blur-[4px]",
        )}
      >
      {/* Panel */}
      <div
        ref={panelRef}
        role="dialog"
        data-shortcut-modal="settings"
        aria-modal="true"
        aria-label="设置"
        tabIndex={-1}
        className={cx(
          "relative flex h-[640px] max-h-[calc(100dvh-28px)] w-[900px] max-w-[calc(100vw-24px)]",
          "overflow-clip rounded-3xl bg-background-primary-default shadow-2xl ring-1 ring-border-button-default/60 outline-none",
        )}
      >
        {/* Nav rail — unified borderless tonal surface */}
        <nav
          aria-label="设置分类"
          className="flex w-14 shrink-0 flex-col gap-5 overflow-y-auto bg-background-secondary-default/55 p-3 sm:w-52 lg:w-60"
        >
          <div className="hidden px-2.5 pt-1 sm:block">
            <p className="text-body-2-semibold text-text-primary">偏好设置</p>
            <p className="text-caption-1-regular text-text-tertiary">LUOKUI Ai 工作台</p>
          </div>

          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="flex w-full flex-col gap-1">
              <span className="hidden px-2.5 pb-0.5 text-caption-1-medium text-text-tertiary sm:block">
                {group.label}
              </span>
              <div className="flex w-full flex-col gap-0.5">
                {group.items
                  .filter((item) => item.page !== "marketplace" || marketplace != null)
                  .filter((item) => item.page !== "general" || general != null)
                  .filter((item) => item.page !== "tools" || tools != null)
                  .map((item) => {
                    const selected = item.page !== undefined && item.page === page;
                    return (
                      <button
                        key={`${group.label}:${item.label}`}
                        type="button"
                        aria-label={item.label}
                        title={item.label}
                        aria-current={selected ? "page" : undefined}
                        onClick={
                          item.page
                            ? () => {
                                setPage(item.page!);
                                setContentScrolled(false);
                              }
                            : undefined
                        }
                        className={cx(
                          "flex h-9 w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl px-2.5 text-start sm:justify-start",
                          "outline-none transition-colors duration-150 ease focus-visible:ring-2 focus-visible:ring-border-focus-ring",
                          selected
                            ? "bg-accent-500/12 text-accent-700 dark:bg-accent-400/16 dark:text-accent-300"
                            : "text-text-secondary hover:bg-background-primary-default/70 hover:text-text-primary",
                        )}
                      >
                        <item.icon
                          className={cx(
                            "size-[18px] shrink-0",
                            selected
                              ? "text-accent-600 dark:text-accent-300"
                              : "text-foreground-icon-secondary",
                          )}
                          aria-hidden
                        />
                        <span
                          className={cx(
                            "hidden truncate text-body-2-medium sm:block",
                            selected
                              ? "text-accent-700 dark:text-accent-300"
                              : "text-text-secondary",
                          )}
                        >
                          {item.label}
                        </span>
                      </button>
                    );
                  })}
              </div>
            </div>
          ))}
        </nav>

        {/* Content pane — fixed title row, scrollable page below */}
        <div className="flex min-w-0 flex-1 flex-col">
          {page === "marketplace" && marketplace != null ? marketplace : <>
          <div
            className={cx(
              "flex shrink-0 items-start justify-between gap-3 px-4 pt-6 sm:px-7 sm:pt-7",
              page === "storage" ? "pb-2" : "pb-3.5",
            )}
          >
            <div className="min-w-0">
              <h2 className="text-title-2-semibold text-text-primary">{PAGE_TITLES[page]}</h2>
              <p className="mt-0.5 text-caption-1-regular text-text-tertiary">
                {PAGE_DESCRIPTIONS[page]}
              </p>
            </div>
            <button
              type="button"
              aria-label="关闭设置"
              onClick={onClose}
              className={cx(
                "flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full",
                "bg-background-tertiary-default text-foreground-icon-secondary",
                "transition-colors duration-150 ease hover:bg-background-tertiary-hover hover:text-text-primary",
                "outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring",
              )}
            >
              <RiCloseLine className="size-4" aria-hidden />
            </button>
          </div>
          <div className="relative min-h-0 flex-1">
            <div
              className="h-full overflow-y-auto px-4 pb-7 sm:px-7"
              onScroll={(e) => setContentScrolled(e.currentTarget.scrollTop > 0)}
            >
              {page === "profile" ? (
                <SettingsProfile onSaved={showSavedToast} />
              ) : page === "appearance" ? (
                <SettingsAppearance theme={theme} onSaved={showSavedToast} />
              ) : page === "storage" ? (
                <SettingsStorage />
              ) : page === "tools" ? tools : general}
            </div>
            {/* Progressive top fade — eases in once the page is scrolled so
                content dissolves under the title row instead of hard-cutting. */}
            <div
              aria-hidden
              className={cx(
                "pointer-events-none absolute inset-x-0 top-0 h-10 bg-linear-to-b from-background-primary-default to-transparent",
                "transition-opacity duration-200 ease-out",
                contentScrolled ? "opacity-100" : "opacity-0",
              )}
            />
          </div>
          </>}
        </div>
      </div>

      {/* Saved toast — straddles the panel's bottom edge, half in / half out. */}
      <div
        aria-live="polite"
        className={cx(
          "pointer-events-none absolute bottom-0 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5",
          "rounded-full bg-background-primary-default py-1.5 pe-3 ps-2 shadow-lg ring-1 ring-border-button-default/60",
          "transition-[opacity,transform,filter] duration-200 ease-out",
          savedPhase === "shown" && "translate-y-1/2 opacity-100 scale-100 blur-0",
          savedPhase === "hidden" && "translate-y-[calc(50%+12px)] opacity-0 scale-90 blur-[2px]",
          savedPhase === "leaving" && "translate-y-[calc(50%-10px)] opacity-0 scale-90 blur-[2px]",
        )}
      >
        <RiCheckboxCircleFill className="size-4 shrink-0 text-accent-600 dark:text-accent-400" aria-hidden />
        <span className="text-body-2-medium whitespace-nowrap text-text-primary">已保存设置</span>
      </div>
      </div>
    </div>
    </div>
    </SharedPortalProvider>,
    document.body,
  );
}
