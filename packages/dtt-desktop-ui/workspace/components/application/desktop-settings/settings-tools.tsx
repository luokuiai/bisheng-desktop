"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/base/buttons/button";
import { SettingsCard, SettingsRow, SettingsSectionLabel } from "./settings-rows";

type Tool = { name: string; label: string; description: string };

export function SettingsTools({ load, t }: {
  load: (refresh: boolean, signal: AbortSignal) => Promise<Tool[]>;
  t: (key: string) => string;
}) {
  const [attempt, setAttempt] = useState(0);
  const [tools, setTools] = useState<Tool[] | null>();

  useEffect(() => {
    const request = new AbortController();
    setTools(undefined);
    void load(attempt > 0, request.signal).then(
      (catalog) => { if (!request.signal.aborted) setTools(catalog); },
      () => { if (!request.signal.aborted) setTools(null); },
    );
    return () => request.abort();
  }, [attempt, load]);

  return (
    <div className="flex w-full flex-col gap-3">
      <div className="flex items-center justify-between">
        <SettingsSectionLabel>{t("toolList")}</SettingsSectionLabel>
        <Button variant="secondary" size="small" disabled={tools === undefined} onClick={() => setAttempt(n => n + 1)}>
          {t("toolRefresh")}
        </Button>
      </div>
      {tools === undefined ? <p role="status">{t("loading")}</p>
        : tools === null ? <p role="alert">{t("toolFailed")}</p>
        : tools.length === 0 ? <p role="status">{t("toolEmpty")}</p>
        : <SettingsCard className="[overflow-wrap:anywhere]">
            {tools.map(tool => <SettingsRow key={tool.name} label={tool.label || tool.name} description={tool.description} />)}
          </SettingsCard>}
    </div>
  );
}
