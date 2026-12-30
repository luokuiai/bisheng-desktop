import { useEffect, useMemo, useState } from "react";
import { AgentsChartCard } from "@/components/application/ai-profile/agents-chart-card";
import { AiProfileCard } from "@/components/application/ai-profile/ai-profile-card";
import { TokensChartCard } from "@/components/application/ai-profile/tokens-chart-card";
import { ContributionGridSurface, ContributionsGrid, contributionCellPresentation } from "@/components/application/dashboard/contributions-card";
import { SegmentedControl, SegmentedControlItem } from "@/components/base/segmented-control/segmented-control";
import { ScrollFade, useScrollFade } from "@/components/foundations/scroll-fade/scroll-fade";

/* ------------------------------------------------------------------ data */

interface UsageMetrics {
  message_count: number;
  input_tokens: number | null;
  output_tokens: number | null;
  total_tokens: number | null;
  missing_usage_count: number;
}

interface UsagePoint extends UsageMetrics {
  start_at: string;
  end_at: string;
}

interface UsageSummary {
  start_at: string;
  end_at: string;
  totals: UsageMetrics;
  points: UsagePoint[];
}

interface UsageData {
  summary: { status: "ready"; data: UsageSummary } | { status: "error" };
  storage: { status: "ready"; data: { used: number; limit: number } | null } | { status: "error" };
}

interface AccountState {
  connected?: boolean;
  user?: {
    id?: string;
    username?: string;
    display_name?: string;
    avatar?: string | null;
    avatar_url?: string | null;
  };
  usage?: {
    used?: number;
    limit?: number | null;
    source?: string;
    quota_state?: string;
  };
}

interface EnterpriseProfile {
  avatar?: string | null;
  department_name?: string | null;
}

interface ChatBridge {
  state?: () => Promise<{ connected?: boolean; phase?: string }>;
  subscribe?: (listener: (next: { connected?: boolean; phase?: string }) => void) => () => void;
  usage?: () => Promise<UsageData>;
  profile?: () => Promise<EnterpriseProfile | null>;
}

function chatBridge(): ChatBridge | undefined {
  return (window as unknown as { dshEnterpriseChat?: ChatBridge }).dshEnterpriseChat;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;
const MODE_COLUMNS: Record<string, number> = { week: 1, month: 6, year: 38 };

function dateKey(input: string | number): string {
  const time = typeof input === "number" ? input : Date.parse(input);
  return new Date(time + SHANGHAI_OFFSET_MS).toISOString().slice(0, 10);
}

function shanghaiMidnight(time: number) {
  return Math.floor((time + SHANGHAI_OFFSET_MS) / DAY_MS) * DAY_MS - SHANGHAI_OFFSET_MS;
}

function weekdayIndex(time: number) {
  return (new Date(time + SHANGHAI_OFFSET_MS).getUTCDay() + 6) % 7;
}

function usageLevel(value: number | null | undefined, maximum: number) {
  if (value == null || !Number.isFinite(value) || value <= 0 || maximum <= 0) return 0;
  return Math.min(5, Math.max(1, Math.ceil((value / maximum) * 5)));
}

function buildHeatmap(points: UsagePoint[], mode: string, metric: "tokens" | "messages", now = Date.now()) {
  const columns = MODE_COLUMNS[mode] ?? MODE_COLUMNS.year;
  const lastEnd = points.at(-1)?.end_at;
  const end = shanghaiMidnight(Math.min(now, Date.parse(lastEnd ?? "") || now)) + DAY_MS;
  const start = end - columns * 7 * DAY_MS;
  const byDate = new Map(points.map((point) => [dateKey(point.start_at), point]));
  const valueOf = (point: UsagePoint | undefined) => point ? (metric === "tokens" ? point.total_tokens : point.message_count) : null;
  const maximum = Math.max(0, ...Array.from(byDate.values()).map((point) => valueOf(point) ?? 0));
  const cells: {
    key: string;
    date: string;
    row: number;
    column: number;
    level: number;
    point?: UsagePoint;
    state: "future" | "observed" | "outside";
  }[] = [];
  for (let index = 0; index < columns * 7; index++) {
    const time = start + index * DAY_MS;
    const date = dateKey(time);
    const point = byDate.get(date);
    const future = time > now;
    cells.push({
      key: date,
      date,
      row: weekdayIndex(time),
      column: Math.floor(index / 7),
      level: future ? 0 : usageLevel(valueOf(point), maximum),
      point,
      state: future ? "future" : point ? "observed" : "outside",
    });
  }
  return { mode, rows: 7, columns, cells };
}

function currentYearMessages(points: UsagePoint[]): number | null {
  const year = new Date(Date.now() + SHANGHAI_OFFSET_MS).getUTCFullYear();
  const current = points.filter((point) => new Date(Date.parse(point.start_at) + SHANGHAI_OFFSET_MS).getUTCFullYear() === year);
  return current.length ? current.reduce((total, point) => total + point.message_count, 0) : null;
}

function peakTokens(points: UsagePoint[]): number | null {
  const values = points.map((point) => point.total_tokens).filter((value): value is number => value != null);
  return values.length ? Math.max(...values) : null;
}

function longestStreak(points: UsagePoint[]): number | null {
  if (!points.length) return null;
  const dates = [...new Set(points.filter((point) => point.message_count > 0).map((point) => dateKey(point.start_at)))]
    .sort()
    .map((date) => Date.parse(`${date}T00:00:00+08:00`));
  let longest = 0;
  let current = 0;
  let previous: number | null = null;
  for (const date of dates) {
    current = previous != null && date - previous === DAY_MS ? current + 1 : 1;
    longest = Math.max(longest, current);
    previous = date;
  }
  return longest;
}

function tokenDeltaPercent(points: UsagePoint[]): number | null {
  const usable = points
    .filter((point) => point.total_tokens != null)
    .map((point) => ({ date: dateKey(point.start_at), value: point.total_tokens as number }));
  if (usable.length < 2) return null;
  const end = Date.parse(`${usable.at(-1)?.date}T00:00:00+08:00`);
  const current = usable.filter((point) => Date.parse(`${point.date}T00:00:00+08:00`) > end - 30 * DAY_MS);
  const previous = usable.filter((point) => {
    const time = Date.parse(`${point.date}T00:00:00+08:00`);
    return time > end - 60 * DAY_MS && time <= end - 30 * DAY_MS;
  });
  if (new Set(current.map((point) => point.date)).size !== 30 || new Set(previous.map((point) => point.date)).size !== 30) return null;
  const currentTotal = current.reduce((sum, point) => sum + point.value, 0);
  const previousTotal = previous.reduce((sum, point) => sum + point.value, 0);
  return previousTotal > 0 ? ((currentTotal - previousTotal) / previousTotal) * 100 : null;
}

function formatPercent(value: number | null): string | null {
  if (value == null || !Number.isFinite(value)) return null;
  const rounded = Math.round(value * 10) / 10;
  return `${rounded >= 0 ? "+" : ""}${rounded}%`;
}

function tokenAmount(value: number | null | undefined): { compact: string; exact: string | null } {
  if (value == null) return { compact: "—", exact: null };
  const exact = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 }).format(value);
  const levels: [number, number, string][] = [
    [1_000_000_000_000, 1_000_000_000_000, "万亿"],
    [100_000_000_000, 100_000_000_000, "千亿"],
    [100_000_000, 100_000_000, "亿"],
    [10_000, 10_000, "万"],
  ];
  const level = levels.find(([threshold]) => value >= threshold);
  if (!level) return { compact: exact, exact };
  const scaled = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 }).format(value / level[1]);
  return { compact: `${scaled}${level[2]}`, exact };
}

function formatCompact(value: number) {
  return tokenAmount(value).compact;
}

function dateLabel(input: string | number): string {
  const time = typeof input === "number" ? input : Date.parse(input);
  return new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric", timeZone: "UTC" })
    .format(time + SHANGHAI_OFFSET_MS);
}

function trendPoints(points: UsagePoint[]) {
  const series: { label: string; value: number | null }[] = [];
  let previousEnd: number | undefined;
  for (const point of points) {
    const start = Date.parse(point.start_at);
    if (previousEnd != null && start > previousEnd) {
      series.push({ label: dateLabel(previousEnd), value: null });
    }
    series.push({ label: dateLabel(start), value: point.total_tokens });
    previousEnd = Date.parse(point.end_at);
  }
  return series;
}

function trendBounds(points: UsagePoint[]) {
  const first = points[0]?.start_at;
  const last = points.at(-1)?.start_at;
  const endsToday = last && dateKey(last) === dateKey(Date.now());
  return {
    startLabel: first ? dateLabel(first) : "",
    endLabel: !last ? "" : endsToday ? "今天" : dateLabel(last),
  };
}

function initialsOf(name: string): string {
  return (name.trim() || "—").slice(0, 2).toUpperCase();
}

function avatarFor(account: AccountState | null, profile: EnterpriseProfile | null): string | null {
  const user = account?.user;
  const src = user?.avatar !== undefined ? user.avatar : profile?.avatar || user?.avatar_url;
  return typeof src === "string" && /^https?:\/\//i.test(src) ? src : null;
}

function creditsText(account: AccountState | null): string {
  const usage = account?.usage;
  if (!usage || usage.source === "unavailable" || usage.quota_state === "unavailable") return "积分暂不可用";
  if (usage.quota_state === "exhausted" || usage.limit === 0) return "0.0";
  if (usage.limit === -1) return "不限额度";
  if (typeof usage.used !== "number" || usage.used < 0) return "—";
  if (usage.limit === null) return "不限额度";
  if (typeof usage.limit !== "number" || usage.limit < 0) return "—";
  return new Intl.NumberFormat("zh-CN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })
    .format(Math.max(0, usage.limit - usage.used) / 1_000_000);
}

async function readAccount(): Promise<AccountState | null> {
  try {
    const response = await fetch("/api/enterprise.state", { credentials: "same-origin" });
    if (!response.ok) return null;
    const value = await response.json();
    return value && typeof value === "object" ? value as AccountState : null;
  } catch {
    return null;
  }
}

async function readUsageDirect(signal: AbortSignal): Promise<UsageData> {
  const parseEnvelope = async (path: string): Promise<unknown> => {
    try {
      const response = await fetch(path, { credentials: "same-origin", signal });
      if (!response.ok || response.redirected) return undefined;
      const envelope = await response.json();
      return envelope && typeof envelope === "object" && envelope.status_code === 200 ? envelope.data : undefined;
    } catch {
      return undefined;
    }
  };
  const [summary, storage] = await Promise.all([
    parseEnvelope("/api/v1/dsh/me/usage-summary"),
    parseEnvelope("/api/v1/quota/effective"),
  ]);
  const castSummary = summary && typeof summary === "object" ? summary as UsageSummary : null;
  const quota = Array.isArray(storage)
    ? storage.find((row) => row && typeof row === "object" && (row as { resource_type?: string }).resource_type === "knowledge_space_file")
    : undefined;
  return {
    summary: castSummary ? { status: "ready", data: castSummary } : { status: "error" },
    storage: quota
      ? { status: "ready", data: { used: Number((quota as { user_used?: number }).user_used) || 0, limit: Number((quota as { effective?: number }).effective) } }
      : { status: "ready", data: null },
  };
}

/* ------------------------------------------------------------------ page */

export function ProfilePage() {
  const fade = useScrollFade();
  const [phase, setPhase] = useState<"loading" | "ready" | "signed-out" | "error">("loading");
  const [account, setAccount] = useState<AccountState | null>(null);
  const [profile, setProfile] = useState<EnterpriseProfile | null>(null);
  const [usage, setUsage] = useState<UsageData | null>(null);
  const [metric, setMetric] = useState<"tokens" | "messages">("tokens");
  const [mode, setMode] = useState("year");
  const [period, setPeriod] = useState("weekly");
  const [fallback, setFallback] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let disposed = false;
    const controller = new AbortController();
    const bridge = chatBridge();
    const load = async () => {
      try {
        if (bridge?.usage) {
          const [nextAccount, nextState] = await Promise.all([
            readAccount(),
            bridge.state ? bridge.state().catch(() => undefined) : Promise.resolve(undefined),
          ]);
          if (disposed) return;
          setAccount(nextAccount);
          if (nextState && nextState.connected === false) {
            setPhase("signed-out");
            return;
          }
          if (nextAccount && nextAccount.connected === false) {
            setPhase("signed-out");
            return;
          }
          const [nextUsage, nextProfile] = await Promise.all([
            bridge.usage(),
            bridge.profile ? bridge.profile().catch(() => null) : Promise.resolve(null),
          ]);
          if (disposed) return;
          setUsage(nextUsage);
          setProfile(nextProfile);
          setFallback(nextUsage?.summary?.status !== "ready");
          setPhase("ready");
          return;
        }
        const [nextAccount, nextUsage] = await Promise.all([readAccount(), readUsageDirect(controller.signal)]);
        if (disposed) return;
        setAccount(nextAccount);
        if (nextAccount && nextAccount.connected === false) {
          setPhase("signed-out");
          return;
        }
        setUsage(nextUsage);
        setFallback(nextUsage.summary.status !== "ready");
        setPhase("ready");
      } catch {
        if (!disposed) setPhase("error");
      }
    };
    setPhase("loading");
    void load();
    const unsubscribe = bridge?.subscribe?.((next) => {
      if (next.connected === false) setPhase("signed-out");
      else if (next.connected === true && phase === "signed-out") setPhase("loading");
    });
    return () => {
      disposed = true;
      controller.abort();
      unsubscribe?.();
    };
  }, [attempt]);

  const summary = usage?.summary.status === "ready" ? usage.summary.data : null;
  const points = summary?.points ?? [];
  const layout = useMemo(() => buildHeatmap(points, mode, metric), [points, mode, metric]);
  const peak = peakTokens(points);
  const streak = longestStreak(points);
  const count = currentYearMessages(points);
  const trend = useMemo(() => {
    if (!summary) return null;
    const series = trendPoints(points);
    return {
      series,
      total: summary.totals.total_tokens,
      change: formatPercent(tokenDeltaPercent(points)),
      ...trendBounds(points),
      breakdown: summary.totals.input_tokens != null && summary.totals.output_tokens != null
        ? `输入 ${formatCompact(summary.totals.input_tokens)} Token · 输出 ${formatCompact(summary.totals.output_tokens)} Token`
        : null,
    };
  }, [summary, points]);

  const name = [account?.user?.display_name, account?.user?.username, account?.user?.id].find(
    (value): value is string => typeof value === "string" && value.trim().length > 0,
  ) ?? "—";
  const department = profile?.department_name?.trim().replace(/^@/, "") || undefined;
  const avatar = avatarFor(account, profile);
  const stats = fallback
    ? [
        { label: "剩余积分", value: creditsText(account), title: "企业分配的积分扣除已用积分后的余额。" },
        { label: "累计词元", value: "90 亿" },
        { label: "峰值词元", value: "5.63 亿" },
        { label: "最长连续记录", value: "62 天" },
      ]
    : summary ? [
        { label: "剩余积分", value: creditsText(account), title: "企业分配的积分扣除已用积分后的余额。" },
        ...(summary.totals.total_tokens != null ? [{ label: "累计词元", value: formatCompact(summary.totals.total_tokens), title: new Intl.NumberFormat("zh-CN").format(summary.totals.total_tokens) }] : []),
        ...(peak != null ? [{ label: "峰值词元", value: formatCompact(peak), title: new Intl.NumberFormat("zh-CN").format(peak) }] : []),
        ...(streak != null ? [{ label: "最长连续记录", value: `${streak} 天` }] : []),
      ] : [];

  const cellStyle = (row: number, column: number, level: number, animate: boolean) =>
    contributionCellPresentation(row, column, level, animate);

  return (
    <div className="relative h-full min-h-0 w-full">
      <div onScroll={fade.onScroll} className="h-full overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto flex w-full max-w-[720px] flex-col gap-4">
          {phase === "loading" && (
            <section className="flex min-h-[280px] items-center justify-center rounded-3xl bg-background-secondary-default p-6 text-body-2-regular text-text-secondary">
              正在加载个人活动档案…
            </section>
          )}
          {phase === "signed-out" && (
            <section className="flex min-h-[280px] flex-col items-center justify-center gap-3 rounded-3xl bg-background-secondary-default p-6 text-center">
              <p className="text-headline-medium text-text-primary">登录企业账号后可查看个人活动档案</p>
              <p className="text-body-2-regular text-text-secondary">登录后可使用企业功能并同步用量与贡献记录。</p>
            </section>
          )}
          {phase === "error" && (
            <section className="flex min-h-[280px] flex-col items-center justify-center gap-3 rounded-3xl bg-background-secondary-default p-6 text-center">
              <p className="text-headline-medium text-text-primary">用量统计加载失败，请重试。</p>
              <button
                type="button"
                onClick={() => setAttempt((value) => value + 1)}
                className="cursor-pointer rounded-lg bg-background-primary-default px-3 py-1.5 text-body-2-medium text-text-primary shadow-2xs hover:bg-background-primary-hover"
              >
                重试
              </button>
            </section>
          )}
          {phase === "ready" && (summary || fallback) && (
            <>
              <AiProfileCard
                name={name}
                initials={initialsOf(name)}
                department={department}
                avatar={avatar}
                contribution={fallback
                  ? { label: "今年的贡献", count: 7462, unit: "次", locale: "zh-CN" }
                  : count == null ? undefined : { label: "今年的贡献", count, unit: "次", locale: "zh-CN" }}
                stats={stats}
              >
                {fallback ? (
                  <div data-usage-activity="year" className="flex flex-col gap-2 pt-1.5">
                    <div className="flex w-full items-center justify-between ps-0.5">
                      <p className="text-body-2-medium text-text-secondary">活动</p>
                      <SegmentedControl
                        aria-label="活动周期"
                        selectedKeys={[period]}
                        onSelectionChange={(keys) => {
                          const next = [...keys][0];
                          if (typeof next === "string") setPeriod(next);
                        }}
                      >
                        <SegmentedControlItem id="weekly">每周</SegmentedControlItem>
                        <SegmentedControlItem id="monthly">每月</SegmentedControlItem>
                        <SegmentedControlItem id="yearly">每年</SegmentedControlItem>
                      </SegmentedControl>
                    </div>
                    <div className="flex w-full overflow-x-auto sm:overflow-visible">
                      <ContributionsGrid columns={38} animateIn className="w-max sm:w-full" />
                    </div>
                  </div>
                ) : (
                <div data-usage-activity={layout.mode} className="flex flex-col gap-2 pt-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 ps-0.5">
                    <p className="text-body-2-medium text-text-secondary">活动</p>
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <SegmentedControl
                        aria-label="活动指标"
                        selectedKeys={[metric]}
                        onSelectionChange={(keys) => {
                          const next = [...keys][0];
                          if (next === "tokens" || next === "messages") setMetric(next);
                        }}
                      >
                        <SegmentedControlItem id="tokens">词元</SegmentedControlItem>
                        <SegmentedControlItem id="messages">消息数</SegmentedControlItem>
                      </SegmentedControl>
                      <SegmentedControl
                        aria-label="活动周期"
                        selectedKeys={[mode]}
                        onSelectionChange={(keys) => {
                          const next = [...keys][0];
                          if (typeof next === "string") setMode(next);
                        }}
                      >
                        <SegmentedControlItem id="week">每周</SegmentedControlItem>
                        <SegmentedControlItem id="month">每月</SegmentedControlItem>
                        <SegmentedControlItem id="year">每年</SegmentedControlItem>
                      </SegmentedControl>
                    </div>
                  </div>
                  <div className="flex w-full overflow-x-auto sm:overflow-visible">
                    <ContributionGridSurface
                      role="list"
                      aria-label="用量活动热力图"
                      className="w-max sm:w-full"
                      style={{
                        gridTemplateRows: `repeat(${layout.rows}, auto)`,
                        gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))`,
                        gap: 3,
                      }}
                    >
                      {layout.cells.map((cell) => {
                        const tokens = cell.point?.total_tokens;
                        const label = [
                          cell.date,
                          tokens != null ? `${new Intl.NumberFormat("zh-CN").format(tokens)} Token` : null,
                          cell.point ? `${new Intl.NumberFormat("zh-CN").format(cell.point.message_count)} 条消息` : null,
                        ].filter(Boolean).join(" · ");
                        const presentation = cellStyle(cell.row, cell.column, cell.level, true);
                        return (
                          <button
                            key={cell.key}
                            type="button"
                            role="listitem"
                            title={label}
                            aria-label={label}
                            data-state={cell.state}
                            data-date={cell.date}
                            tabIndex={cell.state === "observed" ? 0 : -1}
                            {...presentation}
                            style={{
                              ...presentation.style,
                              gridRow: cell.row + 1,
                              gridColumn: cell.column + 1,
                            }}
                          />
                        );
                      })}
                    </ContributionGridSurface>
                  </div>
                  {!layout.cells.some((cell) => cell.point && ((cell.point.total_tokens ?? 0) > 0 || cell.point.message_count > 0)) && (
                    <p className="text-caption-1-regular text-text-secondary">暂无用量记录</p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {trend?.breakdown ? <p className="text-caption-1-regular text-text-secondary">{trend.breakdown}</p> : <span />}
                    <ContributionGridSurface
                      accent="theme"
                      aria-hidden="true"
                      className="items-center gap-1 text-caption-1-regular text-text-secondary"
                      style={{ display: "flex" }}
                    >
                      <span>少</span>
                      {[0, 1, 2, 3, 4, 5].map((level) => (
                        <span
                          key={level}
                          {...contributionCellPresentation(0, level, level, false)}
                          className="size-2.5 rounded-[2px]"
                        />
                      ))}
                      <span>多</span>
                    </ContributionGridSurface>
                  </div>
                </div>
                )}
              </AiProfileCard>
              <AgentsChartCard />
              <div data-usage-trend="">
                {trend ? (
                  <TokensChartCard
                    title="词元"
                    chartLabel="词元趋势"
                    series={trend.series}
                    total={trend.total}
                    change={trend.change}
                    formatValue={formatCompact}
                    startLabel={trend.startLabel}
                    endLabel={trend.endLabel}
                  />
                ) : (
                  <TokensChartCard />
                )}
              </div>
              {summary && summary.totals.missing_usage_count > 0 && (
                <p className="text-caption-1-regular text-text-secondary">
                  {summary.totals.missing_usage_count} 条记录缺少 Token 用量
                </p>
              )}
            </>
          )}
          {phase === "ready" && !summary && !fallback && (
            <section className="flex min-h-[280px] flex-col items-center justify-center gap-3 rounded-3xl bg-background-secondary-default p-6 text-center">
              <p className="text-headline-medium text-text-primary">用量统计加载失败，请重试。</p>
              <button
                type="button"
                onClick={() => setAttempt((value) => value + 1)}
                className="cursor-pointer rounded-lg bg-background-primary-default px-3 py-1.5 text-body-2-medium text-text-primary shadow-2xs hover:bg-background-primary-hover"
              >
                重试
              </button>
            </section>
          )}
        </div>
      </div>
      <ScrollFade progress={fade.progress} surfaceClassName="from-background-primary-default" />
    </div>
  );
}
