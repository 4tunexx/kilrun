const base = () => (process.env.WEB_APP_URL || process.env.CLIENT_ORIGIN || '').trim().replace(/\/$/, '');

/** A place's map, converted for the simulation. Null keeps whatever is loaded. */
export async function fetchHordePlace(id: string): Promise<Record<string, unknown> | null> {
  if (!/^https?:/.test(base())) return null;
  try {
    const res = await fetch(`${base()}/api/game/horde-place?place=${encodeURIComponent(id)}`, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json()) as { ok?: boolean; payload?: Record<string, unknown> };
    return data.ok && data.payload ? data.payload : null;
  } catch (err) {
    console.warn(`[horde] could not load the ${id} map`, err);
    return null;
  }
}

/** The highest level this player has cleared, or null when it can't be checked (local dev). */
export async function fetchHighestLevel(userId: string): Promise<number | null> {
  const secret = (process.env.GAME_SERVER_ADMIN_SECRET || '').trim();
  if (!/^https?:/.test(base()) || !secret) return null;
  try {
    const res = await fetch(`${base()}/api/game/horde-progress?userId=${encodeURIComponent(userId)}`, {
      headers: { 'x-admin-secret': secret, accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json()) as { ok?: boolean; highestLevel?: number };
    return data.ok ? Number(data.highestLevel) || 0 : null;
  } catch {
    return null;
  }
}
