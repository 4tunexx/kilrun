import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { ShaderGate, withoutObjects } from './shader-gate';

function setup() {
  const programs: { ready: boolean; isReady: () => boolean }[] = [];
  const compile = vi.fn((list: THREE.Object3D) => {
    for (const o of list.children) {
      const m = (o as THREE.Mesh).material as THREE.Material;
      const program = { ready: false, isReady: () => program.ready };
      programs.push(program);
      // What three does to see-through two-sided materials.
      if (m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass) m.needsUpdate = true;
    }
  });
  const renderer = {
    info: { programs },
    shadowMap: { type: 1 },
    debug: {},
    getRenderTarget: () => null,
    setRenderTarget: () => {},
    compile,
  } as unknown as THREE.WebGLRenderer;
  const gate = new ShaderGate(renderer, {} as THREE.WebGLRenderTarget);
  const scene = new THREE.Scene();
  const camera = new THREE.Camera();
  const look = (drawn: THREE.Object3D[], now = 0) => gate.check(scene, camera, drawn, 'day', now);
  return { compile, programs, look, finish: () => programs.forEach((p) => (p.ready = true)) };
}
const mesh = (m: THREE.Material = new THREE.MeshStandardMaterial()) => new THREE.Mesh(new THREE.BoxGeometry(), m);

describe('shader gate', () => {
  it('keeps the last picture while a whole map is new, then shows everything', () => {
    const { look, finish, compile } = setup();
    const all = [mesh(), mesh()];
    expect(look(all)).toBeNull();
    expect(look(all)).toBeNull();
    expect(compile).toHaveBeenCalledTimes(1);
    finish();
    expect(look(all)).toEqual([]);
  });

  it('leaves out only a newcomer', () => {
    const { look, finish } = setup();
    const all = [mesh(), mesh(), mesh(), mesh()];
    look(all);
    finish();
    const late = mesh();
    expect(look([...all, late])).toEqual([late]);
  });

  it('waits for every shader of a material, not just the last', () => {
    const { look, finish, programs } = setup();
    const skin = new THREE.MeshPhongMaterial();
    const body = Object.assign(mesh(skin), { isSkinnedMesh: true });
    const all = [body, mesh(skin)];
    expect(look(all)).toBeNull();
    programs[1]!.ready = true;
    expect(look(all)).toBeNull();
    finish();
    expect(look(all)).toEqual([]);
  });

  it('never waits for ever', () => {
    const { look } = setup();
    const all = [mesh()];
    expect(look(all, 0)).toBeNull();
    expect(look(all, 7000)).toEqual([]);
  });

  it('prepares glass and effects once, though three marks them as changed on every use', () => {
    const { look, finish, compile } = setup();
    const glass = new THREE.MeshStandardMaterial({ transparent: true, side: THREE.DoubleSide });
    const glow = new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false });
    const all = [mesh(glass), mesh(glow)];
    look(all);
    finish();
    for (let i = 0; i < 5; i++) {
      glass.needsUpdate = true;
      expect(look(all)).toEqual([]);
    }
    expect(compile).toHaveBeenCalledTimes(1);
  });

  it('puts the layers back', () => {
    const a = mesh();
    withoutObjects([a], () => expect(a.layers.mask).toBe(0));
    expect(a.layers.mask).toBe(1);
  });
});
