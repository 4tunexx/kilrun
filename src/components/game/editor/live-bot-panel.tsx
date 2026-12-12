'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type { GameConnection } from '../net/connection';
import type { NetPlayerState } from '../net/types';
import { botWeaponChoices } from './test-bots';

type Behavior = 'stand' | 'strafe' | 'chase' | 'shoot';

const BEHAVIORS: { id: Behavior; label: string; hint: string }[] = [
  { id: 'stand', label: 'Stand still', hint: 'Dummy target — test hit effects & damage numbers' },
  { id: 'strafe', label: 'Strafe & jump', hint: 'Moving target, never fires' },
  { id: 'shoot', label: 'Stand & shoot', hint: 'Fires at you from where it stands' },
  { id: 'chase', label: 'Chase & attack', hint: 'Runs at you and fires / melees' },
];

/**
 * Test-play bot menu for the LIVE engine. Bots are real server-side players: same character,
 * movement, animations, weapons, hit effects and damage numbers as any opponent.
 * You choose weapon, behaviour, team and exactly where each one appears.
 */
export function LiveBotPanel({
  connectionRef,
  playersRef,
  localSessionIdRef,
  onClose,
}: {
  connectionRef: React.MutableRefObject<GameConnection | null>;
  playersRef: React.MutableRefObject<Map<string, NetPlayerState>>;
  localSessionIdRef: React.MutableRefObject<string | null>;
  onClose: () => void;
}) {
  const choices = useMemo(() => botWeaponChoices(), []);
  const [weapon, setWeapon] = useState('pack_pistol_1');
  const [behavior, setBehavior] = useState<Behavior>('stand');
  const [team, setTeam] = useState<'enemy' | 'friendly'>('enemy');
  const [distance, setDistance] = useState(10);
  const [side, setSide] = useState(0);
  const [height, setHeight] = useState(0);
  const [bots, setBots] = useState<NetPlayerState[]>([]);

  useEffect(() => {
    const t = window.setInterval(() => {
      setBots(Array.from(playersRef.current.values()).filter((p) => p.sessionId.startsWith('bot-')));
    }, 300);
    return () => window.clearInterval(t);
  }, [playersRef]);

  /** World spot = in front of where you are looking, offset sideways / up. */
  const spot = () => {
    const me = localSessionIdRef.current ? playersRef.current.get(localSessionIdRef.current) : undefined;
    if (!me) return null;
    const a = me.aimAngle ?? 0;
    return {
      x: me.x + Math.cos(a) * distance - Math.sin(a) * side,
      y: me.y + Math.sin(a) * distance + Math.cos(a) * side,
      z: me.z + height,
    };
  };

  const send = (type: string, payload?: Record<string, unknown>) => connectionRef.current?.sendBotCommand(type, payload);

  const weaponSelect = (value: string, onChange: (v: string) => void) => (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded border border-white/15 bg-black/60 px-1.5 py-1 text-[11px] text-white"
    >
      {choices.map((g) => (
        <optgroup key={g.group} label={g.group.toUpperCase()}>
          {g.items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );

  const slider = (label: string, value: number, min: number, max: number, set: (n: number) => void) => (
    <label className="block text-[10px] text-white/60">
      {label} ({value})
      <input type="range" min={min} max={max} value={value} className="w-full accent-amber-400" onChange={(e) => set(Number(e.target.value))} />
    </label>
  );

  return (
    <div
      className="absolute right-3 top-14 z-[140] max-h-[85vh] w-80 space-y-2 overflow-y-auto rounded-lg border border-white/15 bg-black/85 p-3 text-white shadow-xl backdrop-blur pointer-events-auto"
      data-testid="live-bot-panel"
    >
      <div className="flex items-center justify-between">
        <div className="text-xs font-black uppercase tracking-wider text-amber-300">Test bots</div>
        <button type="button" onClick={onClose} className="text-[11px] text-white/60 hover:text-white">
          Close (N)
        </button>
      </div>

      <div className="space-y-1.5 rounded border border-white/10 p-2">
        <p className="text-[10px] font-bold uppercase tracking-wide text-white/50">New bot</p>
        <label className="block text-[10px] text-white/60">Weapon{weaponSelect(weapon, setWeapon)}</label>
        <label className="block text-[10px] text-white/60">
          Behaviour
          <select
            value={behavior}
            onChange={(e) => setBehavior(e.target.value as Behavior)}
            className="w-full rounded border border-white/15 bg-black/60 px-1.5 py-1 text-[11px] text-white"
          >
            {BEHAVIORS.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
          <span className="text-[9px] text-white/40">{BEHAVIORS.find((b) => b.id === behavior)?.hint}</span>
        </label>
        <div className="flex gap-1">
          {(['enemy', 'friendly'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTeam(t)}
              className={`flex-1 rounded px-2 py-1 text-[11px] font-bold ${team === t ? (t === 'enemy' ? 'bg-red-500 text-white' : 'bg-sky-500 text-white') : 'bg-white/10 text-white/60'}`}
            >
              {t === 'enemy' ? 'Enemy team' : 'My team'}
            </button>
          ))}
        </div>
        <p className="pt-1 text-[10px] font-bold uppercase tracking-wide text-white/50">Where (relative to where you look)</p>
        {slider('Distance ahead', distance, 2, 40, setDistance)}
        {slider('Left ← → Right', side, -15, 15, setSide)}
        {slider('Height above you', height, 0, 10, setHeight)}
        <button
          type="button"
          className="w-full rounded bg-amber-500 px-2 py-1.5 text-xs font-black text-black hover:bg-amber-400"
          onClick={() => {
            const at = spot();
            if (at) send('botSpawn', { ...at, weaponId: weapon, behavior, team });
          }}
        >
          Spawn bot here
        </button>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-bold uppercase tracking-wide text-white/50">Active bots ({bots.length}/8)</p>
          {bots.length > 0 && (
            <button type="button" className="text-[10px] text-red-300 hover:text-red-200" onClick={() => send('botClear')}>
              Remove all
            </button>
          )}
        </div>
        {bots.map((b) => (
          <div key={b.sessionId} className="space-y-1 rounded border border-white/10 p-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold">
                {b.username}{' '}
                <span className={b.role === localPlayerRole(playersRef, localSessionIdRef) ? 'text-sky-300' : 'text-red-400'}>
                  {b.role === localPlayerRole(playersRef, localSessionIdRef) ? 'ally' : 'enemy'}
                </span>
              </span>
              <span className="tabular-nums text-white/60">{b.isAlive ? `${Math.round(b.health)} HP` : 'respawning…'}</span>
            </div>
            {weaponSelect(b.weaponId || 'hands', (v) => send('botUpdate', { id: b.sessionId, weaponId: v }))}
            <div className="flex gap-1">
              <select
                defaultValue="stand"
                onChange={(e) => send('botUpdate', { id: b.sessionId, behavior: e.target.value })}
                className="min-w-0 flex-1 rounded border border-white/15 bg-black/60 px-1 py-1 text-[10px] text-white"
              >
                {BEHAVIORS.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="rounded bg-white/10 px-2 text-[10px] font-bold hover:bg-white/20"
                onClick={() => {
                  const at = spot();
                  if (at) send('botUpdate', { id: b.sessionId, ...at });
                }}
              >
                Move here
              </button>
              <button
                type="button"
                className="rounded bg-red-500/30 px-2 text-[10px] font-bold text-red-200 hover:bg-red-500/50"
                onClick={() => send('botRemove', { id: b.sessionId })}
              >
                ✕
              </button>
            </div>
          </div>
        ))}
      </div>
      <p className="text-[9px] leading-snug text-white/40">
        Bots are real server players — same model, animations and hit effects as opponents. Knocked-out bots respawn after 3s; you respawn 2s after dying. Rounds never end while bots exist.
      </p>
    </div>
  );
}

function localPlayerRole(
  playersRef: React.MutableRefObject<Map<string, NetPlayerState>>,
  localSessionIdRef: React.MutableRefObject<string | null>
) {
  return localSessionIdRef.current ? playersRef.current.get(localSessionIdRef.current)?.role : undefined;
}
