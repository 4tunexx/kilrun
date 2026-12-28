import { describe, expect, it } from 'vitest';
import { LORE_ENTRIES } from './story';
import { KILRUN_MODE_INFO } from './game-modes';

describe('story', () => {
  it('has unique, non-empty codex entries', () => {
    const ids = LORE_ENTRIES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of LORE_ENTRIES) expect(e.body.length).toBeGreaterThan(0);
  });
  it('has a broadcast entry for every core game mode', () => {
    for (const m of Object.keys(KILRUN_MODE_INFO)) expect(LORE_ENTRIES.some((e) => e.id === m)).toBe(true);
  });
});
