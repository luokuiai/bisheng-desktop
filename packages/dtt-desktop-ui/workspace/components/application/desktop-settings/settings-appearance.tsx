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
import { Select, SelectItem } from "@luokui/ui/components/base/select/select.tsx";
import { cx } from "@/utils/cx";
import { useEffect, useState } from "react";
import {
  SettingsCard,
  SettingsRow,
  SettingsSectionLabel,
} from "./settings-rows";

const SELECT_TRIGGER = "h-8 w-auto gap-1 rounded-lg px-2.5 py-1.5";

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
export type AppearanceTheme = {
  preference: ThemePreference;
  fontSizes: Readonly<Record<"text" | "code" | "terminal", number>>;
};

const THEME_PREFERENCE_KEY = "luokui-ai:theme-preference";

type ThemePreference = "light" | "dark" | "system";

function readThemePreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(THEME_PREFERENCE_KEY);
    if (stored === "light" || stored === "dark" || stored === "system") return stored;
  } catch {
    // Ignore unavailable storage and infer from the current theme.
  }
  if (typeof document !== "undefined" && document.body.hasAttribute("data-ds-dark-theme")) return "dark";
  return "system";
}

function useThemePreference(theme?: AppearanceTheme) {
  const [preference, setPreference] = useState<ThemePreference>(readThemePreference);

  useEffect(() => {
    const apply = () => {
      const next = readThemePreference();
      setPreference(next);
    };
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    media?.addEventListener?.("change", apply);
    return () => media?.removeEventListener?.("change", apply);
  }, []);

  const setMode = (next: ThemePreference) => {
    if (theme) {
      window.dispatchEvent(new CustomEvent("dsh-desktop:set-theme", { detail: { mode: next } }));
      return;
    }
    setPreference(next);
    try {
      window.localStorage.setItem(THEME_PREFERENCE_KEY, next);
    } catch {
      // The current session still follows the selected preference.
    }
    const dark = next === "dark" || (next === "system" && window.matchMedia?.("(prefers-color-scheme: dark)").matches);
    window.dispatchEvent(new CustomEvent("dsh-desktop:set-theme", { detail: { mode: dark ? "dark" : "light" } }));
  };

  return [theme?.preference ?? preference, setMode] as const;
}

const FONT_SIZE_FIELDS = [
  { key: "text", label: "字号大小", description: "仅影响会话内容的字号", variable: "--dsh-content-font-size", min: 10, max: 22, defaultValue: 14 },
  { key: "code", label: "代码字号", description: "用于代码块、行内代码与工具输出", variable: "--dsh-code-font-size", min: 10, max: 16, defaultValue: 11 },
  { key: "terminal", label: "终端字号", description: "用于侧栏终端", variable: "--dsh-terminal-font-size", min: 10, max: 20, defaultValue: 13 },
] as const;

const FONT_SIZE_STORAGE_KEY = "luokui-ai:font-sizes";

function readFontSizes(): Record<string, string> {
  try {
    const stored = JSON.parse(window.localStorage.getItem(FONT_SIZE_STORAGE_KEY) ?? "{}") as unknown;
    if (stored && typeof stored === "object" && !Array.isArray(stored)) {
      return Object.fromEntries(
        FONT_SIZE_FIELDS.map((field) => {
          const value = (stored as Record<string, unknown>)[field.key];
          return [field.key, typeof value === "string" ? value : String(field.defaultValue)];
        }),
      );
    }
  } catch {
    // Fall back to the defaults when storage is unavailable.
  }
  return Object.fromEntries(FONT_SIZE_FIELDS.map((field) => [field.key, String(field.defaultValue)]));
}

export function SettingsAppearance({ onSaved, theme }: { onSaved?: () => void; theme?: AppearanceTheme }) {
  const selection = useAccentSelection();
  const activeHue: AccentHue | null =
    selection === null
      ? DEFAULT_ACCENT_HUE
      : selection.kind === "preset"
        ? selection.hue
        : null;
  const [themePreference, setThemePreference] = useThemePreference(theme);
  const [fontSizes, setFontSizes] = useState<Record<string, string>>(readFontSizes);

  useEffect(() => {
    if (selection) applyAccent(selection, "docs_picker");
  }, []);

  useEffect(() => {
    if (theme) return;
    for (const field of FONT_SIZE_FIELDS) {
      document.documentElement.style.setProperty(field.variable, `${fontSizes[field.key] ?? field.defaultValue}px`);
    }
  }, [fontSizes, theme]);

  const pickHue = (hue: AccentHue) => {
    applyAccent({ kind: "preset", hue }, "docs_picker");
    onSaved?.();
  };

  const setFontSize = (key: string, value: string) => {
    if (theme) {
      window.dispatchEvent(new CustomEvent("dsh-desktop:set-font-size", { detail: { role: key, px: Number(value) } }));
      return;
    }
    const next = { ...fontSizes, [key]: value };
    setFontSizes(next);
    try {
      window.localStorage.setItem(FONT_SIZE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Keep the current session value when storage is unavailable.
    }
    onSaved?.();
  };

  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex w-full flex-col gap-2">
        <SettingsSectionLabel>外观模式</SettingsSectionLabel>
        <SettingsCard>
          <SettingsRow label="外观" description="选择界面明暗模式">
            <div className="inline-flex rounded-xl bg-background-secondary-default p-1" role="group" aria-label="外观">
              {(["light", "dark", "system"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={themePreference === value}
                  onClick={() => setThemePreference(value)}
                  className={cx(
                    "rounded-lg px-3 py-1 text-body-2-medium transition-colors",
                    themePreference === value
                      ? "bg-background-primary-default text-text-primary shadow-2xs"
                      : "text-text-secondary hover:text-text-primary",
                  )}
                >
                  {value === "light" ? "浅色" : value === "dark" ? "深色" : "跟随系统"}
                </button>
              ))}
            </div>
          </SettingsRow>
        </SettingsCard>
      </div>

      <div className="flex w-full flex-col gap-2">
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
              {FEATURED_PRESETS.filter((preset) => ACCENT_HUES.includes(preset.hue)).map(({ hue, label }) => {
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

      <div className="flex w-full flex-col gap-2">
        <SettingsSectionLabel>字号</SettingsSectionLabel>
        <SettingsCard>
          {FONT_SIZE_FIELDS.map((field) => (
            <SettingsRow key={field.key} label={field.label} description={field.description}>
              <Select
                aria-label={field.label}
                selectedKey={String(theme?.fontSizes[field.key] ?? fontSizes[field.key] ?? field.defaultValue)}
                onSelectionChange={(key) => { if (key != null) setFontSize(field.key, String(key)); }}
                triggerClassName={SELECT_TRIGGER}
              >
                {Array.from({ length: field.max - field.min + 1 }, (_, index) => {
                  const value = String(field.min + index);
                  return <SelectItem key={value} id={value}>{value} px</SelectItem>;
                })}
              </Select>
            </SettingsRow>
          ))}
        </SettingsCard>
      </div>
    </div>
  );
}
