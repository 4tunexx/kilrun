'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, ShieldCheck, ShieldAlert, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  createPulsarLinkCode,
  revokePulsarDevice,
  type MyPulsarStatus,
} from '@/lib/pulsar-actions';
import { getMyPulsarStatus } from '@/lib/reads';

const POLL_MS = 15_000;

/** Live server-verified Pulsar status for the signed-in player. */
export function usePulsarStatus() {
  const [status, setStatus] = useState<MyPulsarStatus | null>(null);
  const refresh = useCallback(async () => {
    try {
      setStatus(await getMyPulsarStatus());
    } catch {
      // Signed out or offline: keep the last known value.
    }
  }, []);
  useEffect(() => {
    void refresh();
    const t = window.setInterval(refresh, POLL_MS);
    return () => window.clearInterval(t);
  }, [refresh]);
  return { status, refresh };
}

export const PulsarDialog: React.FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  status: MyPulsarStatus | null;
  onRefresh: () => void;
}> = ({ open, onOpenChange, status, onRefresh }) => {
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) setCode(null);
  }, [open]);

  const makeCode = async () => {
    setBusy(true);
    setError('');
    try {
      setCode((await createPulsarLinkCode()).code);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create a code');
    } finally {
      setBusy(false);
    }
  };

  const online = !!status?.online;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md border-white/10 bg-slate-950 text-white">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {online ? <ShieldCheck className="h-5 w-5 text-emerald-300" /> : <ShieldAlert className="h-5 w-5 text-amber-300" />}
            Pulsar anti-cheat
          </DialogTitle>
          <DialogDescription className="text-slate-400">
            Ranked needs Pulsar running on your PC. It checks for cheat tools and debuggers while you play.
          </DialogDescription>
        </DialogHeader>

        <div
          className={`rounded-lg border px-3 py-2 text-sm ${
            online ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200' : 'border-slate-700 bg-slate-900 text-slate-300'
          }`}
        >
          {online && 'Online — your PC is clean. Ranked is unlocked.'}
          {!online && status?.status === 'flagged' && `Flagged: ${status.findings.join(', ') || 'blocked program found'}. Close it and Pulsar will clear within a minute.`}
          {!online && status?.status === 'offline' && 'Offline — start Pulsar on your PC (it must stay open while you play).'}
          {!online && (!status || status.status === 'none') && 'Not set up yet. Download Pulsar, then link this PC.'}
        </div>

        <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-300">
          <li>
            <a href={status?.downloadUrl ?? '/api/pulsar/download'} className="inline-flex items-center gap-1 text-cyan-300 underline">
              <Download className="h-3.5 w-3.5" /> Download Pulsar for Windows
            </a>
          </li>
          <li>Run it, and when it asks for a link code, get one here.</li>
        </ol>

        {code ? (
          <div className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 p-3 text-center">
            <div className="font-mono text-3xl font-black tracking-[0.3em] text-white">{code}</div>
            <p className="mt-1 text-[11px] text-slate-400">Type this into Pulsar within 10 minutes. It works once.</p>
          </div>
        ) : (
          <Button disabled={busy} onClick={makeCode} className="w-full">
            {busy ? 'Creating…' : 'Link this PC — get a code'}
          </Button>
        )}
        {error && <p className="text-xs text-red-300">{error}</p>}

        {status && status.devices.length > 0 && (
          <div className="space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Linked PCs</p>
            {status.devices.map((d) => (
              <div key={d.id} className="flex items-center justify-between rounded border border-white/10 px-2 py-1.5 text-xs">
                <span>
                  {d.label} <span className="text-slate-500">v{d.version || '?'}</span>
                </span>
                <span className="flex items-center gap-2">
                  <span className={d.online ? 'text-emerald-300' : 'text-slate-500'}>{d.online ? 'Online' : 'Offline'}</span>
                  <button
                    type="button"
                    aria-label="Remove this PC"
                    className="text-slate-500 hover:text-red-300"
                    onClick={async () => {
                      await revokePulsarDevice(d.id);
                      onRefresh();
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </span>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
