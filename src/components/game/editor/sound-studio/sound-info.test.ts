import { describe, expect, it } from 'vitest';
import { findAudibleRange, playbackReport, trimmedSeconds, waveformPeaks } from './sound-info';

describe('sound studio facts', () => {
  it('measures the cropped length at its playback speed', () => {
    expect(trimmedSeconds(2, {})).toBe(2);
    expect(trimmedSeconds(2, { trimStartMs: 500, trimEndMs: 1500 })).toBeCloseTo(1);
    expect(trimmedSeconds(2, { pitch: 2 })).toBeCloseTo(1);
  });

  it('flags a footstep that is longer than the gap between steps', () => {
    const long = playbackReport('footstep', 2.3, {});
    expect(long.tooLong).toBe(true);
    expect(long.heardSeconds).toBeCloseTo(0.42);
    expect(playbackReport('footstep', 2.3, { trimEndMs: 400 }).tooLong).toBe(false);
  });

  it('cuts movement one-shots but lets other sounds play out', () => {
    expect(playbackReport('land', 3, {}).heardSeconds).toBeCloseTo(0.8);
    expect(playbackReport('level_up', 3, {}).heardSeconds).toBe(3);
    expect(playbackReport('level_up', 3, {}).tooLong).toBe(false);
  });

  it('finds where the sound starts and ends', () => {
    const samples = new Array(1000).fill(0);
    for (let i = 200; i < 400; i++) samples[i] = 0.5;
    expect(findAudibleRange(samples, 1000)).toEqual({ startMs: 195, endMs: 439 });
    expect(findAudibleRange(new Array(100).fill(0), 1000)).toBeNull();
  });

  it('takes the peak of each waveform column', () => {
    expect(waveformPeaks([0.1, -0.9, 0.2, 0.3], 2)).toEqual([0.9, 0.3]);
  });
});
