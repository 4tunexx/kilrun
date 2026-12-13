import {
  HuntMachine,
  onHuntPlatform,
  parseHuntSettings,
  type HuntEvent,
  type HuntPoint,
  type HuntSettings,
} from '../../../shared/deathrun-hunt.js';
import { HuntPlayerStat, type PlayerState, type RoomState } from '../schema/RoomState.js';

/** Everything the controller needs from the room — keeps the rules free of Colyseus plumbing. */
export interface HuntHost {
  state: RoomState;
  systemMessage(text: string): void;
  teleport(p: PlayerState, pt: HuntPoint, spreadIndex: number): void;
  giveWeapon(p: PlayerState, id: 'hands' | 'pack_bayonet'): void;
  restoreRoleWeapon(p: PlayerState): void;
  /** Apply damage the same way every other source does (shield, power-ups, death handling). */
  damage(target: PlayerState, amount: number, attacker?: PlayerState): void;
  endRound(winner: 'trapper' | 'runner'): void;
}

export type TrapperPower = 'rocket' | 'thunder' | 'earthquake';
export const TRAPPER_POWERS: readonly TrapperPower[] = ['rocket', 'thunder', 'earthquake'];

const ROCKET = { range: 45, cone: 0.3, blastRadius: 4.5, damage: 55, launch: 7 };
const QUAKE = { radius: 16, damage: 20, launch: 8, slowMs: 2500 };
const THUNDER = { radius: 14, damage: 35 };

/**
 * Deathrun Hunt rules on top of DeathrunRoom: owns the HuntMachine for the round, turns its events
 * into teleports / weapons / lazy marks, mirrors everything into `state.hunt` for the clients, and
 * implements the trapper's once-per-round powers. All authority stays on the server.
 */
export class DeathrunHuntController {
  settings: HuntSettings | null = null;
  machine: HuntMachine | null = null;
  private spread = 0;

  constructor(private readonly host: HuntHost) {}

  /** Read modeSettings.deathrun.hunt (null/disabled → classic deathrun). */
  load(raw: unknown) {
    this.settings = parseHuntSettings(raw);
    if (!this.settings) {
      this.machine = null;
      this.host.state.hunt.phase = 'off';
    }
  }

  /** Hunt rules apply this round (map has them and a trapper exists). */
  get active(): boolean {
    return !!this.machine;
  }

  get buttonId(): string {
    return this.settings?.buttonId ?? '';
  }

  beginRound(runnerIds: string[], hasTrapper: boolean) {
    const h = this.host.state.hunt;
    while (h.stats.length > 0) h.stats.pop();
    h.rocketUsed = false;
    h.thunderUsed = false;
    h.quakeUsed = false;
    h.winnerReason = '';
    h.buttonLocked = false;
    h.startedBy = '';
    if (!this.settings || !hasTrapper) {
      this.machine = null;
      h.phase = 'off';
      return;
    }
    this.machine = new HuntMachine(this.settings.timing);
    h.roundLimitMs = this.settings.timing.roundLimitMs;
    for (const id of runnerIds) {
      this.machine.addRunner(id);
      const row = new HuntPlayerStat();
      row.sessionId = id;
      row.username = this.host.state.players.get(id)?.username ?? '';
      h.stats.push(row);
    }
    this.sync();
  }

  /** Runner interacted with the hunt button. Returns true if the press was consumed by the hunt. */
  pressButton(player: PlayerState): boolean {
    if (!this.machine || player.role !== 'runner') return false;
    const res = this.machine.press(player.sessionId);
    if (res.result === 'ignored') return false;
    this.apply(res.events);
    if (res.result === 'started') {
      this.host.state.hunt.startedBy = player.username;
      this.host.systemMessage(
        `${player.username} hit the button! Reach the platform in 60s and press it within 30s or you're lazy.`
      );
    }
    this.sync();
    return true;
  }

  onRunnerDeath(player: PlayerState) {
    if (!this.machine) return;
    this.apply(this.machine.runnerDied(player.sessionId));
    this.toGlass(player);
    this.sync();
  }

  onTrapperDeath(attacker?: PlayerState) {
    if (!this.machine) return;
    const by = attacker && attacker.role === 'runner' ? attacker.sessionId : null;
    this.apply(this.machine.trapperKilled(by));
    this.sync();
  }

  onTrapHit(runnerId: string) {
    this.machine?.trapHit(runnerId);
  }

  onRunnerFinishedMaze(runnerId: string) {
    if (!this.machine) return;
    this.apply(this.machine.runnerFinishedMaze(runnerId));
    this.sync();
  }

  /** Per-tick: arrival detection, machine clock, state mirror. */
  tick(dtMs: number) {
    const m = this.machine;
    const s = this.settings;
    if (!m || !s) return;
    for (const r of m.runners.values()) {
      const p = this.host.state.players.get(r.id);
      if (!p || !p.isAlive) continue;
      if (!r.onPlatform && onHuntPlatform(s, p.x, p.y, p.z)) this.apply(m.arrive(r.id));
      else if (r.onPlatform && m.phase === 'run' && !onHuntPlatform(s, p.x, p.y, p.z)) r.onPlatform = false;
    }
    this.apply(m.tick(dtMs));
    this.sync();
  }

  // ── trapper powers (once per round each) ───────────────────────────────
  powerUsed(key: TrapperPower): boolean {
    const h = this.host.state.hunt;
    return key === 'rocket' ? h.rocketUsed : key === 'thunder' ? h.thunderUsed : h.quakeUsed;
  }

  /** Fire a power. Returns false when it was already used / not allowed. */
  useTrapperPower(trapper: PlayerState, key: TrapperPower): boolean {
    if (!this.machine || trapper.role !== 'trapper' || !trapper.isAlive) return false;
    if (this.machine.phase === 'ended' || this.powerUsed(key)) return false;
    const h = this.host.state.hunt;
    const runners = () =>
      Array.from(this.host.state.players.values()).filter((p) => p.role === 'runner' && p.isAlive);

    if (key === 'rocket') {
      // Aim along the trapper's look direction; the first runner inside a small cone takes the hit.
      const dirX = Math.cos(trapper.aimAngle);
      const dirY = Math.sin(trapper.aimAngle);
      let impact = { x: trapper.x + dirX * ROCKET.range * 0.6, y: trapper.y + dirY * ROCKET.range * 0.6, z: trapper.z };
      let best = Infinity;
      for (const r of runners()) {
        const dx = r.x - trapper.x;
        const dy = r.y - trapper.y;
        const dist = Math.hypot(dx, dy);
        if (dist > ROCKET.range || dist < 0.5) continue;
        const ang = Math.abs(Math.atan2(dx * dirY - dy * dirX, dx * dirX + dy * dirY));
        if (ang <= ROCKET.cone && dist < best) {
          best = dist;
          impact = { x: r.x, y: r.y, z: r.z };
        }
      }
      for (const r of runners()) {
        const d = Math.hypot(r.x - impact.x, r.y - impact.y);
        if (d > ROCKET.blastRadius) continue;
        this.host.damage(r, ROCKET.damage * (1 - 0.5 * (d / ROCKET.blastRadius)), trapper);
        r.vz = Math.max(r.vz, ROCKET.launch);
      }
      h.rocketUsed = true;
    } else if (key === 'earthquake') {
      const now = Date.now();
      for (const r of runners()) {
        if (Math.hypot(r.x - trapper.x, r.y - trapper.y) > QUAKE.radius) continue;
        this.host.damage(r, QUAKE.damage, trapper);
        r.vz = Math.max(r.vz, QUAKE.launch);
        r.ability.slowUntil = now + QUAKE.slowMs;
      }
      h.quakeUsed = true;
    } else {
      for (const r of runners()) {
        if (Math.hypot(r.x - trapper.x, r.y - trapper.y) <= THUNDER.radius) {
          this.host.damage(r, THUNDER.damage, trapper);
        }
      }
      trapper.ability.thunderEndsAt = Date.now() + 250; // the client's strike visual
      h.thunderUsed = true;
    }
    this.host.systemMessage(`The trapper unleashed ${key}!`);
    return true;
  }

  // ── event → world ──────────────────────────────────────────────────────
  private apply(events: HuntEvent[]) {
    const state = this.host.state;
    const m = this.machine;
    if (!m || !this.settings) return;
    const s = this.settings;
    const trapper = state.players.get(state.trapperSessionId);

    for (const ev of events) {
      switch (ev.type) {
        case 'gather_started':
          break;
        case 'reminder':
          break; // clients read `needsPress` from the stats rows (kept fresh in sync()).
        case 'lazy': {
          const p = state.players.get(ev.id);
          if (p) {
            this.host.systemMessage(`${p.username} was too lazy and is out of the hunt.`);
            this.toGlass(p);
          }
          break;
        }
        case 'hunt_started': {
          this.host.systemMessage('THE HUNT BEGINS! Kill the trapper — hands and knife.');
          ev.participants.forEach((id, i) => {
            const p = state.players.get(id);
            if (p) this.host.giveWeapon(p, 'hands');
            void i;
          });
          if (trapper && trapper.isAlive) {
            this.host.teleport(trapper, s.trapperHuntSpawn, 0);
            this.host.giveWeapon(trapper, 'hands');
          }
          break;
        }
        case 'hunt_ended': {
          this.host.systemMessage('The hunt is over — survivors are dragged into the maze…');
          ev.survivors.forEach((id, i) => {
            const p = state.players.get(id);
            if (p && p.isAlive) this.host.teleport(p, s.mazeSpawns[i % s.mazeSpawns.length]!, i);
          });
          if (trapper && trapper.isAlive) {
            this.host.teleport(trapper, s.trapperMazeSpawn, 0);
            this.host.restoreRoleWeapon(trapper);
          }
          break;
        }
        case 'trapper_killed': {
          this.host.systemMessage('The trapper is DEAD! Survivors return to the platform.');
          ev.survivors.forEach((id, i) => {
            const p = state.players.get(id);
            if (p && p.isAlive) this.host.teleport(p, s.platformSpawns[i % s.platformSpawns.length]!, i);
          });
          break;
        }
        case 'round_ended': {
          state.hunt.winnerReason = ev.reason;
          this.host.endRound(ev.winner === 'runners' ? 'runner' : 'trapper');
          break;
        }
      }
    }
  }

  private toGlass(p: PlayerState) {
    const s = this.settings;
    if (!s) return;
    p.health = 0;
    p.isAlive = false;
    p.hasFinished = false;
    this.host.teleport(p, s.glassSpawns[this.spread % s.glassSpawns.length]!, this.spread);
    this.spread += 1;
  }

  /** Mirror machine → schema (what the HUD, reminders and results read). */
  private sync() {
    const m = this.machine;
    const s = this.settings;
    const h = this.host.state.hunt;
    if (!m || !s) {
      h.phase = 'off';
      return;
    }
    h.phase = m.phase;
    h.roundMs = Math.floor(m.roundMs);
    h.courseLeftMs = Math.floor(m.courseLeftMs);
    h.pressLeftMs = Math.floor(m.pressLeftMs);
    h.huntLeftMs = Math.floor(m.huntLeftMs);
    h.returnLeftMs = Math.floor(m.returnLeftMs);
    h.buttonLocked = m.buttonLocked;
    const startX = this.host.state.courseStartX;
    const span = Math.max(1, s.platform.x - startX);
    for (const row of h.stats) {
      const r = m.runners.get(row.sessionId);
      if (!r) continue;
      const p = this.host.state.players.get(row.sessionId);
      row.onPlatform = r.onPlatform;
      row.pressed = r.pressed;
      row.lazy = r.lazy;
      row.needsPress = m.phase === 'gather' && r.alive && !r.lazy && r.onPlatform && !r.pressed;
      row.finishTimeMs = r.arrivedAtMs === null ? -1 : Math.floor(r.arrivedAtMs);
      row.trapperKills = r.trapperKills;
      row.trapHits = r.trapHits;
      if (p) row.progress = Math.max(row.progress, Math.min(100, Math.round(((p.x - startX) / span) * 100)));
    }
  }
}
