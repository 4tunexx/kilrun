'use client';

import React from 'react';
import { Hand } from 'lucide-react';
import { HANDS_ID } from '@shared/weapon-pack';
import { WeaponIcon, weaponIconModel } from './weapon-icon';
import { CustomHud, defaultHudHints } from './custom-hud';
import { FINISH_X, SPAWN_X } from '../utils/constants';
import { ChargeBar, DockedAvatar, formatClock, weaponLabel } from './classic-parts';
import type { HudSettings } from './hud-settings';
import type { NetPlayerState, NetRoomState } from '../net/types';
import { RunnerHud } from '../modes/deathrun/runner-hud';
import { AbilityCooldownRow, MovementCooldownRow } from './ability-hud';
import { PowerupHud } from './powerup-hud';
import type { CustomMoveDef } from '@shared/custom-moves';
import type { WeaponCombatKind } from '@/lib/weapons';
import type { GameProgressionSnapshot } from '@shared/ability-progression';
import { DEFAULT_KEY_BINDINGS, formatBindKey, type KeyBindAction } from '@shared/key-bindings';

/**
 * Godot KillRun HUD — bars tucked behind / into the avatar ring.
 */
export const HUD: React.FC<{
  player: NetPlayerState;
  room: NetRoomState;
  /** In-game match progression (separate system from the website account
   * level/XP) — may be null while it's still loading. */
  gameProgress?: GameProgressionSnapshot | null;
  runnersLeft?: number;
  /** Loadout weapon combat kind (from equipped skins). */
  weaponKind?: WeaponCombatKind | null;
  /** Catalog / shop display name (Pistol, Sniper, …). */
  weaponName?: string | null;
  /** Map-authored custom moves (Player Model Studio → Moves tab), if any. */
  customMoveDefs?: CustomMoveDef[];
  /** Live Controls rebinds — HUD strip follows these, not hardcoded keys. */
  keyBindings?: Record<KeyBindAction, string>;
  /** Combat Editor slide cooldown — drives the slide ring duration. */
  slideCooldownMs?: number;
  /** The map's HUD editor design; replaces the health and weapon corners. */
  customHud?: HudSettings | null;
}> = ({
  player,
  room,
  gameProgress = null,
  runnersLeft = 1,
  weaponKind = null,
  weaponName = null,
  customMoveDefs,
  keyBindings = DEFAULT_KEY_BINDINGS,
  slideCooldownMs,
  customHud = null,
}) => {
  const isTrapper = player.role === 'trapper';
  const roleName = isTrapper
    ? 'TRAPPER'
    : player.role === 'survivor'
      ? 'SURVIVOR'
      : player.role === 'team_a'
        ? 'TEAM A'
        : player.role === 'team_b'
          ? 'TEAM B'
          : player.role === 'team_c'
            ? 'TEAM C'
            : 'RUNNER';
  const level = gameProgress?.level ?? 1;
  const percent = gameProgress
    ? gameProgress.percent ??
      (gameProgress.xpForNextLevel > 0
        ? Math.max(0, Math.min(100, (gameProgress.xpIntoLevel / gameProgress.xpForNextLevel) * 100))
        : 0)
    : 0;
  const levelProg = { percent };
  const courseSpan = Math.max(1, Math.abs((room.courseFinishX ?? FINISH_X) - (room.courseStartX ?? SPAWN_X)));
  const courseProgress = Math.max(0, Math.min(1, (player.x - (room.courseStartX ?? SPAWN_X)) / courseSpan));
  const handsOnly = player.weaponId === HANDS_ID;
  const hp = Math.round(player.health);
  const energy = Math.round(player.energy ?? 100);

  const hudFont: React.CSSProperties = {
    fontFamily: 'var(--font-space-grotesk), "Oswald", Impact, sans-serif',
    letterSpacing: '0.06em',
    textShadow: '0 1px 0 rgba(0,0,0,0.85), 0 0 12px rgba(0,0,0,0.35)',
  };

  return (
    <div className="absolute inset-0 pointer-events-none select-none z-[110] overflow-hidden" style={hudFont}>
      <style>{`
        @keyframes hudShine {
          0% { transform: translateX(-120%); }
          60% { transform: translateX(220%); }
          100% { transform: translateX(220%); }
        }
      `}</style>

      <div className={`absolute top-0 left-0 right-0 h-[92px] flex items-start justify-center pt-[max(0.5rem,env(safe-area-inset-top))]${customHud ? ' !hidden' : ''}`}>
        <div className="mt-2.5 w-[110px] h-10 flex items-center justify-center">
          <span className="text-white text-[18px] font-black uppercase tracking-wide">
            {roleName}
          </span>
        </div>
        <div className="w-[140px] h-[72px] flex flex-col items-center justify-center">
          <span className="text-white text-[10px] font-bold tracking-[0.22em] uppercase leading-none opacity-95">
            {room.matchTimeRemainingMs < 0 ? 'HORDE LEVEL' : 'TIME'}
          </span>
          <span className="text-white text-[34px] font-black tabular-nums leading-none mt-0.5">
            {room.matchTimeRemainingMs < 0 ? room.level || 1 : formatClock(room.matchTimeRemainingMs)}
          </span>
        </div>
        <div className="mt-2.5 w-[150px] h-10 flex items-center justify-center">
          <span className="text-white text-[16px] font-black tracking-wide">
            {isTrapper
              ? 'HUNT'
              : player.role === 'survivor'
                ? `SURVIVORS: ${runnersLeft}`
                : player.role === 'team_a' || player.role === 'team_b' || player.role === 'team_c'
                  ? `ALIVE: ${runnersLeft}`
                  : `RUNNERS LEFT: ${runnersLeft}`}
          </span>
        </div>
      </div>

      <div className={`absolute right-10 top-[42%] -translate-y-1/2 text-right${customHud ? ' !hidden' : ''}`}>
        <p className="text-[11px] font-bold tracking-[0.25em] text-white/70">LEVEL</p>
        <p className="text-[28px] font-black text-white tabular-nums leading-none">{level}</p>
        <p className="text-[10px] font-bold text-white/55 tabular-nums mt-0.5">
          {Math.round(levelProg.percent)}% to next
        </p>
        {(player.role === 'survivor' ||
          player.role === 'team_a' ||
          player.role === 'team_b' ||
          player.role === 'team_c') && (
          <div className="mt-3">
            <p className="text-[10px] font-bold tracking-[0.2em] text-amber-300/80">CREDITS</p>
            <p className="text-[22px] font-black text-amber-200 tabular-nums leading-none">
              {Math.floor(player.credits ?? 0)}
            </p>
            {(player.shieldHp ?? 0) > 0 && (
              <p className="text-[10px] font-bold text-sky-300 mt-1">
                SHIELD {Math.floor(player.shieldHp ?? 0)}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Bottom-left cluster: bars tuck UNDER the ring (z-10 under z-20 avatar) */}
      <div
        className={`absolute left-8 bottom-8 w-[360px] h-[140px]${customHud ? ' !hidden' : ''}`}
        style={{ transform: 'rotate(-6deg)', transformOrigin: 'left bottom' }}
      >
        <DockedAvatar
          avatarUrl={player.avatarUrl}
          username={player.username}
          progress={levelProg.percent / 100}
          level={level}
        />

        {/* Pulled left so they slide into/behind the ring */}
        <ChargeBar left={48} top={46} width={168} height={18} value={hp} fill="rgba(230,241,255,0.96)" />
        <span
          className="absolute text-[18px] font-black tabular-nums z-30"
          style={{ left: 224, top: 38, color: 'rgba(230,241,255,1)' }}
        >
          {String(hp).padStart(3, '0')}
        </span>

        <ChargeBar left={54} top={72} width={156} height={18} value={energy} fill="rgba(99,221,255,0.96)" />
        <span
          className="absolute text-[18px] font-black tabular-nums z-30"
          style={{ left: 218, top: 64, color: 'rgba(99,221,255,1)' }}
        >
          {String(energy).padStart(3, '0')}
        </span>
      </div>

      {/* Power cooldown rings — unrotated for legibility, tucked just above the bars. */}
      <div className="absolute left-8 bottom-[172px] z-20 flex flex-col gap-2 items-start">
        <AbilityCooldownRow
          abilities={player.ability}
          abilityLevels={gameProgress?.abilities}
          playerEnergy={energy}
        />
        <MovementCooldownRow
          slideCooldownEndsAt={player.slideCooldownEndsAt}
          flipCooldownEndsAt={player.flipCooldownEndsAt}
          playerEnergy={energy}
          customMoveDefs={customMoveDefs}
          customMoveState={player.customMoves}
          slideCooldownMs={slideCooldownMs}
        />
      </div>

      {/* Shop power-ups: always shown, even under a custom HUD design. */}
      <PowerupHud
        customMoves={player.customMoves}
        keys={[1, 2, 3, 4, 5].map((n) => keyBindings[`powerup_${n}` as KeyBindAction])}
        className="absolute bottom-16 left-1/2 flex -translate-x-1/2 items-end gap-2"
      />

      {player.role === 'runner' && (
        <div className={`absolute top-[88px] left-1/2 -translate-x-1/2 sm:top-24${customHud ? ' !hidden' : ''}`}>
          <RunnerHud player={player} room={room} />
        </div>
      )}

      <div className={`absolute bottom-6 left-1/2 -translate-x-1/2 text-center px-3 hidden sm:block${customHud ? ' !hidden' : ''}`}>
        <p className="text-[11px] font-bold tracking-widest text-white/55 uppercase">
          • {formatBindKey(keyBindings.jump)} Jump // {formatBindKey(keyBindings.sprint)} Run (tap + hold Sprint) //
          {formatBindKey(keyBindings.aim)} Aim // {formatBindKey(keyBindings.reload)} Reload // {formatBindKey(keyBindings.freeMouse)}{' '}
          Mouse // {formatBindKey(keyBindings.scoreboard)} Scoreboard // {formatBindKey(keyBindings.pause)}{' '}
          Menu
        </p>
      </div>

      <div
        className={`absolute right-8 bottom-8 w-[220px] text-right${customHud ? ' !hidden' : ''}`}
        style={{ transform: 'rotate(6deg)', transformOrigin: 'right bottom' }}
      >
        {handsOnly ? (
          <Hand className="ml-auto h-12 w-12 text-white opacity-75 drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]" aria-hidden />
        ) : (
          <WeaponIcon
            modelUrl={weaponIconModel(player.weaponId, weaponKind)}
            className="ml-auto h-16 w-44 object-contain object-right opacity-75 brightness-0 invert drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]"
          />
        )}
        <p className="text-[18px] font-black text-white leading-tight">
          {(handsOnly ? 'Bare hands' : weaponName || weaponLabel(weaponKind)).toUpperCase()}
        </p>
        {(player.weaponMagSize ?? 0) > 0 ? (
          <p className="text-[14px] font-black tabular-nums tracking-wide mt-0.5" style={{ color: 'rgba(255,220,140,0.95)' }}>
            {(player.reloadEndsAt ?? 0) > Date.now()
              ? 'RELOADING…'
              : `${Math.max(0, Math.floor(player.ammoInMag ?? 0))} / ${Math.max(0, Math.floor(player.reserveAmmo ?? 0))}`}
          </p>
        ) : (
          <p className="text-[9px] font-black tracking-wide" style={{ color: 'rgba(209,230,250,0.9)' }}>
            READY
          </p>
        )}
        {(player.weaponMagSize ?? 0) > 0 && (
          <p className="text-[8px] font-bold text-white/40 mt-1 tracking-wide">
            {formatBindKey(keyBindings.reload)} RELOAD
          </p>
        )}
      </div>

      {customHud && (
        <CustomHud
          settings={customHud}
          data={{
            hp,
            energy,
            level,
            levelPercent: levelProg.percent,
            avatarUrl: player.avatarUrl,
            username: player.username,
            roleLabel: roleName,
            timeLabel: room.matchTimeRemainingMs < 0 ? `LEVEL ${room.level || 1}` : formatClock(room.matchTimeRemainingMs),
            aliveLabel: isTrapper
              ? 'HUNT'
              : player.role === 'survivor'
                ? `SURVIVORS: ${runnersLeft}`
                : player.role === 'team_a' || player.role === 'team_b' || player.role === 'team_c'
                  ? `ALIVE: ${runnersLeft}`
                  : `RUNNERS LEFT: ${runnersLeft}`,
            credits:
              player.role === 'survivor' || player.role === 'team_a' || player.role === 'team_b' || player.role === 'team_c'
                ? player.credits ?? 0
                : undefined,
            hints: defaultHudHints(keyBindings),
            course: player.role === 'runner' || player.role === 'trapper' ? courseProgress * 100 : undefined,
            weapon: {
              reloadKey: formatBindKey(keyBindings.reload),
              name: handsOnly ? 'Bare hands' : weaponName || weaponLabel(weaponKind),
              modelUrl: handsOnly ? '' : weaponIconModel(player.weaponId, weaponKind),
              ammo:
                (player.weaponMagSize ?? 0) <= 0
                  ? ''
                  : (player.reloadEndsAt ?? 0) > Date.now()
                    ? 'RELOADING…'
                    : `${Math.max(0, Math.floor(player.ammoInMag ?? 0))} / ${Math.max(0, Math.floor(player.reserveAmmo ?? 0))}`,
            },
          }}
        />
      )}
    </div>
  );
};
