"use client";

import { useTemplateCopy } from "@/components/foundations/template-copy/template-copy";

import { useEffect, useState } from "react";
import { Button } from "@/components/base/buttons/button";
import { Select, SelectItem } from "@luokui/ui/components/base/select/select.tsx";
import { Switch } from "@/components/base/switch/switch";
import {
  SettingsCard,
  SettingsRow,
  SettingsSectionLabel,
} from "./settings-rows";

const SELECT_TRIGGER = "h-8 w-auto gap-1 rounded-lg px-2.5 py-1.5";

type GeneralSettings = {
  permission: string;
  actionCards: boolean;
  performanceUsage: string;
  transcriptView: string;
  collapseTiming: string;
  foldedReplies: string;
  developerTools: boolean;
  busyEnter: string;
  linkOpening: string;
};

const DEFAULT_SETTINGS: GeneralSettings = {
  permission: "workspace-write",
  actionCards: true,
  performanceUsage: "compact",
  transcriptView: "standard",
  collapseTiming: "completion",
  foldedReplies: "all",
  developerTools: false,
  busyEnter: "queue",
  linkOpening: "sidebar",
};

export function SettingsGeneral({
  onSaved,
}: {
  planArtSrc?: string;
  onSaved?: () => void;
}) {
  const localize = useTemplateCopy();
  const [settings, setSettings] = useState<GeneralSettings>(DEFAULT_SETTINGS);
  const [version, setVersion] = useState("");

  useEffect(() => {
    const carrier = (window as typeof window & {
      dshDesktopEnterprise?: { settingsInfo?: () => Promise<{ desktopVersion?: string }> };
      dshDesktop?: { settingsInfo?: () => Promise<{ desktopVersion?: string }> };
    });
    const info = carrier.dshDesktopEnterprise?.settingsInfo ?? carrier.dshDesktop?.settingsInfo;
    let disposed = false;
    void Promise.resolve(info?.())
      .then((value) => {
        if (!disposed && value && typeof value.desktopVersion === "string" && value.desktopVersion.trim()) {
          setVersion(value.desktopVersion.trim());
        }
      })
      .catch(() => {});
    return () => { disposed = true; };
  }, []);

  const update = <K extends keyof GeneralSettings>(key: K, value: GeneralSettings[K]) => {
    setSettings((current) => ({ ...current, [key]: value }));
    onSaved?.();
  };

  return localize((
    <div className="flex w-full flex-col gap-6">
      <div className="flex w-full flex-col gap-2">
        <SettingsSectionLabel>会话偏好</SettingsSectionLabel>
        <SettingsCard>
          <SettingsRow label="会话默认权限" description="选择新会话的默认权限模式">
            <Select
              aria-label="会话默认权限"
              selectedKey={settings.permission}
              onSelectionChange={(key) => update("permission", String(key))}
              triggerClassName={SELECT_TRIGGER}
            >
              <SelectItem id="read-only">仅可查看</SelectItem>
              <SelectItem id="workspace-write">工作区内修改</SelectItem>
              <SelectItem id="full-access">完全权限</SelectItem>
            </Select>
          </SettingsRow>
          <SettingsRow label="个性化推荐" description="针对你对工作台的个性化需求，在回答下方展示推荐卡片">
            <Switch
              aria-label="个性化推荐"
              isSelected={settings.actionCards}
              onChange={(value) => update("actionCards", value)}
            />
          </SettingsRow>
          <SettingsRow label="性能与用量" description="选择性能与用量信息展示的详细程度">
            <Select
              aria-label="性能与用量"
              selectedKey={settings.performanceUsage}
              onSelectionChange={(key) => update("performanceUsage", String(key))}
              triggerClassName={SELECT_TRIGGER}
            >
              <SelectItem id="compact">简洁</SelectItem>
              <SelectItem id="detailed">详细</SelectItem>
            </Select>
          </SettingsRow>
          <SettingsRow label="工作步骤展示" description="选择希望看到多少工具调用细节">
            <Select
              aria-label="工作步骤展示"
              selectedKey={settings.transcriptView}
              onSelectionChange={(key) => update("transcriptView", String(key))}
              triggerClassName={SELECT_TRIGGER}
            >
              <SelectItem id="compact">简洁</SelectItem>
              <SelectItem id="standard">标准</SelectItem>
              <SelectItem id="detailed">详细</SelectItem>
              <SelectItem id="verbose">完全展开</SelectItem>
            </Select>
          </SettingsRow>
          <SettingsRow label="工作步骤收起时机" description="选择何时自动收起工作步骤">
            <Select
              aria-label="工作步骤收起时机"
              selectedKey={settings.collapseTiming}
              onSelectionChange={(key) => update("collapseTiming", String(key))}
              triggerClassName={SELECT_TRIGGER}
            >
              <SelectItem id="completion">回答结束后</SelectItem>
              <SelectItem id="next-input">下次有新消息时</SelectItem>
            </Select>
          </SettingsRow>
          {settings.transcriptView !== "verbose" && (
            <SettingsRow label="收起后显示的回复" description="工作步骤收起后，保留哪些助手回复">
              <Select
                aria-label="收起后显示的回复"
                selectedKey={settings.foldedReplies}
                onSelectionChange={(key) => update("foldedReplies", String(key))}
                triggerClassName={SELECT_TRIGGER}
              >
                <SelectItem id="all">全部回复</SelectItem>
                <SelectItem id="final">仅最终回答</SelectItem>
              </Select>
            </SettingsRow>
          )}
          <SettingsRow
            label="显示代码工作视图"
            description="开启后，显示轨迹、本轮代码差异，可选择完整的 Agent 预设切换"
          >
            <Switch
              aria-label="显示代码工作视图"
              isSelected={settings.developerTools}
              onChange={(value) => update("developerTools", value)}
            />
          </SettingsRow>
        </SettingsCard>
      </div>

      <div className="flex w-full flex-col gap-2">
        <SettingsSectionLabel>交互与快捷键</SettingsSectionLabel>
        <SettingsCard>
          <SettingsRow
            label="繁忙时的发送行为"
            description="智能体运行时 Enter 键和发送按钮的行为；Cmd/Ctrl+Enter 使用另一行为"
          >
            <Select
              aria-label="繁忙时的发送行为"
              selectedKey={settings.busyEnter}
              onSelectionChange={(key) => update("busyEnter", String(key))}
              triggerClassName={SELECT_TRIGGER}
            >
              <SelectItem id="queue">排队发送</SelectItem>
              <SelectItem id="steer">插话发送</SelectItem>
            </Select>
          </SettingsRow>
          <SettingsRow label="网页链接默认打开方式" description="对话中网页链接的打开位置">
            <Select
              aria-label="网页链接默认打开方式"
              selectedKey={settings.linkOpening}
              onSelectionChange={(key) => update("linkOpening", String(key))}
              triggerClassName={SELECT_TRIGGER}
            >
              <SelectItem id="sidebar">应用内侧边栏</SelectItem>
              <SelectItem id="new-tab">默认浏览器</SelectItem>
            </Select>
          </SettingsRow>
          <SettingsRow label="快捷键" description="查看和编辑当前可用的快捷键和输入操作">
            <Button variant="secondary" size="small" onClick={onSaved}>
              编辑快捷键
            </Button>
          </SettingsRow>
        </SettingsCard>
      </div>

      <div className="flex w-full flex-col gap-2">
        <SettingsSectionLabel>版本与更新</SettingsSectionLabel>
        <SettingsCard>
          <SettingsRow label="当前版本">
            <span className="text-body-2-regular tabular-nums text-text-secondary">
              {version ? (version.startsWith("v") ? version : `v${version}`) : "—"}
            </span>
          </SettingsRow>
        </SettingsCard>
      </div>
    </div>
  ));
}
