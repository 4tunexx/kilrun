import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { judgeHeartbeat, parseHeartbeat, sha256Hex, HEARTBEAT_INTERVAL_MS } from '@/lib/pulsar';
import { writeSystemAuditLog } from '@/lib/system-audit';
import { recordPulsarFlag } from '@/lib/pulsar-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const device = await prisma.pulsarDevice.findUnique({ where: { tokenHash: sha256Hex(token) } });
  if (!device || device.revoked) return NextResponse.json({ ok: false, error: 'Revoked' }, { status: 401 });

  const body = await req.json().catch(() => null);
  // Pulsar is quitting: go offline right away instead of waiting for the heartbeat to expire.
  if (body && typeof body === 'object' && (body as { goodbye?: unknown }).goodbye === true) {
    await prisma.pulsarDevice.update({ where: { id: device.id }, data: { lastSeenAt: null } });
    return NextResponse.json({ ok: true, verdict: 'offline' });
  }

  const report = parseHeartbeat(body);
  if (!report) return NextResponse.json({ ok: false, error: 'Bad report' }, { status: 400 });

  const verdict = judgeHeartbeat(report);
  const clean = verdict === 'clean';
  const findings = report.findings.map((f) => `${f.kind}:${f.detail}`);
  await prisma.pulsarDevice.update({
    where: { id: device.id },
    data: {
      // Only a clean scan refreshes the "online" clock; anything else lets it lapse.
      lastSeenAt: clean ? new Date() : device.lastSeenAt,
      lastStatus: clean ? 'clean' : verdict === 'flagged' ? 'flagged' : device.lastStatus,
      lastFindings: findings,
      version: report.version,
      os: report.os || device.os,
    },
  });

  if (verdict === 'flagged' && device.lastStatus !== 'flagged') {
    await writeSystemAuditLog({
      action: 'pulsar_flagged',
      targetUserId: device.userId,
      detail: findings.join(', ').slice(0, 300),
    });
    await recordPulsarFlag(device.userId, device.id, findings);
  }
  return NextResponse.json({ ok: true, verdict, nextInMs: HEARTBEAT_INTERVAL_MS });
}
