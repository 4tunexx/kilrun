'use server';

import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { isAdminRole } from '@/lib/roles';
import { writeAuditLog } from '@/lib/audit';
import { mintGameJoinToken } from '@/lib/game-join-token';
import { getSiteSecretValue } from '@/lib/site-secrets';
import { forgetActiveGameServer, readGameServers, serverAnswers, siteGameServerUrl } from '@/lib/game-servers';
import { cleanGameServers, cleanServerUrl, serverHttpUrl, serverUrlOf, type GameServersConfig } from '@/lib/game-servers-config';

async function requireAdmin() {
  const session = await auth();
  const steamId = (session?.user as { steamId?: string } | undefined)?.steamId;
  if (!steamId) throw new Error('Not authenticated');
  const user = await prisma.user.findUnique({ where: { steamId } });
  if (!user || user.isBanned || !isAdminRole(user.role)) throw new Error('Admin only');
  return user;
}

export interface GameServersView {
  config: GameServersConfig;
  /** The address from the site's own settings. */
  siteUrl: string;
}

export async function getGameServers(): Promise<GameServersView> {
  await requireAdmin();
  return { config: await readGameServers(), siteUrl: await siteGameServerUrl() };
}

export interface GameServerInfo {
  version: string;
  uptimeSeconds: number;
  matches: number;
  players: number;
  machine: string;
  cores: number;
  /** Average work waiting per core over the last minute; above 1 is too much. */
  loadPerCore: number;
  memoryUsedMb: number;
  memoryTotalMb: number;
  joinSecretOk: boolean;
  websiteOk: boolean;
}

export interface GameServerCheck {
  answers: boolean;
  pingMs: number | null;
  /** The admin secret on that machine is the same as the website's. */
  secretOk: boolean;
  info: GameServerInfo | null;
  /** What is wrong, in plain words; empty when all is well. */
  problems: string[];
}

/** Ask a server how it is doing, and whether it and the website trust each other. */
export async function checkGameServer(rawUrl: string): Promise<GameServerCheck> {
  await requireAdmin();
  const result: GameServerCheck = { answers: false, pingMs: null, secretOk: false, info: null, problems: [] };
  const url = cleanServerUrl(rawUrl);
  if (!url) return { ...result, problems: ['The address must look like wss://game.example.com'] };
  const start = Date.now();
  result.answers = await serverAnswers(url, 6000);
  if (!result.answers) return { ...result, problems: ['No answer. Is the machine on, is the service running, and does the address point to it?'] };
  result.pingMs = Date.now() - start;

  const secret = (await getSiteSecretValue('GAME_SERVER_ADMIN_SECRET')) || '';
  if (!secret) return { ...result, problems: ['The website has no GAME_SERVER_ADMIN_SECRET yet. Set it in Vercel or in the Secrets tab.'] };
  try {
    const joinToken = mintGameJoinToken(
      { userId: 'server-check', steamId: '', username: 'Server check', avatarUrl: '', isAdmin: false, isStaff: false, isPremium: false, rankedAccess: false, kp: 0 },
      60
    );
    const res = await fetch(serverHttpUrl(url, '/admin/info'), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-admin-secret': secret },
      body: JSON.stringify({ joinToken }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 401) return { ...result, problems: ['GAME_SERVER_ADMIN_SECRET is different on the server and on the website.'] };
    if (res.status === 503) return { ...result, problems: ['The server has no GAME_SERVER_ADMIN_SECRET.'] };
    if (res.status === 404) return { ...result, problems: ['The server runs an older Kilrun version. Update it.'] };
    if (!res.ok) return { ...result, problems: [`The server returned error ${res.status}.`] };
    const { info } = (await res.json()) as { info: GameServerInfo };
    result.secretOk = true;
    result.info = info;
    if (!info.joinSecretOk) result.problems.push('GAME_JOIN_TOKEN_SECRET is different on the server and on the website: players could not join.');
    if (!info.websiteOk) result.problems.push('The server cannot reach the website. Check WEB_APP_URL on the server: without it matches give no rewards.');
    if (info.loadPerCore > 1) result.problems.push('The processor is overloaded: matches may stutter.');
    if (info.memoryUsedMb / info.memoryTotalMb > 0.9) result.problems.push('Memory is almost full.');
  } catch (err) {
    result.problems.push(err instanceof Error ? err.message : 'The server did not finish its answer.');
  }
  return result;
}

/** Save the list. Changing where players go is refused unless that server is ready for them. */
export async function saveGameServers(input: GameServersConfig): Promise<{ ok: true; view: GameServersView } | { ok: false; error: string }> {
  await requireAdmin();
  const next = cleanGameServers(input);
  const before = await readGameServers();
  const siteUrl = await siteGameServerUrl();
  const url = serverUrlOf(next, next.activeId, siteUrl);
  if (url !== serverUrlOf(before, before.activeId, siteUrl) && next.activeId !== '') {
    const check = await checkGameServer(url);
    if (!check.info || !check.info.joinSecretOk || !check.info.websiteOk) {
      return { ok: false, error: `Players were not moved. ${check.problems[0] ?? 'That server is not ready.'}` };
    }
  }
  const gameServersJson = JSON.stringify(next);
  await prisma.siteSettings.upsert({
    where: { singletonKey: 'default' },
    create: { singletonKey: 'default', gameServersJson },
    update: { gameServersJson },
  });
  forgetActiveGameServer();
  await writeAuditLog({ action: 'game.servers.save', detail: `Players go to ${next.servers.find((s) => s.id === next.activeId)?.name ?? "the site's own server"}` });
  return { ok: true, view: { config: next, siteUrl } };
}
