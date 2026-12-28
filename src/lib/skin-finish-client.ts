/** The game-wide player skin finish, read from and saved to the website by the game, the site and the engine alike. */
import { cleanSkinFinish, setSkinFinish, type SkinFinish } from '@/components/game/renderer/skin-finish';
import { isKilrunEngineDesktop } from '@/lib/engine/runtime';
import { engineFetch, siteOrEngineFetch } from '@/lib/engine/platform-client';

const PATH = '/api/engine/player-finish';
let loading: Promise<SkinFinish | null> | null = null;

/** Asks the website once per page (again after a minute if it was out of reach); until then skins keep their own look. */
export function loadSkinFinish(): Promise<SkinFinish | null> {
  return (loading ??= (isKilrunEngineDesktop() ? engineFetch(PATH) : fetch(PATH, { cache: 'no-store' }))
    .then(async (res) => {
      const data = res.ok ? ((await res.json()) as { finish?: unknown }) : null;
      if (!data?.finish) return null;
      const finish = cleanSkinFinish(data.finish);
      setSkinFinish(finish);
      return finish;
    })
    .catch(() => {
      setTimeout(() => (loading = null), 60_000);
      return null;
    }));
}

export async function saveSkinFinish(finish: SkinFinish): Promise<SkinFinish> {
  const res = await siteOrEngineFetch(PATH, PATH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(finish),
  });
  const data = (await res.json().catch(() => ({}))) as { finish?: unknown; error?: string };
  if (!res.ok || !data.finish) throw new Error(data.error || `Website returned ${res.status}`);
  const saved = cleanSkinFinish(data.finish);
  setSkinFinish(saved);
  loading = Promise.resolve(saved);
  return saved;
}
