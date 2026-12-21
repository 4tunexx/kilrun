import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { suggestPlayerBindings } from '@/components/game/editor/map-document';

const names = (f: string): string[] =>
  (JSON.parse(readFileSync(`public/game/skins/anim/${f}`, 'utf8')).clips as { name: string }[]).map((c) => c.name);
const ALL = [...names('mixamo-anims.json'), ...names('pack-anims.json')];

describe('shipped animation packs bind every power and combat slot', () => {
  const b = suggestPlayerBindings(ALL) as Record<string, string | undefined>;
  const expected: Record<string, RegExp> = {
    fly: /^Fly$/,
    fly_land: /^Fly Land$/,
    grapple: /^Grapple$/,
    grapple_land: /^Grapple Land$/,
    jump_attack: /^Jump Attack$/,
    flip: /Back Flip/,
    powerup: /^Power Up$/,
    heavy_land: /^Heavy Impact$/,
    inspect: /^Inspect$/,
    wall_kick: /^Wall Kick$/,
    wall_jump: /^Wall Jump$/,
    wall_climb: /^Wall Climb$/,
    wall_run_left: /^Wall Run Left$/,
    wall_run_right: /^Wall Run Right$/,
    slide: /^Slide$/,
    to_stop: /^To Stop$/,
    pistol_idle: /^Pistol Idle$/,
    rifle_idle: /^Rifle Idle$/,
    melee_idle: /^Knife Idle$/,
    melee_attack: /^Knife Stab$/,
    reload: /Reload/,
    die: /Death/i,
  };
  for (const [slot, re] of Object.entries(expected)) {
    it(`${slot} binds to a matching clip`, () => {
      expect(b[slot], `${slot} unbound`).toBeTruthy();
      expect(b[slot]!, `${slot} -> ${b[slot]}`).toMatch(re);
    });
  }
  it('a plain landing never steals a power landing clip', () => {
    expect(b.land).not.toMatch(/Fly|Grapple|Heavy/);
  });
  it('the Fly clip holds a pose (no root motion needed) and a non-looping hold exists', () => {
    const j = JSON.parse(readFileSync('public/game/skins/anim/mixamo-anims.json', 'utf8')).clips as { name: string; loop: boolean }[];
    expect(j.find((c) => c.name === 'Fly')?.loop).toBe(false);
  });
});
