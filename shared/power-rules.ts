/**
 * Which skill-tree powers each mode allows. Shared so the server enforces it
 * and the game can say why.
 */
import { getTimedBuffStatsByKey } from './power-definitions.js';

export interface PowerRules {
  /** Ranked is decided by skill: no powers and no power stat upgrades. */
  ranked?: boolean;
  /** Set for Deathrun courses; flying over one skips it, so it's opt-in. */
  course?: { allowFly: boolean };
}

export function powersEnabled(modeTag: string): boolean {
  return modeTag !== 'competitive_ranked' && modeTag !== 'battleroyale_ranked';
}

/** Why this power can't be used here, or null when it can. */
export function powerBlockReason(abilityKey: string, rules: PowerRules): string | null {
  if (rules.ranked) return 'Powers are switched off in Ranked.';
  if (rules.course && !rules.course.allowFly && getTimedBuffStatsByKey(abilityKey, 1).buffKind === 'fly') {
    return 'Flying is switched off on this course.';
  }
  return null;
}
