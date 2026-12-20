import { NextResponse } from 'next/server';
import { DEFAULT_PULSAR_BLOCKLIST, HEARTBEAT_INTERVAL_MS, MIN_PULSAR_VERSION } from '@/lib/pulsar';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Public scan rules for Pulsar. Extra names can be added with PULSAR_EXTRA_BLOCKLIST. */
export async function GET() {
  const extra = (process.env.PULSAR_EXTRA_BLOCKLIST || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return NextResponse.json({
    ok: true,
    minVersion: MIN_PULSAR_VERSION,
    intervalMs: HEARTBEAT_INTERVAL_MS,
    blocklist: [...new Set([...DEFAULT_PULSAR_BLOCKLIST, ...extra])],
  });
}
