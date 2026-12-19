export type KilrunEngineEnv = 'local' | 'production';

declare global {
  interface Window {
    __KILRUN_ENGINE__?: boolean;
    __KILRUN_ENGINE_VERSION__?: string;
    __KILRUN_PLATFORM_URL__?: string;
    __TAURI_INTERNALS__?: unknown;
  }
}

/**
 * The Engine's own UI is served from the app (tauri.localhost) or its dev server;
 * the live website opened inside the Kilrun game exe is a Tauri window too, but it
 * is the website, not the Engine.
 */
function isEngineOrigin(): boolean {
  const { hostname, port } = window.location;
  return hostname === 'tauri.localhost' || port === '1420';
}

/** True when the UI is running inside Kilrun Engine.exe (Tauri WebView). */
export function isKilrunEngineDesktop(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.__KILRUN_ENGINE__ || (window.__TAURI_INTERNALS__ && isEngineOrigin()));
}

export function isWindowsClient(): boolean {
  if (typeof navigator === 'undefined') return false;
  const uaData = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData;
  if (uaData?.platform) return /Win/i.test(uaData.platform);
  return /Windows/i.test(navigator.userAgent) || /Win32|Win64/.test(navigator.platform);
}

/**
 * Platform origin the Engine should talk to. Never invent hosts — local is
 * the current page on localhost, production is the current page origin (or
 * NEXT_PUBLIC_SITE_URL when that is a full URL).
 */
export function resolvePlatformOrigin(): string {
  if (typeof window !== 'undefined' && window.__KILRUN_PLATFORM_URL__) {
    return window.__KILRUN_PLATFORM_URL__.replace(/\/$/, '');
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    const origin = window.location.origin.replace(/\/$/, '');
    if (!/tauri\.localhost/i.test(origin)) return origin;
  }
  const fromEnv = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '');
  if (fromEnv) return fromEnv;
  if (typeof window !== 'undefined' && isKilrunEngineDesktop()) {
    return 'https://kilrun.vercel.app';
  }
  return 'http://localhost:3000';
}

/** Same-origin path in the browser; live-site URL inside Kilrun Engine.exe. */
export function publicSiteUrl(path: string): string {
  const p = path.startsWith('/') ? path : `/${path}`;
  if (!isKilrunEngineDesktop()) return p;
  return `${resolvePlatformOrigin()}${p}`;
}

/**
 * Keep website-relative asset URLs working in the Engine WebView. Leave
 * `/game/...` paths alone — those ship inside the exe.
 */
export function absolutizeSiteAssetUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  if (!isKilrunEngineDesktop()) return url;
  if (url.startsWith('/game/') || url.startsWith('game/')) return url;
  const origin = resolvePlatformOrigin();
  return `${origin}${url.startsWith('/') ? url : `/${url}`}`;
}

export function detectEngineEnv(): KilrunEngineEnv {
  if (typeof window === 'undefined') return 'local';
  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1') return 'local';
  return 'production';
}

export function gameServerUrlHint(): string {
  return process.env.NEXT_PUBLIC_GAME_SERVER_URL || 'ws://localhost:2567';
}
