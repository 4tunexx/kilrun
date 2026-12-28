/**
 * What a Test Play match would ask the website for, answered on this computer. The last
 * answer the live site gave is kept, so a test plays with the live numbers at once, and
 * also with no internet. Fresh ones are fetched behind the scenes for the next test.
 */
import { publicSiteUrl } from '@/lib/engine/runtime';
import { payloadOf } from '@/lib/map-payload-core';
import { parseHordeConfig } from '@shared/horde-config';
import { HORDE_PLACES } from '@shared/horde-levels';
import { applyDeathrunFeel, type MapDocument } from '../editor/map-document';
import { loadDeathrunReferenceMap } from '../editor/map-storage';
import { prepareDocForPlayTest } from '../editor/prefab-storage';
import { createHordePlaceMap } from '../editor/templates/horde-places';

const KEPT = 'kilrun.site.v1.';
/** Settings a match reads: small, public, and the same for everybody. */
const SETTINGS = ['/api/game/horde-config', '/api/game/power-definitions', '/api/game/plugins'];
const REFRESH_MS = 30_000;
/** With nothing kept yet, how long a test may wait before it uses what the game ships with. */
const FIRST_WAIT_MS = 2_500;

type Answer = Record<string, unknown> & { ok?: boolean };

const memory = new Map<string, Answer>();
const askedAt = new Map<string, number>();
const asking = new Map<string, Promise<Answer | null>>();

function kept(path: string): Answer | null {
  const known = memory.get(path);
  if (known) return known;
  try {
    const raw = localStorage.getItem(KEPT + path);
    if (!raw) return null;
    const answer = JSON.parse(raw) as Answer;
    memory.set(path, answer);
    return answer;
  } catch {
    return null;
  }
}

function ask(path: string): Promise<Answer | null> {
  let pending = asking.get(path);
  if (pending) return pending;
  askedAt.set(path, Date.now());
  pending = fetch(publicSiteUrl(path), { cache: 'no-store', signal: AbortSignal.timeout(10_000) })
    .then(async (res) => {
      const answer = res.ok ? ((await res.json()) as Answer) : null;
      if (!answer?.ok) return null;
      memory.set(path, answer);
      try {
        localStorage.setItem(KEPT + path, JSON.stringify(answer));
      } catch {
        // Browser storage is full: kept until the page closes.
      }
      return answer;
    })
    .catch(() => null)
    .finally(() => asking.delete(path));
  asking.set(path, pending);
  return pending;
}

/** The live site's settings, at once when it has answered before. Null: use what ships with the game. */
export async function siteSettings(path: string): Promise<Answer | null> {
  const known = kept(path);
  const fresh = Date.now() - (askedAt.get(path) ?? 0) < REFRESH_MS ? asking.get(path) : ask(path);
  if (known) return known;
  return Promise.race([fresh ?? null, new Promise<null>((done) => setTimeout(() => done(null), FIRST_WAIT_MS))]);
}

/** Ask ahead of time (when the editor opens), so the first test has everything. */
export function warmOfflineSite(): void {
  for (const path of SETTINGS) void siteSettings(path);
}

const places = new Map<string, Answer>();

/** One Horde place, built here exactly as the website builds it. */
export async function offlineHordePlace(id: string): Promise<Answer> {
  if (!HORDE_PLACES.some((p) => p.id === id)) return { ok: false };
  const config = await siteSettings('/api/game/horde-config');
  // The admin put a map of their own in this place; only the website has it.
  if (parseHordeConfig(config?.config ?? {}).places[id]?.mapId) {
    const theirs = await ask(`/api/game/horde-place?place=${encodeURIComponent(id)}`);
    if (theirs) return theirs;
  }
  let built = places.get(id);
  if (!built) {
    const doc = applyDeathrunFeel(createHordePlaceMap(id), loadDeathrunReferenceMap());
    const document = prepareDocForPlayTest(doc).doc as MapDocument;
    const map = payloadOf(document, document.pluginRuntime);
    built = map ? { ok: true, ...map } : { ok: false };
    places.set(id, built);
  }
  return structuredClone(built);
}

/** Stands in for `fetch` inside the Test Play match (see scripts/build-local-sim.mjs). */
export async function offlineFetch(input: string | URL): Promise<Response> {
  const url = new URL(String(input), 'https://offline.kilrun');
  const json = (body: Answer | null) =>
    new Response(JSON.stringify(body ?? { ok: false }), {
      status: body ? 200 : 503,
      headers: { 'content-type': 'application/json' },
    });
  if (url.pathname === '/api/game/horde-place') return json(await offlineHordePlace(url.searchParams.get('place') ?? ''));
  if (SETTINGS.includes(url.pathname)) return json(await siteSettings(url.pathname));
  // Everything else is about real matches and accounts, which a test never touches.
  return json(null);
}
