"use client";

import { useTemplateCopy } from "@/components/foundations/template-copy/template-copy";

import { useState, type ReactNode } from "react";
import { RiAddLine, RiMoreFill } from "@remixicon/react";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { PillTab, PillTabList } from "@/components/base/tabs/pill-tab";
import {
  Dropdown,
  DropdownGroup,
  DropdownItem,
  DropdownPopover,
  DropdownTrigger,
} from "@luokui/ui/components/base/dropdown/dropdown.tsx";
import { Switch } from "@/components/base/switch/switch";
import { ChevronUpDownSmall } from "@/components/foundations/icons/chevrons";
import { cx } from "@/utils/cx";
import { SettingsCard, SettingsRow, SettingsSectionLabel } from "./settings-rows";

/**
 * The settings modal's Tools page — MCP server management, structured after
 * the classic tools/servers settings layout: a scope switcher (per-project
 * pills), an Authentication toggle, the selected scope's server list, an
 * empty-state Team section, and the global Plugin servers.
 *
 * No Figma frame for this page — composed from the settings modal's own
 * recipes (SettingsCard/SettingsRow chrome, Switch, secondary Buttons, the
 * dropdown menu pattern) plus page-local pieces that follow the system:
 * icon tiles use the inbox-feed swatch pairs (bg-*-200 / text-*-700), the
 * status dot is ringed with the card background like the sidebar's badge
 * treatments, and the expandable tool list reuses the grid-rows grow
 * transition from the Storage table.
 */

/* ------------------------------------------------------------------- data */

type ServerStatus = "connected" | "error";

interface McpServer {
  id: string;
  name: string;
  /** Letter tile — bg/text pair from the swatch palette. */
  initial: string;
  tileClass: string;
  status: ServerStatus;
  /** e.g. "已启用 26 个工具、1 个提示词和 104 个资源" */
  summary?: string;
  /** Names revealed by the expander chevron. */
  tools?: string[];
}

const SERVERS: Record<string, McpServer> = {
  kb: {
    id: "kb",
    name: "企业知识空间检索",
    initial: "知",
    tileClass: "bg-accent-500/15 text-accent-700 dark:bg-accent-400/20 dark:text-accent-200",
    status: "connected",
    summary: "已启用 8 项文档检索与权限过滤能力",
    tools: ["search_docs", "get_doc_outline", "list_spaces", "cite_chunks"],
  },
  bi: {
    id: "bi",
    name: "经营语义问数引擎",
    initial: "数",
    tileClass: "bg-status-blue-background text-status-blue-text",
    status: "connected",
    summary: "已启用 6 项只读指标查询与口径说明工具",
    tools: ["query_metric", "describe_dictionary", "export_summary"],
  },
  pii: {
    id: "pii",
    name: "出域敏感信息脱敏网关",
    initial: "安",
    tileClass: "bg-status-orange-background text-status-orange-text",
    status: "connected",
    summary: "已启用 4 项实时识别与占位保护策略",
    tools: ["redact_sensitive_fields", "verify_domain_whitelist"],
  },
  im: {
    id: "im",
    name: "企微 / 飞书消息协同",
    initial: "协",
    tileClass: "bg-background-tertiary-default text-text-secondary",
    status: "error",
  },
  ppt: {
    id: "ppt",
    name: "企业公文与 PPT 引擎",
    initial: "文",
    tileClass: "bg-status-lime-background text-status-lime-text",
    status: "connected",
    summary: "已启用 5 项标准母版排版与报表导出工具",
    tools: ["build_slides", "export_workbook", "format_official_doc"],
  },
};

/** Per-scope server lists — switching a pill swaps the section below. */
const SCOPES: { id: string; label: string; servers: McpServer[] }[] = [
  { id: "global", label: "全局默认", servers: [SERVERS.kb, SERVERS.pii] },
  { id: "workspace", label: "LUOKUI Ai 工作台", servers: [SERVERS.kb, SERVERS.bi, SERVERS.ppt] },
  { id: "knowledge", label: "知识与订阅", servers: [SERVERS.kb, SERVERS.pii] },
  { id: "delivery", label: "政企交付", servers: [SERVERS.ppt, SERVERS.im] },
];

const PLUGIN_SERVERS: McpServer[] = [SERVERS.bi, SERVERS.pii, SERVERS.ppt];

/* ----------------------------------------------------------------- pieces */

/** 32px rounded letter tile with a connection dot pinned to its corner,
 *  ringed in the card background so it reads as punched-through. */
function ServerTile({ server }: { server: McpServer }) {
  const localize = useTemplateCopy();
  return localize((
    <span className="relative flex size-8 shrink-0 items-center justify-center rounded-lg">
      <span
        className={cx(
          "flex size-8 items-center justify-center rounded-lg text-body-2-medium",
          server.tileClass,
        )}
      >
        {server.initial}
      </span>
      <span
        aria-hidden
        className={cx(
          "absolute -bottom-0.5 -start-0.5 size-2.5 rounded-full ring-2 ring-background-secondary-default",
          server.status === "connected" ? "bg-green-500" : "bg-red-600",
        )}
      />
    </span>
  ));
}

/** Bare "…" row action — quieter than IconButton on the grey card, same
 *  hover language as the sidebar rows. Opens the shared dropdown menu. */
function ServerMenu({ name }: { name: string }) {
  const localize = useTemplateCopy();
  const [isOpen, setIsOpen] = useState(false);
  return localize((
    <Dropdown isOpen={isOpen} onOpenChange={setIsOpen}>
      <DropdownTrigger
        aria-label={`${name}的操作`}
        className={cx(
          "flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md",
          "text-foreground-icon-secondary outline-none transition-colors duration-150 ease",
          "hover:bg-background-secondary-hover focus-visible:ring-2 focus-visible:ring-border-focus-ring",
          isOpen && "bg-background-secondary-hover",
        )}
      >
        <RiMoreFill className="size-4 shrink-0" aria-hidden />
      </DropdownTrigger>
      <DropdownPopover aria-label={`${name}的操作`} placement="bottom end" className="w-[180px] p-2">
        <DropdownGroup>
          {["查看连接日志", "刷新工具状态", "停用此连接"].map((label) => (
            <DropdownItem key={label} onSelect={() => setIsOpen(false)} className="px-2 py-1.5">
              <span className="truncate text-body-medium whitespace-nowrap text-text-primary">{label}</span>
            </DropdownItem>
          ))}
        </DropdownGroup>
      </DropdownPopover>
    </Dropdown>
  ));
}

/** Quiet inline text action ("Logout", "Show Output"). */
function InlineAction({ children, onClick }: { children: ReactNode; onClick?: () => void }) {
  const localize = useTemplateCopy();
  return localize((
    <button
      type="button"
      onClick={onClick}
      className={cx(
        "cursor-pointer rounded-sm text-body-2-regular whitespace-nowrap text-text-tertiary",
        "outline-none transition-colors duration-150 ease",
        "hover:text-text-secondary focus-visible:ring-2 focus-visible:ring-border-focus-ring",
      )}
    >
      {children}
    </button>
  ));
}

function ServerRow({ server }: { server: McpServer }) {
  const localize = useTemplateCopy();
  const [expanded, setExpanded] = useState(false);
  return localize((
    <div className="border-b border-separator-border/45 py-2.5 pe-1 last:border-b-0">
      <div className="flex w-full items-center gap-2.5">
        <ServerTile server={server} />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <p className="truncate text-body-2-medium text-text-primary">{server.name}</p>
            <InlineAction>{server.status === "connected" ? "断开重连" : "重新授权"}</InlineAction>
          </div>
          {server.status === "connected" ? (
            <div className="flex items-center gap-1">
              <p className="truncate text-caption-1-regular text-text-secondary">{server.summary}</p>
              {server.tools && (
                <button
                  type="button"
                  aria-label={`${expanded ? "隐藏" : "显示"} ${server.name} 工具`}
                  aria-expanded={expanded}
                  onClick={() => setExpanded((v) => !v)}
                  className={cx(
                    "flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-xs",
                    "text-foreground-icon-tertiary outline-none transition-colors duration-150 ease",
                    "hover:text-foreground-icon-secondary focus-visible:ring-2 focus-visible:ring-border-focus-ring",
                  )}
                >
                  <ChevronUpDownSmall className="size-4" aria-hidden />
                </button>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <p className="text-caption-1-regular whitespace-nowrap text-status-rose-text">未授权</p>
              <span className="text-caption-1-regular text-text-tertiary">·</span>
              <InlineAction>查看连接说明</InlineAction>
            </div>
          )}
        </div>
        <ServerMenu name={server.name} />
      </div>

      {/* Expandable tool chips — same grid-rows grow transition as the
          Storage table's new-row entrance, but as a two-way toggle. */}
      {server.tools && (
        <div
          className={cx(
            "grid transition-[grid-template-rows,opacity] duration-300 ease-out",
            expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
          )}
        >
          <div className="overflow-hidden">
            <div className="flex flex-wrap gap-1.5 pt-2 ps-[42px]">
              {server.tools.map((tool) => (
                <Chip key={tool} variant="caption" color="soft">
                  {tool}
                </Chip>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  ));
}

function NewServerRow() {
  const localize = useTemplateCopy();
  return localize((
    <button
      type="button"
      className={cx(
        "group flex w-full cursor-pointer items-center gap-2.5 py-2.5 pe-2.5 text-start",
        "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-focus-ring",
      )}
    >
      <span
        className={cx(
          "flex size-8 shrink-0 items-center justify-center rounded-lg bg-background-tertiary-default",
          "transition-colors duration-150 ease group-hover:bg-background-tertiary-hover",
        )}
      >
        <RiAddLine className="size-5 shrink-0 text-foreground-icon-secondary" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-body-medium whitespace-nowrap text-text-primary">新建 MCP 服务器</span>
        <span className="text-body-2-regular whitespace-nowrap text-text-secondary">
          添加自定义 MCP 服务器
        </span>
      </span>
    </button>
  ));
}

/* ------------------------------------------------------------------- page */

export function SettingsTools({ onSaved }: { onSaved?: () => void } = {}) {
  const localize = useTemplateCopy();
  const [scopeId, setScopeId] = useState("global");
  const [waitForAuth, setWaitForAuth] = useState(true);
  const scope = SCOPES.find((s) => s.id === scopeId) ?? SCOPES[0];

  return localize((
    <div className="flex w-full flex-col gap-6">
      <PillTabList
        aria-label="应用范围"
        className="flex flex-wrap gap-1.5"
      >
        {SCOPES.map((s) => (
          <PillTab key={s.id} variant="gray" isSelected={s.id === scopeId} onSelect={() => setScopeId(s.id)}>
            {s.label}
          </PillTab>
        ))}
      </PillTabList>

      {/* Authentication */}
      <div className="flex w-full flex-col gap-2">
        <SettingsSectionLabel>连接授权</SettingsSectionLabel>
        <SettingsCard>
          <SettingsRow
            label="等待连接器授权确认"
            description="收到授权请求时持续等待用户确认；关闭后将在 30 秒后自动跳过。"
          >
            <Switch
              isSelected={waitForAuth}
              onChange={(v) => {
                setWaitForAuth(v);
                onSaved?.();
              }}
              aria-label="等待连接器授权确认"
            />
          </SettingsRow>
        </SettingsCard>
      </div>

      {/* Scope servers */}
      <div className="flex w-full flex-col gap-2">
        <div className="flex w-full flex-col gap-0.5">
          <SettingsSectionLabel>{scope.label} · 已关联连接器</SettingsSectionLabel>
          <p className="w-full px-1 text-caption-1-regular text-text-tertiary">
            当前作用域自动加载以下企业工具连接服务
          </p>
        </div>
        <SettingsCard>
          {scope.servers.map((server) => (
            <ServerRow key={server.id} server={server} />
          ))}
          <NewServerRow />
        </SettingsCard>
      </div>

      {/* Team servers */}
      <div className="flex w-full flex-col gap-2">
        <div className="flex w-full items-end justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <SettingsSectionLabel>企业团队托管服务</SettingsSectionLabel>
            <p className="w-full px-1 text-caption-1-regular text-text-tertiary">
              由管理员统一配置并下发至部门成员
            </p>
          </div>
          <Button variant="secondary" size="small" className="shrink-0" onClick={onSaved}>
            同步配置
          </Button>
        </div>
        <div className="flex w-full flex-col items-center gap-3 rounded-2xl bg-background-secondary-default/50 px-6 py-7">
          <div className="flex flex-col items-center gap-1 text-center">
            <p className="text-body-2-medium text-text-primary">团队共享连接器已就绪</p>
            <p className="max-w-[380px] text-caption-1-regular text-text-secondary">
              已在插件中心托管的企业连接器，会自动在 LUOKUI Ai 桌面端与知识空间中生效。
            </p>
          </div>
        </div>
      </div>

      {/* Plugin servers */}
      <div className="flex w-full flex-col gap-2">
        <SettingsSectionLabel>内置工具服务</SettingsSectionLabel>
        <SettingsCard>
          {PLUGIN_SERVERS.map((server) => (
            <ServerRow key={server.id} server={server} />
          ))}
        </SettingsCard>
      </div>
    </div>
  ));
}
