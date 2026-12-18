'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  getActivePowerDefinitions,
  getAbilitySlotKind,
  getEnergyCostForAbility,
  getCooldownForAbility,
  isImageIcon,
  type AbilitySlotKind,
} from '@shared/power-definitions';
import type { NetAbilityLoadoutState } from '../net/types';
import type { AbilityLevels } from '@shared/ability-progression';
import {
  FLIP_COOLDOWN_MS,
  FLIP_ENERGY_COST,
  JUMP_ENERGY_COST,
  SLIDE_ENERGY_COST,
} from '@shared/sim-constants';
import type { CustomMoveDef } from '@shared/custom-moves';
import { getLucideIcon } from '@/lib/move-icons';
import { ChevronsUp, FlipVertical, Waves, type LucideIcon } from 'lucide-react';
import { playSound } from '../effects/soundboard';

/** Renders a ring icon: a LucideIcon component directly, a "lucide:Name"
 * data string, or (only for pre-existing legacy power defs) emoji/image. */
function RingGlyph({ icon }: { icon: string | LucideIcon }) {
  if (typeof icon !== 'string') {
    // lucide-react components are React.forwardRef objects (typeof 'object'),
    // not functions — a plain `typeof icon === 'function'` check never
    // matches them and falls through to rendering the raw component object
    // as a child, which crashes with "Objects are not valid as a React
    // child" (React error #31).
    const Icon = icon;
    return <Icon className="w-[18px] h-[18px]" />;
  }
  const Lucide = getLucideIcon(icon);
  if (Lucide) return <Lucide className="w-[18px] h-[18px]" />;
  if (isImageIcon(icon)) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={icon} alt="" className="w-5 h-5 object-contain" />;
  }
  return <span aria-hidden>{icon}</span>;
}

/** Default slide cooldown when the HUD was not passed CombatSettings.slideCooldownMs. */
const SLIDE_COOLDOWN_MS_DEFAULT = 800;

type AbilityTimestampField = keyof Pick<
  NetAbilityLoadoutState,
  | 'visibilityEndsAt'
  | 'flyEndsAt'
  | 'berserkEndsAt'
  | 'bulletEndsAt'
  | 'hookEndsAt'
  | 'backflipEndsAt'
  | 'thunderEndsAt'
  | 'slamEndsAt'
  | 'visibilityCooldownEndsAt'
  | 'flyCooldownEndsAt'
  | 'berserkCooldownEndsAt'
  | 'bulletCooldownEndsAt'
  | 'hookCooldownEndsAt'
  | 'backflipCooldownEndsAt'
  | 'thunderCooldownEndsAt'
  | 'slamCooldownEndsAt'
>;

export const SLOT_FIELDS: Record<
  AbilitySlotKind,
  { endsAt: AbilityTimestampField; cooldownEndsAt: AbilityTimestampField }
> = {
  visibility: { endsAt: 'visibilityEndsAt', cooldownEndsAt: 'visibilityCooldownEndsAt' },
  fly: { endsAt: 'flyEndsAt', cooldownEndsAt: 'flyCooldownEndsAt' },
  berserk: { endsAt: 'berserkEndsAt', cooldownEndsAt: 'berserkCooldownEndsAt' },
  bullet: { endsAt: 'bulletEndsAt', cooldownEndsAt: 'bulletCooldownEndsAt' },
  hook: { endsAt: 'hookEndsAt', cooldownEndsAt: 'hookCooldownEndsAt' },
  backflip: { endsAt: 'backflipEndsAt', cooldownEndsAt: 'backflipCooldownEndsAt' },
  thunder: { endsAt: 'thunderEndsAt', cooldownEndsAt: 'thunderCooldownEndsAt' },
  slam: { endsAt: 'slamEndsAt', cooldownEndsAt: 'slamCooldownEndsAt' },
};

/** Re-renders on a rAF loop only while a cooldown is actively counting down
 * (self-contained, same pattern as hud.tsx's useSmooth — doesn't rely on the
 * parent re-rendering at network tick rate). */
function useNowWhileActive(endsAt: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (endsAt <= Date.now()) {
      setNow(Date.now());
      return;
    }
    let raf = 0;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (t < endsAt) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [endsAt]);
  return now;
}

export function AbilityRingIcon({
  icon,
  cooldownMs,
  cooldownEndsAt,
  buffEndsAt,
  energyCost,
  playerEnergy,
  announceReady = false,
}: {
  icon: string | LucideIcon;
  cooldownMs: number;
  cooldownEndsAt: number;
  buffEndsAt: number;
  energyCost: number;
  playerEnergy: number;
  /** Play the authored "Power Ready" cue when this ring's cooldown finishes.
   *  Opt-in so the movement row (slide, flip, custom moves) stays silent. */
  announceReady?: boolean;
}) {
  const now = useNowWhileActive(Math.max(cooldownEndsAt, buffEndsAt));
  const onCooldown = cooldownEndsAt > now;
  const wasOnCooldownRef = useRef(false);
  useEffect(() => {
    // Rising edge of "available again". Skipped when nothing was counting down,
    // so mounting mid-match (or a rejoin) never fires a spurious cue.
    if (announceReady && wasOnCooldownRef.current && !onCooldown) playSound('power_ready');
    wasOnCooldownRef.current = onCooldown;
  }, [announceReady, onCooldown]);
  const buffActive = buffEndsAt > now;
  const remaining = onCooldown ? cooldownEndsAt - now : 0;
  const progress = onCooldown && cooldownMs > 0 ? Math.max(0, Math.min(1, 1 - remaining / cooldownMs)) : 1;
  const canAfford = playerEnergy >= energyCost;

  const size = 44;
  const stroke = 4;
  const r = (size - stroke) / 2 - 1;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - progress);

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <div
        className="absolute inset-[3px] rounded-full flex items-center justify-center text-[17px] leading-none"
        style={{
          background: buffActive ? 'rgba(120,220,255,0.35)' : 'rgba(10,16,28,0.78)',
          border: `1.5px solid ${canAfford || onCooldown ? 'rgba(255,255,255,0.32)' : 'rgba(255,80,80,0.55)'}`,
          filter: onCooldown && !buffActive ? 'grayscale(0.65) brightness(0.6)' : 'none',
          transition: 'filter 0.15s ease-out',
        }}
      >
        <RingGlyph icon={icon} />
      </div>
      {onCooldown && (
        <svg width={size} height={size} className="absolute inset-0 -rotate-90 pointer-events-none">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="rgba(130,205,255,0.95)"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
          />
        </svg>
      )}
      {buffActive && (
        <div
          className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400"
          style={{ boxShadow: '0 0 6px 2px rgba(52,211,153,0.85)' }}
        />
      )}
    </div>
  );
}

/**
 * Row of radial cooldown rings for every unlocked activatable power — icon
 * centered, ring drains from full (just used) to empty (ready), then the
 * ring itself disappears once the power is available again.
 */
export const AbilityCooldownRow: React.FC<{
  abilities?: NetAbilityLoadoutState;
  abilityLevels?: AbilityLevels | null;
  playerEnergy: number;
}> = ({ abilities, abilityLevels, playerEnergy }) => {
  const defs = getActivePowerDefinitions().filter((def) => {
    if (def.effectType === 'stat_bonus') return false;
    if ((abilityLevels?.[def.key] ?? 0) <= 0) return false;
    return getAbilitySlotKind(def.key) !== null;
  });
  if (defs.length === 0) return null;

  return (
    <div className="flex items-end gap-2">
      {defs.map((def) => {
        const slot = getAbilitySlotKind(def.key);
        if (!slot) return null;
        const fields = SLOT_FIELDS[slot];
        return (
          <AbilityRingIcon
            key={def.key}
            icon={def.icon}
            cooldownMs={getCooldownForAbility(def.key)}
            cooldownEndsAt={abilities?.[fields.cooldownEndsAt] ?? 0}
            buffEndsAt={abilities?.[fields.endsAt] ?? 0}
            energyCost={getEnergyCostForAbility(def.key)}
            playerEnergy={playerEnergy}
            announceReady
          />
        );
      })}
    </div>
  );
};

/**
 * Cooldown rings for base movement abilities (slide, flip, double jump) —
 * everyone has these from the start, unlike the leveled powers above, so
 * they're driven directly off `NetPlayerState` fields rather than the
 * skill-tree's ability-level gating.
 */
export const MovementCooldownRow: React.FC<{
  slideCooldownEndsAt?: number;
  flipCooldownEndsAt?: number;
  playerEnergy: number;
  /** Map-authored custom moves (Player Model Studio → Moves tab), if any. */
  customMoveDefs?: CustomMoveDef[];
  customMoveState?: { cooldownEndsAt: { get(key: string): number | undefined } };
  slideCooldownMs?: number;
}> = ({
  slideCooldownEndsAt,
  flipCooldownEndsAt,
  playerEnergy,
  customMoveDefs,
  customMoveState,
  slideCooldownMs = SLIDE_COOLDOWN_MS_DEFAULT,
}) => {
  const canDoubleJump = playerEnergy >= JUMP_ENERGY_COST;
  return (
    <div className="flex items-end gap-2">
      <AbilityRingIcon
        icon={Waves}
        cooldownMs={slideCooldownMs}
        cooldownEndsAt={slideCooldownEndsAt ?? 0}
        buffEndsAt={0}
        energyCost={SLIDE_ENERGY_COST}
        playerEnergy={playerEnergy}
      />
      <AbilityRingIcon
        icon={FlipVertical}
        cooldownMs={FLIP_COOLDOWN_MS}
        cooldownEndsAt={flipCooldownEndsAt ?? 0}
        buffEndsAt={0}
        energyCost={FLIP_ENERGY_COST}
        playerEnergy={playerEnergy}
      />
      {customMoveDefs?.map((move) => (
        <AbilityRingIcon
          key={move.id}
          icon={move.icon}
          cooldownMs={move.durationMs + move.cooldownMs}
          cooldownEndsAt={customMoveState?.cooldownEndsAt.get(move.id) ?? 0}
          buffEndsAt={0}
          energyCost={move.energyCost}
          playerEnergy={playerEnergy}
        />
      ))}
      {/* Double jump has no timed cooldown — it recharges instantly on
          landing — so this just dims when there isn't enough energy for
          one, no ring animation. */}
      <div className="relative shrink-0" style={{ width: 44, height: 44 }}>
        <div
          className="absolute inset-[3px] rounded-full flex items-center justify-center text-[17px] leading-none"
          style={{
            background: 'rgba(10,16,28,0.78)',
            border: `1.5px solid ${canDoubleJump ? 'rgba(255,255,255,0.32)' : 'rgba(255,80,80,0.55)'}`,
            filter: canDoubleJump ? 'none' : 'grayscale(0.65) brightness(0.6)',
          }}
        >
          <ChevronsUp className="w-[18px] h-[18px]" />
        </div>
      </div>
    </div>
  );
};
