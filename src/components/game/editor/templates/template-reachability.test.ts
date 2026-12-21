import { describe, expect, it } from 'vitest';
import { validateMapForPublish } from '../map-validate';
import { createDeathrunHuntMap } from './deathrun-hunt-map';

// The shipped template must not trip the advisory reachability warning.
describe('shipped templates vs the reachability check', () => {
  it('Deathrun Hunt has no reachability warning', () => {
    const issues = validateMapForPublish(createDeathrunHuntMap());
    expect(issues.filter((i) => /unreachable|cannot be reached/i.test(i.message))).toEqual([]);
  });
});
