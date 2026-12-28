/**
 * How many copies of one sound may play together. Twenty enemies walking must read as
 * a crowd, not as twenty recordings on top of each other.
 */
export interface CrowdRule {
  /** Copies at once, over every body making the sound. */
  voices: number;
  /** Shortest time between two starts. */
  gapMs: number;
  /** Longest a copy may ring out. */
  maxMs?: number;
  /** Overall level, for sounds that repeat all match long. */
  level?: number;
  /** Extra random pitch, so repeats don't sound machine-stamped. */
  spread?: number;
}

const DEFAULT_RULE: CrowdRule = { voices: 6, gapMs: 0 };

const RULES: Record<string, CrowdRule> = {
  monster_footstep: { voices: 3, gapMs: 150, maxMs: 340, level: 0.45, spread: 0.14 },
  monster_fly: { voices: 2, gapMs: 220, maxMs: 420, level: 0.35, spread: 0.1 },
  monster_hit: { voices: 2, gapMs: 130, maxMs: 600, level: 0.6, spread: 0.12 },
  monster_death: { voices: 2, gapMs: 220, maxMs: 1100, level: 0.65, spread: 0.14 },
  hit_dealt: { voices: 3, gapMs: 45, maxMs: 700 },
  hit_taken: { voices: 2, gapMs: 90, maxMs: 700 },
  prop_break: { voices: 3, gapMs: 70 },
  trap_trigger: { voices: 3, gapMs: 90 },
};

export function crowdRule(eventKey: string): CrowdRule {
  return RULES[eventKey] ?? DEFAULT_RULE;
}

export interface CrowdVoice {
  volume: number;
  /** Set once the sound is really playing. */
  stop?: () => void;
}

export class CrowdVoices {
  private readonly playing = new Map<string, Set<CrowdVoice>>();
  private readonly startedAt = new Map<string, number>();

  /**
   * Ask to play. Null means the ear has enough of this sound already. A clearly louder
   * (nearer) one takes the place of the quietest.
   */
  admit(eventKey: string, volume: number, now: number): CrowdVoice | null {
    const rule = crowdRule(eventKey);
    if (now - (this.startedAt.get(eventKey) ?? -Infinity) < rule.gapMs) return null;
    let voices = this.playing.get(eventKey);
    if (!voices) this.playing.set(eventKey, (voices = new Set()));
    if (voices.size >= rule.voices) {
      let quietest: CrowdVoice | undefined;
      for (const v of voices) if (!quietest || v.volume < quietest.volume) quietest = v;
      if (!quietest || volume < quietest.volume * 1.25) return null;
      voices.delete(quietest);
      quietest.stop?.();
    }
    const voice: CrowdVoice = { volume };
    voices.add(voice);
    this.startedAt.set(eventKey, now);
    return voice;
  }

  release(eventKey: string, voice: CrowdVoice): void {
    this.playing.get(eventKey)?.delete(voice);
  }

  count(eventKey: string): number {
    return this.playing.get(eventKey)?.size ?? 0;
  }
}
