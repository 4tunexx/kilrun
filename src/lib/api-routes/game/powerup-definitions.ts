import { NextRequest } from 'next/server';
import { engineJson, engineOptions } from '@/lib/engine/engine-api';
import { loadAllPowerupDefs } from '@/lib/powerup-store';
import { DEFAULT_POWERUPS } from '@shared/powerups';

export const runtime = 'nodejs';

/** Public: power-up numbers are game config. The game server and clients hydrate from here. */
export function OPTIONS(req: NextRequest) {
  return engineOptions(req);
}

export async function GET(req: NextRequest) {
  try {
    return engineJson(req, { ok: true, powerups: await loadAllPowerupDefs() });
  } catch (err) {
    console.error('[api/game/powerup-definitions GET]', err);
    return engineJson(req, { ok: true, powerups: DEFAULT_POWERUPS });
  }
}
