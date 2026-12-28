import { describe, expect, it } from 'vitest';
import { CrowdVoices, crowdRule } from './crowd-voices';

describe('crowd voices', () => {
  it('lets only a few of twenty walking monsters be heard', () => {
    const crowd = new CrowdVoices();
    let heard = 0;
    for (let i = 0; i < 20; i++) if (crowd.admit('monster_footstep', 0.5, 1000)) heard++;
    expect(heard).toBe(1);
    for (let t = 1200; t < 3000; t += 50) crowd.admit('monster_footstep', 0.5, t);
    expect(crowd.count('monster_footstep')).toBe(crowdRule('monster_footstep').voices);
  });

  it('gives the nearest one the place of the quietest', () => {
    const crowd = new CrowdVoices();
    let stopped = 0;
    const far = crowd.admit('monster_death', 0.1, 0)!;
    far.stop = () => stopped++;
    crowd.admit('monster_death', 0.6, 1000);
    expect(crowd.admit('monster_death', 0.1, 2000)).toBeNull();
    expect(crowd.admit('monster_death', 0.9, 3000)).not.toBeNull();
    expect(stopped).toBe(1);
    expect(crowd.count('monster_death')).toBe(2);
  });

  it('frees the place when a sound ends', () => {
    const crowd = new CrowdVoices();
    const a = crowd.admit('monster_hit', 1, 0)!;
    crowd.release('monster_hit', a);
    expect(crowd.count('monster_hit')).toBe(0);
  });
});
