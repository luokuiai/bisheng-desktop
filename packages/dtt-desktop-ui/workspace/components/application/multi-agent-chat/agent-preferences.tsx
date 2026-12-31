"use client";

import { useTemplateCopy } from "@/components/foundations/template-copy/template-copy";

import { RiGlobalLine, RiNotification3Line } from "@remixicon/react";
import { SettingsCard } from "@/components/application/settings/settings-rows";
import { Select, SelectItem } from "@luokui/ui/components/base/select/select.tsx";
import { Switch } from "@/components/base/switch/switch";
import { AGENT_LANGUAGES, normalizeAgentPreferences, type Agent, type AgentPreferences } from "./data";

export function AgentPreferencesPanel({ agent, onChange }: { agent: Agent; onChange: (agent: Agent) => void }) {
  const localize = useTemplateCopy();
  const preferences = normalizeAgentPreferences(agent.preferences ?? null);
  const update = (patch: Partial<AgentPreferences>) => onChange({ ...agent, preferences: { ...preferences, ...patch } });

  return localize(<div className="mt-4 flex flex-col gap-3 pb-3">
    <SettingsCard className="px-3">
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-separator-border py-3">
        <span className="flex items-center gap-2 text-body-medium text-text-primary"><RiGlobalLine className="size-5 text-foreground-icon-secondary" aria-hidden />语言</span>
        <Select aria-label="代理语言" size="sm" selectedKey={preferences.language} onSelectionChange={key => update({ language: key as AgentPreferences["language"] })} popoverClassName="w-48">
          {AGENT_LANGUAGES.map(language => <SelectItem key={language.id} id={language.id}>{language.label}</SelectItem>)}
        </Select>
      </div>
      <div className="flex items-center gap-3 py-3">
        <RiNotification3Line className="size-5 shrink-0 text-foreground-icon-secondary" aria-hidden />
        <div className="flex min-w-0 flex-1 flex-col gap-1"><span className="text-body-medium text-text-primary">通知</span><p className="text-caption-1-regular text-text-secondary">回复完成后显示通知。</p></div>
        <Switch aria-label="代理完成时通知" size="sm" isSelected={preferences.notifications} onChange={notifications => update({ notifications })} />
      </div>
    </SettingsCard>
  </div>);
}
