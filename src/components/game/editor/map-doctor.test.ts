import { describe, expect, it } from 'vitest';
import { defaultAnimation, type EditorEntity, type MapDocument } from './map-document';
import { validateMapForPublish } from './map-validate';
import { buildPublishFix } from './publish-fixes';
import { mapDocToSimHazards } from './prefab-storage';

const ent = (id: string, kind: EditorEntity['kind'], position: [number, number, number], extra: Partial<EditorEntity> = {}): EditorEntity => ({
  id, name: id, kind, layerId: 'l', position, rotation: [0, 0, 0], scale: [1, 1, 1], color: '#fff', opacity: 1, visible: true, animation: defaultAnimation(), ...extra,
});

const doc = (entities: EditorEntity[]) => ({ name: 'Doctor', mode: 'deathrun', entities, layers: [] }) as unknown as MapDocument;

const floor = ent('floor', 'prop', [0, -0.5, 10], { scale: [20, 0.5, 40], solid: true, collideMaterial: 'solid', model: 'floor-square' });
const base = [floor, ent('s', 'start', [0, 0, 0]), ent('f', 'finish', [0, 0, 20]), ent('t', 'spawn_trapper', [8, 0, 0]), ent('spikes', 'trap', [0, 0, 10])];

describe('map doctor', () => {
  it('gives every loose trap a button in the trapper lane that works it', () => {
    const map = doc(base);
    expect(validateMapForPublish(map).find((i) => i.fix === 'wire_traps')).toBeTruthy();
    const [button] = buildPublishFix(map, 'wire_traps', { at: [0, 0, 0], layerId: 'l' });
    expect(button!.position).toEqual([8, 0, 10]);
    const wired = doc([...base, button!]);
    expect(validateMapForPublish(wired).find((i) => i.fix === 'wire_traps')).toBeUndefined();
    expect(mapDocToSimHazards(wired).find((o: { id: string; buttonControlled?: boolean }) => o.id === 'spikes')?.buttonControlled).toBe(true);
  });

  it('warns about spawns over nothing or on top of each other', () => {
    const messages = validateMapForPublish(doc([...base, ent('far', 'start', [500, 0, 0]), ent('twin', 'start', [0, 0, 0])])).map((i) => i.message).join(' ');
    expect(messages).toContain('no floor under them');
    expect(messages).toContain('on top of another');
  });
});
