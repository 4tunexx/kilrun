import { describe, expect, it } from 'vitest';
import { inheritDeathrunDefaults, type MapDocument } from './map-document';
import { createTrainingHordeMap } from './templates/training-maps';

const reference = () => {
  const base = createTrainingHordeMap();
  return {
    ...base,
    weaponGrips: { '/a.fbx': { offset: [0, 0, 0], rotation: [0, -90, 0], scale: 1 } },
    entities: [{ ...base.entities[0], id: 'avatar', kind: 'player', layerId: 'elsewhere' }],
    modeSettings: { horde: { totalWaves: 99 } },
  } as unknown as MapDocument;
};

describe('look and feel inherited from the Deathrun map', () => {
  it('brings the avatar and weapon grips, but not the mode rules', () => {
    const map = createTrainingHordeMap();
    const out = inheritDeathrunDefaults(map, reference());
    expect(out.weaponGrips).toEqual(reference().weaponGrips);
    const avatar = out.entities.filter((e) => e.kind === 'player');
    expect(avatar).toHaveLength(1);
    expect(avatar[0].layerId).toBe(map.layers[0].id);
    expect(out.modeSettings).toEqual(map.modeSettings);
  });

  it('leaves a map that already has its own avatar alone', () => {
    const own = inheritDeathrunDefaults(createTrainingHordeMap(), reference());
    expect(inheritDeathrunDefaults(own, reference()).entities).toHaveLength(own.entities.length);
  });
});
