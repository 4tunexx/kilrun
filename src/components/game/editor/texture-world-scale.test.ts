import { describe, expect, it } from 'vitest';
import { resolveEntityTextureRepeat, worldScaleToUvRepeat } from './editor-mesh';

describe('worldScaleToUvRepeat', () => {
  it('keeps the same density across different object sizes', () => {
    const scale = 1; // 1 world unit per tile
    const small = worldScaleToUvRepeat([2, 1, 2], scale);
    const large = worldScaleToUvRepeat([8, 1, 8], scale);
    expect(small).toEqual([2, 2]);
    expect(large).toEqual([8, 8]);
    // Tile density (repeat / size) matches
    expect(small[0] / 2).toBeCloseTo(large[0] / 8);
    expect(small[1] / 2).toBeCloseTo(large[1] / 8);
  });
});

describe('resolveEntityTextureRepeat', () => {
  it('derives UV from textureWorldScale and entity size', () => {
    const repeat = resolveEntityTextureRepeat({
      scale: [1, 1, 1],
      collisionSize: [4, 0.5, 2],
      textureWorldScale: 1,
      textureRepeat: [99, 99],
    });
    expect(repeat).toEqual([4, 2]);
  });

  it('falls back to stored UV when world scale is absent', () => {
    const repeat = resolveEntityTextureRepeat({
      scale: [1, 1, 1],
      textureRepeat: [3, 1.5],
    });
    expect(repeat).toEqual([3, 1.5]);
  });
});

import * as THREE from 'three';
import { retileEntityTexture } from './editor-mesh';

describe('retileEntityTexture', () => {
  it('keeps pattern density when the object is scaled', () => {
    const tex = new THREE.Texture();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ map: tex }));
    const ent = { scale: [4, 1, 2] as [number, number, number], collisionSize: [1, 1, 1] as [number, number, number], textureWorldScale: 1 };
    retileEntityTexture(mesh, ent);
    const uv = mesh.geometry.getAttribute('uv');
    // +Y (top) face: spans X × Z world units → 4 × 2 tiles; +Z face: X × Y → 4 × 1.
    expect(Math.max(...Array.from({ length: 4 }, (_, i) => uv.getX(8 + i)))).toBeCloseTo(4);
    expect(Math.max(...Array.from({ length: 4 }, (_, i) => uv.getY(8 + i)))).toBeCloseTo(2);
    expect(Math.max(...Array.from({ length: 4 }, (_, i) => uv.getY(16 + i)))).toBeCloseTo(1);
    retileEntityTexture(mesh, { ...ent, scale: [8, 1, 2] });
    expect(Math.max(...Array.from({ length: 4 }, (_, i) => uv.getX(8 + i)))).toBeCloseTo(8);
    expect([tex.repeat.x, tex.repeat.y]).toEqual([1, 1]);
  });
  it('leaves atlas textures (no world scale) alone', () => {
    const tex = new THREE.Texture();
    tex.repeat.set(0.25, 0.25);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ map: tex }));
    retileEntityTexture(mesh, { scale: [4, 1, 4], textureRepeat: [0.25, 0.25] });
    expect(tex.repeat.x).toBe(0.25);
  });
});
