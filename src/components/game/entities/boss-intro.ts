/**
 * The camera for a boss's introduction. It eases out of the player's view, watches the
 * boss crash down, freezes it in front of its poster beside its name, then hands the
 * view back before the fight resumes. Nothing the player presses shortens it.
 */
import * as THREE from 'three';
import { parseBossLook } from '@shared/horde-config';
import type { NetObstacleState } from '../net/types';
import { BossPoster } from './boss-poster';

export interface BossIntroInfo {
  name: string;
  title: string;
  story: string;
  color: number;
  seconds: number;
}

const DEFAULT_HEIGHT = 3.2;
const DEFAULT_SECONDS = 6.5;
/** Seconds: easing to the boss, when it steps forward, and easing back. */
const ENTER = 0.8;
export const BARS_AT = 0.7;
export const SLIDE_AT = 1.2;
const LEAVE = 0.7;
/** When the boss, dropping from above, hits the ground. */
export const LAND_AT = 0.8;

const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** How far above the ground the boss still is, as a share of its height. */
export const dropAt = (age: number) => 3 * Math.max(0, 1 - (age / LAND_AT) ** 2);

/** Camera shake after a hit at `at`: strong, then gone in under half a second. */
const jolt = (age: number, at: number) => (age < at ? 0 : Math.exp(-(age - at) * 9) * Math.sin((age - at) * 70));

const aimAt = new THREE.Vector3();
const eye = new THREE.Vector3();
const shot = new THREE.PerspectiveCamera();

export class BossIntroDirector {
  private id = '';
  /** Wall clock, like the title animations: a slow machine must not fall behind them. */
  private startedAt = 0;
  private side = 1;
  private seconds = DEFAULT_SECONDS;
  /** Fills the boss's face so dark ones still read. Always in the scene (no shader rebuild), lit only for the shot. */
  private readonly key = new THREE.PointLight(0xfff1de, 0, 0, 0);

  private readonly poster = new BossPoster();
  /** Glass, glows and floor marks are drawn last and would show through the poster. */
  private hidden: THREE.Object3D[] | null = null;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly onChange: (info: BossIntroInfo | null) => void
  ) {
    scene.add(this.key, this.poster.mesh);
  }

  private clearStage(on: boolean) {
    if (on === !!this.hidden) return;
    if (!on) {
      this.hidden!.forEach((o) => (o.visible = true));
      this.hidden = null;
      return;
    }
    const hidden: THREE.Object3D[] = [];
    const walk = (o: THREE.Object3D) => {
      if (o.name === 'horde-monsters' || !o.visible) return;
      const material = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (o.userData.bloom || (material && [material].flat().some((m) => m.transparent))) hidden.push(o);
      else o.children.forEach(walk);
    };
    walk(this.scene);
    hidden.forEach((o) => (o.visible = false));
    this.hidden = hidden;
  }

  dispose() {
    this.clearStage(false);
    this.scene.remove(this.key);
    this.key.dispose();
    this.poster.dispose();
  }

  /** Takes over the camera while the server holds a boss in its introduction. */
  update(obstacles: Iterable<NetObstacleState>, camera: THREE.PerspectiveCamera, now = performance.now()): boolean {
    let boss: NetObstacleState | null = null;
    for (const o of obstacles) if (o.monsterKind === 'boss' && o.power === 'intro') boss = o;
    if (!boss) {
      if (this.id) {
        this.id = '';
        this.key.intensity = 0;
        this.poster.mesh.visible = false;
        this.clearStage(false);
        this.onChange(null);
      }
      return false;
    }
    if (boss.id !== this.id) {
      this.id = boss.id;
      this.startedAt = now;
      const look = parseBossLook(boss.bossLook);
      this.side = (look?.pose ?? 0) % 2 ? -1 : 1;
      this.seconds = Math.max(3.5, look?.seconds ?? DEFAULT_SECONDS);
      this.onChange({
        name: boss.displayName || 'Boss',
        title: look?.title ?? '',
        story: look?.story ?? '',
        color: look?.color ?? 0x7e22ce,
        seconds: this.seconds,
      });
    }
    const age = (now - this.startedAt) / 1000;
    const height = boss.height || DEFAULT_HEIGHT;
    const swoop = smooth(age / 1.1);
    // The boss steps to the front, off to the right of its name.
    const slide = smooth((age - SLIDE_AT) / 0.45);
    const distance = height * (2.7 - 0.8 * swoop - 0.55 * slide - 0.02 * age);
    const heading = (boss.facing ?? 0) + this.side * (0.7 - 0.5 * swoop);
    // Same swizzle as toThree(): sim (x, y, z) -> three (y, z, x).
    const x = boss.y;
    const y = boss.z ?? 0;
    const z = boss.x;
    eye.set(x + Math.sin(heading) * distance, y + height * (0.45 - 0.1 * slide), z + Math.cos(heading) * distance);
    // Aim to the boss's side so it sits right of centre.
    const shift = distance * 0.2 * slide;
    aimAt.set(x - Math.cos(heading) * shift, y + height * 0.56, z + Math.sin(heading) * shift);
    eye.y += height * (0.07 * jolt(age, LAND_AT) + 0.03 * jolt(age, SLIDE_AT));
    shot.position.copy(eye);
    shot.lookAt(aimAt);

    // 0 = the player's own view, 1 = the shot; eases in, and back out at the end.
    const weight = Math.min(smooth(age / ENTER), smooth((this.seconds - age) / LEAVE));
    camera.position.lerp(shot.position, weight);
    camera.quaternion.slerp(shot.quaternion, weight);
    this.key.intensity = 4 * weight;
    this.key.position.set(eye.x, eye.y + height * 0.5, eye.z);
    const show = Math.min(smooth((age - SLIDE_AT + 0.12) / 0.18), smooth((this.seconds - LEAVE - 0.15 - age) / 0.2));
    this.clearStage(show > 0.5);
    this.poster.place(camera, camera.position.distanceTo(aimAt) + height * 0.7, parseBossLook(boss.bossLook)?.color ?? 0x7e22ce, show);
    return true;
  }
}
