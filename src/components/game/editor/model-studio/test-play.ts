/**
 * Test Play inside Model Studio: a small movement sandbox that produces the same
 * animation frame the match feeds the controller. Not the game's physics.
 */
import type { PlayerAnimFrame } from '../../entities/player-anim-controller';

export const SPEED = { walk: 3, run: 5, sprint: 6.8, crouch: 1.8, slide: 7.5 };
export const JUMP_VELOCITY = 4.6;
export const GRAVITY = 13;
export const SLIDE_SEC = 0.75;
export const FLIP_SEC = 0.8;
export const ARENA = 12;

export interface TestPlayState {
  x: number;
  y: number;
  z: number;
  vy: number;
  slideLeft: number;
  flipLeft: number;
  dead: boolean;
}

export interface TestPlayInput {
  /** W/S: +1 / -1 */
  fwd: number;
  /** D/A: +1 / -1 */
  right: number;
  /** Run key held; without it the body walks. */
  run: boolean;
  sprint: boolean;
  crouch: boolean;
  aim: boolean;
  /** Edge-triggered this step. */
  jump: boolean;
  slide: boolean;
  flip: boolean;
}

export const initialTestPlay = (): TestPlayState => ({
  x: 0,
  y: 0,
  z: 0,
  vy: 0,
  slideLeft: 0,
  flipLeft: 0,
  dead: false,
});

export const NO_INPUT: TestPlayInput = {
  fwd: 0,
  right: 0,
  run: false,
  sprint: false,
  crouch: false,
  aim: false,
  jump: false,
  slide: false,
  flip: false,
};

const clamp = (v: number) => Math.max(-ARENA, Math.min(ARENA, v));

/** `yaw` is the heading the body faces (0 = +Z). */
export function stepTestPlay(
  state: TestPlayState,
  input: TestPlayInput,
  yaw: number,
  dt: number
): { state: TestPlayState; frame: PlayerAnimFrame } {
  const s = { ...state };
  const alive = !s.dead;
  let grounded = s.y <= 0 && s.vy <= 0;
  const length = Math.hypot(input.fwd, input.right);
  const moving = alive && length > 0;
  const fwd = length ? input.fwd / length : 1;
  const right = length ? input.right / length : 0;

  if (alive && grounded && input.jump) {
    s.vy = JUMP_VELOCITY;
    grounded = false;
  }
  if (alive && grounded && input.flip && s.flipLeft <= 0) {
    s.flipLeft = FLIP_SEC;
    s.vy = JUMP_VELOCITY * 0.9;
    grounded = false;
  }
  if (alive && grounded && input.slide && moving && s.slideLeft <= 0) s.slideLeft = SLIDE_SEC;
  s.slideLeft = Math.max(0, s.slideLeft - dt);
  s.flipLeft = Math.max(0, s.flipLeft - dt);
  const sliding = alive && grounded && s.slideLeft > 0;

  const sprint = input.sprint && !input.crouch && fwd > 0;
  const speed = !moving
    ? 0
    : sliding
      ? SPEED.slide
      : input.crouch
        ? SPEED.crouch
        : sprint
          ? SPEED.sprint
          : input.run
            ? SPEED.run
            : SPEED.walk;
  // Facing +Z, the body's right hand points to -X.
  const dx = Math.sin(yaw) * fwd - Math.cos(yaw) * right;
  const dz = Math.cos(yaw) * fwd + Math.sin(yaw) * right;
  s.x = clamp(s.x + dx * speed * dt);
  s.z = clamp(s.z + dz * speed * dt);

  if (!grounded) {
    s.vy -= GRAVITY * dt;
    s.y += s.vy * dt;
    if (s.y <= 0) {
      s.y = 0;
      s.vy = 0;
      grounded = true;
    }
  }

  return {
    state: s,
    frame: {
      alive,
      moving,
      speed,
      fwd,
      right,
      sprint: moving && sprint,
      grounded,
      crouch: alive && input.crouch,
      sliding,
      flipping: s.flipLeft > 0,
      aiming: alive && input.aim,
    },
  };
}
