/** Server side: which game server is in use right now. */
import { prisma } from '@/lib/prisma';
import { getSiteSecretValue } from '@/lib/site-secrets';
import { parseGameServers, serverHttpUrl, serverUrlOf, type GameServersConfig } from '@/lib/game-servers-config';

const HOLD_MS = 15_000;
let held: { url: string; at: number } | null = null;

export const siteGameServerUrl = async () => ((await getSiteSecretValue('NEXT_PUBLIC_GAME_SERVER_URL')) || '').trim();

export async function readGameServers(): Promise<GameServersConfig> {
  const row = await prisma.siteSettings.findUnique({ where: { singletonKey: 'default' }, select: { gameServersJson: true } });
  return parseGameServers(row?.gameServersJson);
}

export async function serverAnswers(url: string, timeoutMs = 3000): Promise<boolean> {
  try {
    const res = await fetch(serverHttpUrl(url, '/healthz'), { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
    return res.ok;
  } catch {
    return false;
  }
}

/** Where players and the admin tools connect. The same answer for everyone for a few seconds, so a party lands together. */
export async function activeGameServerUrl(): Promise<string> {
  if (held && Date.now() - held.at < HOLD_MS) return held.url;
  const siteUrl = await siteGameServerUrl();
  let url = siteUrl;
  try {
    const config = await readGameServers();
    url = serverUrlOf(config, config.activeId, siteUrl) || siteUrl;
    if (url && config.backupId !== 'none' && !(await serverAnswers(url))) {
      const backup = serverUrlOf(config, config.backupId, siteUrl);
      if (backup && (await serverAnswers(backup))) url = backup;
    }
  } catch (err) {
    console.error('[game-servers]', err);
  }
  held = { url, at: Date.now() };
  return url;
}

export const forgetActiveGameServer = () => {
  held = null;
};
