/**
 * Ranked rooms re-check Kilrun Pulsar while a match runs: asks the website which
 * players still have a fresh, clean heartbeat. A player who stays offline for
 * MAX_MISSES checks in a row is removed with close code 4003.
 * No-ops (nobody is removed) without WEB_APP_URL + GAME_SERVER_ADMIN_SECRET,
 * so local development is unaffected.
 */

export const PULSAR_CHECK_MS = 20_000;
/** Heartbeats expire after 45 s; 4 misses x 20 s leaves room for a blip. */
export const MAX_MISSES = 4;
export const PULSAR_CLOSE_CODE = 4003;

function webAppUrl(): string | null {
  const raw = (process.env.WEB_APP_URL || process.env.CLIENT_ORIGIN || '').trim();
  if (!raw || raw === '*' || raw.startsWith('ws://') || raw.startsWith('wss://')) return null;
  return raw.replace(/\/$/, '');
}

export function pulsarWatchConfigured(): boolean {
  return !!webAppUrl() && !!(process.env.GAME_SERVER_ADMIN_SECRET || '').trim();
}

/** userId -> online. Returns null when the website could not be reached (nobody is punished for that). */
export async function fetchPulsarOnline(userIds: string[]): Promise<Record<string, boolean> | null> {
  const base = webAppUrl();
  const secret = (process.env.GAME_SERVER_ADMIN_SECRET || '').trim();
  if (!base || !secret || !userIds.length) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`${base}/api/game/pulsar-status`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-admin-secret': secret },
      body: JSON.stringify({ userIds }),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; online?: Record<string, boolean> };
    return res.ok && data.ok && data.online ? data.online : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Tracks consecutive misses per user; returns who has now run out of patience. */
export class PulsarMissCounter {
  private readonly misses = new Map<string, number>();
  constructor(private readonly limit = MAX_MISSES) {}

  update(online: Record<string, boolean>): string[] {
    const out: string[] = [];
    for (const [userId, ok] of Object.entries(online)) {
      if (ok) {
        this.misses.delete(userId);
        continue;
      }
      const n = (this.misses.get(userId) ?? 0) + 1;
      this.misses.set(userId, n);
      if (n >= this.limit) out.push(userId);
    }
    return out;
  }

  forget(userId: string) {
    this.misses.delete(userId);
  }
}
