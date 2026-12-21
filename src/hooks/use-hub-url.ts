'use client';

import { useEffect, useRef } from 'react';
import { formatHubHash, parseHubHash, type HubRoute } from '@/lib/hub-url';

/** Keeps the hub's in-memory view and the URL hash in step, both directions. */
export function useHubUrl(
  page: string,
  profileId: string | null,
  isPage: (page: string) => boolean,
  onRoute: (route: HubRoute) => void
) {
  const current = formatHubHash(page, profileId);
  const latest = useRef({ current, isPage, onRoute });
  latest.current = { current, isPage, onRoute };
  /** Hash being applied from the URL; no history entry is written until the view catches up. */
  const applying = useRef<string | null>(null);

  useEffect(() => {
    const read = () => {
      const route = parseHubHash(window.location.hash);
      if (!route || !latest.current.isPage(route.page)) return;
      const target = formatHubHash(route.page, route.profileId);
      if (target === latest.current.current) return;
      applying.current = target;
      latest.current.onRoute(route);
    };
    read();
    window.addEventListener('popstate', read);
    return () => window.removeEventListener('popstate', read);
  }, []);

  useEffect(() => {
    if (current === null) return;
    if (applying.current !== null) {
      if (current === applying.current) applying.current = null;
      return;
    }
    if (current === window.location.hash) return;
    const { pathname, search } = window.location;
    window.history.pushState(null, '', `${pathname}${search}${current}`);
  }, [current]);
}
