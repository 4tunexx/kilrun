'use client';

import { promptDialog } from '@/components/ui/ask-dialog';
import { useCallback, useEffect, useState } from 'react';
import { FileText, Pause, Play, RefreshCcw, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { HubLoadErrorState, HubLoadingState } from '@/components/ui/hub-loading-state';
import {
  adminSetReportStatus,
  type MatchLogDetail,
  type MatchLogSummary,
  type ReportRow,
} from '@/lib/admin-report-actions';
import { adminGetMatchLog, adminListMatchLogs, adminListReports } from '@/lib/reads';
import { adminPauseLiveMatch, adminResumeLiveMatch } from '@/lib/live-match-actions';

const REASON_LABEL: Record<string, string> = {
  cheating: 'Cheating',
  abuse: 'Abuse',
  griefing: 'Griefing',
  other: 'Other',
  call_admin: 'Called admin',
};
type StatusFilter = 'open' | 'reviewing' | 'closed' | 'all';

function ago(iso: string): string {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

function MatchLogView({ log }: { log: MatchLogDetail }) {
  const name = (id?: string) => log.players.find((p) => p.userId === id)?.username ?? (id ? id.slice(0, 6) : '—');
  return (
    <div className="space-y-2 mt-2">
      <p className="text-[11px] text-slate-500">
        {log.mode}
        {log.ranked ? ' · ranked' : ''} · {log.cancelled ? 'cancelled' : `winner ${log.winnerRole || 'n/a'}`} · started {ago(log.startedAt)}
        {log.truncated ? ' · log truncated' : ''}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-[10px] uppercase text-slate-500">
              <th className="py-1 pr-3">Player</th>
              <th className="pr-3">K</th>
              <th className="pr-3">D</th>
              <th className="pr-3">Dmg dealt</th>
              <th>Dmg taken</th>
            </tr>
          </thead>
          <tbody>
            {[...log.players]
              .sort((a, b) => b.kills - a.kills)
              .map((p) => (
                <tr key={p.userId} className="border-t border-slate-800 text-slate-300">
                  <td className="py-1 pr-3 font-semibold">
                    {p.username} <span className="text-slate-600 font-normal">{p.role}</span>
                  </td>
                  <td className="pr-3 tabular-nums">{p.kills}</td>
                  <td className="pr-3 tabular-nums">{p.deaths}</td>
                  <td className="pr-3 tabular-nums">{p.damageDealt}</td>
                  <td className="tabular-nums">{p.damageTaken}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <div className="max-h-64 overflow-y-auto border border-slate-800 bg-slate-950/40 p-2 space-y-0.5 text-[11px] font-mono">
        {log.events.map((e, i) => (
          <div key={i} className="flex gap-2 text-slate-400">
            <span className="w-12 shrink-0 text-slate-600 tabular-nums">{e.t.toFixed(1)}s</span>
            <span
              className={`w-12 shrink-0 uppercase ${e.kind === 'kill' ? 'text-rose-300' : e.kind === 'report' ? 'text-amber-300' : e.kind === 'pause' || e.kind === 'resume' ? 'text-sky-300' : 'text-slate-500'}`}
            >
              {e.kind}
            </span>
            <span className="text-slate-300">
              {e.kind === 'kill'
                ? `${name(e.userId)} killed ${name(e.targetUserId)}${e.weaponId ? ` (${e.weaponId})` : ''}`
                : e.kind === 'report'
                  ? `${name(e.userId)} reported ${e.targetUserId ? name(e.targetUserId) : 'the match'}: ${e.detail ?? ''}`
                  : `${name(e.userId)} ${e.detail ?? ''}`}
            </span>
          </div>
        ))}
        {log.events.length === 0 && <p className="text-slate-600">No events recorded.</p>}
      </div>
    </div>
  );
}

export function AdminReportsPanel() {
  const { toast } = useToast();
  const [section, setSection] = useState<'reports' | 'logs'>('reports');
  const [status, setStatus] = useState<StatusFilter>('open');
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [logs, setLogs] = useState<MatchLogSummary[]>([]);
  const [username, setUsername] = useState('');
  const [openLog, setOpenLog] = useState<MatchLogDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoadError(false);
    try {
      if (section === 'reports') setReports(await adminListReports({ status }));
      else setLogs(await adminListMatchLogs({ username }));
    } catch (e) {
      console.error('[admin-reports-panel]', e);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [section, status, username]);

  useEffect(() => {
    setLoading(true);
    void refresh();
    if (section !== 'reports') return;
    const t = window.setInterval(() => void refresh(), 15_000);
    return () => window.clearInterval(t);
  }, [refresh, section]);

  const guard = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key);
    try {
      const r = (await fn()) as { ok?: boolean; error?: string } | undefined;
      if (r && r.ok === false) throw new Error(r.error || 'Failed');
      if (ok) toast({ title: ok });
      await refresh();
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : 'Failed', variant: 'destructive' });
    } finally {
      setBusy(null);
    }
  };

  const showLog = async (matchId: string) => {
    if (openLog?.matchId === matchId) return setOpenLog(null);
    const l = await adminGetMatchLog(matchId).catch(() => null);
    if (!l) return toast({ title: 'No log for this match yet (logs are saved when the match ends).' });
    setOpenLog(l);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(['reports', 'logs'] as const).map((s) => (
          <Button key={s} size="sm" variant={section === s ? 'default' : 'outline'} onClick={() => setSection(s)}>
            {s === 'reports' ? 'Reports' : 'Match logs'}
          </Button>
        ))}
        {section === 'reports' &&
          (['open', 'reviewing', 'closed', 'all'] as const).map((f) => (
            <Button key={f} size="sm" variant={status === f ? 'secondary' : 'ghost'} onClick={() => setStatus(f)} className="capitalize">
              {f}
            </Button>
          ))}
        {section === 'logs' && (
          <div className="relative flex-1 min-w-[12rem]">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
            <Input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Player username…" className="pl-8 bg-slate-900/50 border-slate-700" />
          </div>
        )}
        <Button variant="outline" size="sm" onClick={() => void refresh()}>
          <RefreshCcw className="h-3.5 w-3.5 mr-1.5" /> Refresh
        </Button>
      </div>

      {loading ? (
        <HubLoadingState label="Loading" className="p-4" compact />
      ) : loadError ? (
        <HubLoadErrorState label="reports" className="p-4" />
      ) : section === 'reports' ? (
        reports.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">No {status === 'all' ? '' : status} reports.</p>
        ) : (
          <div className="space-y-1.5">
            {reports.map((r) => (
              <Card key={r.id} className="bg-slate-900/50 border-slate-700/50">
                <CardContent className="p-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 border ${r.reason === 'call_admin' ? 'text-amber-300 border-amber-500/40 bg-amber-500/10' : 'text-rose-300 border-rose-500/40 bg-rose-500/10'}`}
                    >
                      {REASON_LABEL[r.reason] ?? r.reason}
                    </span>
                    <p className="text-sm text-slate-100">
                      <b>{r.reporter}</b>
                      {r.target ? (
                        <>
                          {' '}
                          reported <b>{r.target}</b>
                        </>
                      ) : (
                        ' called an admin'
                      )}
                    </p>
                    {r.againstTarget30d > 1 && <span className="text-[10px] text-rose-300">{r.againstTarget30d} reports in 30 days</span>}
                    <span className="ml-auto text-[11px] text-slate-500">
                      {r.mode} · {ago(r.createdAt)} · {r.status}
                      {r.handledBy ? ` · ${r.handledBy}` : ''}
                    </span>
                  </div>
                  {r.note && <p className="text-xs text-slate-300 border-l-2 border-slate-700 pl-2">{r.note}</p>}
                  <div className="flex flex-wrap gap-1.5">
                    {r.roomId && (
                      <>
                        <Button size="sm" variant="outline" disabled={busy === `p${r.id}`} onClick={() => void guard(`p${r.id}`, () => adminPauseLiveMatch(r.roomId), 'Match paused')}>
                          <Pause className="h-3.5 w-3.5 mr-1" /> Pause match
                        </Button>
                        <Button size="sm" variant="outline" disabled={busy === `r${r.id}`} onClick={() => void guard(`r${r.id}`, () => adminResumeLiveMatch(r.roomId), 'Match resumed')}>
                          <Play className="h-3.5 w-3.5 mr-1" /> Resume
                        </Button>
                      </>
                    )}
                    {r.matchId && (
                      <Button size="sm" variant="outline" onClick={() => void showLog(r.matchId)}>
                        <FileText className="h-3.5 w-3.5 mr-1" /> {r.hasLog ? 'Match log' : 'Match log (after it ends)'}
                      </Button>
                    )}
                    {r.status === 'open' && (
                      <Button size="sm" variant="secondary" onClick={() => void guard(`s${r.id}`, () => adminSetReportStatus(r.id, 'reviewing'))}>
                        Take it
                      </Button>
                    )}
                    {r.status !== 'closed' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          const note = await promptDialog('Resolution note (optional)') ?? '';
                          void guard(`c${r.id}`, () => adminSetReportStatus(r.id, 'closed', note), 'Report closed');
                        }}
                      >
                        Close
                      </Button>
                    )}
                  </div>
                  {openLog && openLog.matchId === r.matchId && <MatchLogView log={openLog} />}
                </CardContent>
              </Card>
            ))}
          </div>
        )
      ) : logs.length === 0 ? (
        <p className="text-sm text-slate-500 py-8 text-center">No match logs{username ? ' for that player' : ' yet'}. Logs are saved when a match ends.</p>
      ) : (
        <div className="space-y-1.5">
          {logs.map((l) => (
            <Card key={l.matchId} className="bg-slate-900/50 border-slate-700/50">
              <CardContent className="p-3">
                <button type="button" className="w-full text-left flex items-center gap-3" onClick={() => void showLog(l.matchId)}>
                  <span className="text-sm font-semibold text-slate-100">{l.mode}</span>
                  <span className="text-xs text-slate-500">
                    {l.playerCount} players · {l.cancelled ? 'cancelled' : `winner ${l.winnerRole || 'n/a'}`}
                  </span>
                  <span className="ml-auto text-[11px] text-slate-500">{ago(l.endedAt)}</span>
                </button>
                {openLog?.matchId === l.matchId && <MatchLogView log={openLog} />}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
