import { describe, expect, it } from 'vitest';
import {
  HEARTBEAT_TTL_MS,
  generateLinkCode,
  isDeviceOnline,
  judgeHeartbeat,
  normalizeLinkCode,
  parseHeartbeat,
  versionAtLeast,
} from './pulsar';

describe('pulsar', () => {
  it('compares versions', () => {
    expect(versionAtLeast('0.1.0', '0.1.0')).toBe(true);
    expect(versionAtLeast('0.2.0', '0.1.9')).toBe(true);
    expect(versionAtLeast('0.0.9', '0.1.0')).toBe(false);
  });

  it('makes unambiguous link codes', () => {
    for (let i = 0; i < 50; i++) expect(generateLinkCode()).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(normalizeLinkCode('ab3k-9xyz ')).toBe('AB3K9XYZ');
  });

  it('bounds untrusted reports', () => {
    expect(parseHeartbeat(null)).toBeNull();
    expect(parseHeartbeat({ version: 5 })).toBeNull();
    const r = parseHeartbeat({
      version: '0.2.0',
      scanning: true,
      findings: Array.from({ length: 50 }, () => ({ kind: 'weird', detail: 'x'.repeat(500) })),
    })!;
    expect(r.findings).toHaveLength(20);
    expect(r.findings[0].kind).toBe('other');
    expect(r.findings[0].detail).toHaveLength(80);
  });

  it('judges reports', () => {
    const base = { version: '0.2.0', os: 'windows', findings: [], scanning: true };
    expect(judgeHeartbeat(base)).toBe('clean');
    expect(judgeHeartbeat({ ...base, findings: [{ kind: 'process', detail: 'x64dbg' }] })).toBe('flagged');
    expect(judgeHeartbeat({ ...base, scanning: false })).toBe('paused');
    expect(judgeHeartbeat({ ...base, version: '0.0.1' })).toBe('outdated');
    expect(judgeHeartbeat({ ...base, version: '0.1.9' })).toBe('outdated');
  });

  it('is online only while fresh and clean', () => {
    const now = Date.now();
    const d = { revoked: false, lastSeenAt: new Date(now - 1000), lastStatus: 'clean' };
    expect(isDeviceOnline(d, now)).toBe(true);
    expect(isDeviceOnline({ ...d, lastSeenAt: new Date(now - HEARTBEAT_TTL_MS - 1) }, now)).toBe(false);
    expect(isDeviceOnline({ ...d, lastStatus: 'flagged' }, now)).toBe(false);
    expect(isDeviceOnline({ ...d, revoked: true }, now)).toBe(false);
    expect(isDeviceOnline({ ...d, lastSeenAt: null }, now)).toBe(false);
  });
});
