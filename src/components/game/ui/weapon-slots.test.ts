import { describe, expect, it } from 'vitest';
import { normalizeBindings } from '@shared/key-bindings';
import { pickWeapon, slotOf } from './weapon-slots';

const items = [
  { id: 'rifle', kind: 'hitscan' as const },
  { id: 'smg', kind: 'hitscan' as const },
  { id: 'pistol', kind: 'hitscan' as const },
  { id: 'sword', kind: 'melee' as const },
];

describe('weapon keys', () => {
  it('sorts weapons into the three number slots', () => {
    expect(items.map(slotOf)).toEqual([1, 1, 2, 3]);
  });

  it('cycles within a slot and returns to the last one used', () => {
    expect(pickWeapon(items, 'pistol', { slot: 1 })?.id).toBe('rifle');
    expect(pickWeapon(items, 'rifle', { slot: 1 })?.id).toBe('smg');
    expect(pickWeapon(items, 'smg', { slot: 1 })?.id).toBe('rifle');
    expect(pickWeapon(items, 'sword', { slot: 1, last: 'smg' })?.id).toBe('smg');
  });

  it('wheels through everything both ways', () => {
    expect(pickWeapon(items, 'sword', { step: 1 })?.id).toBe('rifle');
    expect(pickWeapon(items, 'rifle', { step: -1 })?.id).toBe('sword');
    expect(pickWeapon([], undefined, { step: 1 })).toBeNull();
  });
});

describe('Ctrl can be bound', () => {
  // Ctrl+W is guarded at runtime (src/lib/ctrl-bind-guard.ts) instead of refusing the bind.
  it('keeps a saved Ctrl binding', () => {
    expect(normalizeBindings({ crouch: 'control' }).crouch).toBe('control');
    expect(normalizeBindings({ slide: 'ctrl' }).slide).toBe('control');
  });
});
