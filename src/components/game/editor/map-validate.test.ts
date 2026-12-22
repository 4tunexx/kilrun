import { describe, expect, it } from 'vitest';
import { validateMapForPublish } from './map-validate';
import type { EditorEntity, MapDocument } from './map-document';
import { MAP_PUBLISH_MAX_BYTES } from '@/lib/map-publish-limits';

// The client-side publish validator used to only sum embedded data: URL
// bytes (customModelUrl/textureUrl) and only in the Deathrun path — a map
// could have a huge entity count (no embedded assets at all) and pass this
// check, then get rejected by the server's real cap on the FULL serialized
// document with a much less actionable error. This also never ran for
// Horde/Competitive maps at all.

function baseDoc(entities: EditorEntity[] = []): MapDocument {
  return {
    version: 1,
    name: 'Test',
    entities,
    layers: [{ id: 'l1', name: 'Default', visible: true, locked: false }],
    gridSize: 1,
  } as MapDocument;
}

function padEntity(bytes: number): EditorEntity {
  return {
    id: `pad-${Math.random()}`,
    name: 'pad',
    kind: 'prop',
    model: 'floor-square',
    layerId: 'l1',
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    // A field with no special meaning to the validator, just bulk to grow
    // the serialized document past the cap without any embedded data: URL.
    notes: 'x'.repeat(bytes),
  } as unknown as EditorEntity;
}

describe('validateMapForPublish: total publish size (all modes)', () => {
  it('does not flag a small map', () => {
    const issues = validateMapForPublish(baseDoc([padEntity(100)]));
    expect(issues.some((i) => /publish limit/.test(i.message))).toBe(false);
  });

  it('flags a map whose FULL serialized size exceeds the cap even with zero embedded assets', () => {
    // No customModelUrl/textureUrl anywhere — the old Deathrun-only
    // embedded-bytes check would have seen 0 bytes and said nothing.
    const doc = baseDoc([padEntity(MAP_PUBLISH_MAX_BYTES + 50_000)]);
    const issues = validateMapForPublish(doc);
    const hit = issues.find((i) => /publish limit/.test(i.message) && i.level === 'error');
    expect(hit).toBeTruthy();
  });

  it('warns (not errors) when close to but under the cap', () => {
    const targetBytes = Math.floor(MAP_PUBLISH_MAX_BYTES * 0.9);
    const doc = baseDoc([padEntity(targetBytes)]);
    const issues = validateMapForPublish(doc);
    const warn = issues.find((i) => /publish limit/.test(i.message) && i.level === 'warn');
    const error = issues.find((i) => /publish limit/.test(i.message) && i.level === 'error');
    expect(warn).toBeTruthy();
    expect(error).toBeFalsy();
  });

  it('applies to Horde maps too, not just Deathrun', () => {
    const doc = baseDoc([padEntity(MAP_PUBLISH_MAX_BYTES + 50_000)]);
    doc.gameMode = 'horde';
    const issues = validateMapForPublish(doc);
    expect(issues.some((i) => /publish limit/.test(i.message) && i.level === 'error')).toBe(true);
  });

  it('applies to Competitive maps too', () => {
    const doc = baseDoc([padEntity(MAP_PUBLISH_MAX_BYTES + 50_000)]);
    doc.gameMode = 'competitive';
    const issues = validateMapForPublish(doc);
    expect(issues.some((i) => /publish limit/.test(i.message) && i.level === 'error')).toBe(true);
  });
});

describe('validateMapForPublish: Team Deathmatch kill limit', () => {
  const doc = (mode: Record<string, unknown>) =>
    ({ ...baseDoc(), gameMode: 'competitive', modeSettings: { competitive: mode } }) as unknown as MapDocument;

  it('warns when a kill limit is set without respawn', () => {
    const issues = validateMapForPublish(doc({ killLimit: 25, respawnInRound: false }));
    expect(issues.some((i) => /Kill limit is 25/.test(i.message))).toBe(true);
  });

  it('does not warn with respawn on, or with the limit off', () => {
    expect(validateMapForPublish(doc({ killLimit: 25, respawnInRound: true })).some((i) => /Kill limit/.test(i.message))).toBe(false);
    expect(validateMapForPublish(doc({ killLimit: 0 })).some((i) => /Kill limit/.test(i.message))).toBe(false);
  });
});

describe('validateMapForPublish: King of the Hill', () => {
  const zone = { id: 'z1', name: 'Zone', kind: 'control_point', layerId: 'l1', position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] } as unknown as EditorEntity;
  const doc = (entities: EditorEntity[], hillScoreLimit?: number) =>
    ({ ...baseDoc(entities), gameMode: 'competitive', modeSettings: { competitive: { hillScoreLimit } } }) as unknown as MapDocument;

  it('warns when zones exist but no score limit is set', () => {
    expect(validateMapForPublish(doc([zone], 0)).some((i) => /Hill score limit is off/.test(i.message))).toBe(true);
  });
  it('warns when a limit is set with no zone', () => {
    expect(validateMapForPublish(doc([], 100)).some((i) => /no Control point/.test(i.message))).toBe(true);
  });
  it('is quiet when zones and a limit agree', () => {
    expect(validateMapForPublish(doc([zone], 100)).some((i) => /Hill|Control point/.test(i.message))).toBe(false);
  });
});

describe('validateMapForPublish: Capture the Flag', () => {
  const flag = (id: string, team: 'team_a' | 'team_b') =>
    ({ id, name: id, kind: 'ctf_flag', layerId: 'l1', position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], ctfFlag: { team } }) as unknown as EditorEntity;
  const doc = (entities: EditorEntity[], flagCaptureLimit?: number) =>
    ({ ...baseDoc(entities), gameMode: 'competitive', modeSettings: { competitive: { flagCaptureLimit } } }) as unknown as MapDocument;

  it('warns when a team has no flag or two', () => {
    expect(validateMapForPublish(doc([flag('a', 'team_a')], 3)).some((i) => /exactly one flag per team/.test(i.message))).toBe(true);
    expect(validateMapForPublish(doc([flag('a', 'team_a'), flag('a2', 'team_a'), flag('b', 'team_b')], 3)).some((i) => /exactly one flag per team/.test(i.message))).toBe(true);
  });
  it('warns when flags exist without a limit, and a limit without flags', () => {
    expect(validateMapForPublish(doc([flag('a', 'team_a'), flag('b', 'team_b')], 0)).some((i) => /capture limit is off/.test(i.message))).toBe(true);
    expect(validateMapForPublish(doc([], 3)).some((i) => /no CTF flags/.test(i.message))).toBe(true);
  });
  it('is quiet for a proper pair with a limit', () => {
    expect(validateMapForPublish(doc([flag('a', 'team_a'), flag('b', 'team_b')], 3)).some((i) => /flag/i.test(i.message))).toBe(false);
  });
});

describe('validateMapForPublish: trigger zones', () => {
  const zone = (triggerZone: Record<string, unknown>) =>
    ({ id: 'tz', name: 'Heal pad', kind: 'trigger_zone', layerId: 'l1', position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], triggerZone }) as unknown as EditorEntity;
  const check = (z: EditorEntity, mode = 'deathrun') => validateMapForPublish({ ...baseDoc([z]), gameMode: mode } as unknown as MapDocument).map((i) => i.message);

  it('flags an empty message and a zero amount', () => {
    expect(check(zone({ effect: 'message', text: ' ' })).some((m) => /text is empty/.test(m))).toBe(true);
    expect(check(zone({ effect: 'heal', amount: 0, team: 'any' })).some((m) => /does nothing/.test(m))).toBe(true);
  });
  it('flags a team filter in a mode without teams, not in Competitive', () => {
    expect(check(zone({ effect: 'heal', amount: 5, team: 'team_a' })).some((m) => /only Competitive/.test(m))).toBe(true);
    expect(check(zone({ effect: 'heal', amount: 5, team: 'team_a' }), 'competitive').some((m) => /only Competitive/.test(m))).toBe(false);
  });
  it('is quiet for a sane zone', () => {
    expect(check(zone({ effect: 'speed', amount: 1.5, team: 'any' })).some((m) => /Trigger zone/.test(m))).toBe(false);
  });
});

describe('validateMapForPublish: far-from-origin warning', () => {
  const far = (kind: string) => ({ ...padEntity(1), model: 'crate', kind, position: [0, -1000, 0] }) as unknown as EditorEntity;
  const warned = (kind: string) => validateMapForPublish(baseDoc([far(kind)])).some((i) => /far from origin/.test(i.message));

  it('ignores the hidden player avatar, but not a stray prop', () => {
    expect(warned('player')).toBe(false);
    expect(warned('prop')).toBe(true);
  });
});
