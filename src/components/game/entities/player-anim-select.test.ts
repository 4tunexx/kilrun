import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolveWeaponStance } from '@shared/weapon-stance';
import { PLAYER_ANIM_SLOTS, resolvePlayerBindings } from '../editor/map-document';
import { GroundMotion, selectPlayerAnim, type AnimSelectInput } from './player-anim-select';
import { resolveWeaponGrip, stanceForWeapon } from './weapon-grip';

const clipNames: string[] = ['pack-anims', 'mixamo-anims'].flatMap((file) =>
  (
    JSON.parse(readFileSync(`public/game/skins/anim/${file}.json`, 'utf8')) as {
      clips: { name: string }[];
    }
  ).clips.map((c) => c.name)
);
const bindings = resolvePlayerBindings(undefined, clipNames);
const has = (slot: keyof typeof bindings) => Boolean(bindings[slot]);

const idle: AnimSelectInput = {
  alive: true,
  stance: 'unarmed',
  moving: false,
  speed: 0,
  fwd: 1,
  right: 0,
  sprint: false,
  grounded: true,
  airMs: 0,
  crouch: false,
  sliding: false,
  flipping: false,
  aiming: false,
  attacking: null,
  reloading: false,
  equipping: false,
  landing: null,
  crouchTransition: null,
};
const select = (over: Partial<AnimSelectInput>) => selectPlayerAnim({ ...idle, ...over }, has);

describe('installed animation set', () => {
  it('binds the new takes to their gameplay slots', () => {
    expect(bindings).toMatchObject({
      walk: 'Walk',
      jog: 'Jog',
      run: 'Sprint',
      crouch: 'Crouch',
      crouch_walk: 'Crouch Walk',
      flip: 'Back Flip',
      heavy_land: 'Heavy Impact',
      reload: 'Reload',
      pistol_idle: 'Pistol Idle',
      pistol_walk: 'Pistol Run',
      pistol_run: 'Sprint',
      rifle_run: 'Sprint',
      rifle_idle: 'Rifle Idle',
      rifle_walk: 'Rifle Walk',
      melee_idle: 'Knife Idle',
      melee_attack: 'Knife Stab',
      slide: 'Slide',
      land: 'Land',
      hit: 'Damage_body',
      rifle_reload: 'Rifle Reload',
      pistol_aim: 'Pistol Aim',
      rifle_aim: 'Rifle Aim',
    });
    // A gun's aim take must never become the empty-handed aim.
    expect(bindings.aim ?? '').not.toMatch(/pistol|rifle/i);
    // The new knife cut is offered for binding, never auto-picked over others.
    expect(clipNames).toContain('Knife Swipe');
    expect(Object.values(bindings)).not.toContain('Knife Swipe');
  });

  it('only binds clips that exist, for slots the editor offers', () => {
    const slots = new Set(PLAYER_ANIM_SLOTS.map((s) => s.id));
    for (const [slot, clip] of Object.entries(bindings).filter(([, name]) => name)) {
      expect(slots.has(slot as never)).toBe(true);
      expect(clipNames).toContain(clip);
    }
  });

  it('upgrades bindings saved before the weapon set, keeping hand picks', () => {
    const old = resolvePlayerBindings({ idle: 'Idle', walk: 'Walk', run: 'Run', die: 'Dance' }, clipNames);
    expect(old).toMatchObject({ walk: 'Walk',
      jog: 'Jog', run: 'Sprint', die: 'Dance', reload: 'Reload' });
  });
});

describe('selectPlayerAnim', () => {
  it('idles in the stance of the held weapon', () => {
    expect(select({ stance: 'pistol' }).base.slot).toBe('pistol_idle');
    expect(select({ stance: 'rifle' }).base.slot).toBe('rifle_idle');
    expect(select({ stance: 'melee' }).base.slot).toBe('melee_idle');
    expect(select({}).base.slot).toBe('idle');
  });

  it('never swings the whole body when firing a gun', () => {
    for (const stance of ['pistol', 'rifle'] as const) {
      const s = select({ stance, attacking: 'attack' });
      expect(s.base.slot).toBe(`${stance}_idle`);
    }
  });

  it('stabs with the full body standing, and with the arms while moving', () => {
    expect(select({ stance: 'melee', attacking: 'attack' }).base.slot).toBe('melee_attack');
    const moving = select({ stance: 'melee', attacking: 'attack', moving: true, speed: 5 });
    expect(moving.base.slot).toBe('jog');
    expect(moving.upper?.slot).toBe('melee_attack');
  });

  it('raises the gun while zoomed in, standing or moving, until a reload', () => {
    for (const stance of ['pistol', 'rifle'] as const) {
      expect(select({ stance, aiming: true }).upper?.slot).toBe(`${stance}_aim`);
      expect(select({ stance, aiming: true, moving: true, speed: 4 }).upper?.slot).toBe(`${stance}_aim`);
      expect(select({ stance, aiming: true, reloading: true }).upper?.slot).toMatch(/reload/);
    }
    expect(select({ stance: 'melee', aiming: true }).upper?.slot).not.toMatch(/_aim/);
    expect(select({ aiming: true }).upper?.slot ?? '').not.toMatch(/_aim/);
  });

  it('keeps the legs running under a reload', () => {
    const s = select({ stance: 'rifle', reloading: true, moving: true, speed: 5 });
    expect(s.base.slot).toBe('jog');
    expect(s.upper?.slot).toBe('rifle_reload');
  });

  it('has its own legs for walking, running and sprinting', () => {
    const at = (speed: number, sprint = false) => select({ moving: true, speed, sprint }).base.slot;
    expect(at(3)).toBe('walk');
    expect(at(5)).toBe('jog');
    expect(at(6.75, true)).toBe('run');
    expect(select({ stance: 'rifle', moving: true, speed: 3 }).base.slot).toBe('rifle_walk');
    expect(select({ stance: 'pistol', moving: true, speed: 3 }).base.slot).toBe('walk');
    expect(select({ stance: 'pistol', moving: true, speed: 5 }).base.slot).toBe('pistol_walk');
  });

  it('has a dedicated Walking Backward take bound to the back slot and plays it on S', () => {
    expect(clipNames).toContain('Walk Back');
    expect(bindings.back).toBe('Walk Back');
    expect(selectPlayerAnim({ ...idle, moving: true, speed: 2, fwd: -1, right: 0 }, has).base.slot).toBe('back');
  });

  it('crouches, backpedals, strafes, lands hard and dies', () => {
    expect(select({ crouch: true, moving: true, speed: 2 }).base.slot).toBe('crouch_walk');
    const back = select({ moving: true, speed: 4, fwd: -1 }).base;
    expect(back.slot === 'back' || back.reverse).toBe(true);
    expect(select({ moving: true, speed: 4, aiming: true, fwd: 0, right: -1 }).base.slot).toBe(
      'strafe_left'
    );
    expect(select({ landing: 'heavy' }).base.slot).toBe('heavy_land');
    expect(select({ alive: false, stance: 'rifle' })).toMatchObject({
      base: { slot: 'die' },
      upper: null,
    });
  });

  it('slides without a walk cycle and lets running carry through a landing', () => {
    const sliding = { sliding: true, moving: true, speed: 8, crouch: true };
    expect(select(sliding).base.slot).toBe('slide');
    expect(selectPlayerAnim({ ...idle, ...sliding }, (s) => s === 'crouch').base.slot).toBe(
      'crouch'
    );
    expect(select({ ...sliding, stance: 'rifle' }).upper).not.toBeNull();
    expect(select({ landing: 'soft' }).base.slot).toBe('land');
    expect(select({ landing: 'soft', moving: true, speed: 5 }).base.slot).toBe('jog');
  });

  it('keeps pistols on their own reload take', () => {
    const withTake = resolvePlayerBindings(undefined, clipNames);
    expect(withTake).toMatchObject({ reload: 'Reload', rifle_reload: 'Rifle Reload' });
    const has = (slot: keyof typeof withTake) => Boolean(withTake[slot]);
    const pick = (stance: 'rifle' | 'pistol') =>
      selectPlayerAnim({ ...idle, stance, reloading: true }, has).upper?.slot;
    expect(pick('rifle')).toBe('rifle_reload');
    expect(pick('pistol')).toBe('reload');
  });

  it('falls back to unarmed on an avatar without weapon takes', () => {
    const s = selectPlayerAnim({ ...idle, stance: 'rifle' }, (slot) => slot === 'idle');
    expect(s).toMatchObject({ base: { slot: 'idle' }, upper: null });
  });
});

describe('GroundMotion', () => {
  it('reads travel relative to the body and ignores teleports', () => {
    const motion = new GroundMotion();
    motion.track(0, 0, 1 / 60);
    for (let i = 1; i <= 60; i++) motion.track(0, -i * (4 / 60), 1 / 60);
    const gait = motion.gait(0, false, 0, 0);
    expect(gait.moving).toBe(true);
    expect(gait.fwd).toBeCloseTo(-1);
    motion.track(500, 500, 1 / 60);
    expect(motion.speed).toBeLessThan(4.1);
  });
});

describe('weapon stance and grip', () => {
  it('derives the stance from the model, with overrides on top', () => {
    expect(resolveWeaponStance({ modelUrl: '/game/weapons/pistol_001.glb' })).toBe('pistol');
    expect(resolveWeaponStance({ modelUrl: '/game/weapons/knife_001.glb' })).toBe('melee');
    expect(resolveWeaponStance({ modelUrl: '/game/weapons/shotgun_001.glb' })).toBe('rifle');
    expect(stanceForWeapon({ modelUrl: '/game/weapons/pistol_001.glb', override: 'rifle' })).toBe(
      'rifle'
    );
    expect(resolveWeaponStance({ kind: 'cosmetic' })).toBe('unarmed');
  });

  it('seats the default hold in the palm and keeps small authored shifts', () => {
    expect(resolveWeaponGrip([-0.3, 0.74, 0.14], 'pistol').seatInPalm).toBe(true);
    const moved = resolveWeaponGrip([-0.3, 0.84, 0.14], 'pistol');
    expect(moved.seatInPalm).toBe(false);
    expect(moved.offset[1]).toBeCloseTo(0.1);
  });
});

describe('bare-handed swings', () => {
  const all = () => true;
  const still = {
    alive: true, stance: 'unarmed' as const, moving: false, speed: 0, fwd: 1, right: 0,
    sprint: false, grounded: true, airMs: 0, crouch: false, sliding: false, flipping: false,
    aiming: false, attacking: 'punch_left' as const, reloading: false, equipping: false,
    landing: null, crouchTransition: null,
  };

  it('take the whole body standing, only the arms on the move', () => {
    expect(selectPlayerAnim(still, all).base.slot).toBe('punch_left');
    const walking = selectPlayerAnim(
      { ...still, moving: true, speed: 3, right: 1, fwd: 0, facingLocked: true },
      all
    );
    expect(walking.base.slot).toBe('strafe_right');
    expect(walking.upper?.slot).toBe('punch_left');
  });

  it('wind up the heavy punch while charging', () => {
    const winding = selectPlayerAnim({ ...still, attacking: null, charging: true }, all);
    expect(winding.upper?.slot).toBe('punch_heavy');
  });
});

describe('wall moves', () => {
  it('binds the three baked takes', () => {
    expect(bindings.wall_climb).toBe('Wall Climb');
    expect(bindings.wall_kick).toBe('Wall Kick');
    expect(bindings.wall_jump).toBe('Wall Jump');
  });

  it('plays the take for each wall action, once, over the whole body', () => {
    const pick = (wallAction: number) =>
      selectPlayerAnim({ ...idle, grounded: false, wallAction }, has).base;
    expect(pick(1)).toMatchObject({ slot: 'wall_climb', loop: false });
    expect(pick(2)).toMatchObject({ slot: 'wall_kick', loop: false });
    expect(pick(3)).toMatchObject({ slot: 'wall_jump', loop: false });
  });
});

describe('power-up cast', () => {
  it('binds the baked take', () => {
    expect(bindings.powerup).toBe('Power Up');
  });

  it('takes the whole body standing still, only the arms on the move', () => {
    const still = selectPlayerAnim({ ...idle, powerupCast: true }, has);
    expect(still.base).toMatchObject({ slot: 'powerup', loop: false, fit: 'powerup' });
    expect(still.upper).toBeNull();

    const running = selectPlayerAnim(
      { ...idle, powerupCast: true, moving: true, speed: 6, sprint: true },
      has
    );
    expect(running.base.slot).not.toBe('powerup');
    expect(running.upper).toMatchObject({ slot: 'powerup', fit: 'powerup' });
  });

  it('is ignored without the cast flag', () => {
    expect(select({}).base.slot).not.toBe('powerup');
  });
});

describe('stopping from a walk, run or sprint', () => {
  it('has the To Stop take bound', () => {
    expect(bindings.to_stop).toBe('To Stop');
  });
  it('plays it once when the move keys are released', () => {
    expect(select({ stopping: true })).toMatchObject({ base: { slot: 'to_stop', loop: false } });
  });
  it('does not play it while still moving, airborne, crouched or sliding', () => {
    expect(select({ stopping: true, moving: true, speed: 5 }).base.slot).not.toBe('to_stop');
    expect(select({ stopping: true, grounded: false, airMs: 100 }).base.slot).not.toBe('to_stop');
    expect(select({ stopping: true, crouch: true }).base.slot).not.toBe('to_stop');
    expect(select({ stopping: true, sliding: true }).base.slot).not.toBe('to_stop');
  });
  it('idles normally when not stopping', () => {
    expect(select({}).base.slot).toBe('idle');
  });
});

describe('fly and grapple takes', () => {
  it('binds each to its own take, and keeps heavy landing on Heavy Impact', () => {
    expect(bindings.fly).toBe('Fly');
    expect(bindings.fly_land).toBe('Fly Land');
    expect(bindings.grapple).toBe('Grapple');
    expect(bindings.grapple_land).toBe('Grapple Land');
    expect(bindings.heavy_land).toBe('Heavy Impact');
  });
  it('holds the fly pose in the air and the rope pose while grappling', () => {
    expect(select({ flying: true, grounded: false, airMs: 300 }).base).toMatchObject({ slot: 'fly', loop: false });
    expect(select({ grappling: true, grounded: false, airMs: 300 }).base).toMatchObject({ slot: 'grapple', loop: false });
  });
  it('lands hard after flying and softly out of a swing, when standing still', () => {
    expect(select({ landing: 'fly' }).base.slot).toBe('fly_land');
    expect(select({ landing: 'grapple' }).base.slot).toBe('grapple_land');
  });
  it('does not freeze a runner on those touchdowns', () => {
    expect(select({ landing: 'fly', moving: true, speed: 5 }).base.slot).not.toBe('fly_land');
    expect(select({ landing: 'grapple', moving: true, speed: 5 }).base.slot).not.toBe('grapple_land');
  });
});

describe('power poses are full body', () => {
  it('flying with a weapon drawn has no upper layer', () => {
    const r = select({ flying: true, grounded: false, airMs: 300, stance: 'melee' });
    expect(r.base).toMatchObject({ slot: 'fly' });
    expect(r.upper).toBeNull();
  });
});

describe('whole-body clips ignore the weapon layer', () => {
  it('slam leap, fly landing and grapple landing with a weapon drawn', () => {
    expect(select({ slam: 'leap', grounded: false, airMs: 300, stance: 'melee' }).upper).toBeNull();
    expect(select({ landing: 'fly', grounded: true, stance: 'melee' }).upper).toBeNull();
    expect(select({ landing: 'grapple', grounded: true, stance: 'melee' }).upper).toBeNull();
  });
});
