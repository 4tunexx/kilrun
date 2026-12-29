'use client';

import { confirmDialog } from '@/components/ui/ask-dialog';
import { useCallback, useEffect, useState } from 'react';
import { RefreshCcw, Search, ShieldAlert, ShieldCheck, ShieldOff, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { PlayerAvatar } from '@/components/ui/player-avatar';
import { useToast } from '@/hooks/use-toast';
import { HubLoadErrorState, HubLoadingState } from '@/components/ui/hub-loading-state';
import {
  adminPulsarSummary,
  adminRevokePulsarDevice,
  type PulsarDeviceRow,
  type PulsarEventRow,
  type PulsarSummary,
} from '@/lib/admin-pulsar-actions';
import { adminListPulsarDevices, adminListPulsarEvents } from '@/lib/reads';

type Filter = 'all' | 'online' | 'flagged' | 'offline';
const FILTERS: Filter[] = ['all', 'online', 'flagged', 'offline'];
const STATE_STYLE: Record<PulsarDeviceRow['state'], string> = {
  online: 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10',
  flagged: 'text-rose-300 border-rose-500/40 bg-rose-500/10',
  offline: 'text-slate-400 border-slate-600/50 bg-slate-800/40',
  revoked: 'text-slate-500 border-slate-700/50 bg-slate-900/40',
};

function ago(iso: string | null): string {
  if (!iso) return 'never';
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

const Tile = ({ label, value, tone }: { label: string; value: number; tone?: string }) => (
  <Card className="bg-slate-900/50 border-slate-700/50">
    <CardContent className="p-3">
      <p className={`text-2xl font-black tabular-nums ${tone ?? 'text-slate-100'}`}>{value}</p>
      <p className="text-[10px] uppercase tracking-wide text-slate-500">{label}</p>
    </CardContent>
  </Card>
);

export function AdminPulsarPanel() {
  const { toast } = useToast();
  const [summary, setSummary] = useState<PulsarSummary | null>(null);
  const [rows, setRows] = useState<PulsarDeviceRow[]>([]);
  const [events, setEvents] = useState<PulsarEventRow[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoadError(false);
    try {
      const [s, list, ev] = await Promise.all([
        adminPulsarSummary(),
        adminListPulsarDevices({ query, filter, page }),
        adminListPulsarEvents({ limit: 30 }),
      ]);
      setSummary(s);
      setRows(list.rows);
      setTotalPages(list.totalPages);
      setEvents(ev);
    } catch (e) {
      console.error('[admin-pulsar-panel]', e);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [query, filter, page]);

  useEffect(() => {
    void refresh();
    const t = window.setInterval(() => void refresh(), 15_000);
    return () => window.clearInterval(t);
  }, [refresh]);

  const revoke = async (row: PulsarDeviceRow) => {
    if (!await confirmDialog(`Revoke ${row.username}'s PC "${row.label}"? Pulsar there stops working until they link it again.`)) return;
    setBusy(row.id);
    try {
      await adminRevokePulsarDevice(row.id);
      toast({ title: 'PC revoked' });
      await refresh();
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : 'Failed', variant: 'destructive' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          <Tile label="Players linked" value={summary.linkedPlayers} />
          <Tile label="PCs linked" value={summary.devices} />
          <Tile label="Online now" value={summary.onlineNow} tone="text-emerald-300" />
          <Tile label="Flagged now" value={summary.flaggedNow} tone={summary.flaggedNow ? 'text-rose-300' : undefined} />
          <Tile label="Flags (24h)" value={summary.flags24h} />
          <Tile label="Players flagged (24h)" value={summary.flagged24hPlayers} />
        </div>
      )}

      <p className="text-xs text-slate-500">
        Pulsar only reports which blocklisted programs are running. A match is not proof of cheating (tools like Wireshark or
        AutoHotkey can be innocent), so review before you act. Ranked locks automatically while a player is flagged.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[14rem]">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search by username…"
            className="pl-8 bg-slate-900/50 border-slate-700"
          />
        </div>
        {FILTERS.map((f) => (
          <Button
            key={f}
            size="sm"
            variant={filter === f ? 'default' : 'outline'}
            onClick={() => {
              setFilter(f);
              setPage(1);
            }}
            className="capitalize"
          >
            {f}
          </Button>
        ))}
        <Button variant="outline" size="sm" onClick={() => void refresh()}>
          <RefreshCcw className="h-3.5 w-3.5 mr-1.5" /> Refresh
        </Button>
      </div>

      {loading ? (
        <HubLoadingState label="Loading Pulsar" className="p-4" compact />
      ) : loadError ? (
        <HubLoadErrorState label="Pulsar" className="p-4" />
      ) : rows.length === 0 ? (
        <p className="text-sm text-slate-500 py-8 text-center">No linked PCs match.</p>
      ) : (
        <div className="space-y-1.5">
          {rows.map((r) => (
            <Card key={r.id} className="bg-slate-900/50 border-slate-700/50">
              <CardContent className="p-3 flex items-center gap-3">
                <PlayerAvatar src={r.avatarUrl} name={r.username} className="h-9 w-9" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-100 truncate">
                    {r.username} <span className="text-slate-500 font-normal">· {r.label}</span>
                  </p>
                  <p className="text-[11px] text-slate-500">
                    v{r.version || '?'} · {r.os || 'unknown OS'} · last scan {ago(r.lastSeenAt)} · linked {ago(r.createdAt)}
                  </p>
                  {r.findings.length > 0 && (
                    <p className="text-[11px] text-rose-300 truncate">Found: {r.findings.join(', ')}</p>
                  )}
                </div>
                <span className={`text-[10px] font-bold uppercase px-2 py-0.5 border ${STATE_STYLE[r.state]}`}>
                  {r.state === 'online' ? (
                    <ShieldCheck className="inline h-3 w-3 mr-1" />
                  ) : r.state === 'flagged' ? (
                    <ShieldAlert className="inline h-3 w-3 mr-1" />
                  ) : (
                    <ShieldOff className="inline h-3 w-3 mr-1" />
                  )}
                  {r.state}
                </span>
                {r.state !== 'revoked' && (
                  <Button size="sm" variant="ghost" disabled={busy === r.id} onClick={() => void revoke(r)} title="Revoke this PC">
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-1">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Prev
              </Button>
              <span className="text-xs text-slate-400">
                {page} / {totalPages}
              </span>
              <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
                Next
              </Button>
            </div>
          )}
        </div>
      )}

      <div>
        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1.5">Recent activity</p>
        {events.length === 0 ? (
          <p className="text-xs text-slate-600">Nothing yet.</p>
        ) : (
          <div className="space-y-1">
            {events.map((e) => (
              <div key={e.id} className="flex items-center gap-2 text-xs border border-slate-800 bg-slate-900/40 px-2.5 py-1.5">
                <span
                  className={`w-16 shrink-0 font-bold uppercase text-[10px] ${
                    e.kind === 'flagged' ? 'text-rose-300' : e.kind === 'revoked' ? 'text-amber-300' : 'text-emerald-300'
                  }`}
                >
                  {e.kind}
                </span>
                <span className="font-semibold text-slate-200">{e.username}</span>
                <span className="flex-1 truncate text-slate-500">{e.detail}</span>
                {e.kind === 'flagged' && e.flags7d > 1 && <span className="text-[10px] text-rose-300">{e.flags7d}× this week</span>}
                <span className="text-slate-600">{ago(e.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
