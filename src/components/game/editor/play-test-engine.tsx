'use client';

import React, { useEffect, useMemo, useState } from 'react';
import KilrunEngine from '../kilrun-engine';
import type { CoreKilrunMode, KilrunMode } from '@/lib/game-modes';
import { getKilrunModeInfo, isCoreKilrunMode, listKilrunModes, resolveModeBase } from '@/lib/game-modes';
import type { MapDocument } from './map-document';
import { prepareDocForPlayTest } from './prefab-storage';
import type { GameRoomName } from '../net/connection';
import { Button } from '@/components/ui/button';
import { Play } from 'lucide-react';
import { askWhoIAm, testerNow, type Tester } from './play-test-identity';
import type { SkinAttachment } from '@/lib/player-skins';
import { packMatchLoadout } from '@/lib/match-loadout';

const PRACTICE_ROOM: Record<CoreKilrunMode, GameRoomName> = {
  deathrun: 'deathrun_practice',
  horde: 'horde_practice',
  competitive: 'competitive_practice',
  battleroyale: 'battleroyale_practice',
};

/**
 * Map editor Test Play and Live Test. Both run the real KilrunEngine against a
 * private solo practice room for the map's mode (no matchmaking, no stats).
 * Test Play hosts that room in this tab; Live Test uses the game server.
 */
export function PlayTestEngine({
  doc,
  onClose,
  playTestRole,
  mode: initialMode = 'deathrun',
  local: startLocal = false,
}: {
  doc: MapDocument;
  onClose: () => void;
  playTestRole?: 'runner' | 'trapper' | 'team_a' | 'team_b';
  mode?: KilrunMode;
  /** Test Play: the match runs in this tab, with no game server. */
  local?: boolean;
}) {
  const [local, setLocal] = useState(startLocal);
  // Test Play starts at once with who you were last time; only a real server has to be asked first.
  const [me] = useState(() => (startLocal ? testerNow() : null));
  const [joinToken, setJoinToken] = useState<string | undefined>(undefined);
  const [sessionUser, setSessionUser] = useState<Tester | null>(me?.user ?? null);
  const [ready, setReady] = useState(startLocal);
  const [equipped, setEquipped] = useState<SkinAttachment[]>(me?.skins ?? []);

  /** Counts up with every restart, which gives the match a fresh start. */
  const [run, setRun] = useState(0);
  const restart = () => {
    if (!local) {
      // A real server lets each pass in once.
      setReady(false);
      setJoinToken(undefined);
    }
    setRun((n) => n + 1);
  };

  // Test play can run the map under ANY mode (defaults to the map's own).
  const [mode, setMode] = useState<KilrunMode>(initialMode);
  const modePicker = (
    <label className="flex items-center gap-1.5 rounded-md border border-white/15 bg-black/60 px-2 py-1 text-xs text-white/80 backdrop-blur">
      Test mode
      <select
        value={mode}
        onChange={(e) => setMode(e.target.value as KilrunMode)}
        className="rounded bg-slate-900 px-1.5 py-0.5 text-xs font-semibold text-white outline-none"
      >
        {listKilrunModes().map((m) => (
          <option key={m} value={m}>
            {getKilrunModeInfo(m).title}
          </option>
        ))}
      </select>
    </label>
  );

  const simMode = resolveModeBase(mode);
  // A plugin mode has no room of its own in the browser: run its base mode's.
  // Battle Royale plays on Competitive's rules but has its own room.
  const practiceRoom: GameRoomName = isCoreKilrunMode(mode)
    ? PRACTICE_ROOM[mode]
    : local
      ? PRACTICE_ROOM[simMode]
      : `${mode}_practice`;

  useEffect(() => {
    if (local) return;
    let cancelled = false;
    void askWhoIAm(true).then((mine) => {
      if (cancelled) return;
      setEquipped(mine.skins);
      setSessionUser(mine.user);
      setJoinToken(mine.token);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [local, run]);

  const draftDoc = useMemo(
    () => ({ ...prepareDocForPlayTest(doc).doc, gameMode: mode }) as MapDocument,
    [doc, mode]
  );

  const joinOptions = useMemo(
    () => ({
      userId: sessionUser?.userId ?? 'desktop-editor',
      username: sessionUser?.username ?? 'Player',
      avatarUrl: sessionUser?.avatarUrl,
      token: joinToken ?? '',
      isAdmin: sessionUser?.isAdmin ?? true,
      local,
      ...packMatchLoadout(equipped),
      ...(simMode === 'competitive' && (playTestRole === 'team_a' || playTestRole === 'team_b')
        ? { teamRequest: playTestRole as 'team_a' | 'team_b' }
        : {}),
    }),
    [sessionUser, joinToken, local, equipped, simMode, playTestRole]
  );

  const testHere = (
    <Button
      size="sm"
      variant="secondary"
      className="bg-black/60 backdrop-blur border border-white/15 text-white/80 hover:text-white text-xs shadow-lg"
      onClick={() => {
        const mine = testerNow();
        setEquipped(mine.skins);
        setSessionUser(mine.user);
        setReady(true);
        setLocal(true);
      }}
    >
      <Play className="w-3.5 h-3.5 mr-1.5 text-emerald-400" /> Run as Test Play instead
    </Button>
  );

  if (!ready || !sessionUser) {
    return (
      <div className="fixed inset-0 z-[9999] bg-[#080b12] flex flex-col items-center justify-center gap-4 text-white">
        <div className="animate-spin w-8 h-8 rounded-full border-2 border-emerald-400 border-t-transparent" />
        <p className="text-sm font-semibold tracking-wide text-white/70">
          {local ? 'Starting Test Play…' : 'Connecting Live Test…'}
        </p>
      </div>
    );
  }

  if (!local && !joinToken) {
    return (
      <div className="fixed inset-0 z-[9999] bg-[#080b12] flex flex-col items-center justify-center gap-4 text-white">
        <p className="max-w-md text-center text-sm text-white/70">
          Live Test needs you to be signed in so the game server will let you join.
        </p>
        <div className="flex gap-2">
          {testHere}
          <Button size="sm" variant="outline" onClick={onClose}>
            Back to editor
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[9999] bg-black">
      <div className="absolute top-3 left-4 z-[400] flex items-center gap-2 pointer-events-auto">
        <span
          className={
            local
              ? 'rounded-md border border-emerald-400/40 bg-emerald-500/20 px-2 py-1 text-xs font-bold text-emerald-200'
              : 'rounded-md border border-amber-400/40 bg-amber-500/20 px-2 py-1 text-xs font-bold text-amber-200'
          }
        >
          {local ? 'Test Play' : 'Live Test'}
        </span>
        {modePicker}
        {!local && testHere}
      </div>
      <KilrunEngine
        key={`${mode}-${local}-${run}`}
        mode={mode}
        roomNameOverride={practiceRoom}
        draftDoc={draftDoc}
        joinOptions={joinOptions}
        equippedSkins={equipped}
        onExit={onClose}
        onRestart={restart}
        isAdmin={sessionUser.isAdmin}
        practiceRole={
          simMode === 'deathrun' && (playTestRole === 'runner' || playTestRole === 'trapper')
            ? playTestRole
            : undefined
        }
      />
    </div>
  );
}
