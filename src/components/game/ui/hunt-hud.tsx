'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { NetHuntState, NetRoomState } from '../net/types';
import type { GameConnection } from '../net/connection';

const fmt = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const PHASE_LABEL: Record<NetHuntState['phase'], string> = {
  off: '',
  run: 'RUN — reach the platform and press the button',
  gather: 'GATHER — get on the platform and press the button!',
  hunt: 'HUNT — kill the trapper!',
  maze: 'MAZE — find the exit',
  return: 'TRAPPER DOWN — everyone back to the platform',
  ended: '',
};

/** "Press the button!" reminder with the runner's Steam avatar, re-shown every 5 s while it applies. */
const PressReminder: React.FC<{ active: boolean; avatarUrl?: string; name: string }> = ({
  active,
  avatarUrl,
  name,
}) => {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!active) {
      setShown(false);
      return;
    }
    let hide: ReturnType<typeof setTimeout> | undefined;
    const pulse = () => {
      setShown(true);
      clearTimeout(hide);
      hide = setTimeout(() => setShown(false), 2500);
    };
    pulse();
    const iv = setInterval(pulse, 5000);
    return () => {
      clearInterval(iv);
      clearTimeout(hide);
    };
  }, [active]);
  if (!active || !shown) return null;
  return (
    <div className="absolute top-36 left-1/2 -translate-x-1/2 z-[130] pointer-events-none animate-pulse">
      <div className="flex items-center gap-3 rounded-2xl border-2 border-amber-400 bg-black/80 px-5 py-3 shadow-[0_0_30px_rgba(251,191,36,0.5)]">
        {avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={avatarUrl} alt="" className="h-12 w-12 rounded-full border-2 border-amber-300" />
        ) : (
          <div className="h-12 w-12 rounded-full bg-amber-500/30 border-2 border-amber-300" />
        )}
        <div>
          <p className="text-[10px] uppercase tracking-widest text-amber-300 font-bold">{name}</p>
          <p className="text-2xl font-black text-white">Press the button!</p>
        </div>
      </div>
    </div>
  );
};

export const HuntHud: React.FC<{
  room: NetRoomState;
  localSessionId: string;
  localRole: string;
  localAlive: boolean;
  localName: string;
  localAvatarUrl?: string;
  connectionRef: React.MutableRefObject<GameConnection | null>;
}> = ({ room, localSessionId, localRole, localAlive, localName, localAvatarUrl, connectionRef }) => {
  const hunt = room.hunt;
  const phase = hunt?.phase ?? 'off';
  const live = !!hunt && phase !== 'off' && room.phase === 'playing';
  const isTrapper = localRole === 'trapper';
  const me = hunt?.stats.find((r) => r.sessionId === localSessionId);
  const huntRef = useRef(hunt);
  huntRef.current = hunt;

  // Trapper powers: 1 rocket · 2 thunder · 3 earthquake.  Runners: 4 hands · 5 knife.
  useEffect(() => {
    if (!live) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const h = huntRef.current;
      if (!h) return;
      if (isTrapper) {
        if (e.code === 'Digit1' && !h.rocketUsed) connectionRef.current?.sendActivateAbility('rocket');
        if (e.code === 'Digit2' && !h.thunderUsed) connectionRef.current?.sendActivateAbility('thunder');
        if (e.code === 'Digit3' && !h.quakeUsed) connectionRef.current?.sendActivateAbility('earthquake');
      } else if (localAlive) {
        if (e.code === 'Digit4') connectionRef.current?.sendHuntWeapon('hands');
        if (e.code === 'Digit5') connectionRef.current?.sendHuntWeapon('pack_bayonet');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [live, isTrapper, localAlive, connectionRef]);

  if (!hunt || !live) return null;

  const timer =
    phase === 'gather'
      ? `Course ${fmt(hunt.courseLeftMs)} · Press ${fmt(hunt.pressLeftMs)}`
      : phase === 'hunt'
        ? `Hunt ${fmt(hunt.huntLeftMs)}`
        : phase === 'return'
          ? `Return ${fmt(hunt.returnLeftMs)}`
          : '';
  const roundLeft = fmt(hunt.roundLimitMs - hunt.roundMs);
  const alive = hunt.stats.filter((r) => !r.lazy).length;

  const power = (key: string, label: string, used: boolean, ability: string) => (
    <button
      type="button"
      disabled={used}
      onClick={() => connectionRef.current?.sendActivateAbility(ability)}
      className={`pointer-events-auto rounded-lg border px-3 py-2 text-sm font-black ${
        used
          ? 'border-slate-700 bg-slate-900/70 text-slate-600 line-through'
          : 'border-rose-400 bg-rose-600/80 text-white hover:bg-rose-500'
      }`}
    >
      <span className="opacity-70 mr-1">[{key}]</span>
      {label}
    </button>
  );

  return (
    <>
      <div className="absolute top-[max(1rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[120] pointer-events-none">
        <div className="rounded-xl border border-rose-500/50 bg-black/75 px-4 py-2 text-center backdrop-blur">
          <p className="text-[10px] uppercase tracking-widest text-rose-300/90 font-bold">
            {PHASE_LABEL[phase]}
          </p>
          <p className="text-lg font-black text-white tabular-nums">
            {timer}
            <span className="text-sm font-bold text-slate-400 ml-3">
              Round {roundLeft} · {alive} runner{alive === 1 ? '' : 's'} left
            </span>
          </p>
          {hunt.buttonLocked && hunt.startedBy && (
            <p className="text-[11px] text-amber-300">Hunt started by {hunt.startedBy}</p>
          )}
        </div>
      </div>

      {!isTrapper && me && !me.lazy && (
        <PressReminder active={me.needsPress && localAlive} avatarUrl={localAvatarUrl} name={localName} />
      )}

      {isTrapper && (
        <div className="absolute bottom-24 left-1/2 -translate-x-1/2 z-[120] flex gap-2">
          {power('1', 'Rocket', hunt.rocketUsed, 'rocket')}
          {power('2', 'Thunder', hunt.thunderUsed, 'thunder')}
          {power('3', 'Earthquake', hunt.quakeUsed, 'earthquake')}
        </div>
      )}

      {!isTrapper && localAlive && (phase === 'hunt' || phase === 'maze' || phase === 'return') && (
        <div className="absolute bottom-24 left-1/2 -translate-x-1/2 z-[120] pointer-events-none">
          <p className="rounded-lg bg-black/60 px-3 py-1 text-xs font-bold text-slate-200">
            [4] Hands · [5] Knife
          </p>
        </div>
      )}

      {!isTrapper && !localAlive && (
        <div className="absolute bottom-24 left-1/2 -translate-x-1/2 z-[120] pointer-events-none">
          <p className="rounded-lg bg-black/60 px-3 py-1 text-xs font-bold text-sky-200">
            You&apos;re out — watch from the glass ceiling (chat still works)
          </p>
        </div>
      )}
    </>
  );
};

/** Per-runner stats table for the results screen. */
export const HuntResults: React.FC<{ hunt?: NetHuntState }> = ({ hunt }) => {
  if (!hunt || hunt.phase === 'off' || hunt.stats.length === 0) return null;
  const rows = [...hunt.stats].sort((a, b) => {
    const fa = a.finishTimeMs < 0 ? Infinity : a.finishTimeMs;
    const fb = b.finishTimeMs < 0 ? Infinity : b.finishTimeMs;
    return fa - fb;
  });
  return (
    <table className="mt-3 w-full text-xs text-slate-200">
      <thead>
        <tr className="text-slate-400">
          <th className="text-left">Runner</th>
          <th>Finish</th>
          <th>Lazy</th>
          <th>Trapper kills</th>
          <th>Trap hits</th>
          <th>Progress</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.sessionId} className="text-center">
            <td className="text-left font-bold">{r.username}</td>
            <td>{r.finishTimeMs < 0 ? '—' : fmt(r.finishTimeMs)}</td>
            <td>{r.lazy ? 'yes' : '—'}</td>
            <td>{r.trapperKills}</td>
            <td>{r.trapHits}</td>
            <td>{r.progress}%</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};
