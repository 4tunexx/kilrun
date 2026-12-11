/**
 * Client helpers for shop power-ups: hydrate definitions into the shared
 * registry, and turn the synced player state into plain values for the HUD,
 * prediction and Play Test.
 */
import {
  computeMods,
  decodeLoadout,
  setPowerupDefs,
  type ActivePowerup,
  type LoadoutEntry,
  type PowerupDef,
  type PowerupMods,
} from '@shared/powerups';
import type { PowerupMapLike } from '@/components/game/net/types';

let loadedAt = 0;
let inFlight: Promise<void> | null = null;

/** Fetch the (admin-tuned) definitions once a minute; harmless if it fails. */
export function ensurePowerupDefsLoaded(): Promise<void> {
  if (inFlight) return inFlight;
  if (Date.now() - loadedAt < 60_000) return Promise.resolve();
  inFlight = fetch('/api/game/powerup-definitions', { headers: { accept: 'application/json' } })
    .then((r) => (r.ok ? r.json() : null))
    .then((data: { ok?: boolean; powerups?: PowerupDef[] } | null) => {
      if (data?.ok && Array.isArray(data.powerups) && data.powerups.length) {
        setPowerupDefs(data.powerups);
        loadedAt = Date.now();
      }
    })
    .catch(() => undefined)
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

export interface NetPowerupView {
  slots: LoadoutEntry[];
  active: ActivePowerup[];
  cooldowns: Record<string, number>;
  trail: string;
}

interface CustomMovesLike {
  powerups?: PowerupMapLike;
  powerupCooldowns?: PowerupMapLike;
  powerLoadout?: string;
  trail?: string;
}

export function readNetPowerups(cm: CustomMovesLike | undefined | null): NetPowerupView {
  const active: ActivePowerup[] = [];
  cm?.powerups?.forEach((expiresAt, slug) => active.push({ slug, expiresAt }));
  const cooldowns: Record<string, number> = {};
  cm?.powerupCooldowns?.forEach((until, slug) => {
    cooldowns[slug] = until;
  });
  return {
    slots: decodeLoadout(cm?.powerLoadout ?? ''),
    active,
    cooldowns,
    trail: cm?.trail ?? '',
  };
}

/** Same modifiers the server uses, from the state it syncs (client prediction). */
export function netPowerupMods(cm: CustomMovesLike | undefined | null, now: number): PowerupMods {
  const active: ActivePowerup[] = [];
  cm?.powerups?.forEach((expiresAt, slug) => active.push({ slug, expiresAt }));
  return computeMods(active, now);
}
