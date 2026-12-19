import { describe, expect, it } from 'vitest';
import {
  cloneEntity,
  entityModelFieldsChanged,
  ensureSolidFx,
  entityShowsSolidFx,
  expandIdsWithGroups,
  getAllEntityWarnings,
  getEntityWarnings,
  HAMMER_SOLID_MODEL,
  sanitizePlayerBindings,
  sanitizeShopPowerUp,
  scrubDanglingReferences,
  suggestPlayerBindings,
} from './map-document';
import type { EditorEntity } from './map-document';

function stub(id: string, over: Partial<EditorEntity> = {}): EditorEntity {
  return {
    id,
    name: id,
    kind: 'prop',
    model: 'floor-square',
    layerId: 'l1',
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    ...over,
  } as EditorEntity;
}

describe('entityModelFieldsChanged', () => {
  it('detects clearing an assigned model', () => {
    expect(entityModelFieldsChanged(stub('prop'), { model: undefined })).toBe(true);
  });

  it('ignores model fields that were not part of the patch', () => {
    expect(entityModelFieldsChanged(stub('prop'), {})).toBe(false);
  });

  it('detects a changed custom model URL', () => {
    expect(
      entityModelFieldsChanged(stub('prop', { customModelUrl: '/uploads/old.glb' }), {
        customModelUrl: undefined,
      })
    ).toBe(true);
  });
});

describe('scrubDanglingReferences', () => {
  it('clears a teleport target pointing at a removed entity', () => {
    const entities = [
      stub('teleporter', { teleport: { enabled: true, targetEntityId: 'exit', cooldownMs: 800 } }),
    ];
    const out = scrubDanglingReferences(entities, new Set(['exit']));
    expect(out[0].teleport?.targetEntityId).toBeUndefined();
  });

  it('leaves a teleport target alone when it still exists', () => {
    const entities = [
      stub('teleporter', { teleport: { enabled: true, targetEntityId: 'exit', cooldownMs: 800 } }),
      stub('exit'),
    ];
    const out = scrubDanglingReferences(entities, new Set(['someone-else']));
    expect(out[0].teleport?.targetEntityId).toBe('exit');
  });

  it('drops a deleted id from activatesEntityIds but keeps the rest', () => {
    const entities = [
      stub('button', {
        kind: 'button',
        animation: {
          availableClips: [],
          trigger: 'interact',
          radius: 1.5,
          loopActive: false,
          loopDefault: false,
          activatesEntityIds: ['trap-a', 'trap-b'],
        },
      }),
    ];
    const out = scrubDanglingReferences(entities, new Set(['trap-a']));
    expect(out[0].animation?.activatesEntityIds).toEqual(['trap-b']);
  });

  it('clears listenToEntityId pointing at a removed button', () => {
    const entities = [
      stub('trap', {
        kind: 'trap',
        animation: {
          availableClips: [],
          trigger: 'signal',
          radius: 1.5,
          loopActive: false,
          loopDefault: false,
          listenToEntityId: 'button-1',
        },
      }),
    ];
    const out = scrubDanglingReferences(entities, new Set(['button-1']));
    expect(out[0].animation?.listenToEntityId).toBeUndefined();
  });

  it('is a no-op when nothing references a removed id', () => {
    const entities = [stub('a'), stub('b')];
    const out = scrubDanglingReferences(entities, new Set(['c']));
    expect(out).toEqual(entities);
  });

  it('returns the same array reference when removedIds is empty', () => {
    const entities = [stub('a')];
    const out = scrubDanglingReferences(entities, new Set());
    expect(out).toBe(entities);
  });
});

describe('getEntityWarnings', () => {
  it('flags a trap/hazard with damage disabled', () => {
    const e = stub('t', { kind: 'trap', hazard: { enabled: false, damage: 20, intervalMs: 500, instantKill: false } });
    expect(getEntityWarnings(e, [e]).some((w) => w.includes('Damage is disabled'))).toBe(true);
  });

  it('flags a trap/hazard with no hazard config at all', () => {
    const e = stub('t', { kind: 'hazard' });
    expect(getEntityWarnings(e, [e]).some((w) => w.includes('Damage is disabled'))).toBe(true);
  });

  it('does not flag a trap/hazard with damage enabled', () => {
    const e = stub('t', { kind: 'trap', hazard: { enabled: true, damage: 20, intervalMs: 500, instantKill: false } });
    expect(getEntityWarnings(e, [e])).toEqual([]);
  });

  it('flags a disabled jump pad', () => {
    const e = stub('j', { kind: 'jump_pad', jumpPad: { enabled: false, boost: 14 } });
    expect(getEntityWarnings(e, [e]).some((w) => w.includes('Jump pad is disabled'))).toBe(true);
  });

  it('flags a moving platform with zero offset', () => {
    const e = stub('p', { motion: { enabled: true, offset: [0, 0, 0], periodMs: 4000, phaseMs: 0 } });
    expect(getEntityWarnings(e, [e]).some((w) => w.includes('will not actually move'))).toBe(true);
  });

  it('does not flag a moving platform with a real offset', () => {
    const e = stub('p', { motion: { enabled: true, offset: [0, 0, 4], periodMs: 4000, phaseMs: 0 } });
    expect(getEntityWarnings(e, [e])).toEqual([]);
  });

  it('flags an enabled teleporter with no destination', () => {
    const e = stub('tp', { teleport: { enabled: true } });
    expect(getEntityWarnings(e, [e]).some((w) => w.includes('no destination'))).toBe(true);
  });

  it('flags a signal trigger with nothing wired to listen', () => {
    const e = stub('d', {
      kind: 'door',
      animation: {
        availableClips: [],
        trigger: 'signal',
        radius: 1.5,
        loopActive: false,
        loopDefault: false,
      },
    });
    expect(getEntityWarnings(e, [e]).some((w) => w.includes('never activate'))).toBe(true);
  });

  it('flags a button that activates nothing and has no listeners', () => {
    const e = stub('b', {
      kind: 'button',
      animation: {
        availableClips: [],
        trigger: 'interact',
        radius: 1.5,
        loopActive: false,
        loopDefault: false,
        activatesEntityIds: [],
      },
    });
    expect(getEntityWarnings(e, [e]).some((w) => w.includes("doesn't activate anything"))).toBe(true);
  });

  it('does not flag a button that a door listens to, even with no activatesEntityIds', () => {
    const button = stub('b', {
      kind: 'button',
      animation: {
        availableClips: [],
        trigger: 'interact',
        radius: 1.5,
        loopActive: false,
        loopDefault: false,
        activatesEntityIds: [],
      },
    });
    const door = stub('d', {
      kind: 'door',
      animation: {
        availableClips: [],
        trigger: 'signal',
        radius: 1.5,
        loopActive: false,
        loopDefault: false,
        listenToEntityId: 'b',
      },
    });
    expect(getEntityWarnings(button, [button, door])).toEqual([]);
  });

  it('flags a door with no trigger and no button', () => {
    const e = stub('d', { kind: 'door', animation: { availableClips: [], trigger: 'none', radius: 1.5, loopActive: false, loopDefault: false } });
    expect(getEntityWarnings(e, [e]).some((w) => w.includes('will stay closed'))).toBe(true);
  });

  it('does not flag a door with an interact trigger', () => {
    const e = stub('d', { kind: 'door', animation: { availableClips: [], trigger: 'interact', radius: 1.5, loopActive: false, loopDefault: false } });
    expect(getEntityWarnings(e, [e])).toEqual([]);
  });
});

describe('getAllEntityWarnings', () => {
  const button = (id: string) =>
    stub(id, {
      kind: 'button',
      animation: {
        availableClips: [],
        trigger: 'interact',
        radius: 1.5,
        loopActive: false,
        loopDefault: false,
        activatesEntityIds: [],
      },
    });

  it('agrees with the per-entity check, including the button listener scan', () => {
    const door = stub('d', {
      kind: 'door',
      animation: {
        availableClips: [],
        trigger: 'signal',
        radius: 1.5,
        loopActive: false,
        loopDefault: false,
        listenToEntityId: 'wired',
      },
    });
    const entities = [button('wired'), button('orphan'), door, stub('plain')];
    const map = getAllEntityWarnings(entities);
    for (const e of entities) {
      expect(map.get(e.id) ?? []).toEqual(getEntityWarnings(e, entities));
    }
  });

  it('omits entities that have nothing wrong', () => {
    const entities = [stub('plain'), button('orphan')];
    const map = getAllEntityWarnings(entities);
    expect(map.has('plain')).toBe(false);
    expect(map.get('orphan')?.length).toBe(1);
  });
});

const PACK_CLIPS = [
  'A_Poses',
  'Attack_hand_1_(left)',
  'Attack_hand_2_(right)',
  'Attack_heavy_hand_(right)',
  'Damage_body',
  'Death_1_(idle)',
  'Idle',
  'Jump idle end',
  'Jump idle middle',
  'Jump idle start',
  'Jump run end',
  'Jump run middle',
  'Jump run start',
  'Run Boost',
  'Run',
  'Walk',
  'Win',
];

describe('suggestPlayerBindings', () => {
  it('binds pack Idle/Walk/Run instead of Jump * or Death * substring hits', () => {
    const b = suggestPlayerBindings(PACK_CLIPS);
    expect(b.idle).toBe('Idle');
    expect(b.walk).toBe('Walk');
    expect(b.run).toBe('Run');
    expect(b.jump).toBe('Jump run start');
    expect(b.slide).toBeUndefined();
    expect(b.flip).toBeUndefined();
    expect(b.strafe_left).toBeUndefined();
  });

  it('binds the wall run and crouch strafe takes and keeps Wall Jump off the jump slot', () => {
    const b = suggestPlayerBindings([
      ...PACK_CLIPS,
      'Wall Jump',
      'Wall Run Left',
      'Wall Run Right',
      'Crouch Strafe Left',
      'Crouch Strafe Right',
    ]);
    expect(b.jump).toBe('Jump run start');
    expect(b.wall_jump).toBe('Wall Jump');
    expect(b.wall_run_left).toBe('Wall Run Left');
    expect(b.wall_run_right).toBe('Wall Run Right');
    expect(b.crouch_left).toBe('Crouch Strafe Left');
    expect(b.crouch_right).toBe('Crouch Strafe Right');
  });

  it('fills movement takes missing from bindings saved before they existed', () => {
    const clips = [...PACK_CLIPS, 'Wall Run Left', 'Fly', 'Pistol Idle'];
    const b = sanitizePlayerBindings({ idle: 'Idle', walk: 'Walk', run: 'Run', pistol_idle: 'Pistol Idle' }, clips);
    expect(b.wall_run_left).toBe('Wall Run Left');
    expect(b.fly).toBe('Fly');
  });

  it('does not bind back to a backflip clip', () => {
    const b = suggestPlayerBindings([...PACK_CLIPS, 'Backflip', 'Slide']);
    expect(b.flip).toBe('Backflip');
    expect(b.slide).toBe('Slide');
    expect(b.back).not.toBe('Backflip');
    expect(b.run).toBe('Run');
  });

  it('sanitizes stale Jump-run bindings stuffed into the run slot', () => {
    const b = sanitizePlayerBindings(
      { idle: 'Jump idle end', run: 'Jump run end', slide: 'Idle', flip: 'Walk' },
      PACK_CLIPS
    );
    expect(b.idle).toBe('Idle');
    expect(b.run).toBe('Run');
    expect(b.slide).toBeUndefined();
    expect(b.flip).toBeUndefined();
  });
});

describe('sanitizeShopPowerUp', () => {
  it('keeps Deathrun effects instead of coercing them to heal', () => {
    for (const effect of [
      'invisibility',
      'double_jump',
      'checkpoint',
      'slow_trapper',
    ] as const) {
      const out = sanitizeShopPowerUp({
        id: effect,
        label: effect,
        shopPrice: 100,
        effect,
        enabled: true,
        modes: ['deathrun'],
      });
      expect(out?.effect).toBe(effect);
    }
  });

  it('falls back to heal for unknown effects', () => {
    const out = sanitizeShopPowerUp({
      id: 'mystery',
      label: 'Mystery',
      shopPrice: 1,
      effect: 'mystery',
      enabled: true,
      modes: ['horde'],
    });
    expect(out?.effect).toBe('heal');
  });
});

describe('expandIdsWithGroups', () => {
  // Regression coverage for the "grouped solids fly apart when rotated" bug:
  // marquee/box-select and shift-click used to hand the rotate gizmo a
  // partial subset of a group, so it pivoted the picked pieces around a
  // smaller centroid while the excluded siblings stayed frozen in place.
  const brushA = stub('a', { groupId: 'g1' });
  const brushB = stub('b', { groupId: 'g1' });
  const brushC = stub('c', { groupId: 'g1' });
  const loner = stub('d');
  const entities = [brushA, brushB, brushC, loner];

  it('pulls in every sibling once any one group member is selected', () => {
    expect(expandIdsWithGroups(entities, ['a'])).toEqual(
      expect.arrayContaining(['a', 'b', 'c'])
    );
    expect(expandIdsWithGroups(entities, ['a'])).toHaveLength(3);
  });

  it('expands a partial box-select of the group to the full group', () => {
    // Only two of three brushes were inside the marquee rectangle.
    const partial = ['a', 'b'];
    expect(expandIdsWithGroups(entities, partial).sort()).toEqual(['a', 'b', 'c']);
  });

  it('leaves ungrouped entities untouched', () => {
    expect(expandIdsWithGroups(entities, ['d'])).toEqual(['d']);
  });

  it('is a no-op on an already-complete group selection', () => {
    expect(expandIdsWithGroups(entities, ['a', 'b', 'c']).sort()).toEqual(['a', 'b', 'c']);
  });

  it('merges multiple different groups from one mixed selection', () => {
    const other = stub('e', { groupId: 'g2' });
    const otherEntities = [...entities, other, stub('f', { groupId: 'g2' })];
    expect(expandIdsWithGroups(otherEntities, ['a', 'e']).sort()).toEqual([
      'a',
      'b',
      'c',
      'e',
      'f',
    ]);
  });
});

describe('ensureSolidFx / entityShowsSolidFx', () => {
  it('fills defaults and clamps collideAt', () => {
    const fx = ensureSolidFx();
    expect(fx.enabled).toBe(false);
    expect(fx.mode).toBe('appear');
    expect(fx.trigger).toBe('proximity');
    expect(fx.style).toBe('unveil');
    expect(fx.radius).toBe(2);
    expect(fx.durationMs).toBe(700);
    expect(fx.collideAt).toBe(0.5);

    const patched = ensureSolidFx({ collideAt: 4, durationMs: -10, trigger: 'nope' as never });
    expect(patched.collideAt).toBe(1);
    expect(patched.durationMs).toBe(1);
    expect(patched.trigger).toBe('proximity');
  });

  it('reads solidFx off an entity and copies it in cloneEntity', () => {
    const ent = stub('box', {
      model: HAMMER_SOLID_MODEL,
      solidFx: ensureSolidFx({ enabled: true, mode: 'disappear', trigger: 'step' }),
    });
    expect(ensureSolidFx(ent).enabled).toBe(true);
    expect(ensureSolidFx(ent).mode).toBe('disappear');
    const copy = cloneEntity(ent);
    expect(copy.solidFx).toEqual(ent.solidFx);
    expect(copy.solidFx).not.toBe(ent.solidFx);
  });

  it('opens for walkable solids and stays closed for player/markers', () => {
    expect(entityShowsSolidFx(stub('floor'))).toBe(true);
    expect(entityShowsSolidFx(stub('hammer', { model: HAMMER_SOLID_MODEL }))).toBe(true);
    expect(entityShowsSolidFx(stub('hero', { kind: 'player' }))).toBe(false);
    expect(entityShowsSolidFx(stub('lamp', { kind: 'light' }))).toBe(false);
    expect(entityShowsSolidFx(stub('go', { kind: 'start' }))).toBe(false);
  });
});
