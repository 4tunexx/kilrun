/**
 * The map's own game screen: which widgets show, where, and how they look.
 * Authored in the HUD editor, drawn by custom-hud.tsx in Play Test and matches.
 */
export type HudElementKind = 'health' | 'energy' | 'weapon' | 'image' | 'text';
export type HudBarStyle = 'bar' | 'slant' | 'segments' | 'ring' | 'orb' | 'number';
export type HudAnim = 'none' | 'pulse' | 'glow' | 'shimmer' | 'wave' | 'float' | 'spin';

export interface HudElement {
  id: string;
  kind: HudElementKind;
  /** Centre of the widget, percent of the screen. */
  x: number;
  y: number;
  /** Size in design pixels (the screen is treated as 1440 wide). */
  width: number;
  height: number;
  opacity: number;
  style: HudBarStyle;
  color: string;
  color2: string;
  textColor: string;
  anim: HudAnim;
  showValue: boolean;
  /** Below this percent a health or energy widget flashes. */
  lowAt: number;
  /** Text widget content, or the label beside a bar. */
  text: string;
  /** Picture widget, or a frame drawn over a bar. */
  image: string;
  /** Picture used as the bar's fill instead of colours. */
  fillImage: string;
}

export interface HudSettings {
  enabled: boolean;
  elements: HudElement[];
}

export const HUD_KINDS: { id: HudElementKind; label: string }[] = [
  { id: 'health', label: 'Health' },
  { id: 'energy', label: 'Energy' },
  { id: 'weapon', label: 'Weapon + ammo' },
  { id: 'image', label: 'Picture' },
  { id: 'text', label: 'Text' },
];

export const HUD_STYLES: { id: HudBarStyle; label: string }[] = [
  { id: 'bar', label: 'Bar' },
  { id: 'slant', label: 'Slanted' },
  { id: 'segments', label: 'Segments' },
  { id: 'ring', label: 'Ring' },
  { id: 'orb', label: 'Liquid orb' },
  { id: 'number', label: 'Big number' },
];

export const HUD_ANIMS: { id: HudAnim; label: string }[] = [
  { id: 'none', label: 'Still' },
  { id: 'pulse', label: 'Pulse' },
  { id: 'glow', label: 'Glow' },
  { id: 'shimmer', label: 'Shimmer' },
  { id: 'wave', label: 'Wave' },
  { id: 'float', label: 'Float' },
  { id: 'spin', label: 'Spin' },
];

let nextId = 0;

export function hudElement(kind: HudElementKind, patch: Partial<HudElement> = {}): HudElement {
  nextId += 1;
  const stat = kind === 'health' || kind === 'energy';
  const energy = kind === 'energy';
  return {
    id: `${kind}-${Date.now().toString(36)}-${nextId}`,
    kind,
    x: 50,
    y: 50,
    width: stat ? 300 : kind === 'weapon' ? 224 : kind === 'image' ? 160 : 240,
    height: stat ? 22 : kind === 'weapon' ? 130 : kind === 'image' ? 160 : 32,
    opacity: 1,
    style: 'bar',
    color: energy ? '#22d3ee' : '#f43f5e',
    color2: energy ? '#3b82f6' : '#fb923c',
    textColor: '#ffffff',
    anim: 'none',
    showValue: stat,
    lowAt: stat ? 30 : 0,
    text: kind === 'text' ? 'KILRUN' : kind === 'health' ? 'HP' : energy ? 'EN' : '',
    image: '',
    fillImage: '',
    ...patch,
  };
}

const weaponAt = (x: number, y: number) => hudElement('weapon', { x, y });

export const HUD_PRESETS: { id: string; label: string; build: () => HudElement[] }[] = [
  {
    id: 'clean',
    label: 'Clean bars',
    build: () => [
      hudElement('health', { x: 13, y: 88 }),
      hudElement('energy', { x: 13, y: 93, height: 14 }),
      weaponAt(90, 86),
    ],
  },
  {
    id: 'rings',
    label: 'Neon rings',
    build: () => [
      hudElement('health', { x: 7, y: 86, width: 120, height: 120, style: 'ring', anim: 'glow', color: '#34d399', color2: '#a7f3d0' }),
      hudElement('energy', { x: 16, y: 89, width: 84, height: 84, style: 'ring', anim: 'glow' }),
      weaponAt(90, 86),
    ],
  },
  {
    id: 'orbs',
    label: 'Liquid orbs',
    build: () => [
      hudElement('health', { x: 7, y: 85, width: 130, height: 130, style: 'orb', anim: 'wave' }),
      hudElement('energy', { x: 93, y: 85, width: 130, height: 130, style: 'orb', anim: 'wave' }),
      weaponAt(79, 87),
    ],
  },
  {
    id: 'tactical',
    label: 'Tactical',
    build: () => [
      hudElement('health', { x: 14, y: 92, style: 'segments', color: '#e2e8f0', color2: '#e2e8f0' }),
      hudElement('energy', { x: 38, y: 92, style: 'segments', color: '#fbbf24', color2: '#fbbf24' }),
      weaponAt(90, 86),
    ],
  },
  {
    id: 'arcade',
    label: 'Arcade',
    build: () => [
      hudElement('health', { x: 15, y: 8, style: 'slant', anim: 'shimmer', width: 340, height: 28 }),
      hudElement('energy', { x: 15, y: 13, style: 'slant', anim: 'shimmer', width: 280, height: 16 }),
      weaponAt(90, 86),
      hudElement('text', { x: 50, y: 5, text: 'KILRUN', anim: 'float' }),
    ],
  },
];

const clamp = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

const colour = (v: unknown, fallback: string) =>
  typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : fallback;

/** Only web, site-relative and inline pictures; never another URL scheme. */
export const safeHudImage = (v: unknown): string =>
  typeof v === 'string' &&
  /^(https?:\/\/|\/(?!\/)|data:image\/(png|jpe?g|webp|gif);)/i.test(v) &&
  !/["'()\\\s]/.test(v)
    ? v
    : '';

/** Maps are shared files, so everything read back is checked. */
export function sanitizeHudSettings(raw: unknown): HudSettings {
  const input = (raw ?? {}) as { enabled?: unknown; elements?: unknown };
  const list = Array.isArray(input.elements) ? input.elements.slice(0, 40) : [];
  const elements = list.flatMap((item): HudElement[] => {
    const e = (item ?? {}) as Partial<HudElement>;
    if (!HUD_KINDS.some((k) => k.id === e.kind)) return [];
    const base = hudElement(e.kind!);
    return [
      {
        ...base,
        id: typeof e.id === 'string' && e.id ? e.id : base.id,
        x: clamp(e.x, 0, 100, base.x),
        y: clamp(e.y, 0, 100, base.y),
        width: clamp(e.width, 8, 1440, base.width),
        height: clamp(e.height, 4, 810, base.height),
        opacity: clamp(e.opacity, 0.05, 1, 1),
        style: HUD_STYLES.some((s) => s.id === e.style) ? e.style! : base.style,
        color: colour(e.color, base.color),
        color2: colour(e.color2, base.color2),
        textColor: colour(e.textColor, base.textColor),
        anim: HUD_ANIMS.some((a) => a.id === e.anim) ? e.anim! : 'none',
        showValue: typeof e.showValue === 'boolean' ? e.showValue : base.showValue,
        lowAt: clamp(e.lowAt, 0, 100, base.lowAt),
        text: typeof e.text === 'string' ? e.text.slice(0, 80) : base.text,
        image: safeHudImage(e.image),
        fillImage: safeHudImage(e.fillImage),
      },
    ];
  });
  return { enabled: input.enabled === true, elements };
}
