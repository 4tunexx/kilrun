/**
 * Counts the local player's hits and kills in quick succession. Fed by the
 * server's own hit and kill messages, so it can never show a kill that did not
 * happen. The HUD, the camera zoom and the kill burst all read from here.
 */
import { comboTier, FIRST_BLOOD, streakTier } from './kill-streak-tiers';

/** Time to land the next kill before the combo ends. */
export const KILL_WINDOW_MS = 4500;
/** Time to land the next hit before the hit counter ends. */
export const HIT_WINDOW_MS = 1600;

export interface ComboSnapshot {
  /** Goes up on every kill; the banner replays when it changes. */
  killToken: number;
  /** Goes up on every hit. */
  hitToken: number;
  hits: number;
  damage: number;
  lastHitAt: number;
  combo: number;
  lastKillAt: number;
  /** Kills without dying. */
  streak: number;
  victim: string;
  /** First Blood, or a streak milestone reached by the last kill. */
  milestone: { label: string; color: string } | null;
}

const EMPTY: ComboSnapshot = {
  killToken: 0, hitToken: 0, hits: 0, damage: 0, lastHitAt: -Infinity,
  combo: 0, lastKillAt: -Infinity, streak: 0, victim: '', milestone: null,
};

/** The best of this match so far. */
export interface ComboBests {
  hits: number;
  combo: number;
  damage: number;
}

export class ComboTracker {
  private bests: ComboBests = { hits: 0, combo: 0, damage: 0 };
  getBests = (): ComboBests => this.bests;
  private snap = EMPTY;
  private listeners = new Set<() => void>();
  private bloodSpilled = false;

  constructor(private clock: () => number = () => performance.now()) {}

  getSnapshot = (): ComboSnapshot => this.snap;
  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  hit(amount: number): ComboSnapshot {
    const now = this.clock();
    const live = now - this.snap.lastHitAt <= HIT_WINDOW_MS;
    this.bests = {
      ...this.bests,
      hits: Math.max(this.bests.hits, live ? this.snap.hits + 1 : 1),
      damage: Math.round(this.bests.damage + Math.max(0, amount)),
    };
    return this.set({
      hits: live ? this.snap.hits + 1 : 1,
      damage: Math.round((live ? this.snap.damage : 0) + Math.max(0, amount)),
      hitToken: this.snap.hitToken + 1,
      lastHitAt: now,
    });
  }

  /** A kill by the local player. Returns the state after it and the sounds to play. */
  kill(victim: string): { snap: ComboSnapshot; sounds: string[] } {
    const now = this.clock();
    const combo = now - this.snap.lastKillAt <= KILL_WINDOW_MS ? this.snap.combo + 1 : 1;
    this.bests = { ...this.bests, combo: Math.max(this.bests.combo, combo) };
    const streak = this.snap.streak + 1;
    const milestone = !this.bloodSpilled ? FIRST_BLOOD : streakTier(streak);
    this.bloodSpilled = true;
    // One voice at a time: the combo call matters more than the milestone.
    const call = comboTier(combo) ?? milestone;
    return {
      snap: this.set({
        combo, streak, victim, lastKillAt: now, killToken: this.snap.killToken + 1,
        milestone: milestone && { label: milestone.label, color: milestone.color },
      }),
      // Past the last named combo, every kill repeats the combo sound instead.
      sounds: combo > 6 ? ['multi_kill_combo'] : call ? [call.sound] : [],
    };
  }

  /** Somebody else got a kill, so First Blood is gone. */
  otherKill(): void {
    this.bloodSpilled = true;
  }

  /** The local player died: combo and streak both end. */
  died(): void {
    this.set({ combo: 0, streak: 0, hits: 0, damage: 0, lastKillAt: -Infinity, lastHitAt: -Infinity });
  }

  /** A new match: everything starts over, First Blood included. */
  reset(): void {
    this.bloodSpilled = false;
    this.bests = { hits: 0, combo: 0, damage: 0 };
    this.died();
  }

  private set(next: Partial<ComboSnapshot>): ComboSnapshot {
    this.snap = { ...this.snap, ...next };
    this.listeners.forEach((fn) => fn());
    return this.snap;
  }
}
