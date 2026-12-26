import { describe, expect, it } from 'vitest';
import { isBodyShade, repaintPixel } from './body-paint';

const BODY: [number, number, number] = [30, 136, 229];
const RED: [number, number, number] = [225, 29, 72];

describe('body paint', () => {
  it('swaps the body shade for the player colour', () => {
    expect(repaintPixel(BODY, BODY, RED)).toEqual(RED);
  });

  it('leaves the dark eyes and unrelated colours alone', () => {
    expect(isBodyShade([26, 16, 80], BODY)).toBe(false);
    expect(repaintPixel([250, 250, 250], BODY, RED)).toEqual([250, 250, 250]);
  });
});
