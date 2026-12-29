"use client";

import { RiCheckLine, RiRestartLine } from "@remixicon/react";
import {
  ACCENT_HUES,
  DEFAULT_ACCENT_HUE,
  TAILWIND_RAMPS,
  applyAccent,
  type AccentHue,
} from "@/components/application/theme/accent";
import { AccentColorPickerWell } from "@/components/application/theme/custom-color-picker";
import { useAccentSelection } from "@/components/application/theme/use-accent-selection";
import { Button } from "@/components/base/buttons/button";
import { cx } from "@/utils/cx";
import { useEffect, useState } from "react";

function useHostTheme() {
  const read = () => typeof document !== "undefined" && document.body.hasAttribute("data-ds-dark-theme") ? "dark" : "light";
  const [mode, setMode] = useState<"light" | "dark">(read);
  useEffect(() => {
    const sync = () => setMode(read());
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { attributes: true, attributeFilter: ["data-ds-dark-theme"] });
    return () => observer.disconnect();
  }, []);
  return [mode, (next: "light" | "dark") => {
    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("dsh-desktop:set-theme", { detail: { mode: next } }));
    setMode(next);
  }] as const;
}

function ThemeModeControl() {
  const [mode, setMode] = useHostTheme();
  return (
    <div className="inline-flex rounded-xl bg-background-secondary-default p-1" role="group" aria-label="界面明暗">
      {(["light", "dark"] as const).map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={mode === value}
          onClick={() => setMode(value)}
          className={cx(
            "rounded-lg px-3 py-1 text-body-2-medium transition-colors",
            mode === value ? "bg-background-primary-default text-text-primary shadow-2xs" : "text-text-secondary hover:text-text-primary",
          )}
        >
          {value === "light" ? "浅色模式" : "深色模式"}
        </button>
      ))}
    </div>
  );
}
import {
  SettingsCard,
  SettingsRow,
  SettingsSectionLabel,
} from "./settings-rows";

const FEATURED_PRESETS: { hue: AccentHue; label: string }[] = [
  { hue: "deep-teal", label: "深海青（默认）" },
  { hue: "teal", label: "碧海青" },
  { hue: "cyan", label: "清透青" },
  { hue: "blue", label: "科技蓝" },
  { hue: "indigo", label: "暮靛蓝" },
  { hue: "violet", label: "暮紫" },
  { hue: "emerald", label: "翠玉绿" },
  { hue: "orange", label: "暖杏橙" },
];

export function SettingsAppearance({ onSaved }: { onSaved?: () => void }) {
  const selection = useAccentSelection();
  const activeHue: AccentHue | null =
    selection === null
      ? DEFAULT_ACCENT_HUE
      : selection.kind === "preset"
        ? selection.hue
        : null;

  // Migrate a stored workspace accent into the host theme as soon as the
  // preference pane mounts, so its semantic tokens and native surfaces match.
  useEffect(() => {
    if (selection) applyAccent(selection, "docs_picker");
  }, []);

  const pickHue = (hue: AccentHue) => {
    applyAccent({ kind: "preset", hue }, "docs_picker");
    onSaved?.();
  };

  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-col gap-2">
        <SettingsSectionLabel>界面明暗</SettingsSectionLabel>
        <SettingsCard>
          <SettingsRow
            label="色彩模式"
            description="在浅色雾白与深海暗色工作台之间切换，全站语义令牌自动适配。"
          >
            <ThemeModeControl />
          </SettingsRow>
        </SettingsCard>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between px-1">
          <p className="text-body-2-medium text-text-secondary">品牌主题色</p>
          {selection !== null && (
            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiRestartLine}
              onClick={() => {
                applyAccent(null, "docs_picker");
                onSaved?.();
              }}
            >
              恢复默认深海青
            </Button>
          )}
        </div>

        <SettingsCard>
          <div className="flex flex-col gap-4 py-3.5">
            <div className="flex flex-wrap gap-2">
              {FEATURED_PRESETS.filter((p) => ACCENT_HUES.includes(p.hue)).map(({ hue, label }) => {
                const selected = activeHue === hue;
                const swatch = hue === "deep-teal" ? "var(--color-accent-500)" : TAILWIND_RAMPS[hue][500];
                return (
                  <button
                    key={hue}
                    type="button"
                    onClick={() => pickHue(hue)}
                    aria-pressed={selected}
                    className={cx(
                      "flex cursor-pointer items-center gap-2 rounded-full px-3 py-1.5 text-body-2-medium transition-colors",
                      "outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring",
                      selected
                        ? "bg-accent-500/14 text-accent-700 ring-1 ring-accent-500/40 dark:bg-accent-400/18 dark:text-accent-200"
                        : "bg-background-primary-default/85 text-text-secondary shadow-2xs hover:bg-background-primary-default hover:text-text-primary",
                    )}
                  >
                    <span
                      className="flex size-4 shrink-0 items-center justify-center rounded-full"
                      style={{ backgroundColor: swatch }}
                      aria-hidden
                    >
                      {selected && <RiCheckLine className="size-3 text-white" />}
                    </span>
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-separator-border/45 pt-3.5">
              <div className="flex flex-col gap-0.5">
                <span className="text-body-2-medium text-text-primary">自定义强调色</span>
                <span className="text-caption-1-regular text-text-secondary">
                  实时生成浅色与暗色工作台所需的全套语义色阶。
                </span>
              </div>
              <AccentColorPickerWell source="docs_picker" />
            </div>
          </div>
        </SettingsCard>
      </div>
    </div>
  );
}
