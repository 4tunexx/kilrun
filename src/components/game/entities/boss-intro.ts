/** The camera for a boss's introduction: low, in front, pushing in. */
import * as THREE from 'three';
import { parseBossLook } from '@shared/horde-config';
import type { NetObstacleState } from '../net/types';

export interface BossIntroInfo {
  name: string;
  title: string;
  story: string;
  color: number;
}

const DEFAULT_HEIGHT = 3.2;
const aimAt = new THREE.Vector3();
const eye = new THREE.Vector3();

export class BossIntroDirector {
  private id = '';
  private age = 0;
  private side = 1;

  /** Fills the boss's face so dark ones still read. Always in the scene (no shader rebuild), lit only for the shot. */
  private readonly key = new THREE.PointLight(0xfff1de, 0, 0, 0);

  constructor(
    private readonly scene: THREE.Scene,
    private readonly onChange: (info: BossIntroInfo | null) => void
  ) {
    scene.add(this.key);
  }

  dispose() {
    this.scene.remove(this.key);
    this.key.dispose();
  }

  get active(): boolean {
    return this.id !== '';
  }

  /** Takes over the camera while the server holds a boss in its introduction. */
  update(obstacles: Iterable<NetObstacleState>, camera: THREE.PerspectiveCamera, dt: number): boolean {
    let boss: NetObstacleState | null = null;
    for (const o of obstacles) if (o.monsterKind === 'boss' && o.power === 'intro') boss = o;
    if (!boss) {
      if (this.id) {
        this.id = '';
        this.key.intensity = 0;
        this.onChange(null);
      }
      return false;
    }
    if (boss.id !== this.id) {
      this.id = boss.id;
      this.age = 0;
      const look = parseBossLook(boss.bossLook);
      this.side = (look?.pose ?? 0) % 2 ? -1 : 1;
      this.onChange({
        name: boss.displayName || 'Boss',
        title: look?.title ?? '',
        story: look?.story ?? '',
        color: look?.color ?? 0x7e22ce,
      });
    }
    this.age += dt;
    const height = boss.height || DEFAULT_HEIGHT;
    // Quick swoop in, then a slow creep closer.
    const swoop = 1 - (1 - Math.min(1, this.age / 0.9)) ** 3;
    const distance = height * (2.6 - 1.3 * swoop - 0.02 * this.age);
    const heading = (boss.facing ?? 0) + this.side * (0.75 - 0.5 * swoop);
    // Same swizzle as toThree(): sim (x, y, z) -> three (y, z, x).
    const x = boss.y;
    const y = boss.z ?? 0;
    const z = boss.x;
    eye.set(x + Math.sin(heading) * distance, y + height * (0.38 + 0.12 * (1 - swoop)), z + Math.cos(heading) * distance);
    this.key.intensity = 1.6 * swoop;
    this.key.position.set(eye.x, eye.y + height * 0.5, eye.z);
    camera.position.copy(eye);
    camera.lookAt(aimAt.set(x, y + height * 0.56, z));
    return true;
  }
}
