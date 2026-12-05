import { describe, expect, it } from 'vitest';
import { nudgeOffset, prepareForPaste, selectableIds } from './editor-clipboard';
import { detachDoc, isUsefulUndoSnapshot } from './editor-history';
import { createEmptyMap, type EditorEntity, type MapDocument } from './map-document';

const base = createEmptyMap('t', 'deathrun');
const first = base.entities[0]!;
const make = (over: Partial<EditorEntity>): EditorEntity => ({ ...structuredClone(first), ...over });
const withEntities = (entities: EditorEntity[]): MapDocument => ({ ...base, entities });
const opts = { activeLayerId: base.layers[0]!.id, step: 1 };

describe('paste', () => {
  it('gives new ids, keeps groups and wiring among the pasted pieces', () => {
    const a = make({ id: 'a', groupId: 'g', teleport: { targetEntityId: 'b' } as EditorEntity['teleport'] });
    const b = make({ id: 'b', groupId: 'g', position: [4, 0, 0] });
    const [pa, pb] = prepareForPaste([a, b], withEntities([a, b]), opts);
    expect(pa!.id).not.toBe('a');
    expect(pa!.groupId).toBe(pb!.groupId);
    expect(pa!.groupId).not.toBe('g');
    expect(pa!.teleport?.targetEntityId).toBe(pb!.id);
  });

  it('drops links and layers the target map does not have', () => {
    const a = make({
      id: 'a',
      layerId: 'elsewhere',
      teleport: { targetEntityId: 'gone' } as EditorEntity['teleport'],
    });
    const [copy] = prepareForPaste([a], withEntities([]), opts);
    expect(copy!.layerId).toBe(opts.activeLayerId);
    expect(copy!.teleport?.targetEntityId).toBeUndefined();
    expect(copy!.position).toEqual(a.position);
  });

  it('never lands on top of the original', () => {
    const a = make({ id: 'a', position: [0, 0, 0] });
    const b = make({ id: 'b', position: [1, 0, 1] });
    const [copy] = prepareForPaste([a], withEntities([a, b]), opts);
    expect(copy!.position).toEqual([2, 0, 2]);
  });
});

describe('select all', () => {
  it('skips hidden and locked objects', () => {
    const doc = withEntities([
      make({ id: 'ok' }),
      make({ id: 'hidden', visible: false }),
      make({ id: 'locked', locked: true }),
    ]);
    expect(selectableIds(doc)).toEqual(['ok']);
  });
});

describe('nudge', () => {
  const looking = { position: [0, 5, 10] as [number, number, number], target: [0, 0, 0] as [number, number, number] };
  it('follows the screen', () => {
    expect(nudgeOffset('ArrowUp', looking, 1)).toEqual([0, 0, -1]);
    expect(nudgeOffset('ArrowRight', looking, 1)).toEqual([1, 0, 0]);
    expect(nudgeOffset('PageUp', looking, 0.5)).toEqual([0, 0.5, 0]);
    expect(nudgeOffset('a', looking, 1)).toBeNull();
  });
});

describe('undo snapshots', () => {
  it('stay put when the viewport edits its own objects afterwards', () => {
    const live = withEntities([make({ id: 'a', rotation: [0, 0, 0] })]);
    const kept = detachDoc(live);
    live.entities[0]!.rotation = [0, 45, 0];
    expect(isUsefulUndoSnapshot(kept, live)).toBe(true);
    expect(kept.entities[0]!.rotation).toEqual([0, 0, 0]);
  });
});
