import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { cleanCelLook, encodeInk, setCelLook, setObjectInk } from './cel-shading';

/** Expands three's #include lines the way the renderer does. */
const expand = (source: string): string =>
  source.replace(/^[ \t]*#include +<([\w\d./]+)>/gm, (_, name: string) =>
    expand((THREE.ShaderChunk as unknown as Record<string, string>)[name] ?? '')
  );

describe('cel shading', () => {
  it('bands the light and inks the shade of every lit material', () => {
    for (const lib of [THREE.ShaderLib.physical, THREE.ShaderLib.phong, THREE.ShaderLib.lambert]) {
      const fragment = expand(lib.fragmentShader);
      expect(fragment).toContain('celBand( dot( geometryNormal, directLight.direction ) )');
      expect(fragment).toContain('celStrokes( celUv, celShade )');
      expect(fragment.indexOf('varying vec3 vCelPos')).toBeGreaterThan(-1);
      expect(fragment.indexOf('varying vec3 vCelPos')).toBeLessThan(fragment.indexOf('dFdx( vCelPos )'));
      expect(expand(lib.vertexShader)).toContain('#define CEL_POS');
    }
  });

  it('shares one look between all materials', () => {
    const shared = THREE.ShaderLib.physical.uniforms.celLook!.value as Float32Array;
    // What the renderer gives each material: an array must not be copied, or changes would not arrive.
    expect(THREE.UniformsUtils.clone(THREE.ShaderLib.physical.uniforms).celLook!.value).toBe(shared);
    setCelLook({ shine: 2 });
    expect(shared[0]).toBe(2);
    setCelLook();
    expect(shared[0]).toBe(1);
    expect(cleanCelLook({ outline: NaN, shine: 99 })).toMatchObject({ outline: 1, shine: 3 });
  });

  it('gives one object its own outline without touching plain ones', () => {
    const box = () => new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    const plain = box();
    setObjectInk(plain, undefined);
    expect(plain.material.onBeforeCompile).toBe(THREE.Material.prototype.onBeforeCompile);
    const own = box();
    setObjectInk(own, { outline: 2, outlineOpacity: 0.5 });
    expect(own.material.defines).toHaveProperty('CEL_OBJECT');
    const seen = new Set<number>();
    for (let t = 0; t <= 3; t += 0.25) for (const o of [0, 0.5, 1]) seen.add(encodeInk(t, o));
    expect(seen.size).toBe(39);
    expect(Math.min(...seen)).toBeGreaterThan(1.9);
  });

  it('leaves shaders without the shared header alone, such as the one that unrolls a sky picture', () => {
    const begin = (THREE.ShaderChunk as unknown as Record<string, string>).begin_vertex!;
    expect(begin.indexOf('! defined( CEL_POS )')).toBeLessThan(begin.indexOf('vCelPos ='));
  });
});
