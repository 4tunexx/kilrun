/** Test Play has no secret to check: the player is whoever the editor says. */
type Options = Record<string, unknown>;

export function claimsFromAuth(auth: unknown, options: Options) {
  const o = (auth && (auth as Options).userId ? (auth as Options) : options) as Options;
  return {
    userId: String(o.userId || 'test-play'),
    steamId: String(o.steamId || ''),
    username: String(o.username || 'Player'),
    avatarUrl: String(o.avatarUrl || ''),
    isAdmin: !!o.isAdmin,
    isStaff: !!o.isStaff || !!o.isAdmin,
    isPremium: true,
    rankedAccess: true,
    pulsar: true,
    kp: typeof o.kp === 'number' ? o.kp : 1000,
  };
}

export function authenticateJoin(options: Options) {
  return { ...claimsFromAuth(null, options), exp: Math.floor(Date.now() / 1000) + 3600 };
}

export function isJoinTokenRequired(): boolean {
  return false;
}

export function verifyGameJoinToken(): null {
  return null;
}
