import { describe, expect, it } from 'vitest';
import { LORE_ENTRIES, STORY_INTRO } from './story';
import { KILRUN_MODE_INFO } from './game-modes';

describe('story', () => {
  it('has an intro and unique, non-empty codex entries', () => {
    expect(STORY_INTRO.length).toBeGreaterThan(3);
    const ids = LORE_ENTRIES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of LORE_ENTRIES) expect(e.body.length).toBeGreaterThan(0);
  });
  it('has a broadcast entry for every core game mode', () => {
    for (const m of Object.keys(KILRUN_MODE_INFO)) expect(LORE_ENTRIES.some((e) => e.id === m)).toBe(true);
  });
});
