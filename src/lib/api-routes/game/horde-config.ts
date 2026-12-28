import type { NextRequest } from 'next/server';
import { engineJson, engineOptions } from '@/lib/engine/engine-api';
import { getHordeConfig } from '@/lib/horde-config-actions';
import { loadHordeSkins } from '@/lib/horde-skins';

/** Public read, for the game server (and the editor's test console). */
export async function GET(req: NextRequest) {
  try {
    const config = await getHordeConfig();
    // Only the skins bosses actually wear, for the game client to draw them.
    const worn = [...new Set(Object.values(config.bosses).flatMap((b) => b.skins ?? []))];
    const skins = worn.length ? await loadHordeSkins(worn) : [];
    return engineJson(req, { ok: true, config, skins });
  } catch (err) {
    console.error('[api/game/horde-config]', err);
    return engineJson(req, { ok: false }, 500);
  }
}

export function OPTIONS(req: NextRequest) {
  return engineOptions(req);
}
