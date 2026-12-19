/**
 * Weapon-inspect camera: eases in close beside the weapon hand, drifts around
 * the character while the take plays so the gun is seen from both sides, then
 * eases back to the normal follow camera.
 */
import * as THREE from 'three';

/** How slowly the inspect take plays (< 1 = longer, so every beat is readable). */
export const INSPECT_RATE = 0.7;

/** Camera angle (rad) beside the weapon hand and on the other side. */
const SIDE_YAW = 0.95;
const OTHER_YAW = 0.7;
const EASE_IN = 5.5;
const EASE_OUT = 4;

export interface InspectCamState {
  /** 0 = normal camera, 1 = fully close on the weapon. */
  blend: number;
  /** Radians to add to the camera yaw. */
  yawOffset: number;
  /** Radians to add to the camera pitch. */
  pitchOffset: number;
}

export class InspectCamera {
  private startedAt = 0;
  private durationMs = 0;
  private active = false;
  private blend = 0;
  private readonly out: InspectCamState = { blend: 0, yawOffset: 0, pitchOffset: 0 };

  start(durationMs: number, now = performance.now()) {
    if (durationMs <= 0) return;
    this.startedAt = now;
    this.durationMs = durationMs;
    this.active = true;
  }

  cancel() {
    this.active = false;
  }

  isActive(now = performance.now()): boolean {
    return this.active && now - this.startedAt < this.durationMs;
  }

  /** Call every frame. */
  update(dt: number, now = performance.now()): InspectCamState {
    if (this.active && now - this.startedAt >= this.durationMs) this.active = false;
    const target = this.active ? 1 : 0;
    const k = 1 - Math.exp(-(target > this.blend ? EASE_IN : EASE_OUT) * dt);
    this.blend += (target - this.blend) * k;
    if (Math.abs(this.blend - target) < 0.002) this.blend = target;
    const eased = this.blend * this.blend * (3 - 2 * this.blend);
    const p = this.active ? THREE.MathUtils.clamp((now - this.startedAt) / this.durationMs, 0, 1) : 1;
    // Starts beside the weapon hand, holds there for the first beats, then sweeps round
    // the front to the other side so the weapon is seen from both.
    const sweep = THREE.MathUtils.smoothstep(p, 0.3, 0.85);
    const yaw = this.active ? SIDE_YAW - (SIDE_YAW + OTHER_YAW) * sweep : SIDE_YAW;
    this.out.blend = eased;
    this.out.yawOffset = yaw * eased;
    this.out.pitchOffset = 0.06 * eased;
    return this.out;
  }
}

/** Follow-camera settings pulled in close for the current inspect blend. */
export function inspectCameraOpts<T extends { boomDistance: number; shoulder: number; fov: number; followSharpness: number }>(
  base: T,
  blend: number
): T {
  if (blend <= 0.001) return base;
  const side = base.shoulder < 0 ? -1 : 1;
  return {
    ...base,
    boomDistance: THREE.MathUtils.lerp(base.boomDistance, 2.3, blend),
    shoulder: THREE.MathUtils.lerp(base.shoulder, side * 0.15, blend),
    fov: THREE.MathUtils.lerp(base.fov, 40, blend),
    followSharpness: base.followSharpness + 10 * blend,
    ...({ lookHeight: THREE.MathUtils.lerp((base as { lookHeight?: number }).lookHeight ?? 1.5, 1.15, blend) } as object),
  };
}
