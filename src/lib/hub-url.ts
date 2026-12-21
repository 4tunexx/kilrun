/** Address-bar form of a hub view, so refresh, back and shared links keep the page. */
export type HubRoute = { page: string; profileId: string | null };

/** Null means the view has no address of its own (a live lobby). */
export function formatHubHash(page: string, profileId: string | null): string | null {
  if (page === 'lobby') return null;
  if (page === 'home') return '';
  if (page === 'public-profile') {
    return profileId ? `#/player/${encodeURIComponent(profileId)}` : null;
  }
  return `#/${page}`;
}

export function parseHubHash(hash: string): HubRoute | null {
  if (hash === '' || hash === '#' || hash === '#/') return { page: 'home', profileId: null };
  const player = /^#\/player\/([A-Za-z0-9_-]+)$/.exec(hash);
  if (player) return { page: 'public-profile', profileId: player[1] };
  const page = /^#\/([a-z-]+)$/.exec(hash)?.[1];
  if (!page || page === 'lobby' || page === 'public-profile') return null;
  return { page, profileId: null };
}
