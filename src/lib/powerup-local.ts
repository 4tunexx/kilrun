/**
 * Play Test runtime for shop power-ups. It uses the same shared maths as the
 * game server (computeMods / applyInstantPowerup) so a power feels identical
 * in Play Test and in a live match. Nothing is spent here: Play Test is a
 * rehearsal, so copies are never consumed and nothing is saved.
 */
import {
  applyInstantPowerup,
  computeMods,
  getPowerupDef,
  powerupKind,
  type InstantContext,
  type InstantResult,
  type LoadoutEntry,
  type PowerupHost,
  type PowerupMods,
} from '@shared/powerups';
import type { PowerupMapLike } from '@/components/game/net/types';

function mapLike(m: Map<string, number>): PowerupMapLike {
  return { get: (k) => m.get(k), forEach: (cb) => m.forEach((v, k) => cb(v, k)) };
}

export class LocalPowerups {
  slots: LoadoutEntry[] = [];
  trail = '';
  /** Bumps on every activation (drives the cast animation). */
  fxSeq = 0;
  private active = new Map<string, number>();
  private cooldowns = new Map<string, number>();

  load(slots: LoadoutEntry[], trail: string): void {
    this.slots = slots.filter((s) => s.slot >= 0 && s.slot < 5 && s.qty > 0);
    this.trail = trail;
    this.active.clear();
    this.cooldowns.clear();
  }

  /** Round start: equipped "round start" buffs begin their clocks. */
  startRound(now: number): void {
    for (const s of this.slots) {
      const def = getPowerupDef(s.slug);
      if (def?.activation === 'round_start' && powerupKind(def) === 'timed' && !this.isActive(s.slug, now)) {
        this.active.set(s.slug, now + def.durationMs);
      }
    }
  }

  isActive(slug: string, now: number): boolean {
    return (this.active.get(slug) ?? 0) > now;
  }

  mods(now: number): PowerupMods {
    return computeMods(
      [...this.active.entries()].map(([slug, expiresAt]) => ({ slug, expiresAt })),
      now
    );
  }

  /** Drop finished timers. */
  tick(now: number): void {
    for (const [slug, until] of this.active) if (until <= now) this.active.delete(slug);
    for (const [slug, until] of this.cooldowns) if (until <= now) this.cooldowns.delete(slug);
  }

  use(
    slotIndex: number,
    host: PowerupHost,
    ctx: InstantContext,
    now: number
  ): (InstantResult & { slug?: string }) | null {
    const entry = this.slots.find((s) => s.slot === slotIndex);
    const def = entry ? getPowerupDef(entry.slug) : undefined;
    if (!entry || !def) return null;
    const kind = powerupKind(def);
    if (kind === 'cosmetic') return null;
    if ((this.cooldowns.get(def.slug) ?? 0) > now) return null;
    if (kind === 'timed') {
      if (this.isActive(def.slug, now)) return null;
      this.active.set(def.slug, now + def.durationMs);
      if (def.cooldownMs > 0) this.cooldowns.set(def.slug, now + def.cooldownMs);
      this.fxSeq = (this.fxSeq + 1) & 0xff;
      return { ok: true, slug: def.slug };
    }
    const res = applyInstantPowerup(def, host, ctx);
    if (!res.ok) return null;
    if (def.cooldownMs > 0) this.cooldowns.set(def.slug, now + def.cooldownMs);
    this.fxSeq = (this.fxSeq + 1) & 0xff;
    return { ...res, slug: def.slug };
  }

  /** Same shape the live HUD reads from the synced player state. */
  asNet(): {
    powerups: PowerupMapLike;
    powerupCooldowns: PowerupMapLike;
    powerLoadout: string;
    trail: string;
  } {
    return {
      powerups: mapLike(this.active),
      powerupCooldowns: mapLike(this.cooldowns),
      powerLoadout: this.slots.map((s) => `${s.slot}:${s.slug}:${s.qty}`).join(','),
      trail: this.trail,
    };
  }
}
