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
      // Carried, it stands up from the carrier's back; its base stays at home.
      const carried = f.status === 'carried';
      m.scale.setScalar(carried ? 0.85 : 1);
      if (carried) m.position.y += 0.75;
      for (const part of m.children) if (part.name === 'flag-base') part.visible = !carried;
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
