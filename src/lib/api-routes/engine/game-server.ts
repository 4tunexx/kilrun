import { NextRequest } from 'next/server';
import { engineJson, engineOptions } from '@/lib/engine/engine-api';
import { activeGameServerUrl } from '@/lib/game-servers';

export function OPTIONS(req: NextRequest) {
  return engineOptions(req);
}

/** Public: where to connect for a match. The site, the game app and the engine all ask here. */
export async function GET(req: NextRequest) {
  try {
    return engineJson(req, { ok: true, url: await activeGameServerUrl() });
  } catch (err) {
    console.error('[api/engine/game-server]', err);
    return engineJson(req, { ok: false }, 500);
  }
}
