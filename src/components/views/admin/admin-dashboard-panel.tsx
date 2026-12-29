'use client';

import { confirmDialog } from '@/components/ui/ask-dialog';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import {
  Activity,
  AlertTriangle,
  Bell,
  CheckCircle2,
  Database,
  Flag,
  Gamepad2,
  Gift,
  Loader2,
  MessageCircle,
  MessageSquare,
  RefreshCw,
  Server,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Ticket,
  Trophy,
  Upload,
  UserPlus,
  Users,
  Wifi,
  XCircle,
  Coins,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { HubLoadingState } from '@/components/ui/hub-loading-state';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  adminRestartColyseus,
  adminToggleService,
  type AdminDashboardOverview,
} from '@/lib/admin-dashboard';
import { adminGetDashboardOverview, adminGetSchemaSyncStatus, adminGetDashboardInsights } from '@/lib/reads';
import { adminSyncDatabaseSchema } from '@/lib/admin-db-sync';
import { adminSeedProgression } from '@/lib/progression-actions';
import { type AdminInsights } from '@/lib/admin-dashboard-insights';
import {
  ActivityChart,
  DonutPanel,
  EconomyChart,
  HourlyChart,
  KpiCard,
  Leaderboards,
  LiveFeeds,
  ModesChart,
  RankChart,
  SERIES_COLORS,
  type KpiSpec,
} from '@/components/views/admin/admin-dashboard-insights';
import { adminImportSeedFile } from '@/lib/admin-seed-import';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

export function AdminDashboardPanel({
  isAdmin,
  onNavigate,
  onOpenUser,
}: {
  isAdmin: boolean;
  /** Jump to another admin tab (cards, quick actions and lists use this). */
  onNavigate?: (tab: string) => void;
  onOpenUser?: (userId: string) => void;
}) {
  const go = useCallback((tab: string) => onNavigate?.(tab), [onNavigate]);
  const openUser = useCallback((id: string) => onOpenUser?.(id), [onOpenUser]);
  const [insights, setInsights] = useState<AdminInsights | null>(null);
  const [rangeDays, setRangeDays] = useState(14);
  const [auto, setAuto] = useState(false);
  const [data, setData] = useState<AdminDashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [schemaStatus, setSchemaStatus] = useState<{
    version: string | null;
    at: string | null;
    cliPush: string | null;
    expectedVersion: string;
    upToDate: boolean;
  } | null>(null);
  const [lastSyncLog, setLastSyncLog] = useState<string[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const load = async (days = rangeDays) => {
    setLoading(true);
    try {
      const [overview, sync, ins] = await Promise.all([
        adminGetDashboardOverview(),
        adminGetSchemaSyncStatus(),
        adminGetDashboardInsights(days).catch(() => null),
      ]);
      setData(overview);
      setSchemaStatus(sync);
      if (ins) setInsights(ins);
    } catch (e: unknown) {
      toast({
        title: e instanceof Error ? e.message : 'Failed to load dashboard',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!auto) return;
    const t = window.setInterval(() => void load(), 30_000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, rangeDays]);

  const toggle = async (service: 'chat' | 'game', enabled: boolean) => {
    setBusy(`toggle-${service}`);
    try {
      await adminToggleService(service, enabled);
      toast({
        title:
          service === 'chat'
            ? enabled
              ? 'Live chat enabled'
              : 'Live chat disabled'
            : enabled
              ? 'Matches open'
              : 'Matches in maintenance',
      });
      await load();
    } catch (e: unknown) {
      toast({
        title: e instanceof Error ? e.message : 'Toggle failed',
        variant: 'destructive',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleRestartColyseus = async () => {
    if (
      !await confirmDialog(
        'Restart the Colyseus game server now? Active matches will disconnect. The host should bring it back in a few seconds.'
      )
    ) {
      return;
    }
    setBusy('colyseus');
    try {
      const result = await adminRestartColyseus();
      if (!result.ok) {
        toast({
          title: 'Colyseus restart failed',
          description: result.error,
          variant: 'destructive',
        });
        return;
      }
      toast({
        title: 'Colyseus restarting',
        description: result.detail ?? 'Restart signal sent',
      });
      await load();
    } catch (e: unknown) {
      toast({
        title: e instanceof Error ? e.message : 'Restart failed',
        variant: 'destructive',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleSeedDefaults = async () => {
    if (
      !await confirmDialog(
        'Upsert built-in Kilrun missions, achievements, badges, and shop items into MongoDB?'
      )
    ) {
      return;
    }
    setBusy('seed');
    try {
      const result = await adminSeedProgression();
      toast({
        title: 'Default progression loaded',
        description: `${result.missions} missions · ${result.achievements} achievements · ${result.badges} badges`,
      });
      await load();
    } catch (e: unknown) {
      toast({
        title: e instanceof Error ? e.message : 'Seed failed',
        variant: 'destructive',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleSchemaSync = async () => {
    if (
      !await confirmDialog(
        'Sync Prisma schema to MongoDB now? This runs prisma db push and verifies KP, peak ranks, Premium expiry, premiumConfigJson, MatchResult fields, and skins. Safe for Mongo — does not wipe player data.'
      )
    ) {
      return;
    }
    setBusy('schema');
    try {
      const result = await adminSyncDatabaseSchema();
      setLastSyncLog(result.steps);
      toast({
        title: 'Database schema synced',
        description:
          result.cliPush === 'ok'
            ? 'prisma db push OK · KP + skins ready'
            : `Field verify OK · CLI: ${result.cliPush}`,
      });
      await load();
    } catch (e: unknown) {
      toast({
        title: e instanceof Error ? e.message : 'Schema sync failed',
        variant: 'destructive',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleUpload = async (file: File | undefined) => {
    if (!file) return;
    setBusy('import');
    try {
      const text = await file.text();
      const result = await adminImportSeedFile(text, file.name);
      toast({
        title: 'Seed import complete',
        description: `${result.missions} missions · ${result.achievements} achievements · ${result.badges} badges · ${result.shopItems} shop`,
      });
      await load();
    } catch (e: unknown) {
      toast({
        title: e instanceof Error ? e.message : 'Import failed',
        variant: 'destructive',
      });
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  if (loading && !data) {
    return (
      <div className="py-2">
        <HubLoadingState label="Loading the operations dashboard" className="p-6" />
      </div>
    );
  }

  if (!data) return null;
  const s = data.stats;
  const ser = (k: keyof Omit<import('@/lib/admin-dashboard-insights').InsightDay, 'date'>) =>
    insights?.days.map((d) => d[k]);
  const cur = insights?.current;
  const prev = insights?.previous;

  const kpis: KpiSpec[] = [
    {
      id: 'players',
      label: 'Players',
      value: s.players.toLocaleString(),
      icon: <Users className="h-4 w-4" />,
      color: SERIES_COLORS.cyan,
      series: ser('signups'),
      cur: cur?.signups,
      prev: prev?.signups,
      hint: `+${s.newPlayers7d} this week`,
      details: [
        ['Email verified', s.emailVerified],
        ['VIP', s.vip],
        ['Banned', s.banned],
        ['Muted', s.muted],
      ],
      goto: 'users',
    },
    {
      id: 'online',
      label: 'Online now',
      value: insights ? insights.activeNow : '—',
      icon: <Wifi className="h-4 w-4" />,
      color: SERIES_COLORS.emerald,
      hint: insights ? `${insights.active24h} in 24h · ${insights.active7d} in 7d` : undefined,
      details: insights
        ? [
            ['Seen in last 5 min', insights.activeNow],
            ['Seen in last 24h', insights.active24h],
            ['Seen in last 7 days', insights.active7d],
          ]
        : undefined,
      goto: 'live',
    },
    {
      id: 'matches',
      label: 'Matches today',
      value: s.matchesToday,
      icon: <Gamepad2 className="h-4 w-4" />,
      color: SERIES_COLORS.violet,
      series: ser('matches'),
      cur: cur?.matches,
      prev: prev?.matches,
      hint: `${s.matches.toLocaleString()} all-time`,
      details: insights?.modes.slice(0, 4).map((m) => [m.mode.replace(/[_-]/g, ' '), m.matches] as [string, number]),
      goto: 'live',
    },
    {
      id: 'vp',
      label: 'VP spent',
      value: s.vpSpent.toLocaleString(),
      icon: <Coins className="h-4 w-4" />,
      color: SERIES_COLORS.amber,
      series: ser('vpSpent'),
      cur: cur?.vpSpent,
      prev: prev?.vpSpent,
      hint: `${s.purchases} purchases all-time`,
      details: [
        ['Purchases (period)', cur?.purchases ?? 0],
        ['VP earned (period)', (cur?.vpEarned ?? 0).toLocaleString()],
        ['Shop items', s.storeItems],
      ],
      goto: 'shop',
    },
    {
      id: 'tickets',
      label: 'Open tickets',
      value: s.openTickets,
      icon: <Ticket className="h-4 w-4" />,
      color: SERIES_COLORS.rose,
      series: ser('tickets'),
      cur: cur?.tickets,
      prev: prev?.tickets,
      goodWhenDown: true,
      warn: s.openTickets > 0,
      hint: `${s.inProgressTickets} in progress · ${s.resolvedTickets} resolved`,
      goto: 'support',
    },
    {
      id: 'moderation',
      label: 'Banned / muted',
      value: `${s.banned} / ${s.muted}`,
      icon: <ShieldAlert className="h-4 w-4" />,
      color: SERIES_COLORS.orange,
      warn: s.banned > 0,
      hint: `${s.auditLast24h} staff actions (24h)`,
      goto: 'moderation',
    },
    {
      id: 'chat',
      label: 'Chat messages',
      value: s.chatMessages.toLocaleString(),
      icon: <MessageSquare className="h-4 w-4" />,
      color: SERIES_COLORS.emerald,
      series: ser('chat'),
      cur: cur?.chat,
      prev: prev?.chat,
      hint: data.site.chatEnabled ? 'Live chat on' : 'Live chat OFF',
      goto: 'moderation',
    },
    {
      id: 'forum',
      label: 'Forum posts',
      value: s.forumPosts,
      icon: <MessageCircle className="h-4 w-4" />,
      color: SERIES_COLORS.sky,
      series: ser('forum'),
      cur: cur?.forum,
      prev: prev?.forum,
      hint: `${s.forumReplies} replies`,
      goto: 'moderation',
    },
    {
      id: 'cases',
      label: 'Case opens',
      value: cur?.caseOpens ?? '—',
      icon: <Gift className="h-4 w-4" />,
      color: SERIES_COLORS.orange,
      series: ser('caseOpens'),
      cur: cur?.caseOpens,
      prev: prev?.caseOpens,
      hint: `in the last ${rangeDays} days`,
      goto: 'cases',
    },
    {
      id: 'clans',
      label: 'Clans',
      value: insights?.clans.total ?? '—',
      icon: <Flag className="h-4 w-4" />,
      color: SERIES_COLORS.violet,
      hint: insights ? `${insights.clans.members} members` : undefined,
      goto: 'clans',
    },
    {
      id: 'progression',
      label: 'Progression',
      value: `${s.missions} missions`,
      icon: <Trophy className="h-4 w-4" />,
      color: SERIES_COLORS.amber,
      hint: `${s.achievements} achievements · ${s.badges} badges`,
      details: [
        ['Missions', s.missions],
        ['Achievements', s.achievements],
        ['Badges', s.badges],
        ['Inventory rows', s.inventoryItems],
      ],
      goto: 'missions',
    },
    {
      id: 'content',
      label: 'Content',
      value: `${s.newsPosts + s.guides} items`,
      icon: <Sparkles className="h-4 w-4" />,
      color: SERIES_COLORS.cyan,
      hint: `${s.newsPosts} news · ${s.guides} guides · ${s.friendships} friendships`,
      goto: 'content',
    },
  ];

  const attention: Array<{ label: string; tab?: string; tone: 'bad' | 'warn' }> = [];
  data.services.forEach((svc) => {
    if (!svc.ok && !svc.toggleable) attention.push({ label: `${svc.label}: ${svc.detail}`, tone: 'bad' });
  });
  if (data.site.gameDisabled) attention.push({ label: 'Maintenance mode is ON', tone: 'warn' });
  if (!data.site.chatEnabled) attention.push({ label: 'Live chat is disabled', tone: 'warn' });
  if (s.openTickets > 0) attention.push({ label: `${s.openTickets} open support ticket${s.openTickets > 1 ? 's' : ''}`, tab: 'support', tone: 'warn' });
  if (schemaStatus && !schemaStatus.upToDate && isAdmin) attention.push({ label: 'Database schema needs sync', tone: 'warn' });

  const quickActions: Array<{ label: string; tab: string; icon: React.ReactNode; hint: string; badge?: number }> = [
    { label: 'Players', tab: 'users', icon: <Users className="h-3.5 w-3.5" />, hint: 'Search, edit, ban or grant items' },
    { label: 'Support', tab: 'support', icon: <Ticket className="h-3.5 w-3.5" />, hint: 'Answer tickets', badge: s.openTickets },
    { label: 'Moderation', tab: 'moderation', icon: <ShieldAlert className="h-3.5 w-3.5" />, hint: 'Chat, forum, bans and mutes' },
    ...(isAdmin
      ? [
          { label: 'Live matches', tab: 'live', icon: <Gamepad2 className="h-3.5 w-3.5" />, hint: 'Rooms running right now' },
          { label: 'Shop', tab: 'shop', icon: <ShoppingBag className="h-3.5 w-3.5" />, hint: 'Items, prices and sales' },
          { label: 'Cases', tab: 'cases', icon: <Gift className="h-3.5 w-3.5" />, hint: 'Crate drops and odds' },
          { label: 'Missions', tab: 'missions', icon: <Trophy className="h-3.5 w-3.5" />, hint: 'Daily and weekly missions' },
          { label: 'Invite player', tab: 'engineInvites', icon: <UserPlus className="h-3.5 w-3.5" />, hint: 'Kilrun Engine invites' },
          { label: 'Powers', tab: 'powers', icon: <Sparkles className="h-3.5 w-3.5" />, hint: 'Skill-tree powers' },
        ]
      : []),
    { label: 'Audit log', tab: 'audit', icon: <Activity className="h-3.5 w-3.5" />, hint: 'Who changed what' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Activity className="h-5 w-5 text-primary" /> Operations overview
          </h2>
          <p className="text-xs text-slate-400">
            Live platform health, growth, economy and moderation in one place
            {insights && (
              <> · updated {formatDistanceToNow(new Date(insights.generatedAt), { addSuffix: true })}</>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-700/60 bg-slate-900/60 p-0.5">
            {[7, 14, 30].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setRangeDays(d);
                  void load(d);
                }}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-medium transition',
                  rangeDays === d ? 'bg-primary/20 text-primary' : 'text-slate-400 hover:text-slate-200'
                )}
              >
                {d}d
              </button>
            ))}
          </div>
          <label className="flex items-center gap-1.5 text-xs text-slate-400" title="Reload every 30 seconds">
            <Switch checked={auto} onCheckedChange={setAuto} /> Auto
          </label>
          <Button variant="outline" size="sm" disabled={loading || Boolean(busy)} onClick={() => void load()}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <RefreshCw className="h-4 w-4 mr-1.5" />}
            Refresh
          </Button>
        </div>
      </div>

      {/* Needs attention */}
      {attention.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {attention.map((a) => (
            <button
              key={a.label}
              type="button"
              onClick={() => (a.tab ? go(a.tab) : undefined)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition hover:brightness-125',
                a.tone === 'bad'
                  ? 'border-rose-500/50 bg-rose-950/30 text-rose-200'
                  : 'border-amber-500/50 bg-amber-950/30 text-amber-200'
              )}
            >
              {a.tone === 'bad' ? <ShieldAlert className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
              {a.label}
            </button>
          ))}
        </div>
      )}

      {/* Quick actions */}
      <div className="rounded-xl border border-slate-700/40 bg-slate-800/30 p-3">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Quick actions</p>
        <div className="flex flex-wrap gap-2">
          {quickActions.map((q) => (
            <Button
              key={q.label}
              size="sm"
              variant="secondary"
              className="h-8 gap-1.5 bg-slate-700/50 text-xs hover:bg-slate-600/60"
              onClick={() => go(q.tab)}
              title={q.hint}
            >
              {q.icon}
              {q.label}
              {q.badge ? (
                <span className="ml-0.5 rounded-full bg-amber-500/25 px-1.5 text-[10px] font-bold text-amber-200">{q.badge}</span>
              ) : null}
            </Button>
          ))}
          {isAdmin && (
            <Button
              size="sm"
              variant="outline"
              className={cn('h-8 gap-1.5 text-xs', data.site.gameDisabled ? 'border-amber-500/60 text-amber-200' : '')}
              disabled={busy === 'toggle-game'}
              onClick={() => void toggle('game', data.site.gameDisabled)}
              title="Open or close matchmaking for players"
            >
              <Gamepad2 className="h-3.5 w-3.5" />
              {data.site.gameDisabled ? 'Re-open matches' : 'Maintenance mode'}
            </Button>
          )}
          {isAdmin && (
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              disabled={busy === 'toggle-chat'}
              onClick={() => void toggle('chat', !data.site.chatEnabled)}
              title="Turn live chat on or off"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              {data.site.chatEnabled ? 'Mute chat' : 'Enable chat'}
            </Button>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
        {kpis.map((k) => (
          <KpiCard key={k.id} spec={k} onOpen={go} rangeDays={rangeDays} />
        ))}
      </div>

      {insights ? (
        <>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <div className="xl:col-span-2">
              <ActivityChart insights={insights} />
            </div>
            <EconomyChart insights={insights} />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <ModesChart insights={insights} onOpen={go} />
            <RankChart insights={insights} />
            <HourlyChart insights={insights} />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <DonutPanel title="Players by role" data={insights.roles} nameKey="role" onOpen={go} goto="users" />
            <DonutPanel title="Support by category" data={insights.ticketCategories} nameKey="category" onOpen={go} goto="support" />
            <DonutPanel title="Case drops by rarity" data={insights.caseRarities} nameKey="rarity" onOpen={go} goto="cases" />
          </div>

          <Leaderboards insights={insights} onOpenUser={openUser} onOpen={go} />
          <LiveFeeds insights={insights} onOpenUser={openUser} />
        </>
      ) : (
        <p className="rounded-xl border border-slate-700/40 bg-slate-800/30 p-4 text-sm text-slate-400">
          Charts could not be loaded. Counts above are still live — press Refresh to retry.
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Services */}
        <Card className="bg-slate-800/40 border-slate-700/30 lg:col-span-1">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Server className="h-4 w-4 text-primary" /> Service status
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.services.map((svc) => (
              <div
                key={svc.id}
                className="flex items-start gap-2 rounded-lg border border-slate-700/40 bg-slate-950/30 p-2.5"
              >
                {svc.ok ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium">{svc.label}</p>
                    {svc.toggleable && isAdmin && (
                      <Switch
                        checked={Boolean(svc.toggledOn)}
                        disabled={busy === `toggle-${svc.id === 'game' ? 'game' : 'chat'}`}
                        onCheckedChange={(v) =>
                          void toggle(svc.id === 'game' ? 'game' : 'chat', v)
                        }
                      />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 truncate">{svc.detail}</p>
                </div>
              </div>
            ))}
            {isAdmin && (
              <div className="rounded-lg border border-sky-700/40 bg-sky-950/20 p-2.5 space-y-2">
                <p className="text-sm font-medium flex items-center gap-2">
                  <Server className="h-4 w-4 text-sky-300" /> Colyseus game server
                </p>
                <p className="text-[11px] text-slate-500">
                  Soft-restart rooms after deploy. Set{' '}
                  <code className="text-slate-400">GAME_SERVER_ADMIN_SECRET</code> on both
                  web and game server.
                </p>
                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full"
                  disabled={Boolean(busy)}
                  onClick={() => void handleRestartColyseus()}
                >
                  {busy === 'colyseus' ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                  ) : (
                    <RefreshCw className="h-4 w-4 mr-1.5" />
                  )}
                  Restart Colyseus
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent audit */}
        <Card className="bg-slate-800/40 border-slate-700/30 lg:col-span-1">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Recent staff actions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 max-h-80 overflow-y-auto">
            {data.recentAudit.length === 0 ? (
              <p className="text-sm text-slate-500">No audit entries yet.</p>
            ) : (
              data.recentAudit.map((log) => (
                <div
                  key={log.id}
                  className="rounded-lg bg-slate-950/40 border border-slate-700/30 px-2.5 py-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="outline" className="text-[10px] capitalize">
                      {log.action.replace(/_/g, ' ')}
                    </Badge>
                    <span className="text-[10px] text-slate-500">
                      {formatDistanceToNow(new Date(log.createdAt), {
                        addSuffix: true,
                      })}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mt-1 truncate">
                    {log.actorUsername}
                    {log.targetUsername ? ` → ${log.targetUsername}` : ''}
                  </p>
                  {log.detail && (
                    <p className="text-[11px] text-slate-500 truncate">{log.detail}</p>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Tickets + content counts */}
        <Card className="bg-slate-800/40 border-slate-700/30 lg:col-span-1">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <MessageCircle className="h-4 w-4 text-primary" /> Support queue
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex flex-wrap gap-2 text-xs mb-2">
              <Badge variant="outline">{s.openTickets} open</Badge>
              <Badge variant="outline">{s.inProgressTickets} in progress</Badge>
              <Badge variant="outline">{s.resolvedTickets} resolved</Badge>
            </div>
            {data.recentTickets.length === 0 ? (
              <p className="text-sm text-slate-500">No recent tickets.</p>
            ) : (
              data.recentTickets.map((t) => (
                <button
                  type="button"
                  onClick={() => go('support')}
                  key={t.id}
                  className="block w-full text-left rounded-lg bg-slate-950/40 border border-slate-700/30 px-2.5 py-2 hover:border-slate-500/60"
                >
                  <p className="text-sm font-medium truncate">{t.subject}</p>
                  <p className="text-[11px] text-slate-500">
                    {t.username} · {t.status} ·{' '}
                    {formatDistanceToNow(new Date(t.createdAt), {
                      addSuffix: true,
                    })}
                  </p>
                </button>
              ))
            )}
            <div className="pt-2 grid grid-cols-2 gap-2 text-xs text-slate-400">
              <p>Achievements: {s.achievements}</p>
              <p>Badges: {s.badges}</p>
              <p>News: {s.newsPosts}</p>
              <p>Guides: {s.guides}</p>
              <p>Inventory rows: {s.inventoryItems}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {isAdmin && (
        <Card className="bg-slate-800/40 border-slate-700/30">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Database className="h-4 w-4 text-primary" /> Database schema sync
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-slate-400">
              After deploying schema changes (KP, peak ranks, Premium, rank config, MatchResult,
              equippedSkins), press this once so Mongo gets the new fields. No CLI needed on your
              laptop. Then run <strong>Seed progression</strong> below for Horde / Competitive
              missions &amp; badges.
            </p>
            <div className="rounded-lg border border-slate-700/50 bg-slate-950/40 px-3 py-2 text-xs text-slate-400 space-y-1">
              <p>
                Expected version:{' '}
                <span className="font-mono text-slate-200">
                  {schemaStatus?.expectedVersion ?? '—'}
                </span>
              </p>
              <p>
                Last sync:{' '}
                {schemaStatus?.at ? (
                  <>
                    <span className="text-slate-200">
                      {formatDistanceToNow(new Date(schemaStatus.at), { addSuffix: true })}
                    </span>
                    {schemaStatus.upToDate ? (
                      <Badge className="ml-2 bg-emerald-600/30 text-emerald-200 border-emerald-500/40">
                        up to date
                      </Badge>
                    ) : (
                      <Badge className="ml-2 bg-amber-600/30 text-amber-100 border-amber-500/40">
                        needs sync
                      </Badge>
                    )}
                  </>
                ) : (
                  <span className="text-amber-200">never — run sync before using shop skins</span>
                )}
              </p>
            </div>
            <Button
              disabled={Boolean(busy)}
              onClick={() => void handleSchemaSync()}
              className="bg-cyan-700 hover:bg-cyan-600"
            >
              {busy === 'schema' ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : (
                <Database className="h-4 w-4 mr-2" />
              )}
              Sync database schema (prisma db push)
            </Button>
            {lastSyncLog && lastSyncLog.length > 0 && (
              <ul className="text-[11px] text-slate-500 space-y-0.5 font-mono">
                {lastSyncLog.map((line) => (
                  <li key={line}>· {line}</li>
                ))}
              </ul>
            )}
            <p className="text-xs text-slate-500 flex items-start gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-400" />
              Safe on MongoDB — does not wipe players. If CLI push is skipped on serverless,
              field verify still confirms skins can save.
            </p>
          </CardContent>
        </Card>
      )}

      {isAdmin && (
        <Card className="bg-slate-800/40 border-slate-700/30">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Database className="h-4 w-4 text-primary" /> Data import → MongoDB
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-slate-400">
              Upload a <code className="text-slate-300">.json</code> seed bundle or a{' '}
              <code className="text-slate-300">.sql</code> dump with{' '}
              <code className="text-slate-300">INSERT INTO</code> rows for missions,
              achievements, badges, or shop items. Rows are upserted by key/SKU —
              nothing is wiped.
            </p>
            <div className="rounded-lg border border-slate-700/50 bg-slate-950/40 p-3 text-[11px] text-slate-500 font-mono whitespace-pre-wrap">
              {`{
  "missions": [{ "key": "ig_play_1", "title": "...", "metric": "runs", "targetCount": 1, "rewardXp": 50, "category": "game" }],
  "achievements": [],
  "badges": [],
  "shopItems": [{ "itemSku": "neon-trail", "itemName": "Neon Trail", "vpPrice": 500, "itemCategory": "cosmetic" }]
}`}
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                ref={fileRef}
                type="file"
                accept=".json,.sql,application/json,text/plain"
                className="hidden"
                onChange={(e) => void handleUpload(e.target.files?.[0])}
              />
              <Button
                disabled={Boolean(busy)}
                onClick={() => fileRef.current?.click()}
              >
                {busy === 'import' ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                ) : (
                  <Upload className="h-4 w-4 mr-2" />
                )}
                Upload SQL / JSON seed
              </Button>
              <Button
                variant="outline"
                disabled={Boolean(busy)}
                onClick={() => void handleSeedDefaults()}
              >
                {busy === 'seed' && (
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                )}
                Load built-in Kilrun defaults
              </Button>
            </div>
            <p className="text-xs text-slate-500 flex items-start gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-400" />
              Built-in defaults only fill missing/outdated progression catalogs — they
              do not delete player data.
            </p>
          </CardContent>
        </Card>
      )}

      {data.site.gameDisabled && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-3 flex items-start gap-2">
          <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0" />
          <div>
            <p className="font-medium text-amber-200">Maintenance mode is ON</p>
            <p className="text-sm text-amber-100/80">
              {data.site.gameDisabledMsg || 'Deathrun is disabled for players.'}
            </p>
            {isAdmin && (
              <div className="flex items-center gap-2 mt-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs border-amber-500/40 text-amber-100 hover:bg-amber-500/10"
                  disabled={busy === 'toggle-game'}
                  onClick={() => void toggle('game', true)}
                >
                  Re-open game
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
