/**
 * Ready-made skins for every part of the body. Each one is ordinary skin data
 * (fitted shells and modelled kit pieces), so it wears, saves and sells like any
 * hand-made skin. The editor only changes colours, finish and fit.
 */
import { defaultAttachment, type SkinAttachment, type SkinAttachSlot } from '@/lib/player-skins';
import { KIT_PREFIX } from './skin-kit';
import { garmentRef, type Garment } from './skin-wear';

export type ColorRole = 'main' | 'trim' | 'accent';
export type TemplateColors = Record<ColorRole, string>;

export const TEMPLATE_CATEGORIES = [
  { id: 'head', label: 'Hats & helmets', focus: 'head' },
  { id: 'hair', label: 'Hair & horns', focus: 'head' },
  { id: 'eyes', label: 'Eyewear', focus: 'head' },
  { id: 'face', label: 'Masks & beards', focus: 'head' },
  { id: 'torso', label: 'Tops & armour', focus: 'torso' },
  { id: 'arms', label: 'Arms', focus: 'torso' },
  { id: 'gloves', label: 'Gloves', focus: 'hands' },
  { id: 'pants', label: 'Legs', focus: 'legs' },
  { id: 'boots', label: 'Footwear', focus: 'feet' },
  { id: 'back', label: 'Back', focus: 'back' },
  { id: 'tail', label: 'Tails', focus: 'back' },
  { id: 'bosseyes', label: 'Boss eyes', focus: 'head' },
  { id: 'bossmouth', label: 'Boss mouths', focus: 'head' },
  { id: 'bossbones', label: 'Boss skulls & bones', focus: 'full' },
  { id: 'bossclaws', label: 'Boss claws', focus: 'hands' },
] as const;

export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number]['id'];
export type TemplateFocus = (typeof TEMPLATE_CATEGORIES)[number]['focus'] | 'full';

export type TemplateFinish = 'fabric' | 'leather' | 'gloss' | 'metal';

export const TEMPLATE_FINISHES: { id: TemplateFinish; label: string; metalness: number; roughness: number }[] = [
  { id: 'fabric', label: 'Fabric', metalness: 0, roughness: 0.92 },
  { id: 'leather', label: 'Leather', metalness: 0.08, roughness: 0.55 },
  { id: 'gloss', label: 'Gloss', metalness: 0.15, roughness: 0.22 },
  { id: 'metal', label: 'Metal', metalness: 0.85, roughness: 0.3 },
];

export interface TemplateFit {
  /** 1 = as designed. */
  size: number;
  /** Metres, modelled pieces only. */
  up: number;
  forward: number;
}

export const DEFAULT_FIT: TemplateFit = { size: 1, up: 0, forward: 0 };

/** One piece of a template before colours are put on it. */
type Piece = { kit: string; anchor: keyof typeof ANCHORS; mirror?: boolean } | { wear: Garment; role: ColorRole };

export interface SkinTemplate {
  id: string;
  name: string;
  category: TemplateCategory;
  slot: SkinAttachSlot;
  price: number;
  finish: TemplateFinish;
  colors: TemplateColors;
  /** Which colours change something, with what they paint. */
  labels: Partial<Record<ColorRole, string>>;
  pieces: Piece[];
}

const ANCHORS = {
  head: { position: [0, 1.485, 0] as const, bone: 'DEF-spine006' },
  back: { position: [0, 1.14, -0.115] as const, bone: 'DEF-spine003' },
  tail: { position: [0, 0.64, -0.125] as const, bone: 'DEF-spine' },
  chest: { position: [0, 1.0, 0] as const, bone: 'DEF-spine003' },
  handL: { position: [0.73, 1.19, 0.005] as const, bone: 'DEF-handL' },
  handR: { position: [-0.73, 1.19, 0.005] as const, bone: 'DEF-handR' },
};

const c = (main: string, trim: string, accent: string): TemplateColors => ({ main, trim, accent });

const CATEGORY_SLOT: Record<TemplateCategory, SkinAttachSlot> = {
  head: 'hat', hair: 'hair', eyes: 'glasses', face: 'face', torso: 'torso', arms: 'addon',
  gloves: 'gloves', pants: 'pants', boots: 'boots', back: 'back', tail: 'tail',
  // Add-on slots stack, so a boss can wear eyes, a mouth and claws at once.
  bosseyes: 'addon', bossmouth: 'addon', bossbones: 'addon', bossclaws: 'addon',
};

/** A modelled piece on the head, back or hips. */
function model(
  id: string,
  name: string,
  category: TemplateCategory,
  price: number,
  finish: TemplateFinish,
  colors: TemplateColors,
  labels: SkinTemplate['labels'],
  extra: { slot?: SkinAttachSlot } = {}
): SkinTemplate {
  const anchor = category === 'back' ? 'back' : category === 'tail' ? 'tail' : 'head';
  return { id, name, category, price, finish, colors, labels, slot: CATEGORY_SLOT[category], pieces: [{ kit: id, anchor }], ...extra };
}

/** A monster part for bosses; claws go on both hands. */
function boss(
  id: string,
  name: string,
  category: 'bosseyes' | 'bossmouth' | 'bossbones' | 'bossclaws',
  anchor: 'head' | 'back' | 'chest' | 'hands',
  colors: TemplateColors,
  labels: SkinTemplate['labels'],
  finish: TemplateFinish = 'gloss'
): SkinTemplate {
  const pieces: Piece[] =
    anchor === 'hands'
      ? [{ kit: id, anchor: 'handL' }, { kit: id, anchor: 'handR', mirror: true }]
      : [{ kit: id, anchor }];
  return { id, name, category, price: 500, finish, colors, labels, slot: CATEGORY_SLOT[category], pieces };
}

/** Clothing cut from the body. */
function wear(
  id: string,
  name: string,
  category: TemplateCategory,
  price: number,
  finish: TemplateFinish,
  colors: TemplateColors,
  labels: SkinTemplate['labels'],
  pieces: [ColorRole, Garment][]
): SkinTemplate {
  return {
    id, name, category, price, finish, colors, labels, slot: CATEGORY_SLOT[category],
    pieces: pieces.map(([role, garment]) => ({ role, wear: garment })),
  };
}

export const SKIN_TEMPLATES: SkinTemplate[] = [
  // ── Head ──
  model('cap', 'Baseball cap', 'head', 150, 'fabric', c('#1f2a3d', '#c8332e', '#f2f2f2'), { main: 'Cap', trim: 'Peak', accent: 'Badge' }),
  model('beanie', 'Beanie', 'head', 120, 'fabric', c('#3a4250', '#232832', '#e2e6ee'), { main: 'Knit', trim: 'Fold', accent: 'Bobble' }),
  model('helmet', 'Combat helmet', 'head', 350, 'leather', c('#4a5238', '#2b2f24', '#7ee8ff'), { main: 'Shell', trim: 'Rim', accent: 'Light' }),
  model('knight', 'Knight helm', 'head', 500, 'metal', c('#9aa3ae', '#5b626d', '#b3262b'), { main: 'Steel', trim: 'Bands', accent: 'Plume' }),
  model('viking', 'Viking helm', 'head', 450, 'metal', c('#7d858f', '#4c3a28', '#e9dcc0'), { main: 'Steel', trim: 'Bands', accent: 'Horns' }),
  model('cowboy', 'Cowboy hat', 'head', 250, 'leather', c('#6e4a2a', '#2a1b10', '#d9b35c'), { main: 'Felt', trim: 'Band', accent: 'Buckle' }),
  model('tophat', 'Top hat', 'head', 300, 'fabric', c('#15161a', '#7a1f2b', '#d9b35c'), { main: 'Hat', trim: 'Ribbon', accent: 'Buckle' }),
  model('crown', 'Royal crown', 'head', 900, 'metal', c('#e0b23c', '#f3d675', '#d02a55'), { main: 'Gold', trim: 'Edges', accent: 'Gems' }),
  model('headset', 'Gaming headset', 'head', 220, 'gloss', c('#23262e', '#3a3f4b', '#27e0c0'), { main: 'Shell', trim: 'Mic', accent: 'Lights' }),
  model('wizard', 'Wizard hat', 'head', 350, 'fabric', c('#2c2f7a', '#141638', '#ffd766'), { main: 'Felt', trim: 'Band', accent: 'Buckle & stars' }),
  model('pirate', 'Pirate hat', 'head', 350, 'leather', c('#1c1d24', '#c9a227', '#ece7d8'), { main: 'Hat', trim: 'Edging', accent: 'Skull' }),
  model('astronaut', 'Astronaut helmet', 'head', 700, 'gloss', c('#eef1f5', '#4a5160', '#ffb02e'), { main: 'Shell', trim: 'Rings', accent: 'Visor & lights' }),
  model('pumpkin', 'Pumpkin head', 'head', 600, 'gloss', c('#e8751a', '#4d6b23', '#ffe25c'), { main: 'Skin', trim: 'Stalk', accent: 'Glow' }),
  model('samurai', 'Samurai helm', 'head', 650, 'metal', c('#8a1c22', '#1a1416', '#d9a520'), { main: 'Plates', trim: 'Ribs', accent: 'Crest' }),
  // ── Hair & horns ──
  model('catears', 'Cat ears', 'hair', 180, 'fabric', c('#2a2c34', '#15161b', '#ff8fb0'), { main: 'Fur', trim: 'Band', accent: 'Inside' }, { slot: 'horn' }),
  model('spiky', 'Spiky hair', 'hair', 150, 'leather', c('#2a211c', '#4a362a', '#000000'), { main: 'Hair', trim: 'Highlights' }),
  model('mohawk', 'Mohawk', 'hair', 200, 'gloss', c('#e0306b', '#8d1f8f', '#000000'), { main: 'Spikes', trim: 'Alternate' }),
  model('horns', 'Demon horns', 'hair', 400, 'gloss', c('#8e1f22', '#2a1012', '#000000'), { main: 'Horns', trim: 'Rings' }, { slot: 'horn' }),
  model('halo', 'Halo', 'hair', 500, 'gloss', c('#ffd766', '#ffd766', '#ffd766'), { accent: 'Glow' }, { slot: 'horn' }),
  // ── Eyewear ──
  model('aviators', 'Aviators', 'eyes', 180, 'metal', c('#d6b25a', '#000000', '#1c2733'), { main: 'Frame', accent: 'Lenses' }),
  model('shades', 'Block shades', 'eyes', 150, 'gloss', c('#101216', '#000000', '#3b6fd4'), { main: 'Frame', accent: 'Lenses' }),
  model('visor', 'Tech visor', 'eyes', 350, 'gloss', c('#2b303a', '#171a21', '#27d3ff'), { main: 'Frame', trim: 'Strap', accent: 'Visor' }),
  model('goggles', 'Goggles', 'eyes', 200, 'leather', c('#4a3626', '#231a12', '#c8862f'), { main: 'Cups', trim: 'Strap', accent: 'Lenses & rings' }),
  // ── Face ──
  model('bandana', 'Bandana', 'face', 120, 'fabric', c('#a8262b', '#5e1519', '#000000'), { main: 'Cloth', trim: 'Hem' }),
  model('respirator', 'Respirator', 'face', 300, 'leather', c('#2a2d33', '#4b5058', '#9dff5a'), { main: 'Mask', trim: 'Filters', accent: 'Light' }),
  model('handlebar', 'Handlebar moustache', 'face', 80, 'leather', c('#2b1d14', '#000000', '#000000'), { main: 'Hair' }, { slot: 'mustache' }),
  model('beard', 'Full beard', 'face', 150, 'fabric', c('#5a3b24', '#000000', '#000000'), { main: 'Hair' }, { slot: 'mustache' }),
  model('oni', 'Oni mask', 'face', 450, 'gloss', c('#a81f2b', '#1d1214', '#efe2c4'), { main: 'Mask', trim: 'Brows', accent: 'Horns & fangs' }),
  model('plague', 'Plague doctor', 'face', 450, 'leather', c('#3a2c22', '#15100c', '#c98a2f'), { main: 'Leather', trim: 'Straps & rims', accent: 'Lenses & studs' }),
  model('hockey', 'Hockey mask', 'face', 300, 'gloss', c('#e9e4d4', '#4a3626', '#c1272d'), { main: 'Mask', trim: 'Straps', accent: 'Marks' }),
  // ── Tops ──
  wear('hoodie', 'Hoodie', 'torso', 200, 'fabric', c('#4a5568', '#e8862a', '#000000'), { main: 'Cloth', trim: 'Hems, hood & pocket' }, [
    ['main', { x: [0, 0.62], y: [0.66, 1.29], t: 0.026 }],
    ['trim', { x: [0.585, 0.64], y: [1.0, 1.32], t: 0.03 }],
    ['trim', { x: [0, 0.23], y: [0.64, 0.7], t: 0.032 }],
    ['trim', { x: [0, 0.15], y: [1.25, 1.34], t: 0.055, puff: 0.5 }],
    ['trim', { x: [0, 0.11], y: [0.76, 0.88], t: 0.034 }],
  ]),
  wear('chestplate', 'Knight chestplate', 'torso', 600, 'metal', c('#9aa3ae', '#5b626d', '#c9a227'), { main: 'Plate', trim: 'Belt & edges', accent: 'Studs' }, [
    ['main', { x: [0, 0.19], y: [0.86, 1.27], t: 0.034, puff: 0.6 }],
    ['main', { x: [0, 0.23], y: [0.66, 0.8], t: 0.034, flare: ['y', -0.5] }],
    ['trim', { x: [0, 0.21], y: [0.79, 0.87], t: 0.042, studs: [16, 0.012, 0.016] }],
    ['trim', { x: [0, 0.14], y: [1.25, 1.31], t: 0.044 }],
  ]),
  wear('spacesuit', 'Space suit', 'torso', 600, 'gloss', c('#eef1f5', '#ff8a2a', '#4a5160'), { main: 'Suit', trim: 'Bands', accent: 'Belt' }, [
    ['main', { x: [0, 0.65], y: [0.14, 1.3], t: 0.032 }],
    ['trim', { x: [0.36, 0.41], y: [1.0, 1.4], t: 0.04 }],
    ['trim', { x: [0.6, 0.65], y: [1.0, 1.4], t: 0.042 }],
    ['trim', { x: [0, 0.3], y: [0.38, 0.43], t: 0.04 }],
    ['accent', { x: [0, 0.23], y: [0.68, 0.74], t: 0.044 }],
  ]),
  wear('robe', 'Long robe', 'torso', 400, 'fabric', c('#2c2f7a', '#ffd766', '#000000'), { main: 'Cloth', trim: 'Sash & hems' }, [
    ['main', { x: [0, 0.6], y: [0.6, 1.3], t: 0.026 }],
    ['main', { x: [0, 0.3], y: [0.16, 0.62], t: 0.03, flare: ['y', -0.8] }],
    ['trim', { x: [0.55, 0.62], y: [1.0, 1.4], t: 0.045 }],
    ['trim', { x: [0, 0.23], y: [0.7, 0.76], t: 0.036 }],
  ]),
  wear('tshirt', 'T-shirt', 'torso', 100, 'fabric', c('#d9dde3', '#2d5fb8', '#000000'), { main: 'Shirt', trim: 'Sleeve hems' }, [
    ['main', { x: [0, 0.36], y: [0.68, 1.305], t: 0.012 }],
    ['trim', { x: [0.32, 0.37], y: [1.0, 1.305], t: 0.018 }],
    ['trim', { x: [0, 0.22], y: [0.68, 0.72], t: 0.016 }],
  ]),
  wear('jacket', 'Jacket', 'torso', 250, 'leather', c('#3b2a1e', '#171310', '#c9a227'), { main: 'Leather', trim: 'Cuffs, waist & collar' }, [
    ['main', { x: [0, 0.62], y: [0.66, 1.29], t: 0.022 }],
    ['trim', { x: [0.58, 0.645], y: [1.0, 1.32], t: 0.028 }],
    ['trim', { x: [0, 0.23], y: [0.64, 0.71], t: 0.028 }],
    ['trim', { x: [0, 0.13], y: [1.27, 1.33], t: 0.026 }],
  ]),
  wear('vest', 'Armoured vest', 'torso', 450, 'leather', c('#414a35', '#23271e', '#d98a2b'), { main: 'Plate', trim: 'Belt & collar', accent: 'Studs' }, [
    ['main', { x: [0, 0.17], y: [0.76, 1.26], t: 0.038, studs: [18, 0.016, 0.028] }],
    ['trim', { x: [0, 0.22], y: [0.68, 0.77], t: 0.045 }],
    ['trim', { x: [0.06, 0.15], y: [1.2, 1.31], t: 0.046 }],
  ]),
  // ── Arms ──
  wear('pauldrons', 'Spiked pauldrons', 'arms', 400, 'metal', c('#6d747e', '#2c3037', '#d9d2c0'), { main: 'Plate', trim: 'Edge', accent: 'Spikes' }, [
    ['main', { x: [0.16, 0.33], y: [1.17, 1.33], t: 0.045, puff: 0.35, studs: [10, 0.085, 0.04] }],
    ['trim', { x: [0.32, 0.36], y: [1.15, 1.33], t: 0.052 }],
  ]),
  wear('bracers', 'Bracers', 'arms', 200, 'leather', c('#5a3b22', '#2b1b10', '#c9a227'), { main: 'Leather', trim: 'Edges', accent: 'Studs' }, [
    ['main', { x: [0.48, 0.63], y: [1.0, 1.4], t: 0.018, studs: [14, 0.01, 0.018] }],
    ['trim', { x: [0.465, 0.49], y: [1.0, 1.4], t: 0.025 }],
    ['trim', { x: [0.62, 0.645], y: [1.0, 1.4], t: 0.025 }],
  ]),
  // ── Gloves ──
  wear('tactical', 'Tactical gloves', 'gloves', 200, 'leather', c('#23262d', '#4a5238', '#e8862a'), { main: 'Glove', trim: 'Wrist strap', accent: 'Knuckles' }, [
    ['main', { x: [0.645, 1.0], y: [1.0, 1.4], t: 0.008 }],
    ['trim', { x: [0.6, 0.665], y: [1.0, 1.4], t: 0.017 }],
    ['accent', { x: [0.7, 0.735], y: [1.205, 1.4], t: 0.016 }],
  ]),
  wear('fingerless', 'Fingerless gloves', 'gloves', 150, 'leather', c('#4b3020', '#1d130c', '#000000'), { main: 'Leather', trim: 'Cuff' }, [
    ['main', { x: [0.645, 0.752], y: [1.0, 1.4], t: 0.01 }],
    ['trim', { x: [0.615, 0.66], y: [1.0, 1.4], t: 0.018 }],
  ]),
  wear('gauntlets', 'Steel gauntlets', 'gloves', 450, 'metal', c('#8b939e', '#4b515b', '#c9a227'), { main: 'Plate', trim: 'Cuff', accent: 'Spikes' }, [
    ['main', { x: [0.65, 1.0], y: [1.0, 1.4], t: 0.016, studs: [8, 0.032, 0.018] }],
    ['trim', { x: [0.52, 0.665], y: [1.0, 1.4], t: 0.02, flare: ['x', -0.3] }],
    ['accent', { x: [0.515, 0.535], y: [1.0, 1.4], t: 0.028 }],
  ]),
  wear('boxing', 'Boxing gloves', 'gloves', 250, 'gloss', c('#c1272d', '#f1f1f1', '#000000'), { main: 'Glove', trim: 'Wrist' }, [
    ['main', { x: [0.66, 1.0], y: [1.0, 1.4], t: 0.058, puff: 0.5 }],
    ['trim', { x: [0.59, 0.67], y: [1.0, 1.4], t: 0.028 }],
  ]),
  // ── Legs ──
  wear('cargo', 'Cargo trousers', 'pants', 200, 'fabric', c('#5a6044', '#2e3223', '#000000'), { main: 'Trousers', trim: 'Belt & pockets' }, [
    ['main', { x: [0, 0.3], y: [0.14, 0.69], t: 0.016 }],
    ['trim', { x: [0, 0.3], y: [0.65, 0.705], t: 0.024 }],
    ['trim', { x: [0.15, 0.3], y: [0.34, 0.46], t: 0.03 }],
  ]),
  wear('shorts', 'Sport shorts', 'pants', 120, 'fabric', c('#1d3f8f', '#f0f0f0', '#000000'), { main: 'Shorts', trim: 'Waist & hems' }, [
    ['main', { x: [0, 0.3], y: [0.39, 0.69], t: 0.016 }],
    ['trim', { x: [0, 0.3], y: [0.37, 0.405], t: 0.022 }],
    ['trim', { x: [0, 0.3], y: [0.67, 0.705], t: 0.022 }],
  ]),
  wear('legplates', 'Leg armour', 'pants', 400, 'metal', c('#868e99', '#2a2f37', '#c9a227'), { main: 'Plate', trim: 'Padding', accent: 'Studs' }, [
    ['trim', { x: [0, 0.3], y: [0.14, 0.69], t: 0.01 }],
    ['main', { x: [0, 0.3], y: [0.41, 0.6], t: 0.028, studs: [12, 0.012, 0.02] }],
    ['main', { x: [0, 0.3], y: [0.16, 0.3], t: 0.028 }],
    ['main', { x: [0, 0.3], y: [0.31, 0.39], t: 0.04 }],
  ]),
  // ── Footwear ──
  wear('combat', 'Combat boots', 'boots', 220, 'leather', c('#3a2c1f', '#15110d', '#8a7a5c'), { main: 'Leather', trim: 'Sole & top', accent: 'Eyelets' }, [
    ['main', { x: [0, 0.3], y: [0.022, 0.25], t: 0.02, studs: [8, 0.008, 0.014] }],
    ['trim', { x: [0, 0.3], y: [-0.02, 0.028], t: 0.03 }],
    ['trim', { x: [0, 0.3], y: [0.235, 0.265], t: 0.028 }],
  ]),
  wear('sneakers', 'Sneakers', 'boots', 180, 'gloss', c('#e8ebf0', '#d8343a', '#000000'), { main: 'Shoe & sole', trim: 'Stripe' }, [
    ['main', { x: [0, 0.3], y: [-0.02, 0.125], t: 0.018 }],
    ['trim', { x: [0, 0.3], y: [0.035, 0.062], t: 0.022 }],
    ['main', { x: [0, 0.3], y: [-0.02, 0.022], t: 0.028 }],
  ]),
  wear('greaves', 'Spiked boots', 'boots', 420, 'metal', c('#555c67', '#22262d', '#d9d2c0'), { main: 'Plate', trim: 'Foot', accent: 'Spikes' }, [
    ['trim', { x: [0, 0.3], y: [-0.02, 0.1], t: 0.03 }],
    ['main', { x: [0, 0.3], y: [0.09, 0.3], t: 0.028, flare: ['y', 0.5], studs: [10, 0.06, 0.03] }],
  ]),
  wear('cowboyboots', 'Cowboy boots', 'boots', 260, 'leather', c('#7a4a24', '#2a1a0f', '#d9b35c'), { main: 'Leather', trim: 'Sole & band', accent: 'Studs' }, [
    ['main', { x: [0, 0.3], y: [0.022, 0.32], t: 0.024, flare: ['y', 0.7] }],
    ['trim', { x: [0, 0.3], y: [-0.02, 0.028], t: 0.032 }],
    ['trim', { x: [0, 0.3], y: [0.12, 0.15], t: 0.032, studs: [8, 0.008, 0.012] }],
  ]),
  wear('spaceboots', 'Moon boots', 'boots', 300, 'gloss', c('#eef1f5', '#4a5160', '#000000'), { main: 'Boot', trim: 'Sole & straps' }, [
    ['main', { x: [0, 0.3], y: [-0.01, 0.27], t: 0.04, puff: 0.3 }],
    ['trim', { x: [0, 0.3], y: [-0.02, 0.035], t: 0.05 }],
    ['trim', { x: [0, 0.3], y: [0.12, 0.155], t: 0.056 }],
    ['trim', { x: [0, 0.3], y: [0.23, 0.275], t: 0.05 }],
  ]),
  // ── Back ──
  model('batwings', 'Bat wings', 'back', 700, 'leather', c('#3a2233', '#1c1018', '#e8dfc6'), { main: 'Skin', trim: 'Bones', accent: 'Claws' }),
  model('shield', 'Round shield', 'back', 450, 'metal', c('#7a1f2b', '#8b939e', '#d9b35c'), { main: 'Face', trim: 'Iron', accent: 'Boss & rivets' }),
  model('quiver', 'Quiver of arrows', 'back', 300, 'leather', c('#5a3b22', '#2b1b10', '#c1272d'), { main: 'Leather', trim: 'Straps', accent: 'Feathers' }),
  model('turtleshell', 'Turtle shell', 'back', 500, 'gloss', c('#3f7a34', '#e2c77a', '#2c5a25'), { main: 'Shell', trim: 'Rim', accent: 'Plates' }),
  model('backpack', 'Backpack', 'back', 250, 'fabric', c('#4a5238', '#262a1e', '#e8862a'), { main: 'Bag', trim: 'Pockets & straps', accent: 'Buckle' }),
  model('cape', 'Cape', 'back', 400, 'fabric', c('#8f1d24', '#2a0c10', '#d9b35c'), { main: 'Outside', trim: 'Lining', accent: 'Clasps' }),
  model('wings', 'Feather wings', 'back', 900, 'gloss', c('#e9edf5', '#aab4c8', '#6fd6ff'), { main: 'Feathers', trim: 'Inner feathers', accent: 'Tips' }),
  model('jetpack', 'Jetpack', 'back', 700, 'metal', c('#b9c0ca', '#2f343d', '#ff8a2a'), { main: 'Tanks', trim: 'Frame', accent: 'Flame & rings' }),
  model('katanas', 'Twin katanas', 'back', 500, 'leather', c('#17181d', '#6b1f24', '#c9a227'), { main: 'Sheaths', trim: 'Handles & straps', accent: 'Fittings' }),
  // ── Tails ──
  model('foxtail', 'Fox tail', 'tail', 250, 'fabric', c('#d9731f', '#f5efe6', '#000000'), { main: 'Fur', trim: 'Tip' }),
  model('deviltail', 'Devil tail', 'tail', 300, 'gloss', c('#8e1f22', '#000000', '#2a1012'), { main: 'Tail', accent: 'Point' }),
  model('dinotail', 'Dino tail', 'tail', 400, 'gloss', c('#4fa33a', '#f2d24b', '#e8862a'), { main: 'Skin', trim: 'Plates', accent: 'Other plates' }),
  model('robottail', 'Robot tail', 'tail', 450, 'metal', c('#9aa3ae', '#3c424c', '#27d3ff'), { main: 'Rings', trim: 'Other rings', accent: 'Tip' }),
  // ── Boss parts ──
  boss('visoreye', 'Scanner eye', 'bosseyes', 'head', c('#5b626d', '#5a1216', '#ff3b2f'), { main: 'Mounts', trim: 'Slot', accent: 'Eye' }, 'metal'),
  boss('sharkjaw', 'Shark jaws', 'bossmouth', 'head', c('#4a6272', '#f4efe0', '#c2445a'), { main: 'Lips', trim: 'Teeth', accent: 'Tongue' }),
  boss('mandibles', 'Insect mandibles', 'bossmouth', 'head', c('#3b2a1c', '#6b4a22', '#e8dfc6'), { main: 'Mandibles', trim: 'Mouth', accent: 'Teeth' }),
  boss('crystalcrown', 'Crystal crown', 'bossbones', 'head', c('#7a6be0', '#2b2350', '#8fe9ff'), { main: 'Crystals', trim: 'Ring', accent: 'Glowing crystals' }),
  boss('flamehead', 'Burning head', 'bossbones', 'head', c('#ff6a1f', '#c2260a', '#ffd23f'), { main: 'Flames', trim: 'Other flames', accent: 'Core' }),
  boss('mushroomcap', 'Mushroom cap', 'bossbones', 'head', c('#b3262b', '#e9dcc4', '#f7f1e3'), { main: 'Cap', trim: 'Gills', accent: 'Spots' }),
  boss('backtentacles', 'Back tentacles', 'bossbones', 'back', c('#2f7a6b', '#1f5147', '#c6f36a'), { main: 'Tentacles', trim: 'Root', accent: 'Suckers' }),
  boss('hammerhands', 'Hammer hands', 'bossclaws', 'hands', c('#6d747e', '#2b2f38', '#d9a520'), { main: 'Head', trim: 'Grip', accent: 'Faces & spikes' }, 'metal'),
  boss('crystalfists', 'Crystal fists', 'bossclaws', 'hands', c('#7a6be0', '#2b2350', '#8fe9ff'), { main: 'Crystals', trim: 'Fist', accent: 'Glowing crystals' }),
  boss('glareeyes', 'Angry glare', 'bosseyes', 'head', c('#23161c', '#000000', '#ff2b1f'), { main: 'Brows', accent: 'Eyes' }),
  boss('cyclops', 'Cyclops eye', 'bosseyes', 'head', c('#7a3b52', '#f2eddc', '#ffb02e'), { main: 'Lid', trim: 'White', accent: 'Iris' }),
  boss('spidereyes', 'Spider eyes', 'bosseyes', 'head', c('#000000', '#ffffff', '#b6ff2e'), { trim: 'Glints', accent: 'Eyes' }),
  boss('stalkeyes', 'Stalk eyes', 'bosseyes', 'head', c('#5c7a2a', '#f4efd8', '#ff5a1f'), { main: 'Stalks', trim: 'White', accent: 'Iris' }),
  boss('fanggrin', 'Fang grin', 'bossmouth', 'head', c('#000000', '#efe8d2', '#c21f2a'), { trim: 'Teeth', accent: 'Drip' }),
  boss('gapingjaw', 'Gaping maw', 'bossmouth', 'head', c('#6d2233', '#eadfc0', '#d8456a'), { main: 'Lips', trim: 'Teeth', accent: 'Tongue' }),
  boss('tusks', 'War tusks', 'bossmouth', 'head', c('#4d5a2b', '#efe6c8', '#c9a227'), { main: 'Lip', trim: 'Tusks', accent: 'Rings' }),
  boss('tentaclemaw', 'Tentacle beard', 'bossmouth', 'head', c('#3f8f7d', '#000000', '#c6f36a'), { main: 'Tentacles', accent: 'Suckers' }),
  boss('skullmask', 'Skull face', 'bossbones', 'head', c('#e6dfca', '#cfc6ab', '#ff3b2f'), { main: 'Skull', trim: 'Teeth', accent: 'Eyes' }, 'fabric'),
  boss('beastskull', 'Beast skull', 'bossbones', 'head', c('#ded5bb', '#5b4a37', '#ff7a1f'), { main: 'Skull', trim: 'Horns & teeth', accent: 'Eyes' }, 'fabric'),
  boss('antlers', 'Dead antlers', 'bossbones', 'head', c('#c9bd9c', '#3b2a1c', '#000000'), { main: 'Antlers', trim: 'Bands' }, 'fabric'),
  boss('openbrain', 'Open brain', 'bossbones', 'head', c('#d9758a', '#8a8f99', '#8dff4a'), { main: 'Brain', trim: 'Rim', accent: 'Needle' }),
  boss('ribcage', 'Rib cage', 'bossbones', 'chest', c('#e4dcc4', '#000000', '#41e8ff'), { main: 'Bones', accent: 'Heart' }, 'fabric'),
  boss('spineridge', 'Spine ridge', 'bossbones', 'back', c('#cfc5a8', '#efe7cf', '#000000'), { main: 'Spine', trim: 'Spikes' }, 'fabric'),
  boss('bonewings', 'Bone wings', 'bossbones', 'back', c('#d8cfb4', '#8a7a5c', '#4a1420'), { main: 'Bones', trim: 'Claws', accent: 'Torn skin' }, 'fabric'),
  boss('skullbelt', 'Trophy skulls', 'bossbones', 'chest', c('#e2d9be', '#3a2a1c', '#ff3b2f'), { main: 'Skulls', trim: 'Cord', accent: 'Eyes' }, 'fabric'),
  boss('boneclaws', 'Bone claws', 'bossclaws', 'hands', c('#e8dfc6', '#4a1c22', '#000000'), { main: 'Claws', trim: 'Palm' }),
  boss('bladeclaws', 'Blade claws', 'bossclaws', 'hands', c('#cdd3dc', '#2b2f38', '#c9a227'), { main: 'Blades', trim: 'Glove', accent: 'Cuff' }, 'metal'),
  boss('pincers', 'Crab pincers', 'bossclaws', 'hands', c('#b8321f', '#7c1d12', '#f2d9a0'), { main: 'Upper claw', trim: 'Lower claw', accent: 'Teeth' }),
  boss('spikedfists', 'Spiked fists', 'bossclaws', 'hands', c('#3d434d', '#1d2026', '#d8d2c2'), { main: 'Fist', trim: 'Cuff', accent: 'Spikes' }, 'metal'),
];

export function skinTemplate(id: string): SkinTemplate | undefined {
  return SKIN_TEMPLATES.find((x) => x.id === id);
}

/** The skin data for a template with these colours, finish and fit. */
export function templateAttachments(
  template: SkinTemplate,
  colors: TemplateColors = template.colors,
  finish: TemplateFinish = template.finish,
  fit: TemplateFit = DEFAULT_FIT
): SkinAttachment[] {
  const look = TEMPLATE_FINISHES.find((f) => f.id === finish) ?? TEMPLATE_FINISHES[0]!;
  return template.pieces.flatMap((piece, i): SkinAttachment[] => {
    const base = { ...defaultAttachment(template.slot, `${template.id}_${i}`), pairMirror: false, sculpt: undefined };
    const material = {
      ...base.material!,
      metalness: look.metalness,
      roughness: look.roughness,
      opacity: 1,
      pattern: 'flat' as const,
    };
    if ('kit' in piece) {
      const anchor = ANCHORS[piece.anchor];
      return [
        {
          ...base,
          primitive: undefined,
          shape: undefined,
          model: `${KIT_PREFIX}${piece.kit}`,
          // Cloth feel would sway the whole piece; capes hang still on their own.
          feel: 'solid',
          material: { ...material, color: colors.main, patternColor: colors.trim, emissive: colors.accent },
          attachMode: 'bone',
          bone: anchor.bone,
          position: [anchor.position[0], anchor.position[1] + fit.up, anchor.position[2] + fit.forward],
          rotation: [0, 0, 0],
          scale: [piece.mirror ? -fit.size : fit.size, fit.size, fit.size],
        },
      ];
    }
    const g = piece.wear;
    return [
      {
        ...base,
        primitive: undefined,
        shape: undefined,
        model: garmentRef({
          ...g,
          t: g.t * fit.size,
          studs: g.studs ? [g.studs[0], g.studs[1] * fit.size, g.studs[2] * fit.size] : undefined,
        }),
        feel: 'solid',
        material: { ...material, color: colors[piece.role], emissive: colors.accent },
        attachMode: 'body',
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
      },
    ];
  });
}
