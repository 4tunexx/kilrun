/**
 * Server side of the shop power-ups (see shared/powerups.ts).
 *
 * The web app owns the database: it holds each player's equipped copies and
 * wall-clock timers. This module asks it to spend a copy (so a stack can never
 * be spent twice), then applies the effect to the authoritative PlayerState.
 * Timed buffs live in `player.customMoves.powerups` as slug -> epoch end time,
 * which clients read for their HUD and for prediction (same shared maths).
 */
import {
  POWERUP_TRAIL_SLOT,
  applyInstantPowerup,
  computeMods,
  decodeLoadout,
  encodeLoadout,
  getPowerupDef,
  powerupKind,
  setPowerupDefs,
  type ActivePowerup,
  type LoadoutEntry,
  type PowerupDef,
  type PowerupHost,
  type PowerupMods,
} from '../../../shared/powerups.js';
import { resolveSolidPads, type CorePad } from '../../../shared/sim-core.js';
import { PLAYER_HEIGHT } from '../../../shared/sim-constants.js';
import type { PlayerState } from '../schema/RoomState.js';
import { getMaxEnergyFor, getMaxHealth } from './ability-stats.js';

function webAppUrl(): string | null {
  const raw = (process.env.WEB_APP_URL || process.env.CLIENT_ORIGIN || '').trim();
  if (!raw || raw === '*' || raw.startsWith('ws://') || raw.startsWith('wss://')) return null;
  return raw.replace(/\/$/, '');
}

async function callWeb(path: string, init?: RequestInit): Promise<unknown | null> {
  const base = webAppUrl();
  const secret = (process.env.GAME_SERVER_ADMIN_SECRET || '').trim();
  if (!base || !secret) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${base}${path}`, {
      ...init,
      headers: { 'x-admin-secret': secret, accept: 'application/json', 'content-type': 'application/json' },
      signal: controller.signal,
    });
    return res.ok ? await res.json() : null;
  } catch (err) {
    console.warn('[powerups] web request failed:', path, err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** What the room gives us when a power needs the world (blink, nova). */
export interface PowerupWorld {
  padsAt: (x: number, y: number) => Iterable<CorePad>;
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
  players: readonly PlayerState[];
  isEnemy: (self: PlayerState, other: PlayerState) => boolean;
  /** Enemies that are not players (Horde). */
  slowOthers?: (x: number, y: number, radius: number, ms: number) => void;
}

interface Runtime {
  slots: Map<number, { slug: string; qty: number }>;
  /** Blocks a double press while the web app is spending the copy. */
  pending: Set<string>;
  /** `${slug}:${round}` already auto-started this round. */
  autoStarted: Set<string>;
  lastTickAt: number;
}

const runtimes = new WeakMap<PlayerState, Runtime>();

function rt(player: PlayerState): Runtime {
  let r = runtimes.get(player);
  if (!r) {
    r = { slots: new Map(), pending: new Set(), autoStarted: new Set(), lastTickAt: 0 };
    runtimes.set(player, r);
  }
  return r;
}

function publishLoadout(player: PlayerState): void {
  const entries: LoadoutEntry[] = [];
  rt(player).slots.forEach((v, slot) => entries.push({ slot, slug: v.slug, qty: v.qty }));
  player.customMoves.powerLoadout = encodeLoadout(entries);
}

export function activePowerups(player: PlayerState): ActivePowerup[] {
  const out: ActivePowerup[] = [];
  player.customMoves.powerups.forEach((expiresAt, slug) => out.push({ slug, expiresAt }));
  return out;
}

/** Movement / combat modifiers from the buffs running right now. */
export function playerPowerupMods(player: PlayerState, now: number): PowerupMods {
  return computeMods(activePowerups(player), now);
}

/** Load equipped powers and still-running timers (they kept counting while away). */
export async function initPlayerPowerups(player: PlayerState, enabled: boolean): Promise<void> {
  if (!enabled || !player.userId) return;
  const data = (await callWeb(`/api/game/powerup-state?userId=${encodeURIComponent(player.userId)}`)) as {
    ok?: boolean;
    defs?: PowerupDef[];
    equipped?: Array<{ slot: number; slug: string; qty: number }>;
    trail?: string | null;
    active?: Array<{ slug: string; expiresAt: number }>;
  } | null;
  if (!data?.ok) return;
  if (Array.isArray(data.defs) && data.defs.length) setPowerupDefs(data.defs);
  const r = rt(player);
  r.slots.clear();
  for (const e of data.equipped ?? []) {
    if (e.slot >= 0 && e.slot < POWERUP_TRAIL_SLOT && e.qty > 0) r.slots.set(e.slot, { slug: e.slug, qty: e.qty });
  }
  const now = Date.now();
  player.customMoves.powerups.clear();
  for (const a of data.active ?? []) {
    if (a.expiresAt > now) player.customMoves.powerups.set(a.slug, a.expiresAt);
  }
  player.customMoves.trail = data.trail ?? '';
  publishLoadout(player);
}

interface UseOpts {
  world?: PowerupWorld;
  now?: number;
  /** True when this is the automatic round-start activation. */
  auto?: boolean;
  /** Test rooms: the power works but no copy is taken from the player. */
  free?: boolean;
}

function hostOf(player: PlayerState): PowerupHost {
  return {
    x: player.x,
    y: player.y,
    z: player.z,
    vz: player.vz,
    health: player.health,
    maxHealth: getMaxHealth(player),
    shieldHp: player.shieldHp || 0,
    energy: player.energy,
    maxEnergy: getMaxEnergyFor(player),
  };
}

function resolveBlink(world: PowerupWorld | undefined) {
  return (from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }) => {
    const b = world?.bounds;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.4));
    let last = { ...from };
    for (let i = 1; i <= steps; i += 1) {
      let x = from.x + (dx * i) / steps;
      let y = from.y + (dy * i) / steps;
      if (b) {
        x = Math.min(b.maxX, Math.max(b.minX, x));
        y = Math.min(b.maxY, Math.max(b.minY, y));
      }
      if (world) {
        const pads = world.padsAt(x, y);
        const res = resolveSolidPads({ x, y, z: from.z }, pads, undefined, PLAYER_HEIGHT, true);
        // Pushed out of something solid: that is where the blink ends.
        if (Math.abs(res.x - x) > 0.02 || Math.abs(res.y - y) > 0.02) break;
      }
      last = { x, y, z: from.z };
    }
    return last;
  };
}

/** Press slot `slotIndex` (0-4). Returns true when a copy was spent. */
export async function usePowerupSlot(player: PlayerState, slotIndex: number, opts: UseOpts = {}): Promise<boolean> {
  if (!player.isAlive || player.hasFinished) return false;
  const r = rt(player);
  const entry = r.slots.get(slotIndex);
  if (!entry || entry.qty < 1) return false;
  const def = getPowerupDef(entry.slug);
  if (!def || powerupKind(def) === 'cosmetic') return false;
  const now = opts.now ?? Date.now();
  if ((player.customMoves.powerupCooldowns.get(def.slug) ?? 0) > now) return false;
  if (powerupKind(def) === 'timed' && (player.customMoves.powerups.get(def.slug) ?? 0) > now) return false;
  if (r.pending.has(def.slug)) return false;

  // Dry run on a copy, so a Medkit at full health is not wasted.
  const ctx = { aimYaw: player.cameraYaw, resolveTeleport: resolveBlink(opts.world) };
  if (powerupKind(def) === 'instant' && !applyInstantPowerup(def, hostOf(player), ctx).ok) return false;

  r.pending.add(def.slug);
  try {
    const res = opts.free
      ? { ok: true, remaining: entry.qty, expiresAt: undefined }
      : ((await callWeb('/api/game/powerup-state', {
          method: 'POST',
          body: JSON.stringify({ userId: player.userId, slug: def.slug }),
        })) as { ok?: boolean; remaining?: number; expiresAt?: number } | null);
    if (!res?.ok) return false;
    if (!player.isAlive) return true; // spent, but died while we waited

    const left = Math.max(0, res.remaining ?? entry.qty - 1);
    if (left <= 0) r.slots.delete(slotIndex);
    else r.slots.set(slotIndex, { slug: def.slug, qty: left });
    publishLoadout(player);
    if (def.cooldownMs > 0) player.customMoves.powerupCooldowns.set(def.slug, Date.now() + def.cooldownMs);
    player.customMoves.powerupFx = (player.customMoves.powerupFx + 1) & 0xff;

    if (powerupKind(def) === 'timed') {
      player.customMoves.powerups.set(def.slug, res.expiresAt ?? Date.now() + def.durationMs);
    } else {
      const host = hostOf(player);
      const result = applyInstantPowerup(def, host, ctx);
      player.x = host.x;
      player.y = host.y;
      player.z = host.z;
      player.vz = host.vz;
      player.health = host.health;
      player.shieldHp = host.shieldHp;
      player.energy = host.energy;
      if (result.nova && opts.world) {
        opts.world.slowOthers?.(player.x, player.y, result.nova.radius, result.nova.slowMs);
        const until = Date.now() + result.nova.slowMs;
        for (const other of opts.world.players) {
          if (other === player || !other.isAlive || !opts.world.isEnemy(player, other)) continue;
          if (Math.hypot(other.x - player.x, other.y - player.y) <= result.nova.radius) {
            other.ability.slowUntil = Math.max(other.ability.slowUntil || 0, until);
          }
        }
      }
    }
    return true;
  } finally {
    r.pending.delete(def.slug);
  }
}

/** Round start: every equipped "round start" buff begins its clock. */
export async function startRoundPowerups(player: PlayerState, roundKey: string, world?: PowerupWorld): Promise<void> {
  const r = rt(player);
  const slots = [...r.slots.entries()].sort((a, b) => a[0] - b[0]);
  for (const [slot, entry] of slots) {
    const def = getPowerupDef(entry.slug);
    if (!def || def.activation !== 'round_start' || powerupKind(def) !== 'timed') continue;
    const key = `${def.slug}:${roundKey}`;
    if (r.autoStarted.has(key)) continue;
    r.autoStarted.add(key);
    await usePowerupSlot(player, slot, { world, auto: true });
  }
}

/** Per tick, before movement: drop finished timers and apply regen / cloak. */
export function tickPlayerPowerups(player: PlayerState, now: number): void {
  const r = rt(player);
  const dtSeconds = r.lastTickAt ? Math.min(0.2, Math.max(0, (now - r.lastTickAt) / 1000)) : 0;
  r.lastTickAt = now;
  const pu = player.customMoves.powerups;
  if (pu.size === 0 && player.customMoves.powerupCooldowns.size === 0) return;
  const expired: string[] = [];
  pu.forEach((until, slug) => {
    if (until <= now) expired.push(slug);
  });
  for (const slug of expired) pu.delete(slug);
  const cds: string[] = [];
  player.customMoves.powerupCooldowns.forEach((until, slug) => {
    if (until <= now) cds.push(slug);
  });
  for (const slug of cds) player.customMoves.powerupCooldowns.delete(slug);

  const mods = playerPowerupMods(player, now);
  if (!player.isAlive) return;
  if (mods.regenPerSec > 0) {
    player.health = Math.min(getMaxHealth(player), player.health + mods.regenPerSec * dtSeconds);
  }
  if (mods.invisible) player.isInvisible = true;
}

/** Slow Field: enemies inside the aura are slowed for a moment, refreshed each tick. */
export function tickPowerupAuras(world: PowerupWorld, now: number): void {
  for (const owner of world.players) {
    if (!owner.isAlive || owner.customMoves.powerups.size === 0) continue;
    const radius = playerPowerupMods(owner, now).slowRadius;
    if (radius <= 0) continue;
    world.slowOthers?.(owner.x, owner.y, radius, 250);
    for (const other of world.players) {
      if (other === owner || !other.isAlive || !world.isEnemy(owner, other)) continue;
      if (Math.hypot(other.x - owner.x, other.y - owner.y) <= radius) {
        other.ability.slowUntil = Math.max(other.ability.slowUntil || 0, now + 250);
      }
    }
  }
}

/**
 * Damage after both players' buffs. Call at the top of a room's damagePlayer;
 * then `afterPowerupDamage` with what actually landed.
 */
export function powerupAdjustDamage(
  target: PlayerState,
  amount: number,
  shooter: PlayerState | undefined,
  now: number
): number {
  let dmg = amount;
  if (shooter && shooter !== target && shooter.customMoves.powerups.size > 0) {
    dmg *= playerPowerupMods(shooter, now).damageMult;
  }
  if (target.customMoves.powerups.size > 0) dmg *= playerPowerupMods(target, now).damageTakenMult;
  return dmg;
}

export function afterPowerupDamage(
  target: PlayerState,
  dealt: number,
  shooter: PlayerState | undefined,
  now: number,
  hurt: (who: PlayerState, amount: number) => void
): void {
  if (dealt <= 0 || !shooter || shooter === target) return;
  if (shooter.customMoves.powerups.size > 0 && shooter.isAlive) {
    const steal = playerPowerupMods(shooter, now).lifesteal;
    if (steal > 0) shooter.health = Math.min(getMaxHealth(shooter), shooter.health + dealt * steal);
  }
  if (target.customMoves.powerups.size > 0) {
    const reflect = playerPowerupMods(target, now).reflect;
    if (reflect > 0 && shooter.isAlive) hurt(shooter, dealt * reflect);
  }
}

/** Clients show what is equipped from this string. */
export function parsePlayerLoadout(player: PlayerState): LoadoutEntry[] {
  return decodeLoadout(player.customMoves.powerLoadout);
}
