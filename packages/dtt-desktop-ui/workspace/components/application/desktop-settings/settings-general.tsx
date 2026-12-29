"use client";

import { useTemplateCopy } from "@/components/foundations/template-copy/template-copy";

import { useState } from "react";
import { Button } from "@/components/base/buttons/button";
import { Select, SelectItem } from "@/components/base/select/select";
import { Switch } from "@/components/base/switch/switch";
import { PlanArtFlame } from "./plan-art-flame";
import {
  SettingsCard,
  SettingsRow,
  SettingsSectionLabel,
} from "./settings-rows";

/**
 * Figma source: Board UI → "Settings/General" (node 4079:13037), the right
 * pane of the settings modal. Taller than the 614px modal, so the pane
 * scrolls within the shell.
 *
 * Sections, 24px apart:
 *   plan          "Current plan" chip, Ultra $149/mo, upgrade button, and the
 *                 artwork bleeding off the right edge under a radial fade
 *                 into the card background.
 *   limits        single row with a "Manage limits" button.
 *   pull requests two select rows (Review provider / PR destination).
 *   notifications four toggle rows, only "Critical requests" on by default.
 */

/** Compact white select trigger (h 32, radius/lg) per the Figma rows. */
const SELECT_TRIGGER = "h-8 w-auto gap-1 rounded-lg px-2.5 py-1.5";

export function SettingsGeneral({
  planArtSrc,
  onSaved,
}: {
  planArtSrc?: string;
  onSaved?: () => void;
}) {
  const localize = useTemplateCopy();
  const [quotaExpanded, setQuotaExpanded] = useState(false);
  const [defaultModel, setDefaultModel] = useState("luokui-pro");
  const [linkTarget, setLinkTarget] = useState("inside");
  const [searchScope, setSearchScope] = useState("joined");
  const [toggles, setToggles] = useState({
    critical: true,
    system: true,
    sound: false,
    subscriptionAlert: true,
  });

  const setToggle = (key: keyof typeof toggles) => (value: boolean) => {
    setToggles((t) => ({ ...t, [key]: value }));
    onSaved?.();
  };

  return localize((
    <div className="flex w-full flex-col gap-6">
      {/* Current Plan Hero */}
      <div className="relative w-full overflow-hidden rounded-2xl bg-background-secondary-default/60">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 end-0 w-[68%] sm:w-[58%] [mask-image:linear-gradient(to_left,black_50%,transparent_100%)] rtl:[mask-image:linear-gradient(to_right,black_50%,transparent_100%)]"
        >
          <PlanArtFlame
            src={planArtSrc}
            className="size-full"
          />
        </div>

        <div className="relative flex flex-col gap-3 p-4 sm:p-5">
          <div className="flex flex-col gap-2">
            <span className="inline-flex w-fit items-center rounded-full bg-accent-500/12 px-2.5 py-0.5 text-caption-1-medium text-accent-700 dark:bg-accent-400/18 dark:text-accent-300">
              当前版本
            </span>
            <div className="flex flex-col gap-0.5">
              <p className="text-headline-medium text-text-primary">LUOKUI Ai 企业旗舰版</p>
              <p className="text-body-2-regular text-text-secondary tabular-nums">
                团队共享算力池 · 本月额度充足（已使用 28%）
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="small"
              onClick={() => setQuotaExpanded((v) => !v)}
            >
              {quotaExpanded ? "收起配额详情" : "查看用量配额"}
            </Button>
          </div>

          {quotaExpanded && (
            <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-3">
              {[
                { label: "对话与文档推理", value: "28%", detail: "本月已用 14.2M / 50M" },
                { label: "图像工作台生成", value: "42 / 300 张", detail: "企业团队共享额度" },
                { label: "自动订阅与扫描", value: "128 / 500 次", detail: "每日凌晨自动刷新" },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex flex-col gap-0.5 rounded-xl bg-background-primary-default/85 p-3 shadow-2xs"
                >
                  <span className="text-caption-1-regular text-text-tertiary">{item.label}</span>
                  <span className="text-body-medium text-text-primary tabular-nums">{item.value}</span>
                  <span className="text-caption-1-regular text-text-secondary">{item.detail}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Workspace Preferences */}
      <div className="flex w-full flex-col gap-2">
        <SettingsSectionLabel>工作台偏好</SettingsSectionLabel>
        <SettingsCard>
          <SettingsRow
            label="默认对话模型"
            description="新建聊天与日常文档分析时优先启用的模型"
          >
            <Select
              aria-label="默认对话模型"
              selectedKey={defaultModel}
              onSelectionChange={(k) => {
                setDefaultModel(String(k));
                onSaved?.();
              }}
              triggerClassName={SELECT_TRIGGER}
            >
              <SelectItem id="luokui-pro">LUOKUI Pro 4.0（推荐）</SelectItem>
              <SelectItem id="deepseek-r1">DeepSeek R1 私有化</SelectItem>
              <SelectItem id="qwen-ent">Qwen 3 企业版</SelectItem>
            </Select>
          </SettingsRow>
          <SettingsRow
            label="外部链接打开方式"
            description="设置点击订阅原文或外链卡片时的打开位置"
          >
            <Select
              aria-label="外部链接打开方式"
              selectedKey={linkTarget}
              onSelectionChange={(k) => {
                setLinkTarget(String(k));
                onSaved?.();
              }}
              triggerClassName={SELECT_TRIGGER}
            >
              <SelectItem id="inside">在 LUOKUI Ai 窗口内打开</SelectItem>
              <SelectItem id="browser">在系统默认浏览器中打开</SelectItem>
            </Select>
          </SettingsRow>
          <SettingsRow
            label="默认资料检索范围"
            description="在 AI 对话中提问时默认覆盖的知识空间"
          >
            <Select
              aria-label="默认资料检索范围"
              selectedKey={searchScope}
              onSelectionChange={(k) => {
                setSearchScope(String(k));
                onSaved?.();
              }}
              triggerClassName={SELECT_TRIGGER}
            >
              <SelectItem id="joined">仅当前加入的空间</SelectItem>
              <SelectItem id="all">全部可见知识空间</SelectItem>
            </Select>
          </SettingsRow>
        </SettingsCard>
      </div>

      {/* Notifications */}
      <div className="flex w-full flex-col gap-2">
        <SettingsSectionLabel>消息与通知</SettingsSectionLabel>
        <SettingsCard>
          <SettingsRow
            label="关键审批与敏感确认"
            description="Bot 执行高敏写操作或订阅命中敏感内容审查时通知我"
          >
            <Switch
              aria-label="关键审批与敏感确认"
              isSelected={toggles.critical}
              onChange={setToggle("critical")}
            />
          </SettingsRow>
          <SettingsRow
            label="任务完成桌面通知"
            description="自动化任务或看板长任务执行完成后发送系统通知"
          >
            <Switch
              aria-label="任务完成桌面通知"
              isSelected={toggles.system}
              onChange={setToggle("system")}
            />
          </SettingsRow>
          <SettingsRow
            label="完成提示音"
            description="长文本生成或图像工作台出图完成时播放轻柔提示音"
          >
            <Switch
              aria-label="完成提示音"
              isSelected={toggles.sound}
              onChange={setToggle("sound")}
            />
          </SettingsRow>
          <SettingsRow
            label="重点订阅资讯提醒"
            description="关注频道命中预设关键词时在客户端左侧显示未读提醒"
          >
            <Switch
              aria-label="重点订阅资讯提醒"
              isSelected={toggles.subscriptionAlert}
              onChange={setToggle("subscriptionAlert")}
            />
          </SettingsRow>
        </SettingsCard>
      </div>
    </div>
  ));
}
