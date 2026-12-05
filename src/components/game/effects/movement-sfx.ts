/**
 * Your own movement sounds. The match, Play Test, Model Studio and the Sound
 * Studio's test play all feed this, so a clip sounds the same everywhere.
 */
import { playLoopedSound, playSound, stopLoopedSound } from './soundboard';
import { playFootstepSfx, playMoveSfx } from './weapon-sfx';

export const FOOTSTEP_WALK_MS = 520;
export const FOOTSTEP_RUN_MS = 380;
export const FOOTSTEP_SPRINT_MS = 280;
/** Upward speed at take-off that means a jump (walking off an edge is ~0). */
const JUMP_TAKEOFF_VZ = 0.5;

export interface MovementSoundFrame {
  moving: boolean;
  grounded: boolean;
  sprinting: boolean;
  /** Moving slower than a run. */
  walking?: boolean;
  sliding: boolean;
  flipping: boolean;
  crouching: boolean;
  /** Vertical speed, up positive. */
  vz: number;
  /** Kind of pad underfoot (water, ice, sand…). */
  surface?: string | null;
}

export class MovementSounds {
  private sprinting = false;
  private sliding = false;
  private flipping = false;
  private crouching = false;
  private grounded = true;
  private lastStepAt = -1e9;

  tick(frame: MovementSoundFrame, now = performance.now()): void {
    // The sprint loop runs exactly as long as sprinting does.
    if (frame.sprinting && !this.sprinting) {
      playSound('sprint_burst');
      playLoopedSound('sprint_start');
    } else if (!frame.sprinting && this.sprinting) {
      stopLoopedSound('sprint_start');
    }
    if (frame.sliding && !this.sliding) playMoveSfx('slide');
    if (frame.flipping && !this.flipping) playSound('flip');
    if (frame.crouching && !this.crouching) playMoveSfx('crouch');
    if (!frame.grounded && this.grounded && frame.vz > JUMP_TAKEOFF_VZ) playMoveSfx('jump');
    if (frame.grounded && !this.grounded) playSound('land');
    const gap = frame.sprinting
      ? FOOTSTEP_SPRINT_MS
      : frame.walking || frame.crouching
        ? FOOTSTEP_WALK_MS
        : FOOTSTEP_RUN_MS;
    if (frame.grounded && frame.moving && !frame.sliding && now - this.lastStepAt > gap) {
      this.lastStepAt = now;
      playFootstepSfx(frame.surface);
    }
    this.sprinting = frame.sprinting;
    this.sliding = frame.sliding;
    this.flipping = frame.flipping;
    this.crouching = frame.crouching;
    this.grounded = frame.grounded;
  }

  /** Silence anything held (leaving the match or studio, pausing). */
  stop(): void {
    if (this.sprinting) stopLoopedSound('sprint_start');
    this.sprinting = false;
  }
}
