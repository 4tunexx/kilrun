/**
 * The map's own game screen: which widgets show, where, and how they look.
 * Authored in the HUD editor, drawn by custom-hud.tsx in Play Test and matches.
 */
export type HudElementKind =
  | 'vitals'
  | 'health'
  | 'energy'
  | 'weapon'
  | 'timer'
  | 'level'
  | 'course'
  | 'hints'
  | 'image'
  | 'text';
export type HudBarStyle = 'bar' | 'slant' | 'segments' | 'vertical' | 'ring' | 'arc' | 'orb' | 'number';
export type HudAnim =
  | 'none'
  | 'pulse'
  | 'glow'
  | 'shimmer'
  | 'wave'
  | 'float'
  | 'spin'
  | 'bounce'
  | 'shake'
  | 'blink'
  | 'rainbow';
export type HudFont = 'display' | 'mono' | 'clean' | 'serif';
export type HudAlign = 'left' | 'center' | 'right';
export type HudIcon = 'none' | 'heart' | 'bolt' | 'shield' | 'skull' | 'star' | 'flame' | 'crosshair';

export interface HudElement {
  id: string;
  kind: HudElementKind;
  /** Centre of the widget, percent of the screen. */
  x: number;
  y: number;
  /** Size in design pixels (the screen is treated as 1440 wide). */
  width: number;
  height: number;
  /** Multiplies the size, around the centre. */
  scale: number;
  /** Degrees. */
  rotate: number;
  opacity: number;
  hidden: boolean;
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
  icon: HudIcon;
  font: HudFont;
  /** 0 picks a size that fits the widget. */
  fontSize: number;
  align: HudAlign;
  /** A panel behind the widget; empty for none. */
  bg: string;
  bgOpacity: number;
  border: number;
  borderColor: string;
  /** Soft light around the widget, in pixels. */
  glow: number;
  showIcon: boolean;
  showName: boolean;
  showAmmo: boolean;
}

export interface HudSettings {
  enabled: boolean;
  elements: HudElement[];
}

export const HUD_KINDS: { id: HudElementKind; label: string; note: string }[] = [
  { id: 'vitals', label: 'Avatar + bars', note: 'The live game look' },
  { id: 'health', label: 'Health', note: 'Bar, ring, orb…' },
  { id: 'energy', label: 'Energy', note: 'Bar, ring, orb…' },
  { id: 'weapon', label: 'Weapon + ammo', note: 'Silhouette and ammo' },
  { id: 'timer', label: 'Timer', note: 'Role, time, players left' },
  { id: 'level', label: 'Level', note: 'Level and progress' },
  { id: 'course', label: 'Course progress', note: 'Start to finish' },
  { id: 'hints', label: 'Controls hint', note: 'Key reminder strip' },
  { id: 'image', label: 'Picture', note: 'Your own PNG, JPG, GIF' },
  { id: 'text', label: 'Text', note: 'Any words' },
];

export const HUD_STYLES: { id: HudBarStyle; label: string }[] = [
  { id: 'bar', label: 'Bar' },
  { id: 'slant', label: 'Slanted' },
  { id: 'segments', label: 'Segments' },
  { id: 'vertical', label: 'Vertical' },
  { id: 'ring', label: 'Ring' },
  { id: 'arc', label: 'Half ring' },
  { id: 'orb', label: 'Liquid orb' },
  { id: 'number', label: 'Big number' },
];

export const HUD_ANIMS: { id: HudAnim; label: string }[] = [
  { id: 'none', label: 'Still' },
  { id: 'pulse', label: 'Pulse' },
  { id: 'glow', label: 'Glow' },
  { id: 'shimmer', label: 'Shimmer' },
  { id: 'wave', label: 'Wave (orb)' },
  { id: 'float', label: 'Float' },
  { id: 'bounce', label: 'Bounce' },
  { id: 'shake', label: 'Shake' },
  { id: 'blink', label: 'Blink' },
  { id: 'spin', label: 'Spin' },
  { id: 'rainbow', label: 'Rainbow' },
];

export const HUD_FONTS: { id: HudFont; label: string; css: string }[] = [
  { id: 'display', label: 'Display', css: 'var(--font-space-grotesk), "Oswald", Impact, sans-serif' },
  { id: 'clean', label: 'Clean', css: 'system-ui, -apple-system, "Segoe UI", sans-serif' },
  { id: 'mono', label: 'Mono', css: 'ui-monospace, "Cascadia Mono", Consolas, monospace' },
  { id: 'serif', label: 'Serif', css: 'Georgia, "Times New Roman", serif' },
];

export const HUD_ICONS: HudIcon[] = ['none', 'heart', 'bolt', 'shield', 'skull', 'star', 'flame', 'crosshair'];

/** The screen the layout is drawn for; real screens scale from it. */
export const HUD_DESIGN_WIDTH = 1440;
export const HUD_DESIGN_HEIGHT = 810;

let nextId = 0;

const SIZES: Record<HudElementKind, [number, number]> = {
  vitals: [360, 140],
  health: [300, 22],
  energy: [300, 22],
  weapon: [220, 120],
  timer: [400, 72],
  level: [150, 110],
  course: [256, 56],
  hints: [1100, 20],
  image: [160, 160],
  text: [240, 32],
};

export function hudElement(kind: HudElementKind, patch: Partial<HudElement> = {}): HudElement {
  nextId += 1;
  const stat = kind === 'health' || kind === 'energy';
  const energy = kind === 'energy';
  const [width, height] = SIZES[kind];
  return {
    id: `${kind}-${Date.now().toString(36)}-${nextId}`,
    kind,
    x: 50,
    y: 50,
    width,
    height,
    scale: 1,
    rotate: 0,
    opacity: 1,
    hidden: false,
    style: 'bar',
    color: kind === 'vitals' ? '#e6f1ff' : kind === 'weapon' ? '#ffffff' : energy ? '#22d3ee' : '#f43f5e',
    color2: kind === 'vitals' ? '#63ddff' : kind === 'weapon' ? '#ffdc8c' : energy ? '#3b82f6' : '#fb923c',
    textColor: '#ffffff',
    anim: 'none',
    showValue: stat,
    lowAt: stat ? 30 : 0,
    text: kind === 'text' ? 'KILRUN' : kind === 'health' ? 'HP' : energy ? 'EN' : '',
    image: '',
    fillImage: '',
    icon: 'none',
    font: 'display',
    fontSize: 0,
    align: kind === 'level' || kind === 'weapon' ? 'right' : 'center',
    bg: '',
    bgOpacity: 0.5,
    border: 0,
    borderColor: '#ffffff',
    glow: 0,
    showIcon: true,
    showName: true,
    showAmmo: true,
    ...patch,
  };
}

/** The live game's own layout, as widgets (sized for a 1920×1080 screen). */
const classicLook = (): HudElement[] => [
  hudElement('vitals', { x: 11, y: 90.5, scale: 0.75, rotate: -6 }),
  hudElement('weapon', { x: 92.6, y: 92, scale: 0.75, rotate: 6 }),
  hudElement('timer', { x: 50, y: 4.5, scale: 0.75 }),
  hudElement('course', { x: 50, y: 12, scale: 0.75 }),
  hudElement('level', { x: 94, y: 42, scale: 0.75 }),
  hudElement('hints', { x: 50, y: 97, scale: 0.75, textColor: '#ffffff', opacity: 0.55, fontSize: 14 }),
];

const withTimer = (items: HudElement[]) => [
  ...items,
  hudElement('timer', { x: 50, y: 4.5, scale: 0.75 }),
  hudElement('level', { x: 94, y: 42, scale: 0.75 }),
];

export const HUD_PRESETS: { id: string; label: string; build: () => HudElement[] }[] = [
  { id: 'classic', label: 'Classic (the live game look)', build: classicLook },
  {
    id: 'clean',
    label: 'Clean bars',
    build: () =>
      withTimer([
        hudElement('health', { x: 13, y: 88 }),
        hudElement('energy', { x: 13, y: 93, height: 14 }),
        hudElement('weapon', { x: 90, y: 86 }),
      ]),
  },
  {
    id: 'rings',
    label: 'Neon rings',
    build: () =>
      withTimer([
        hudElement('health', { x: 7, y: 86, width: 120, height: 120, style: 'ring', anim: 'glow', color: '#34d399', color2: '#a7f3d0' }),
        hudElement('energy', { x: 16, y: 89, width: 84, height: 84, style: 'ring', anim: 'glow' }),
        hudElement('weapon', { x: 90, y: 86 }),
      ]),
  },
  {
    id: 'orbs',
    label: 'Liquid orbs',
    build: () =>
      withTimer([
        hudElement('health', { x: 7, y: 85, width: 130, height: 130, style: 'orb', anim: 'wave' }),
        hudElement('energy', { x: 93, y: 85, width: 130, height: 130, style: 'orb', anim: 'wave' }),
        hudElement('weapon', { x: 79, y: 87 }),
      ]),
  },
  {
    id: 'tactical',
    label: 'Tactical',
    build: () =>
      withTimer([
        hudElement('health', { x: 14, y: 92, style: 'segments', color: '#e2e8f0', color2: '#e2e8f0', icon: 'shield' }),
        hudElement('energy', { x: 38, y: 92, style: 'segments', color: '#fbbf24', color2: '#fbbf24', icon: 'bolt' }),
        hudElement('weapon', { x: 90, y: 86, font: 'mono' }),
      ]),
  },
  {
    id: 'arcade',
    label: 'Arcade',
    build: () =>
      withTimer([
        hudElement('health', { x: 15, y: 8, style: 'slant', anim: 'shimmer', width: 340, height: 28, icon: 'heart' }),
        hudElement('energy', { x: 15, y: 13, style: 'slant', anim: 'shimmer', width: 280, height: 16, icon: 'bolt' }),
        hudElement('weapon', { x: 90, y: 86 }),
      ]),
  },
  {
    id: 'minimal',
    label: 'Minimal numbers',
    build: () => [
      hudElement('health', { x: 10, y: 92, style: 'number', width: 200, height: 44, showValue: true }),
      hudElement('energy', { x: 24, y: 92, style: 'number', width: 200, height: 44, color: '#22d3ee' }),
      hudElement('weapon', { x: 90, y: 90, showIcon: false }),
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

const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T =>
  list.includes(v as T) ? (v as T) : fallback;

/** Maps are shared files, so everything read back is checked. */
export function sanitizeHudSettings(raw: unknown): HudSettings {
  const input = (raw ?? {}) as { enabled?: unknown; elements?: unknown };
  const list = Array.isArray(input.elements) ? input.elements.slice(0, 60) : [];
  const elements = list.flatMap((item): HudElement[] => {
    const e = (item ?? {}) as Partial<HudElement>;
    if (!HUD_KINDS.some((k) => k.id === e.kind)) return [];
    const base = hudElement(e.kind!);
    const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
    return [
      {
        ...base,
        id: typeof e.id === 'string' && e.id ? e.id.slice(0, 60) : base.id,
        x: clamp(e.x, 0, 100, base.x),
        y: clamp(e.y, 0, 100, base.y),
        width: clamp(e.width, 8, 1920, base.width),
        height: clamp(e.height, 4, 1080, base.height),
        scale: clamp(e.scale, 0.2, 4, 1),
        rotate: clamp(e.rotate, -180, 180, 0),
        opacity: clamp(e.opacity, 0.05, 1, 1),
        hidden: bool(e.hidden, false),
        style: oneOf(e.style, HUD_STYLES.map((s) => s.id), base.style),
        color: colour(e.color, base.color),
        color2: colour(e.color2, base.color2),
        textColor: colour(e.textColor, base.textColor),
        anim: oneOf(e.anim, HUD_ANIMS.map((a) => a.id), 'none'),
        showValue: bool(e.showValue, base.showValue),
        lowAt: clamp(e.lowAt, 0, 100, base.lowAt),
        text: typeof e.text === 'string' ? e.text.slice(0, 80) : base.text,
        image: safeHudImage(e.image),
        fillImage: safeHudImage(e.fillImage),
        icon: oneOf(e.icon, HUD_ICONS, 'none'),
        font: oneOf(e.font, HUD_FONTS.map((f) => f.id), 'display'),
        fontSize: clamp(e.fontSize, 0, 200, 0),
        align: oneOf(e.align, ['left', 'center', 'right'] as const, base.align),
        bg: e.bg === '' ? '' : colour(e.bg, ''),
        bgOpacity: clamp(e.bgOpacity, 0, 1, 0.5),
        border: clamp(e.border, 0, 12, 0),
        borderColor: colour(e.borderColor, '#ffffff'),
        glow: clamp(e.glow, 0, 40, 0),
        showIcon: bool(e.showIcon, true),
        showName: bool(e.showName, true),
        showAmmo: bool(e.showAmmo, true),
      },
    ];
  });
  return { enabled: input.enabled === true, elements };
}

/** What a design shows; the live game and Play Test fill these in. */
export interface CustomHudData {
  hp: number;
  energy: number;
  weapon: { name: string; modelUrl: string; textureUrl?: string; ammo: string; reloadKey?: string };
  level?: number;
  /** Percent of the way to the next level. */
  levelPercent?: number;
  avatarUrl?: string;
  username?: string;
  roleLabel?: string;
  timeLabel?: string;
  aliveLabel?: string;
  credits?: number;
  hints?: string;
  /** Percent of the course covered. */
  course?: number;
}
