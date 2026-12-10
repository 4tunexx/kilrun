/**
 * How fast movement and hard landings feel: how much to blur and widen the
 * view while sprinting or sliding, and how hard a touchdown hits.
 */

/** Degrees added to the field of view at full speed. */
export const SPEED_FOV_KICK = 9;

/** Ease the sprint / slide effect towards on or off. */
export function stepSpeedFx(current: number, active: boolean, sliding: boolean, speed: number, dt: number): number {
  const target = sliding ? 1 : active ? Math.min(1, speed / 9) : 0;
  const rate = target > current ? 7 : 3.2;
  const next = current + (target - current) * Math.min(1, dt * rate);
  return next < 0.001 ? 0 : next;
}

/**
 * 0 for a step down, 1 for an ordinary jump, up to 3 for a long fall.
 * `fallSpeed` is how fast the body was coming down (positive, m/s).
 */
export function landingImpact(fallSpeed: number): number {
  if (!(fallSpeed > 4)) return 0;
  return Math.min(3, 0.6 + (fallSpeed - 4) / 8);
}

export interface CameraLean {
  /** Tilt around the view axis, radians. */
  roll: number;
  /** Height change, metres. */
  bob: number;
}

export interface CameraLeanInput {
  dt: number;
  /** -1 left … +1 right. */
  strafe: number;
  sliding: boolean;
  grounded: boolean;
  /** Ground speed, m/s. */
  speed: number;
  /** Camera yaw this frame, radians. */
  yaw: number;
  aiming: boolean;
  /** Map setting; 0 turns all of it off. */
  amount: number;
}

/** Leans into strafes, turns and slides, and bobs with the stride. */
export function createCameraLean() {
  let roll = 0;
  let stride = 0;
  let bobbing = 0;
  let lastYaw: number | null = null;
  const out: CameraLean = { roll: 0, bob: 0 };
  return (input: CameraLeanInput): CameraLean => {
    const dt = Math.max(1e-4, input.dt);
    let turn = lastYaw === null ? 0 : input.yaw - lastYaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn)) / dt;
    lastYaw = input.yaw;
    const calm = input.aiming ? 0.4 : 1;
    const target =
      (input.strafe * 0.022 + Math.max(-0.03, Math.min(0.03, -turn * 0.006)) + (input.sliding ? 0.05 : 0)) * calm;
    roll += (target - roll) * Math.min(1, dt * 7);
    const running = input.grounded && !input.sliding && input.speed > 1;
    bobbing += ((running ? 1 : 0) - bobbing) * Math.min(1, dt * 6);
    stride += dt * (4 + input.speed);
    out.roll = roll * input.amount;
    // A slide sits the camera lower.
    out.bob = (Math.sin(stride * 1.6) * 0.035 * bobbing * calm - (input.sliding ? 0.25 : 0)) * input.amount;
    return out;
  };
}

/** Edge blur and shading laid over the game; its opacity is the effect strength. */
export const SPEED_OVERLAY_STYLE: Record<string, string> = {
  position: 'absolute',
  inset: '0',
  pointerEvents: 'none',
  zIndex: '119',
  opacity: '0',
  backdropFilter: 'blur(7px)',
  WebkitBackdropFilter: 'blur(7px)',
  maskImage: 'radial-gradient(ellipse at center, transparent 48%, black 92%)',
  WebkitMaskImage: 'radial-gradient(ellipse at center, transparent 48%, black 92%)',
  background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 52%, rgba(4,8,16,0.4) 100%)',
};
