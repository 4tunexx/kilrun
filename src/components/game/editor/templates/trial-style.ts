/**
 * The look of the Kilrun Programme: dark chipped stone hanging in a black facility,
 * with thin lines of light to follow. Every ready-made map goes through here, so the
 * whole game is one place.
 */
import type { EditorEntity } from '../map-document';

/** From the lightest worn walkway to the deepest shadow. */
export const STONE = { path: '#7c8ba3', block: '#5c6a82', wall: '#4a566c', deep: '#36404f', iron: '#2b323d' } as const;

/** The line runners follow. */
export const LINE = '#ffd257';
export const ENERGY = '#39e58c';
export const SAW = '#6fd8ff';
export const VIOLET_LIGHT = '#c46bff';

const SLATE = '/game/textures/material/slate.webp';
/** Below this a block is a bar or a sheet: chipping it would eat it away. */
const THINNEST = 0.3;

function brightness(hex: string): number {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  return (((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255;
}

/** How light a block was meant to be: its paint, or the panel it wore. */
function toneOf(e: EditorEntity): number {
  const panel = /\/grid\/(\w+)\.png$/.exec(e.textureUrl ?? '')?.[1];
  if (panel) return { white: 0.8, grey: 0.55, brick: 0.42, dark: 0.22 }[panel] ?? 0.5;
  return e.color ? brightness(e.color) : 0.5;
}

const stoneFor = (tone: number, underfoot: boolean) =>
  underfoot
    ? tone > 0.7 ? STONE.path : tone > 0.35 ? '#6b7990' : STONE.block
    : tone > 0.7 ? '#66748c' : tone > 0.45 ? STONE.block : tone > 0.28 ? STONE.wall : STONE.deep;

/** Pieces whose own look says what they do keep it: lights, glass, ice, water, warnings. */
function speaksForItself(e: EditorEntity): boolean {
  return Boolean(
    e.glow?.enabled || (e.opacity ?? 1) < 1 || e.reactive?.enabled || e.spinHazard?.enabled || e.hazard?.enabled ||
    e.collideMaterial === 'water' || e.collideMaterial === 'ice' || e.collideMaterial === 'sand' ||
    /\/grid\/hazard\.png$/.test(e.textureUrl ?? '') || e.surface?.conveyor
  );
}

export function trialStyle(entities: EditorEntity[]): void {
  for (const e of entities) {
    if (e.model !== 'hammer-solid' || !(e.primitive === 'box' || e.primitive === 'slab' || e.primitive === 'hex' || e.primitive === 'ramp')) continue;
    if (speaksForItself(e)) continue;
    const size = [0, 1, 2].map((i) => (e.collisionSize?.[i] ?? 1) * e.scale[i]!) as [number, number, number];
    // The size moves from the scale into the block itself, so its chips are cut in metres.
    e.collisionSize = size;
    e.scale = [1, 1, 1];
    const thinnest = Math.min(...size);
    if (e.primitive === 'box' && thinnest >= THINNEST) e.primitive = 'slab';
    if (!Object.values(STONE).includes(e.color as never)) {
      const underfoot = size[1] <= 0.6 && Math.min(size[0], size[2]) > 1;
      e.color = stoneFor(toneOf(e), underfoot);
    }
    const plain = thinnest < 0.12;
    e.textureUrl = plain ? undefined : SLATE;
    e.textureWorldScale = plain ? undefined : 5;
  }
}
