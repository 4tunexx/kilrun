import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { engineJson, engineOptions, requireEngineStaff } from '@/lib/engine/engine-api';
import { cleanSkinFinish } from '@/components/game/renderer/skin-finish';

export function OPTIONS(req: NextRequest) {
  return engineOptions(req);
}

/** Public: how every player skin is finished (matt, silk, shiny…). */
export async function GET(req: NextRequest) {
  try {
    const row = await prisma.siteSettings.findUnique({ where: { singletonKey: 'default' }, select: { playerFinishJson: true } });
    return engineJson(req, { ok: true, finish: cleanSkinFinish(JSON.parse(row?.playerFinishJson || '{}')) });
  } catch (err) {
    console.error('[api/engine/player-finish]', err);
    return engineJson(req, { ok: false }, 500);
  }
}

export async function POST(req: NextRequest) {
  let staff;
  try {
    staff = await requireEngineStaff(req);
  } catch (err) {
    return engineJson(req, { ok: false, error: err instanceof Error ? err.message : 'Staff only' }, 401);
  }
  const body = await req.json().catch(() => null);
  if (!body) return engineJson(req, { ok: false, error: 'No settings sent' }, 400);
  const finish = cleanSkinFinish(body);
  const playerFinishJson = JSON.stringify(finish);
  try {
    await prisma.siteSettings.upsert({
      where: { singletonKey: 'default' },
      create: { singletonKey: 'default', playerFinishJson },
      update: { playerFinishJson },
    });
    // Written here directly: the engine signs in with a token, which the site's audit helper does not know.
    await prisma.auditLog
      .create({ data: { actorId: staff.id, actorUsername: staff.username, action: 'player.finish.save', detail: `Player skin finish: ${finish.finish}` } })
      .catch(() => undefined);
    return engineJson(req, { ok: true, finish });
  } catch (err) {
    console.error('[api/engine/player-finish]', err);
    return engineJson(req, { ok: false, error: 'Could not save' }, 500);
  }
}
