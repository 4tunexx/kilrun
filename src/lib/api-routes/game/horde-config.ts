import { NextResponse } from 'next/server';
import { getHordeConfig } from '@/lib/horde-config-actions';
import { loadHordeSkins } from '@/lib/horde-skins';

/** Public read, for the game server (and the editor's test console). */
export async function GET() {
  try {
    const config = await getHordeConfig();
    // Only the skins bosses actually wear, for the game client to draw them.
    const worn = [...new Set(Object.values(config.bosses).flatMap((b) => b.skins ?? []))];
    const skins = worn.length ? await loadHordeSkins(worn) : [];
    return NextResponse.json({ ok: true, config, skins }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('[api/game/horde-config]', err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
