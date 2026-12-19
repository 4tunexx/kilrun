'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { formatDistanceToNow } from 'date-fns';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { AdminInsights, InsightDay } from '@/lib/admin-dashboard-insights';
import { cn } from '@/lib/utils';

export const SERIES_COLORS = {
  cyan: '#22d3ee',
  violet: '#a78bfa',
  amber: '#fbbf24',
  emerald: '#34d399',
  rose: '#fb7185',
  sky: '#38bdf8',
  orange: '#fb923c',
} as const;

const PALETTE = [
  SERIES_COLORS.cyan,
  SERIES_COLORS.violet,
  SERIES_COLORS.amber,
  SERIES_COLORS.emerald,
  SERIES_COLORS.rose,
  SERIES_COLORS.sky,
  SERIES_COLORS.orange,
];

const TOOLTIP_STYLE = {
  background: 'rgba(15,23,42,0.96)',
  border: '1px solid rgba(100,116,139,0.4)',
  borderRadius: 8,
  fontSize: 12,
  color: '#e2e8f0',
} as const;

const fmt = (n: number) => (Math.abs(n) >= 10000 ? `${(n / 1000).toFixed(1)}k` : n.toLocaleString());
const shortDate = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
};

function pctChange(cur: number, prev: number): number | null {
  if (prev === 0) return cur === 0 ? 0 : null;
  return ((cur - prev) / prev) * 100;
}

export function Delta({ cur, prev, goodWhenDown }: { cur: number; prev: number; goodWhenDown?: boolean }) {
  const pct = pctChange(cur, prev);
  if (pct === null) {
    return <span className="text-[10px] font-medium text-cyan-300">new</span>;
  }
  const up = pct > 0.5;
  const down = pct < -0.5;
  const good = goodWhenDown ? down : up;
  const bad = goodWhenDown ? up : down;
  const Icon = up ? ArrowUpRight : down ? ArrowDownRight : Minus;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 text-[10px] font-semibold tabular-nums',
        good ? 'text-emerald-400' : bad ? 'text-rose-400' : 'text-slate-500'
      )}
    >
      <Icon className="h-3 w-3" />
      {Math.abs(pct).toFixed(pct > 99 ? 0 : 1)}%
    </span>
  );
}

function Spark({ data, color }: { data: number[]; color: string }) {
  const rows = data.map((v, i) => ({ i, v }));
  const id = useMemo(() => `sp-${Math.random().toString(36).slice(2, 8)}`, []);
  return (
    <ResponsiveContainer width="100%" height={34}>
      <AreaChart data={rows} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.45} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <Area type="monotone" dataKey="v" stroke={color} strokeWidth={1.5} fill={`url(#${id})`} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export type KpiSpec = {
  id: string;
  label: string;
  value: string | number;
  icon: ReactNode;
  color: string;
  series?: number[];
  cur?: number;
  prev?: number;
  goodWhenDown?: boolean;
  warn?: boolean;
  hint?: string;
  /** Extra lines shown in the hover card. */
  details?: Array<[string, string | number]>;
  /** Admin tab this card opens. */
  goto?: string;
};

export function KpiCard({ spec, onOpen, rangeDays }: { spec: KpiSpec; onOpen: (tab: string) => void; rangeDays: number }) {
  const clickable = Boolean(spec.goto);
  return (
    <TooltipProvider delayDuration={120}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            disabled={!clickable}
            onClick={() => spec.goto && onOpen(spec.goto)}
            className={cn(
              'group relative text-left rounded-xl border bg-slate-800/40 px-3.5 pt-3 pb-1.5 overflow-hidden transition',
              'border-slate-700/40 hover:border-slate-500/60 hover:bg-slate-800/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60',
              spec.warn && 'border-amber-500/50',
              !clickable && 'cursor-default'
            )}
          >
            <span
              className="absolute inset-x-0 top-0 h-0.5 opacity-70 group-hover:opacity-100"
              style={{ background: spec.color }}
            />
            <div className="flex items-center justify-between text-slate-400">
              <span className="text-[11px] font-medium uppercase tracking-wide">{spec.label}</span>
              <span style={{ color: spec.color }}>{spec.icon}</span>
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-black tabular-nums text-slate-50">{spec.value}</span>
              {spec.cur !== undefined && spec.prev !== undefined && (
                <Delta cur={spec.cur} prev={spec.prev} goodWhenDown={spec.goodWhenDown} />
              )}
            </div>
            {spec.hint && <p className="text-[11px] text-slate-500 truncate">{spec.hint}</p>}
            {spec.series && spec.series.length > 1 && (
              <div className="-mx-1 mt-0.5">
                <Spark data={spec.series} color={spec.color} />
              </div>
            )}
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="w-60 border-slate-600 bg-slate-900 p-3">
          <p className="text-xs font-semibold text-slate-100">{spec.label}</p>
          {spec.cur !== undefined && spec.prev !== undefined && (
            <p className="mt-1 text-[11px] text-slate-400">
              Last {rangeDays} days: <b className="text-slate-100">{fmt(spec.cur)}</b> · before that:{' '}
              <b className="text-slate-300">{fmt(spec.prev)}</b>
            </p>
          )}
          {spec.details?.map(([k, v]) => (
            <div key={k} className="mt-0.5 flex justify-between text-[11px]">
              <span className="text-slate-400">{k}</span>
              <span className="font-medium tabular-nums text-slate-100">{v}</span>
            </div>
          ))}
          {clickable && <p className="mt-2 text-[10px] text-primary">Click to open →</p>}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function Panel({
  title,
  right,
  children,
  className,
}: {
  title: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn('bg-slate-800/40 border-slate-700/30', className)}>
      <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
        <CardTitle className="text-sm font-semibold text-slate-100">{title}</CardTitle>
        {right}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

const ACTIVITY_SERIES: Array<{ key: keyof Omit<InsightDay, 'date'>; label: string; color: string }> = [
  { key: 'signups', label: 'Sign-ups', color: SERIES_COLORS.cyan },
  { key: 'matches', label: 'Matches', color: SERIES_COLORS.violet },
  { key: 'purchases', label: 'Purchases', color: SERIES_COLORS.amber },
  { key: 'chat', label: 'Chat', color: SERIES_COLORS.emerald },
  { key: 'tickets', label: 'Tickets', color: SERIES_COLORS.rose },
  { key: 'caseOpens', label: 'Cases', color: SERIES_COLORS.orange },
];

export function ActivityChart({ insights }: { insights: AdminInsights }) {
  const [on, setOn] = useState<Set<string>>(new Set(['signups', 'matches', 'purchases']));
  const toggle = (k: string) =>
    setOn((prev) => {
      const next = new Set(prev);
      if (next.has(k)) {
        if (next.size > 1) next.delete(k);
      } else next.add(k);
      return next;
    });
  return (
    <Panel
      title="Platform activity"
      right={
        <div className="flex flex-wrap justify-end gap-1">
          {ACTIVITY_SERIES.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => toggle(s.key)}
              className={cn(
                'rounded-full border px-2 py-0.5 text-[10px] font-medium transition',
                on.has(s.key) ? 'text-slate-50' : 'border-slate-700 text-slate-500 hover:text-slate-300'
              )}
              style={on.has(s.key) ? { borderColor: s.color, background: `${s.color}22` } : undefined}
            >
              {s.label} · {fmt(insights.current[s.key])}
            </button>
          ))}
        </div>
      }
    >
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={insights.days} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
            <defs>
              {ACTIVITY_SERIES.map((s) => (
                <linearGradient key={s.key} id={`act-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={s.color} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={s.color} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid stroke="rgba(148,163,184,0.12)" vertical={false} />
            <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fill: '#94a3b8', fontSize: 10 }} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 10 }} tickLine={false} axisLine={false} />
            <RTooltip
              contentStyle={TOOLTIP_STYLE}
              labelFormatter={(l) => shortDate(String(l))}
              cursor={{ stroke: 'rgba(148,163,184,0.4)' }}
            />
            {ACTIVITY_SERIES.filter((s) => on.has(s.key)).map((s) => (
              <Area
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.label}
                stroke={s.color}
                strokeWidth={2}
                fill={`url(#act-${s.key})`}
                dot={false}
                activeDot={{ r: 3 }}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
}

export function EconomyChart({ insights }: { insights: AdminInsights }) {
  const net = insights.current.vpEarned - insights.current.vpSpent;
  return (
    <Panel
      title="VP economy"
      right={
        <span className={cn('text-[11px] font-semibold tabular-nums', net >= 0 ? 'text-amber-300' : 'text-emerald-300')}>
          {net >= 0 ? '+' : ''}
          {fmt(net)} net VP in circulation
        </span>
      }
    >
      <div className="h-52">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={insights.days} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
            <CartesianGrid stroke="rgba(148,163,184,0.12)" vertical={false} />
            <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fill: '#94a3b8', fontSize: 10 }} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} tickLine={false} axisLine={false} tickFormatter={fmt} />
            <RTooltip contentStyle={TOOLTIP_STYLE} labelFormatter={(l) => shortDate(String(l))} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
            <Bar dataKey="vpEarned" name="VP earned (matches)" fill={SERIES_COLORS.emerald} radius={[3, 3, 0, 0]} />
            <Bar dataKey="vpSpent" name="VP spent (shop)" fill={SERIES_COLORS.amber} radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-1 flex gap-4 text-[11px] text-slate-400">
        <span><i className="mr-1 inline-block h-2 w-2 rounded-sm" style={{ background: SERIES_COLORS.emerald }} />Earned {fmt(insights.current.vpEarned)}</span>
        <span><i className="mr-1 inline-block h-2 w-2 rounded-sm" style={{ background: SERIES_COLORS.amber }} />Spent {fmt(insights.current.vpSpent)}</span>
      </div>
    </Panel>
  );
}

export function ModesChart({ insights, onOpen }: { insights: AdminInsights; onOpen: (tab: string) => void }) {
  const rows = insights.modes.map((m) => ({
    ...m,
    winRate: m.matches ? Math.round((m.wins / m.matches) * 100) : 0,
    label: m.mode.replace(/[_-]/g, ' '),
  }));
  return (
    <Panel
      title="Matches by mode"
      right={
        <button type="button" onClick={() => onOpen('live')} className="text-[11px] text-primary hover:underline">
          Live matches →
        </button>
      }
    >
      {rows.length === 0 ? (
        <Empty text="No matches in this period." />
      ) : (
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 12, bottom: 0, left: 8 }}>
              <CartesianGrid stroke="rgba(148,163,184,0.12)" horizontal={false} />
              <XAxis type="number" allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 10 }} tickLine={false} axisLine={false} />
              <YAxis type="category" dataKey="label" width={86} tick={{ fill: '#cbd5e1', fontSize: 11 }} tickLine={false} axisLine={false} />
              <RTooltip
                contentStyle={TOOLTIP_STYLE}
                cursor={{ fill: 'rgba(148,163,184,0.08)' }}
                formatter={(v, _n, item) => {
                  const p = item.payload as (typeof rows)[number];
                  return [`${v} matches · ${p.winRate}% wins · ${fmt(p.vpEarned)} VP · ${fmt(p.xpEarned)} XP`, p.label];
                }}
              />
              <Bar dataKey="matches" radius={[0, 4, 4, 0]}>
                {rows.map((_, i) => (
                  <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}

export function RankChart({ insights }: { insights: AdminInsights }) {
  const rows = insights.ranks.slice(0, 12);
  return (
    <Panel title="Rank distribution">
      {rows.length === 0 ? (
        <Empty text="No players yet." />
      ) : (
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
              <CartesianGrid stroke="rgba(148,163,184,0.12)" vertical={false} />
              <XAxis dataKey="rank" tick={{ fill: '#94a3b8', fontSize: 10 }} tickLine={false} axisLine={false} interval={0} angle={-20} textAnchor="end" height={44} />
              <YAxis allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 10 }} tickLine={false} axisLine={false} />
              <RTooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
              <Bar dataKey="count" name="Players" fill={SERIES_COLORS.violet} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}

export function DonutPanel({
  title,
  data,
  nameKey,
  onOpen,
  goto,
}: {
  title: string;
  data: Array<Record<string, string | number>>;
  nameKey: string;
  onOpen?: (tab: string) => void;
  goto?: string;
}) {
  const total = data.reduce((a, d) => a + Number(d.count), 0);
  return (
    <Panel
      title={title}
      right={
        goto && onOpen ? (
          <button type="button" onClick={() => onOpen(goto)} className="text-[11px] text-primary hover:underline">
            Open →
          </button>
        ) : undefined
      }
    >
      {total === 0 ? (
        <Empty text="Nothing yet." />
      ) : (
        <div className="flex items-center gap-3">
          <div className="h-36 w-36 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data} dataKey="count" nameKey={nameKey} innerRadius={38} outerRadius={64} paddingAngle={2} stroke="none">
                  {data.map((_, i) => (
                    <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
                  ))}
                </Pie>
                <RTooltip contentStyle={TOOLTIP_STYLE} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="min-w-0 flex-1 space-y-1">
            {data.slice(0, 6).map((d, i) => (
              <li key={String(d[nameKey])} className="flex items-center gap-2 text-xs">
                <i className="h-2 w-2 shrink-0 rounded-sm" style={{ background: PALETTE[i % PALETTE.length] }} />
                <span className="truncate capitalize text-slate-300">{String(d[nameKey]).replace(/[_-]/g, ' ')}</span>
                <span className="ml-auto tabular-nums text-slate-400">
                  {Number(d.count)} <span className="text-slate-600">({Math.round((Number(d.count) / total) * 100)}%)</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}

export function HourlyChart({ insights }: { insights: AdminInsights }) {
  const rows = insights.hourly.map((v, h) => ({ h, v, label: `${String(h).padStart(2, '0')}:00` }));
  const peak = rows.reduce((a, b) => (b.v > a.v ? b : a), rows[0]!);
  return (
    <Panel title="Match traffic by hour (UTC)" right={peak.v > 0 ? <span className="text-[11px] text-slate-400">Peak {peak.label} · {peak.v}</span> : undefined}>
      <div className="h-32">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 4, right: 0, bottom: 0, left: -30 }}>
            <XAxis dataKey="h" tick={{ fill: '#94a3b8', fontSize: 9 }} tickLine={false} axisLine={false} interval={2} />
            <YAxis allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 9 }} tickLine={false} axisLine={false} />
            <RTooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'rgba(148,163,184,0.08)' }} labelFormatter={(h) => `${String(h).padStart(2, '0')}:00 UTC`} />
            <Bar dataKey="v" name="Matches" radius={[2, 2, 0, 0]}>
              {rows.map((r) => (
                <Cell key={r.h} fill={r.h === peak.h && r.v > 0 ? SERIES_COLORS.orange : SERIES_COLORS.sky} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="py-8 text-center text-xs text-slate-500">{text}</p>;
}

function Avatar({ url, name }: { url: string; name: string }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" className="h-7 w-7 shrink-0 rounded-full border border-slate-700 object-cover" />
  ) : (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-700 text-[10px] font-bold text-slate-200">
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function Row({ children, onClick, title }: { children: ReactNode; onClick?: () => void; title?: string }) {
  return (
    <button
      type="button"
      title={title}
      disabled={!onClick}
      onClick={onClick}
      className="flex w-full items-center gap-2.5 rounded-lg border border-slate-700/30 bg-slate-950/30 px-2.5 py-1.5 text-left transition enabled:hover:border-slate-500/60 enabled:hover:bg-slate-900/70"
    >
      {children}
    </button>
  );
}

const ago = (iso: string) => formatDistanceToNow(new Date(iso), { addSuffix: true });

export function Leaderboards({ insights, onOpenUser, onOpen }: { insights: AdminInsights; onOpenUser: (id: string) => void; onOpen: (tab: string) => void }) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
      <Panel title="Top players (KP)" right={<LinkBtn onClick={() => onOpen('users')}>Users →</LinkBtn>}>
        <div className="space-y-1.5">
          {insights.topPlayers.length === 0 && <Empty text="No players." />}
          {insights.topPlayers.slice(0, 6).map((p, i) => (
            <Row key={p.id} onClick={() => onOpenUser(p.id)} title="Open player details">
              <span className="w-4 text-center text-[11px] font-bold text-slate-500">{i + 1}</span>
              <Avatar url={p.avatarUrl} name={p.username} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-100">{p.username}</p>
                <p className="truncate text-[10px] text-slate-500">{p.rank} · {fmt(p.xp)} XP</p>
              </div>
              <span className="text-sm font-bold tabular-nums text-amber-300">{fmt(p.kp)}</span>
            </Row>
          ))}
        </div>
      </Panel>

      <Panel title="Best sellers" right={<LinkBtn onClick={() => onOpen('shop')}>Shop →</LinkBtn>}>
        <div className="space-y-1.5">
          {insights.topItems.length === 0 && <Empty text="No purchases in this period." />}
          {insights.topItems.map((it, i) => (
            <Row key={it.name} onClick={() => onOpen('shop')}>
              <span className="w-4 text-center text-[11px] font-bold text-slate-500">{i + 1}</span>
              <p className="min-w-0 flex-1 truncate text-sm text-slate-100">{it.name}</p>
              <span className="text-[11px] text-slate-400">{it.count}×</span>
              <span className="text-sm font-bold tabular-nums text-amber-300">{fmt(it.vp)} VP</span>
            </Row>
          ))}
        </div>
      </Panel>

      <Panel title="Top spenders" right={<LinkBtn onClick={() => onOpen('inventory')}>Inventory →</LinkBtn>}>
        <div className="space-y-1.5">
          {insights.topSpenders.length === 0 && <Empty text="No spenders in this period." />}
          {insights.topSpenders.map((p, i) => (
            <Row key={p.id} onClick={() => onOpenUser(p.id)} title="Open player details">
              <span className="w-4 text-center text-[11px] font-bold text-slate-500">{i + 1}</span>
              <Avatar url={p.avatarUrl} name={p.username} />
              <p className="min-w-0 flex-1 truncate text-sm text-slate-100">{p.username}</p>
              <span className="text-[11px] text-slate-400">{p.count} buys</span>
              <span className="text-sm font-bold tabular-nums text-amber-300">{fmt(p.vp)}</span>
            </Row>
          ))}
        </div>
      </Panel>

      <Panel title="New players" right={<LinkBtn onClick={() => onOpen('users')}>All →</LinkBtn>}>
        <div className="space-y-1.5">
          {insights.recentSignups.length === 0 && <Empty text="No players." />}
          {insights.recentSignups.map((p) => (
            <Row key={p.id} onClick={() => onOpenUser(p.id)} title="Open player details">
              <Avatar url={p.avatarUrl} name={p.username} />
              <p className="min-w-0 flex-1 truncate text-sm text-slate-100">{p.username}</p>
              <span className="text-[10px] text-slate-500">{ago(p.createdAt)}</span>
            </Row>
          ))}
        </div>
      </Panel>
    </div>
  );
}

export function LiveFeeds({ insights, onOpenUser }: { insights: AdminInsights; onOpenUser: (id: string) => void }) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Panel title="Latest matches">
        <div className="space-y-1.5">
          {insights.recentMatches.length === 0 && <Empty text="No matches yet." />}
          {insights.recentMatches.map((m, i) => {
            const win = /win|victory|won|survive|escape/i.test(m.outcome);
            return (
              <Row key={`${m.id}-${i}`} onClick={() => onOpenUser(m.id)}>
                <Avatar url={m.avatarUrl} name={m.username} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-slate-100">{m.username}</p>
                  <p className="truncate text-[10px] capitalize text-slate-500">{m.mode.replace(/[_-]/g, ' ')} · +{m.xp} XP · +{m.vp} VP</p>
                </div>
                <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize', win ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300')}>
                  {m.outcome}
                </span>
                <span className="w-16 text-right text-[10px] text-slate-500">{ago(m.playedAt)}</span>
              </Row>
            );
          })}
        </div>
      </Panel>
      <Panel title="Latest purchases">
        <div className="space-y-1.5">
          {insights.recentPurchases.length === 0 && <Empty text="No purchases yet." />}
          {insights.recentPurchases.map((p, i) => (
            <Row key={`${p.id}-${i}`} onClick={() => onOpenUser(p.id)}>
              <Avatar url={p.avatarUrl} name={p.username} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-slate-100">{p.item}</p>
                <p className="truncate text-[10px] text-slate-500">{p.username}</p>
              </div>
              <span className="text-sm font-bold tabular-nums text-amber-300">{fmt(p.vp)} VP</span>
              <span className="w-16 text-right text-[10px] text-slate-500">{ago(p.createdAt)}</span>
            </Row>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function LinkBtn({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="text-[11px] text-primary hover:underline">
      {children}
    </button>
  );
}
