import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import './cel-shading';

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

  it('leaves shaders without the shared header alone, such as the one that unrolls a sky picture', () => {
    const begin = (THREE.ShaderChunk as unknown as Record<string, string>).begin_vertex!;
    expect(begin.indexOf('! defined( CEL_POS )')).toBeLessThan(begin.indexOf('vCelPos ='));
  });
});
