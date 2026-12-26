/**
 * How a skin is presented in the Inspect popup and in its shop picture.
 * Plain rules, no rendering, so they can be tested and used anywhere.
 */
import { parseSkinConfig, type SkinAttachment } from '@/lib/player-skins';

export type SkinViewMode = 'weapon' | 'worn' | 'part';

export interface SkinView {
  attachments: SkinAttachment[];
  /** What opens first. */
  mode: SkinViewMode;
  /** The other presentations offered for this skin. */
  modes: SkinViewMode[];
}

const HEAD_SLOTS = new Set(['hat', 'hair', 'face', 'glasses', 'eyebrow', 'mustache', 'horn']);
const REAR_SLOTS = new Set(['back', 'tail']);
/** These replace the whole character, so there is no separate part to show. */
const WHOLE_BODY_SLOTS = new Set(['body', 'fullbody']);

export function skinViewForAttachments(attachments: SkinAttachment[]): SkinView | null {
  if (!attachments.length) return null;
  if (attachments.every((a) => a.slot === 'weapon')) {
    return { attachments, mode: 'weapon', modes: ['weapon'] };
  }
  // Whole-body costumes and body shells only make sense on the character.
  const wholeBody =
    attachments.some((a) => WHOLE_BODY_SLOTS.has(a.slot)) || attachments.every((a) => a.shell || a.model?.startsWith('wear:'));
  return { attachments, mode: 'worn', modes: wholeBody ? ['worn'] : ['worn', 'part'] };
}

/** Null for anything that has no 3D skin (banners, frames, boosts…). */
export function skinViewForItem(item: { cosmeticConfig?: unknown }): SkinView | null {
  const preset = parseSkinConfig(item.cosmeticConfig);
  return preset ? skinViewForAttachments(preset.attachments) : null;
}

export type SkinShotFraming = 'head' | 'body' | 'rear';

/** Head wear is framed on the face; everything else shows the whole character. */
export function skinShotFraming(attachments: SkinAttachment[]): SkinShotFraming {
  if (attachments.every((a) => HEAD_SLOTS.has(a.slot))) return 'head';
  if (attachments.every((a) => REAR_SLOTS.has(a.slot))) return 'rear';
  return 'body';
}
