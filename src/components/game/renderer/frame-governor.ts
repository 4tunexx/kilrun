/**
 * Keeps matches smooth on slower PCs: when frames take too long the picture is drawn a little
 * smaller, and sharp again once there is room. A step that does not help is taken back, since
 * then the graphics card was not what held the game up.
 */
export const GRAPHICS_LEVELS = ['auto', 'high', 'medium', 'low'] as const;
export type GraphicsLevel = (typeof GRAPHICS_LEVELS)[number];

/** Share of the full resolution for each fixed level. */
export const LEVEL_SCALE: Record<Exclude<GraphicsLevel, 'auto'>, number> = { high: 1, medium: 0.8, low: 0.6 };
const STEPS = [1, 0.85, 0.72, 0.6];

const WINDOW_MS = 1500;
const SLOW_MS = 21;
const FAST_MS = 17.6;

export class FrameGovernor {
  private step = 0;
  private frames: number[] = [];
  private spent = 0;
  /** Frame time before the last step down, until it is known whether that helped. */
  private before = 0;
  private restMs = 3000;
  private goodMs = 0;

  public get scale(): number {
    return STEPS[this.step]!;
  }

  /** Time since the previous frame. Returns true when the resolution should change. */
  public frame(ms: number): boolean {
    // Another tab, a loading pause, a dragged window: says nothing about the graphics.
    if (ms <= 0 || ms > 250) return false;
    if (this.restMs > 0) {
      this.restMs -= ms;
      return false;
    }
    this.frames.push(ms);
    this.spent += ms;
    if (this.spent < WINDOW_MS) return false;
    const typical = this.frames.sort((a, b) => a - b)[this.frames.length >> 1]!;
    const took = this.spent;
    this.frames = [];
    this.spent = 0;

    if (this.before) {
      const helped = typical < this.before * 0.93;
      this.before = 0;
      if (!helped) return this.move(-1, 90_000);
    }
    if (typical > SLOW_MS) {
      this.goodMs = 0;
      if (this.step === STEPS.length - 1) return false;
      this.before = typical;
      return this.move(1, 400);
    }
    this.goodMs = typical < FAST_MS ? this.goodMs + took : 0;
    if (this.step > 0 && this.goodMs > 25_000) return this.move(-1, 400);
    return false;
  }

  private move(by: number, restMs: number): boolean {
    this.step = Math.min(STEPS.length - 1, Math.max(0, this.step + by));
    this.restMs = restMs;
    this.goodMs = 0;
    return true;
  }
}
