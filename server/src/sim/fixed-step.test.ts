import { describe, expect, it } from 'vitest';
import { fixedStep } from './fixed-step';

describe('fixedStep', () => {
  it('keeps real time when the timer fires late', () => {
    let ticks = 0;
    const run = fixedStep(50, () => ticks++);
    for (let elapsed = 0; elapsed < 6000; elapsed += 15.625) run(15.625);
    expect(ticks).toBe(120);
  });

  it('caps the catch-up after a stall', () => {
    let ticks = 0;
    fixedStep(50, () => ticks++)(10_000);
    expect(ticks).toBe(5);
  });
});
