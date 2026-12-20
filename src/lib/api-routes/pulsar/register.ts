import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { generateDeviceToken, normalizeLinkCode, sha256Hex, MAX_DEVICES_PER_USER } from '@/lib/pulsar';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Pulsar exchanges the player's link code for a device token (shown once). */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const code = normalizeLinkCode(typeof body.code === 'string' ? body.code : '');
  if (code.length !== 8) return NextResponse.json({ ok: false, error: 'Invalid code' }, { status: 400 });

  const codeHash = sha256Hex(code);
  const row = await prisma.pulsarLinkCode.findUnique({ where: { codeHash } });
  if (!row || row.expiresAt.getTime() < Date.now()) {
    if (row) await prisma.pulsarLinkCode.delete({ where: { id: row.id } }).catch(() => undefined);
    return NextResponse.json({ ok: false, error: 'Code expired or invalid' }, { status: 400 });
  }
  // Single use: whoever deletes it first wins.
  const gone = await prisma.pulsarLinkCode.deleteMany({ where: { id: row.id } });
  if (gone.count !== 1) return NextResponse.json({ ok: false, error: 'Code already used' }, { status: 400 });

  const user = await prisma.user.findUnique({ where: { id: row.userId } });
  if (!user || user.isBanned) return NextResponse.json({ ok: false, error: 'Account unavailable' }, { status: 403 });
  const count = await prisma.pulsarDevice.count({ where: { userId: user.id, revoked: false } });
  if (count >= MAX_DEVICES_PER_USER) {
    return NextResponse.json({ ok: false, error: 'Too many linked PCs' }, { status: 409 });
  }

  const token = generateDeviceToken();
  const created = await prisma.pulsarDevice.create({
    data: {
      userId: user.id,
      tokenHash: sha256Hex(token),
      label: typeof body.label === 'string' ? body.label.slice(0, 40) : '',
      os: typeof body.os === 'string' ? body.os.slice(0, 40) : '',
      version: typeof body.version === 'string' ? body.version.slice(0, 24) : '',
    },
  });
  await prisma.pulsarEvent
    .create({ data: { userId: user.id, deviceId: created.id, kind: 'linked', detail: `${created.label} ${created.os}`.trim() } })
    .catch(() => undefined);
  return NextResponse.json({ ok: true, token, username: user.username });
}
