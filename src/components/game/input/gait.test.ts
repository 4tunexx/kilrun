import { describe, expect, it } from 'vitest';
import { GaitKeys } from './gait';

describe('GaitKeys', () => {
  it('walks without the run key and runs while it is held', () => {
    const g = new GaitKeys();
    expect(g.update(false, 0)).toEqual({ walk: true, sprint: false });
    expect(g.update(true, 10)).toEqual({ walk: false, sprint: false });
    expect(g.update(true, 2000)).toEqual({ walk: false, sprint: false });
  });

  it('sprints after tap then hold, until released', () => {
    const g = new GaitKeys();
    g.update(true, 0);
    g.update(false, 100);
    expect(g.update(true, 200).sprint).toBe(true);
    expect(g.update(true, 5000).sprint).toBe(true);
    expect(g.update(false, 5100).sprint).toBe(false);
    expect(g.update(true, 5200).sprint).toBe(false);
  });

  it('does not sprint after a long run or a slow second press', () => {
    const g = new GaitKeys();
    g.update(true, 0);
    g.update(false, 1000);
    expect(g.update(true, 1050).sprint).toBe(false);
    g.update(false, 1100);
    expect(g.update(true, 2000).sprint).toBe(false);
  });
});
