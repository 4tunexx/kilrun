import { describe, expect, it } from 'vitest';
import { formatHubHash, parseHubHash } from './hub-url';

describe('hub url', () => {
  it('round-trips pages and player profiles', () => {
    for (const [page, id] of [['home', null], ['store', null], ['public-profile', 'abc123']] as const) {
      const hash = formatHubHash(page, id)!;
      expect(parseHubHash(hash)).toEqual({ page, profileId: id });
    }
  });

  it('gives no address to lobbies and ignores junk', () => {
    expect(formatHubHash('lobby', null)).toBeNull();
    expect(formatHubHash('public-profile', null)).toBeNull();
    expect(parseHubHash('#/lobby')).toBeNull();
    expect(parseHubHash('#section')).toBeNull();
  });
});
