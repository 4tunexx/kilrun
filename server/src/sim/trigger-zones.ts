import type { PlayerState } from '../schema/RoomState.js';
import { sanitizeTriggerZone, TriggerZoneState, type TriggerZoneDef } from '../../../shared/trigger-zone.js';
import { getMaxEnergyFor, getMaxHealth } from './ability-stats.js';
import { boostStat, SHIELD_CAP } from './power-ups.js';

export const MAX_TRIGGER_ZONES = 64;

/** Runs a map's trigger zones for one room: load from the map payload, tick every sim step. */
export class TriggerZones {
  private defs: TriggerZoneDef[] = [];
  private state = new TriggerZoneState();

  load(raw: unknown): void {
    this.defs = Array.isArray(raw)
      ? raw.map((r, i) => sanitizeTriggerZone(r, i)).filter((z): z is TriggerZoneDef => !!z).slice(0, MAX_TRIGGER_ZONES)
      : [];
    this.state.reset();
  }

  reset(): void {
    this.state.reset();
  }

  get count(): number {
    return this.defs.length;
  }

  tick(
    players: Iterable<PlayerState>,
    now: number,
    host: { damage: (p: PlayerState, amount: number) => void; message: (sessionId: string, text: string) => void }
  ): void {
    if (!this.defs.length) return;
    const list = Array.from(players);
    const byId = new Map(list.map((p) => [p.sessionId, p]));
    const actions = this.state.step(
      this.defs,
      list.map((p) => ({ id: p.sessionId, role: p.role, x: p.x, y: p.y, z: p.z, alive: p.isAlive && !p.hasFinished })),
      now
    );
    for (const a of actions) {
      const p = byId.get(a.playerId);
      if (!p) continue;
      switch (a.effect) {
        case 'heal':
          p.health = Math.min(getMaxHealth(p), p.health + a.amount);
          break;
        case 'damage':
          if (a.amount > 0) host.damage(p, a.amount);
          break;
        case 'shield':
          p.shieldHp = Math.min(SHIELD_CAP, (p.shieldHp || 0) + a.amount);
          break;
        case 'energy':
          p.energy = Math.min(getMaxEnergyFor(p), p.energy + a.amount);
          break;
        case 'speed':
          boostStat(p, 'speedMult', a.amount, a.durationMs, now);
          break;
        case 'jump':
          boostStat(p, 'jumpMult', a.amount, a.durationMs, now);
          break;
        case 'message':
          if (a.text) host.message(p.sessionId, a.text);
          break;
      }
    }
  }
}
