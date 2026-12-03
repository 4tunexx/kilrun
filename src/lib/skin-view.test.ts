import { describe, expect, it } from 'vitest';
import { defaultAttachment } from '@/lib/player-skins';
import { skinShotFraming, skinViewForAttachments, skinViewForItem } from './skin-view';

describe('skin inspect rules', () => {
  it('shows a weapon on its own', () => {
    expect(skinViewForAttachments([defaultAttachment('weapon')])?.modes).toEqual(['weapon']);
  });

  it('shows head wear on the character, face in frame, or alone', () => {
    const hat = [defaultAttachment('hat')];
    expect(skinViewForAttachments(hat)?.modes).toEqual(['worn', 'part']);
    expect(skinShotFraming(hat)).toBe('head');
  });

  it('shows a body skin only on the character', () => {
    expect(skinViewForAttachments([defaultAttachment('fullbody')])?.modes).toEqual(['worn']);
    expect(skinShotFraming([defaultAttachment('torso')])).toBe('body');
    expect(skinShotFraming([defaultAttachment('back')])).toBe('rear');
  });

  it('offers nothing for items without a 3D skin', () => {
    expect(skinViewForItem({ cosmeticConfig: null })).toBeNull();
    expect(skinViewForItem({ cosmeticConfig: { color: '#fff' } })).toBeNull();
  });
});
