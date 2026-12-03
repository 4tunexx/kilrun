'use server';

/**
 * Ghost WR — store / load best Deathrun-style runs (sampled positions).
 */
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { submitGhostRunForUser, type GhostSample } from '@/lib/ghost-core';

export type GhostRunSummary = {
  id: string;
  mapId: string;
  userId: string;
  username: string;
  finishMs: number;
  sampleCount: number;
};

export async function getMapWorldRecord(
  mapId: string
): Promise<(GhostRunSummary & { samples: GhostSample[] }) | null> {
  if (!mapId) return null;
  const row = await prisma.mapGhostRun.findFirst({
    where: { mapId },
    orderBy: { finishMs: 'asc' },
  });
  if (!row) return null;
  let samples: GhostSample[] = [];
  try {
    samples = JSON.parse(row.samplesJson) as GhostSample[];
  } catch {
    samples = [];
  }
  return {
    id: row.id,
    mapId: row.mapId,
    userId: row.userId,
    username: row.username,
    finishMs: row.finishMs,
    sampleCount: samples.length,
    samples,
  };
}

export async function getMyMapGhost(
  mapId: string
): Promise<(GhostRunSummary & { samples: GhostSample[] }) | null> {
  const session = await auth();
  const steamId = (session?.user as { steamId?: string } | undefined)?.steamId;
  if (!steamId || !mapId) return null;
  const user = await prisma.user.findUnique({ where: { steamId } });
  if (!user) return null;
  const row = await prisma.mapGhostRun.findUnique({
    where: { mapId_userId: { mapId, userId: user.id } },
  });
  if (!row) return null;
  let samples: GhostSample[] = [];
  try {
    samples = JSON.parse(row.samplesJson) as GhostSample[];
  } catch {
    samples = [];
  }
  return {
    id: row.id,
    mapId: row.mapId,
    userId: row.userId,
    username: row.username,
    finishMs: row.finishMs,
    sampleCount: samples.length,
    samples,
  };
}

/** Upsert PB if finishMs is better (or first). Returns whether WR improved. */
export async function submitGhostRun(input: {
  mapId: string;
  finishMs: number;
  samples: GhostSample[];
}): Promise<{ ok: true; personalBest: boolean; worldRecord: boolean; finishMs: number }> {
  const session = await auth();
  const steamId = (session?.user as { steamId?: string } | undefined)?.steamId;
  if (!steamId) throw new Error('Sign in to save ghosts');
  const user = await prisma.user.findUnique({ where: { steamId } });
  if (!user || user.isBanned) throw new Error('Not allowed');
  return submitGhostRunForUser(user, input);
}
