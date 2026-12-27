import { parseHordeConfig, type HordeConfig } from '../../../shared/horde-config.js';

/** The admin's Horde settings, or null to keep what the room already has. */
export async function fetchHordeConfig(): Promise<HordeConfig | null> {
  const base = (process.env.WEB_APP_URL || process.env.CLIENT_ORIGIN || '').trim().replace(/\/$/, '');
  if (!/^https?:/.test(base)) return null;
  try {
    const res = await fetch(`${base}/api/game/horde-config`, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json()) as { ok?: boolean; config?: unknown };
    return data.ok ? parseHordeConfig(data.config) : null;
  } catch (err) {
    console.warn('[horde] could not load the admin settings', err);
    return null;
  }
}
