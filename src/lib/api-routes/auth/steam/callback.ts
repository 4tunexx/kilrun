import { NextRequest, NextResponse } from 'next/server';
import { encode } from 'next-auth/jwt';
import {
  isTransientDbConnectionError,
  withPrismaRetry,
} from '@/lib/prisma';
import { steamIdsPromotedToAdmin } from '@/lib/roles';
import { runAsTrustedServer } from '@/lib/trusted-server';
import { getSiteSecretValue } from '@/lib/site-secrets';
import { KILRUN_AUTH_NEXT_COOKIE, steamAuthRedirect } from '@/lib/steam-auth-next';

const STEAM_OPENID_URL = 'https://steamcommunity.com/openid/login';
const STEAM_CLAIMED_ID_REGEX = /^https:\/\/steamcommunity\.com\/openid\/id\/(\d+)$/;
const FALLBACK_AVATAR =
  'https://avatars.steamstatic.com/fef49e7fa7e1997310d705b2a6158ff8dc1cdfeb_full.jpg';

function normalizeReturnTo(value: string): string | null {
  try {
    const url = new URL(value);
    // Compare origin + pathname only — OpenID may append query params.
    return `${url.origin}${url.pathname}`.replace(/\/$/, '') || `${url.origin}/`;
  } catch {
    return null;
  }
}

async function fetchSteamProfile(steamId: string) {
  const apiKey = await getSiteSecretValue('STEAM_API_KEY');
  if (!apiKey) return null;

  try {
    const res = await fetch(
      `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${apiKey}&steamids=${steamId}`
    );
    if (!res.ok) return null;
    const json = await res.json();
    return json?.response?.players?.[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * Handles the Steam OpenID 2.0 callback: verifies the assertion directly with
 * Steam (`check_authentication`), enriches the profile via the Steam Web API,
 * upserts the player in MongoDB through Prisma, and mints a NextAuth-compatible
 * session cookie -- all using only the Web-standard `fetch` API so this route
 * stays runtime-agnostic (no Node-only OpenID libraries).
 */
export async function GET(req: NextRequest) {
  try {
    return await handleSteamCallback(req);
  } catch (error) {
    console.error('[steam/callback] unhandled error', error);
    const origin = req.nextUrl.origin;
    return NextResponse.redirect(`${origin}/landing?error=steam_unexpected_error`);
  }
}

async function handleSteamCallback(req: NextRequest) {
  // Same reasoning as `steam/route.ts`: derive everything from the real
  // request instead of `NEXTAUTH_URL`. This also fixes the actual reported
  // bug -- Auth.js's own cookie-name logic (`@auth/core`) decides the
  // `__Secure-` prefix from `url.protocol === "https:"` on the *incoming
  // request*, not from `NEXTAUTH_URL`. If `NEXTAUTH_URL` were unset on
  // Vercel, this file used to name the cookie `authjs.session-token`
  // while every HTTPS request is actually served securely, so `auth()`
  // later looked for `__Secure-authjs.session-token`, never found it, and
  // the player looked logged-out right after a successful Steam login.
  const origin = req.nextUrl.origin;
  const isSecureDeployment = req.nextUrl.protocol === 'https:';
  const SESSION_COOKIE = isSecureDeployment ? '__Secure-authjs.session-token' : 'authjs.session-token';
  const params = req.nextUrl.searchParams;

  if (params.get('openid.mode') !== 'id_res') {
    return NextResponse.redirect(`${origin}/landing?error=steam_auth_failed`);
  }

  // The fields we rely on must each appear once and be covered by Steam's signature.
  const signed = (params.get('openid.signed') || '').split(',');
  const trusted = ['claimed_id', 'return_to'].every(
    (key) => signed.includes(key) && params.getAll(`openid.${key}`).length === 1
  );
  if (!trusted) {
    return NextResponse.redirect(`${origin}/landing?error=steam_auth_invalid`);
  }

  const verifyParams = new URLSearchParams(params);
  verifyParams.set('openid.mode', 'check_authentication');

  const verifyRes = await fetch(STEAM_OPENID_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: verifyParams.toString(),
  });
  const verifyBody = await verifyRes.text();

  if (!verifyBody.includes('is_valid:true')) {
    return NextResponse.redirect(`${origin}/landing?error=steam_auth_invalid`);
  }

  const expectedReturnTo = normalizeReturnTo(`${origin}/api/auth/steam/callback`);
  const actualReturnTo = normalizeReturnTo(params.get('openid.return_to') || '');
  if (!expectedReturnTo || !actualReturnTo || actualReturnTo !== expectedReturnTo) {
    return NextResponse.redirect(`${origin}/landing?error=steam_auth_invalid`);
  }

  const claimedId = params.get('openid.claimed_id') || '';
  const match = claimedId.match(STEAM_CLAIMED_ID_REGEX);
  if (!match) {
    return NextResponse.redirect(`${origin}/landing?error=steam_id_missing`);
  }
  const steamId = match[1];

  const profile = await fetchSteamProfile(steamId);
  const username: string = profile?.personaname ?? `Player${steamId.slice(-6)}`;
  const avatarUrl: string = profile?.avatarfull ?? FALLBACK_AVATAR;

  let user;
  try {
    // Upsert through a retrying Prisma helper so a poisoned warm-instance
    // client (Atlas blip / exhausted pool) can reconnect instead of 500'ing.
    user = await withPrismaRetry(async (db) => {
      const promoteAdmin = steamIdsPromotedToAdmin().has(steamId);
      const existingUser = await db.user.findUnique({ where: { steamId } });
      if (existingUser) {
        return db.user.update({
          where: { steamId },
          data: {
            username,
            avatarUrl,
            // Keep boolean flags materialized so Mongo filters match.
            isBanned: existingUser.isBanned ?? false,
            isMuted: existingUser.isMuted ?? false,
            ...(promoteAdmin ? { role: 'admin' } : {}),
          },
        });
      }
      return db.user.create({
        data: {
          steamId,
          username,
          avatarUrl,
          vpCurrency: 0,
          xpProgress: 0,
          kp: 1000,
          currentRank: 'Unranked',
          role: promoteAdmin ? 'admin' : 'player',
          isVip: false,
          isBanned: false,
          isMuted: false,
        },
      });
    });
  } catch (error) {
    console.error('[steam/callback] failed to upsert user', error);
    const errorCode = isTransientDbConnectionError(error)
      ? 'db_unavailable'
      : 'steam_db_error';
    return NextResponse.redirect(`${origin}/landing?error=${errorCode}`);
  }

  if (user.isBanned) {
    return NextResponse.redirect(`${origin}/landing?error=banned`);
  }

  // Bootstrap mission board from templates (non-blocking for login cookie).
  try {
    const { ensurePlayerMissions, processWebsiteAction } = await import(
      '@/lib/progression-actions'
    );
    await runAsTrustedServer(async () => {
      await ensurePlayerMissions(user.id);
      await processWebsiteAction(user.id, 'logins');
    });
  } catch (err) {
    console.error('[steam/callback] progression bootstrap failed', err);
  }

  const sessionToken = await encode({
    token: {
      sub: user.id,
      steamId: user.steamId,
      name: user.username,
      picture: user.avatarUrl,
    },
    secret: process.env.AUTH_SECRET!,
    salt: SESSION_COOKIE,
  });

  const response = NextResponse.redirect(
    steamAuthRedirect(origin, req.cookies.get(KILRUN_AUTH_NEXT_COOKIE)?.value)
  );
  response.cookies.set(SESSION_COOKIE, sessionToken, {
    httpOnly: true,
    secure: isSecureDeployment,
    sameSite: 'lax',
    path: '/',
    maxAge: 30 * 24 * 60 * 60,
  });
  response.cookies.delete('kilrun_auth_next');
  return response;
}
