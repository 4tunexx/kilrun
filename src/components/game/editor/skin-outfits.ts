/**
 * Whole looks made of the ready-made pieces: one press dresses the character,
 * and every piece can still be swapped, recoloured or taken off.
 */
import {
  DEFAULT_FIT, skinTemplate, templateAttachments,
  type TemplateCategory, type TemplateColors, type TemplateFinish, type TemplateFit,
} from './skin-templates';
import type { SkinAttachment } from '@/lib/player-skins';

type Piece = [id: string, colors?: [main: string, trim: string, accent: string], finish?: TemplateFinish, fit?: Partial<TemplateFit>];

export interface SkinOutfit {
  id: string;
  name: string;
  kind: 'player' | 'boss';
  pieces: Piece[];
}

export const SKIN_OUTFITS: SkinOutfit[] = [
  // ── Characters ──
  { id: 'spaceman', name: 'Astronaut', kind: 'player', pieces: [['spacesuit'], ['astronaut'], ['jetpack', ['#e6e9ee', '#4a5160', '#ff8a2a']], ['spaceboots']] },
  { id: 'ninja', name: 'Shadow ninja', kind: 'player', pieces: [['bandana', ['#17181d', '#6b1f24', '#000000']], ['hoodie', ['#1b1d24', '#6b1f24', '#6b1f24']], ['cargo', ['#17181d', '#6b1f24', '#000000']], ['katanas'], ['fingerless', ['#17181d', '#6b1f24', '#000000']]] },
  { id: 'samurai', name: 'Samurai', kind: 'player', pieces: [['samurai'], ['oni'], ['chestplate', ['#8a1c22', '#1a1416', '#d9a520']], ['pauldrons', ['#8a1c22', '#1a1416', '#d9a520']], ['legplates', ['#8a1c22', '#1a1416', '#d9a520']]] },
  { id: 'pirate', name: 'Pirate captain', kind: 'player', pieces: [['pirate'], ['beard'], ['jacket', ['#6b1f24', '#c9a227', '#c9a227']], ['shorts', ['#2b2118', '#c9a227', '#000000']], ['cowboyboots', ['#2b1d14', '#15100c', '#c9a227']]] },
  { id: 'wizard', name: 'Wizard', kind: 'player', pieces: [['wizard'], ['beard', ['#e6e6ea', '#000000', '#000000']], ['robe'], ['cape', ['#2c2f7a', '#141638', '#ffd766']]] },
  { id: 'knight', name: 'Royal knight', kind: 'player', pieces: [['knight'], ['chestplate'], ['gauntlets'], ['legplates'], ['shield']] },
  { id: 'cowboy', name: 'Outlaw', kind: 'player', pieces: [['cowboy'], ['bandana'], ['vest', ['#5a3b22', '#2b1b10', '#d9b35c']], ['cargo', ['#3a4a66', '#2b1b10', '#000000']], ['cowboyboots']] },
  { id: 'dino', name: 'Dino suit', kind: 'player', pieces: [['hoodie', ['#4fa33a', '#f2d24b', '#2f6a22']], ['cargo', ['#4fa33a', '#2f6a22', '#000000']], ['dinotail'], ['sneakers', ['#4fa33a', '#f2d24b', '#000000']]] },
  { id: 'cyber', name: 'Cyber runner', kind: 'player', pieces: [['visor'], ['hoodie', ['#15171f', '#27e0c0', '#27e0c0']], ['cargo', ['#1d2029', '#27e0c0', '#000000']], ['robottail', ['#2b303a', '#15171f', '#27e0c0']], ['sneakers', ['#15171f', '#27e0c0', '#000000']], ['tactical', ['#15171f', '#27e0c0', '#27e0c0']]] },
  { id: 'demon', name: 'Little demon', kind: 'player', pieces: [['horns'], ['batwings', ['#5b1420', '#2a0c10', '#e8dfc6']], ['deviltail'], ['shorts', ['#2a0c10', '#c21f2a', '#000000']]] },
  { id: 'slasher', name: 'Lake slasher', kind: 'player', pieces: [['hockey'], ['jacket', ['#4a5238', '#2b2f20', '#2b2f20']], ['cargo', ['#2c3444', '#1a1f29', '#000000']], ['combat']] },
  { id: 'pumpkin', name: 'Pumpkin king', kind: 'player', pieces: [['pumpkin'], ['robe', ['#1b1424', '#e8862a', '#e8862a']], ['cape', ['#1b1424', '#e8862a', '#e8862a']]] },
  // ── Bosses ──
  { id: 'inferno', name: 'Inferno lord', kind: 'boss', pieces: [['flamehead'], ['glareeyes', ['#2a0c05', '#000000', '#ffcf3a']], ['fanggrin', ['#000000', '#ffd9a0', '#ff5a1f']], ['spikedfists', ['#3b1a12', '#1a0c08', '#ff8a2a']], ['pauldrons', ['#3b1a12', '#1a0c08', '#ff8a2a']]] },
  { id: 'deepone', name: 'Deep one', kind: 'boss', pieces: [['cyclops', ['#23594f', '#eaf5e4', '#d6ff5c']], ['tentaclemaw'], ['backtentacles'], ['pincers', ['#2f7a6b', '#1f5147', '#e4f2c8']]] },
  { id: 'crystalking', name: 'Crystal king', kind: 'boss', pieces: [['crystalcrown'], ['glareeyes', ['#2b2350', '#000000', '#8fe9ff']], ['crystalfists'], ['cape', ['#2b2350', '#120e26', '#8fe9ff']], ['chestplate', ['#5a4fa8', '#2b2350', '#8fe9ff']]] },
  { id: 'boneking', name: 'Bone tyrant', kind: 'boss', pieces: [['bonewings'], ['horns', ['#e8dfc6', '#6b4a22', '#8a7a55']], ['glareeyes', ['#1c1a16', '#000000', '#7dff6a']], ['tusks'], ['boneclaws'], ['pauldrons', ['#e8dfc6', '#4a3f2a', '#8a7a55']]] },
  { id: 'shroom', name: 'Spore mother', kind: 'boss', pieces: [['mushroomcap'], ['spidereyes', ['#000000', '#ffffff', '#ffe25c']], ['gapingjaw', ['#7a3b52', '#f2eddc', '#c6f36a']], ['spikedfists', ['#d9c9b0', '#a8927a', '#c6f36a']]] },
  { id: 'warmachine', name: 'War machine', kind: 'boss', pieces: [['visoreye'], ['sharkjaw', ['#5b626d', '#cdd3dc', '#ff3b2f'], 'metal'], ['hammerhands'], ['chestplate', ['#5b626d', '#23272f', '#ff3b2f']], ['jetpack', ['#5b626d', '#23272f', '#ff3b2f']]] },
  { id: 'hivequeen', name: 'Hive queen', kind: 'boss', pieces: [['spidereyes'], ['mandibles'], ['batwings', ['#d9a520', '#2b2118', '#ffe25c'], 'gloss'], ['bladeclaws', ['#d9a520', '#2b2118', '#ffe25c']]] },
];

export interface OutfitChoice {
  id: string;
  colors: TemplateColors;
  finish: TemplateFinish;
  fit: TemplateFit;
}

/** The outfit as the Skin Editor keeps a design: one piece for each body part, in order. */
export function outfitDesign(outfit: SkinOutfit): { chosen: Partial<Record<TemplateCategory, OutfitChoice>>; order: TemplateCategory[] } {
  const chosen: Partial<Record<TemplateCategory, OutfitChoice>> = {};
  const order: TemplateCategory[] = [];
  for (const [id, colors, finish, fit] of outfit.pieces) {
    const t = skinTemplate(id);
    if (!t) continue;
    chosen[t.category] = {
      id,
      colors: colors ? { main: colors[0], trim: colors[1], accent: colors[2] } : { ...t.colors },
      finish: finish ?? t.finish,
      fit: { ...DEFAULT_FIT, ...fit },
    };
    order.push(t.category);
  }
  return { chosen, order };
}

export function outfitAttachments(outfit: SkinOutfit): SkinAttachment[] {
  const { chosen, order } = outfitDesign(outfit);
  return order.flatMap((category) => {
    const c = chosen[category]!;
    return templateAttachments(skinTemplate(c.id)!, c.colors, c.finish, c.fit);
  });
}

