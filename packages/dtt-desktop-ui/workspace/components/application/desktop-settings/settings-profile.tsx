"use client";

import { useTemplateCopy } from "@/components/foundations/template-copy/template-copy";

import { useRef, useState, type ComponentProps } from "react";
import { CalendarDate } from "@internationalized/date";
import { RiCalendarLine, RiExternalLinkLine, RiLogoutCircleLine, RiMailLine } from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import { DatePicker } from "@/components/base/date-picker/date-picker";
import { Input } from "@/components/base/input/input";
import { Switch } from "@/components/base/switch/switch";
import { cx } from "@/utils/cx";
import {
  SettingsCard,
  SettingsRow,
  SettingsValueField,
} from "./settings-rows";

/**
 * Figma source: Board UI → "Settings/Profile" (node 4081:13943), the right
 * pane of the settings modal.
 *
 * Two cards, 24px apart:
 *   1. identity   Email / First name / Last name as editable design-system
 *                 Inputs (small, 202px — mail icon on Email), Date of birth
 *                 (white date-picker trigger, 202px)
 *   2. account    BoardUI account → "Manage", Public profile toggle (on),
 *                 Device ID (muted, truncated), Log out from all devices.
 */

function formatBirthDate(date: CalendarDate) {
  return `${date.year}年${date.month}月${date.day}日`;
}

/**
 * Design-system Input that commits on Enter / blur: Enter just blurs the
 * field, and blur fires `onSaved` only when the value actually changed since
 * the last commit — so clicking in and out without typing stays silent.
 */
function SavableInput({
  initialValue,
  onSaved,
  ...inputProps
}: { initialValue: string; onSaved?: () => void } & Omit<
  ComponentProps<typeof Input>,
  "value" | "onChange" | "defaultValue"
>) {
  const localize = useTemplateCopy();
  const [value, setValue] = useState(initialValue);
  const committed = useRef(initialValue);

  return localize((
    <Input
      size="small"
      {...inputProps}
      value={value}
      onChange={setValue}
      onKeyDown={(event) => {
        if (event.key === "Enter") (event.target as HTMLElement).blur();
      }}
      onBlur={() => {
        if (value !== committed.current) {
          committed.current = value;
          onSaved?.();
        }
      }}
      className={cx("w-full shrink-0 sm:w-[220px]", inputProps.className)}
    />
  ));
}

export function SettingsProfile({ onSaved }: { onSaved?: () => void } = {}) {
  const localize = useTemplateCopy();
  const [birthDate, setBirthDate] = useState<CalendarDate>(new CalendarDate(1997, 7, 28));
  const [birthOpen, setBirthOpen] = useState(false);
  const birthTriggerRef = useRef<HTMLButtonElement>(null);
  const [publicProfile, setPublicProfile] = useState(true);

  return localize((
    <div className="flex w-full flex-col gap-6">
      <SettingsCard>
        <SettingsRow label="工作邮箱">
          <SavableInput
            aria-label="工作邮箱"
            type="email"
            leadingIcon={RiMailLine}
            initialValue="luokuiai@luokui.ai"
            onSaved={onSaved}
          />
        </SettingsRow>
        <SettingsRow label="显示名称">
          <SavableInput aria-label="显示名称" initialValue="卢晓" onSaved={onSaved} />
        </SettingsRow>
        <SettingsRow label="所属部门">
          <SavableInput
            aria-label="所属部门"
            initialValue="政企 AI 产品与交付部"
            onSaved={onSaved}
          />
        </SettingsRow>
        <SettingsRow label="出生日期">
          <button
            ref={birthTriggerRef}
            type="button"
            onClick={() => setBirthOpen((o) => !o)}
            className="flex h-8 w-full shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-background-primary-default/85 px-2.5 shadow-2xs transition-colors duration-150 ease hover:bg-background-primary-default outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring sm:w-[220px]"
          >
            <RiCalendarLine className="size-4 shrink-0 text-foreground-icon-secondary" aria-hidden />
            <span className="text-body-2-regular whitespace-nowrap text-text-primary tabular-nums">
              {formatBirthDate(birthDate)}
            </span>
          </button>
          <DatePicker
            aria-label="出生日期"
            triggerRef={birthTriggerRef}
            isOpen={birthOpen}
            onOpenChange={setBirthOpen}
            value={birthDate}
            onChange={(next) => {
              if (next) {
                setBirthDate(next);
                onSaved?.();
              }
            }}
          />
        </SettingsRow>
      </SettingsCard>

      <SettingsCard>
        <SettingsRow label="LUOKUI Ai 企业账号" description="统一身份认证已绑定">
          <Button variant="secondary" size="small" leadingIcon={RiExternalLinkLine} onClick={onSaved}>
            管理账号
          </Button>
        </SettingsRow>
        <SettingsRow
          label="在企业通讯录展示名片"
          description="开启后，部门同事可在共享空间与订阅中查看你的职责简介"
        >
          <Switch
            aria-label="在企业通讯录展示名片"
            isSelected={publicProfile}
            onChange={(v) => {
              setPublicProfile(v);
              onSaved?.();
            }}
          />
        </SettingsRow>
        <SettingsRow label="当前设备标识">
          <SettingsValueField muted>593e2611-b9e3-44e2-1289-ab3f9d21</SettingsValueField>
        </SettingsRow>
        <SettingsRow label="安全会话控制">
          <Button variant="secondary" size="small" leadingIcon={RiLogoutCircleLine} onClick={onSaved}>
            退出其他设备
          </Button>
        </SettingsRow>
      </SettingsCard>
    </div>
  ));
}
