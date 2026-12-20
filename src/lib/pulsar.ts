/**
 * Kilrun Pulsar anti-cheat: shared rules between the website, the join token and
 * the Pulsar desktop client (desktop client mirrors HEARTBEAT_INTERVAL_MS).
 *
 * Flow: the player generates a link code in the hub, types it into Pulsar, Pulsar
 * registers and receives a device token, then sends a signed-in heartbeat every
 * HEARTBEAT_INTERVAL_MS with what it found on the PC. A ranked join token carries
 * `pulsar: true` only while the newest heartbeat is fresh and clean.
 */
import { createHash, randomBytes } from 'node:crypto';

export const HEARTBEAT_INTERVAL_MS = 15_000;
/** Ranked is allowed while the last clean heartbeat is younger than this. */
export const HEARTBEAT_TTL_MS = 45_000;
export const LINK_CODE_TTL_MS = 10 * 60_000;
export const MAX_DEVICES_PER_USER = 3;
/** Pulsar builds older than this are refused (bump when the scan rules change). */
export const MIN_PULSAR_VERSION = '0.1.0';

/**
 * Process names (lowercase, no .exe) that mark a PC as unfit for ranked. Served to
 * Pulsar by /api/pulsar/config so the list updates without a new installer.
 * Debuggers and memory editors are the point; general tools are not listed.
 */
export const DEFAULT_PULSAR_BLOCKLIST: string[] = [
  'cheatengine',
  'cheatengine-x86_64',
  'cheatengine-x86_64-sse4-avx2',
  'cheat engine',
  'x64dbg',
  'x32dbg',
  'ollydbg',
  'windbg',
  'ida',
  'ida64',
  'idaq',
  'idaq64',
  'ghidrarun',
  'dnspy',
  'reclass',
  'reclass.net',
  'reclass64',
  'scylla',
  'scylla_x64',
  'extremeinjector',
  'xenos',
  'xenos64',
  'processhacker',
  'artmoney',
  'wemod',
  'autohotkey',
  'httpdebugger',
  'wireshark',
  'fiddler',
  'speedhack',
];

export type PulsarFinding = { kind: 'process' | 'debugger' | 'integrity' | 'other'; detail: string };

export function generateDeviceToken(): string {
  return randomBytes(32).toString('base64url');
}

export function generateLinkCode(): string {
  // 8 chars, no look-alikes (0/O, 1/I).
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(8);
  let out = '';
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

export function normalizeLinkCode(raw: string): string {
  return String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** "0.1.2" >= "0.1.0" */
export function versionAtLeast(version: string, min: string): boolean {
  const a = String(version).split('.').map((n) => parseInt(n, 10) || 0);
  const b = String(min).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return true;
}

export interface HeartbeatReport {
  version: string;
  os: string;
  findings: PulsarFinding[];
  /** Pulsar's own view: scanning is running. A report from a paused scan is refused. */
  scanning: boolean;
}

const KINDS = new Set(['process', 'debugger', 'integrity', 'other']);

/** Coerce an untrusted request body into a bounded report (or null). */
export function parseHeartbeat(body: unknown): HeartbeatReport | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (typeof b.version !== 'string' || b.version.length > 24) return null;
  const rawFindings = Array.isArray(b.findings) ? b.findings.slice(0, 20) : [];
  const findings: PulsarFinding[] = [];
  for (const f of rawFindings) {
    if (!f || typeof f !== 'object') continue;
    const r = f as Record<string, unknown>;
    const kind = typeof r.kind === 'string' && KINDS.has(r.kind) ? (r.kind as PulsarFinding['kind']) : 'other';
    const detail = typeof r.detail === 'string' ? r.detail.slice(0, 80) : '';
    findings.push({ kind, detail });
  }
  return {
    version: b.version,
    os: typeof b.os === 'string' ? b.os.slice(0, 40) : '',
    findings,
    scanning: b.scanning === true,
  };
}

export type PulsarVerdict = 'clean' | 'flagged' | 'outdated' | 'paused';

export function judgeHeartbeat(report: HeartbeatReport): PulsarVerdict {
  if (!versionAtLeast(report.version, MIN_PULSAR_VERSION)) return 'outdated';
  if (!report.scanning) return 'paused';
  return report.findings.length > 0 ? 'flagged' : 'clean';
}

export interface DeviceState {
  revoked: boolean;
  lastSeenAt: Date | null;
  lastStatus: string;
}

/** True while this install counts as "Pulsar on" for ranked. */
export function isDeviceOnline(device: DeviceState, now = Date.now()): boolean {
  if (device.revoked || !device.lastSeenAt) return false;
  if (device.lastStatus !== 'clean') return false;
  return now - device.lastSeenAt.getTime() <= HEARTBEAT_TTL_MS;
}
