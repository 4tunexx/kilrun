import { describe, expect, it } from 'vitest';
import { applyDeathrunFeel, createEmptyMap, type EditorEntity, type MapDocument } from './map-document';
import { prepareDocForPlayTest } from './prefab-storage';

const avatar = (name: string, visible = false): EditorEntity => ({
  id: name,
  name,
  kind: 'player',
  layerId: 'x',
  position: [0, -1000, 0],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
  color: '#fff',
  visible,
});

const reference = (): MapDocument => {
  const doc = createEmptyMap('Map 1', 'deathrun');
  doc.weaponDef = { name: 'Bayonet' } as MapDocument['weaponDef'];
  doc.weaponGrips = {};
  delete doc.combatSettings;
  doc.entities = [avatar('reference-avatar')];
  return doc;
};

describe('applyDeathrunFeel', () => {
  it('replaces the feel a map had with the Deathrun map\'s', () => {
    const own = createEmptyMap('Arena', 'competitive');
    own.weaponDef = { name: 'Other' } as MapDocument['weaponDef'];
    own.combatSettings = { walkSpeed: 9 } as MapDocument['combatSettings'];
    own.entities = [avatar('own-avatar', true)];
    const out = applyDeathrunFeel(own, reference());
    expect(out.weaponDef?.name).toBe('Bayonet');
    expect(out.combatSettings).toBeUndefined();
    expect(out.entities.filter((e) => e.kind === 'player').map((e) => e.name)).toEqual(['reference-avatar']);
    expect(out.modeSettings).toEqual(own.modeSettings);
    expect(own.weaponDef?.name).toBe('Other');
  });

  it('does nothing without a Deathrun map', () => {
    const own = createEmptyMap('Arena', 'horde');
    expect(applyDeathrunFeel(own, null)).toBe(own);
  });

  it('does not start players at the hidden avatar', () => {
    const doc = createEmptyMap('Bare', 'horde');
    doc.entities = [avatar('parked')];
    const start = prepareDocForPlayTest(doc).doc.entities.find((e) => e.kind === 'start');
    expect(start?.position[1]).toBeGreaterThan(-10);
  });
});
