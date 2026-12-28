/** The machines that can run matches, and which one players are sent to. Saved in site settings. */
export interface GameServerEntry {
  id: string;
  name: string;
  /** wss:// address players connect to. */
  url: string;
  note: string;
}

export interface GameServersConfig {
  servers: GameServerEntry[];
  /** '' = the address in the site's own settings. */
  activeId: string;
  /** Used while the active one does not answer. '' = the site's own address, 'none' = nobody. */
  backupId: string;
}

export const EMPTY_GAME_SERVERS: GameServersConfig = { servers: [], activeId: '', backupId: 'none' };
export const MAX_GAME_SERVERS = 12;

/** A usable server address, or null. Players on an https page can only reach wss://. */
export function cleanServerUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let text = raw.trim().replace(/^http(s?):\/\//i, 'ws$1://');
  if (!text) return null;
  if (!/^wss?:\/\//i.test(text)) text = `wss://${text}`;
  try {
    const u = new URL(text);
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    if (u.protocol !== 'wss:' && !local) return null;
    if (u.username || u.password || !u.hostname) return null;
    return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

export const serverHttpUrl = (wsUrl: string, path: string) => `${wsUrl.replace(/^ws/i, 'http').replace(/\/+$/, '')}${path}`;

export function cleanGameServers(raw: unknown): GameServersConfig {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<GameServersConfig>;
  const servers: GameServerEntry[] = [];
  for (const s of Array.isArray(r.servers) ? r.servers : []) {
    const url = cleanServerUrl(s?.url);
    const id = typeof s?.id === 'string' ? s.id.replace(/[^\w-]/g, '').slice(0, 40) : '';
    if (!url || !id || id === 'none' || servers.some((x) => x.id === id) || servers.length >= MAX_GAME_SERVERS) continue;
    servers.push({ id, url, name: String(s.name ?? '').trim().slice(0, 60) || 'Game server', note: String(s.note ?? '').slice(0, 200) });
  }
  const known = (id: unknown): id is string => id === '' || servers.some((s) => s.id === id);
  const activeId = known(r.activeId) ? r.activeId : '';
  const backupId = known(r.backupId) && r.backupId !== activeId ? r.backupId : 'none';
  return { servers, activeId, backupId };
}

export function parseGameServers(json: string | null | undefined): GameServersConfig {
  try {
    return cleanGameServers(JSON.parse(json || '{}'));
  } catch {
    return EMPTY_GAME_SERVERS;
  }
}

/** Address of one entry; '' is the site's own. */
export function serverUrlOf(config: GameServersConfig, id: string, siteUrl: string): string {
  return id === '' ? siteUrl : (config.servers.find((s) => s.id === id)?.url ?? '');
}
