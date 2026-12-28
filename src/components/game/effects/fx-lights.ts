/**
 * Lights for short effects. Adding a light to a running scene makes three.js rebuild
 * every material (a visible hitch), so a few wait in the scene, switched off, and are
 * lent out. When all are busy the oldest one moves on.
 */
import * as THREE from 'three';

const LENT = 2;

export class FxLights {
  private readonly lights: { light: THREE.PointLight; owner: symbol | null; since: number }[] = [];
  private clock = 0;

  constructor(private readonly scene: THREE.Object3D) {
    for (let i = 0; i < LENT; i += 1) {
      const light = new THREE.PointLight(0xffffff, 0, 6, 1.8);
      light.name = 'fx_light';
      scene.add(light);
      this.lights.push({ light, owner: null, since: 0 });
    }
  }

  /** A light at `at`, until `off()`. Setting it after somebody else took it over does nothing. */
  lend(at: THREE.Vector3, color: number, intensity: number, range: number, decay = 1.8) {
    const slot = this.lights.find((l) => !l.owner) ?? this.lights.reduce((a, b) => (a.since < b.since ? a : b));
    const owner = Symbol('fx');
    slot.owner = owner;
    slot.since = this.clock += 1;
    slot.light.color.setHex(color);
    slot.light.intensity = intensity;
    slot.light.distance = range;
    slot.light.decay = decay;
    slot.light.position.copy(at);
    const mine = () => slot.owner === owner;
    return {
      set intensity(v: number) {
        if (mine()) slot.light.intensity = Math.max(0, v);
      },
      move(x: number, y: number, z: number) {
        if (mine()) slot.light.position.set(x, y, z);
      },
      off() {
        if (!mine()) return;
        slot.owner = null;
        slot.light.intensity = 0;
      },
    };
  }

  dispose() {
    for (const l of this.lights) {
      this.scene.remove(l.light);
      l.light.dispose();
    }
    this.lights.length = 0;
  }
}

export type LentLight = ReturnType<FxLights['lend']>;
