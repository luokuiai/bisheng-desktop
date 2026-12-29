"use client";

import { useTemplateCopy } from "@/components/foundations/template-copy/template-copy";

import type { ComponentType, ReactNode } from "react";
import { cx } from "@/utils/cx";

/**
 * Shared row chrome for the settings modal pages (Figma "Settings/Profile"
 * node 4081:13943 and "Settings/General" node 4079:13037).
 *
 * Every settings group is the same recipe:
 *   card   bg background/secondary, radius/2xl (16px), pl 12 — the left
 *          padding lives on the card so each row's bottom border stops
 *          12px short of the left edge, exactly like Figma.
 *   row    py 10 pr 10, min-height 52, 1px border/button/default under
 *          every row except the last, label left / control right.
 *   label  Body 1/Regular text/primary, optional Body 2/Regular
 *          text/secondary description underneath.
 */

type IconComponent = ComponentType<{
  className?: string;
  "aria-hidden"?: boolean | "true" | "false";
}>;

/** Grouped card — rows divide themselves with borders that respect pl-12. */
export function SettingsCard({ className, children }: { className?: string; children: ReactNode }) {
  const localize = useTemplateCopy();
  return localize((
    <div
      className={cx(
        "flex w-full flex-col rounded-2xl bg-background-secondary-default/50 px-3.5",
        className,
      )}
    >
      {children}
    </div>
  ));
}

/** Muted 13px section heading above a card. */
export function SettingsSectionLabel({ className, children }: { className?: string; children: ReactNode }) {
  const localize = useTemplateCopy();
  return localize((
    <p className={cx("w-full px-1 text-body-2-medium text-text-secondary", className)}>{children}</p>
  ));
}

/** One label + control row. Rows separate themselves softly; the last has no border. */
export function SettingsRow({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children?: ReactNode;
}) {
  const localize = useTemplateCopy();
  return localize((
    <div
      className={cx(
        "flex min-h-[52px] w-full flex-wrap items-center justify-between gap-2.5 py-3 sm:flex-nowrap sm:gap-3",
        "border-b border-separator-border/45 last:border-b-0",
      )}
    >
      <div className="flex min-w-[180px] flex-1 flex-col gap-0.5">
        <p className="text-body-2-medium text-text-primary">{label}</p>
        {description && (
          <p className="text-caption-1-regular text-text-secondary">{description}</p>
        )}
      </div>
      {children}
    </div>
  ));
}

export function SettingsValueField({
  icon: Icon,
  children,
  muted = false,
  className,
}: {
  icon?: IconComponent;
  children: ReactNode;
  /** Secondary text color (e.g. the truncated Device ID). */
  muted?: boolean;
  className?: string;
}) {
  const localize = useTemplateCopy();
  return localize((
    <div
      className={cx(
        "flex h-8 w-full shrink-0 items-center gap-0.5 rounded-xl bg-background-primary-default/80 px-2.5 sm:w-[216px]",
        className,
      )}
    >
      {Icon && <Icon className="size-4 shrink-0 text-foreground-icon-secondary" aria-hidden />}
      <span
        className={cx(
          "truncate ps-0.5 text-body-2-regular tabular-nums",
          muted ? "text-text-secondary" : "text-text-primary",
        )}
      >
        {children}
      </span>
    </div>
  ));
}
