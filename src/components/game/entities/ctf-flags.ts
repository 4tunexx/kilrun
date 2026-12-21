import * as THREE from 'three';
import { makeCtfFlagMesh } from '../editor/map-scene-visuals';
import type { CtfMessage } from '../ui/ctf-hud';

/**
 * Live Capture the Flag flags. The server owns where each flag is (home, in a carrier's hands
 * or dropped); this just places one flag mesh per team there. Sim axes (x, y, z-up) map to
 * three as (x = y, y = z, z = x).
 */
export class CtfFlagLayer {
  private meshes = new Map<string, THREE.Group>();
  constructor(private scene: THREE.Scene) {}

  update(msg: CtfMessage): void {
    for (const f of msg.flags) {
      let m = this.meshes.get(f.id);
      if (!m) {
        m = makeCtfFlagMesh(f.team);
        this.scene.add(m);
        this.meshes.set(f.id, m);
      }
      m.position.set(f.y, f.z, f.x);
      m.scale.setScalar(f.status === 'carried' ? 0.6 : 1);
      // A carried flag floats above the carrier's head.
      if (f.status === 'carried') m.position.y += 1.2;
    }
  }

  dispose(): void {
    for (const m of this.meshes.values()) {
      this.scene.remove(m);
      m.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose?.();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose());
      });
    }
    this.meshes.clear();
  }
}
