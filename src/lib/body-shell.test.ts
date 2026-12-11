import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { attachBodyShell, boneInPart, boneSide } from '@/components/game/editor/body-shell';
import { sanitizeShell, shellAttachment } from '@/lib/player-skins';

/** A two-bone arm: the lower half of a box follows the forearm, the upper the hand. */
function arm() {
  const root = new THREE.Group();
  const forearm = new THREE.Bone();
  forearm.name = 'DEF-forearmL';
  const hand = new THREE.Bone();
  hand.name = 'DEF-handL';
  hand.position.set(0, 1, 0);
  forearm.add(hand);
  root.add(forearm);
  const geo = new THREE.BoxGeometry(0.2, 2, 0.2, 1, 4, 1);
  const pos = geo.getAttribute('position');
  const idx: number[] = [];
  const w: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const inHand = pos.getY(i) > 0.4;
    idx.push(inHand ? 1 : 0, 0, 0, 0);
    w.push(1, 0, 0, 0);
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4));
  const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshBasicMaterial());
  mesh.add(forearm);
  const skeleton = new THREE.Skeleton([forearm, hand]);
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(skeleton, mesh.matrixWorld);
  return { root, mesh };
}

describe('body shell parts', () => {
  it('recognise Rigify and Mixamo bones and their side', () => {
    expect(boneInPart('DEF-handL', 'hand')).toBe(true);
    expect(boneInPart('DEF-f_index01R', 'hand')).toBe(true);
    expect(boneInPart('DEF-forearmL', 'hand')).toBe(false);
    expect(boneInPart('mixamorig:LeftHandIndex1', 'hand')).toBe(true);
    expect(boneInPart('DEF-handL', 'hand', 'right')).toBe(false);
    expect(boneInPart('DEF-handR', 'hand', 'right')).toBe(true);
    expect(boneInPart('DEF-spine006', 'head')).toBe(true);
    expect(boneInPart('DEF-shinR', 'shin', 'left')).toBe(false);
    expect(boneSide('DEF-thighL')).toBe('left');
  });

  it('keep a stored shell inside safe limits', () => {
    const shell = sanitizeShell({
      part: 'hand',
      side: 'left',
      thickness: 9,
      spikes: { count: 9999, length: 50, width: -1, style: 'nonsense' },
    })!;
    expect(shell.thickness).toBeLessThanOrEqual(0.14);
    expect(shell.spikes!.count).toBeLessThanOrEqual(160);
    expect(shell.spikes!.length).toBeLessThanOrEqual(0.4);
    expect(shell.spikes!.style).toBe('cone');
    expect(sanitizeShell({ part: 'wing' })).toBeNull();
  });
});

describe('body shell', () => {
  it('grows over only the chosen part, standing off by the thickness', () => {
    const { root, mesh } = arm();
    const made = attachBodyShell(root, 's1', { part: 'hand', side: 'both', thickness: 0.05 }, new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial());
    expect(made).toBe(1);
    const shell = root.getObjectByName('skin_shell_s1_0') as THREE.SkinnedMesh;
    expect(shell.isSkinnedMesh).toBe(true);
    expect(shell.skeleton).toBe(mesh.skeleton);
    const box = new THREE.Box3().setFromBufferAttribute(shell.geometry.getAttribute('position') as THREE.BufferAttribute);
    // The hand half plus the seam row, not the whole arm; pushed out about 5 cm.
    expect(box.min.y).toBeGreaterThan(-0.1);
    expect(box.max.x).toBeCloseTo(0.1 + 0.05, 1);
  });

  it('makes nothing for a part the rig does not have', () => {
    const { root } = arm();
    expect(attachBodyShell(root, 's2', { part: 'foot', side: 'both', thickness: 0.05 }, new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial())).toBe(0);
  });

  it('puts spikes on the bones, the same ones every time', () => {
    const run = () => {
      const { root } = arm();
      attachBodyShell(
        root,
        's3',
        { part: 'hand', side: 'both', thickness: 0.03, spikes: { count: 12, length: 0.1, width: 0.04, style: 'cone', seed: 3 } },
        new THREE.MeshBasicMaterial(),
        new THREE.MeshBasicMaterial()
      );
      const spikes: THREE.InstancedMesh[] = [];
      root.traverse((o) => {
        if ((o as THREE.InstancedMesh).isInstancedMesh) spikes.push(o as THREE.InstancedMesh);
      });
      return spikes;
    };
    const first = run();
    expect(first.length).toBeGreaterThan(0);
    expect(first.reduce((n, s) => n + s.count, 0)).toBe(12);
    expect(first[0]!.parent!.name).toBe('DEF-handL');
    const again = run();
    expect(Array.from(again[0]!.instanceMatrix.array)).toEqual(Array.from(first[0]!.instanceMatrix.array));
  });

  it('starts as a plain silver shell over the chosen part', () => {
    const att = shellAttachment('hand', 'left');
    expect(att.shell).toMatchObject({ part: 'hand', side: 'left' });
    expect(att.slot).toBe('addon');
    expect(att.primitive).toBeUndefined();
  });
});
