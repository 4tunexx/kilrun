/**
 * Turns the Run key into the three gaits: not held = walk, held = run,
 * tapped then held again = sprint (until released). Shared by the live match
 * and the test players so they all read the keyboard the same way.
 */
export const SPRINT_DOUBLE_TAP_MS = 300;

export class GaitKeys {
  private wasHeld = false;
  private pressedAt = -Infinity;
  private tappedAt = -Infinity;
  private sprinting = false;

  update(runHeld: boolean, now: number = performance.now()): { walk: boolean; sprint: boolean } {
    if (runHeld && !this.wasHeld) {
      this.sprinting = now - this.tappedAt <= SPRINT_DOUBLE_TAP_MS;
      this.pressedAt = now;
    } else if (!runHeld && this.wasHeld) {
      // Only a short press counts as the first half of a double-tap.
      this.tappedAt = now - this.pressedAt <= SPRINT_DOUBLE_TAP_MS ? now : -Infinity;
      this.sprinting = false;
    }
    this.wasHeld = runHeld;
    return { walk: !runHeld, sprint: this.sprinting };
  }

  reset() {
    this.wasHeld = false;
    this.sprinting = false;
    this.tappedAt = -Infinity;
  }
}

/** Touch: a half-pushed stick walks, a fully pushed one runs. */
export const STICK_RUN_THRESHOLD = 0.75;
