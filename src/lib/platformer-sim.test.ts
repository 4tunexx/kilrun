import { describe, expect, it } from 'vitest';
import {
  createSimScratch,
  stepPlatformer,
  type SimBody,
  type SimPad,
} from './platformer-sim';

const bounds = { minX: -20, maxX: 20, minY: -20, maxY: 20 };

function groundedBody(over: Partial<SimBody> = {}): SimBody {
  return {
    x: 0,
    y: 0,
    z: 0,
    vz: 0,
    isGrounded: true,
    energy: 100,
    ...over,
  };
}

const floor: SimPad = { x: 0, y: 0, z: 0, width: 6, depth: 6, kind: 'solid', height: 0.25, topOnly: true };

describe('stepPlatformer (Foundry feel)', () => {
  const run = { moveX: 1, moveY: 0, jumpPressed: false, sprint: true, crouch: false };

  it('ends a slide on time even with the key still held', () => {
    const body = groundedBody();
    const scratch = createSimScratch();
    const opts = { slideDurationMs: 400, slideCooldownMs: 1000 };
    const held = { ...run, slidePressed: true };
    stepPlatformer(body, held, 1 / 30, [floor], scratch, bounds, opts);
    expect(scratch.slideMs).toBeGreaterThan(0);
    for (let i = 0; i < 20; i++) stepPlatformer(body, held, 1 / 30, [floor], scratch, bounds, opts);
    expect(scratch.slideMs).toBe(0);
  });

  it('back flips away from the body, not the camera', () => {
    const body = groundedBody();
    const scratch = createSimScratch();
    const flip = { ...run, moveX: 0, sprint: false, flipPressed: true, cameraYaw: Math.PI, facingYaw: 0 };
    stepPlatformer(body, flip, 1 / 30, [floor], scratch, bounds);
    expect(body.x).toBeLessThan(0);
  });

  const tall: SimPad = { x: 0, y: 1, z: 8, width: 36, depth: 1, kind: 'solid', height: 10 };

  /** Mash jump against a wall for four seconds and report the highest point. */
  function mashJump(doubleJumpEnabled: boolean) {
    const body = groundedBody({ y: 0.1 });
    const scratch = createSimScratch();
    let peak = 0;
    for (let i = 0; i < 100; i++) {
      const step = { ...run, moveX: 0.2, moveY: 1, sprint: false, jumpPressed: i % 6 < 3 };
      stepPlatformer(body, step, 1 / 60, [floor, tall], scratch, bounds, { doubleJumpEnabled });
      peak = Math.max(peak, body.z);
    }
    return peak;
  }

  it('gets no extra jumps from a wall', () => {
    expect(mashJump(false)).toBeLessThan(3);
    expect(mashJump(true)).toBeLessThan(5);
  });

  // The wall is on the left (+y) of a run along +x, so it is forward + left.
  const alongWall = { ...run, moveX: 1, moveY: 1, sprint: false, cameraYaw: 0 };
  const wall: SimPad = { x: 0, y: 1, z: 6, width: 400, depth: 1, kind: 'solid', height: 8 };
  const world = [{ ...floor, width: 400 }, wall];
  const wide = { ...bounds, minX: -200, maxX: 200 };

  it('starts a wall run from the ground with forward + the wall side + jump', () => {
    const body = groundedBody({ y: 0.1 });
    const scratch = createSimScratch();
    stepPlatformer(body, { ...alongWall, jumpPressed: false }, 1 / 60, world, scratch, wide);
    stepPlatformer(body, { ...alongWall, jumpPressed: true }, 1 / 60, world, scratch, wide);
    expect(scratch.wallRunMs).toBeGreaterThan(0);
    expect(scratch.wallRunSide).not.toBe(0);
  });

  it('keeps running while the keys stay held, until the energy runs out', () => {
    const body = groundedBody({ y: 0.1 });
    const scratch = createSimScratch();
    stepPlatformer(body, { ...alongWall, jumpPressed: false }, 1 / 60, world, scratch, wide);
    let ranTicks = 0;
    let lowest = 9;
    for (let i = 0; i < 1200 && (i === 0 || scratch.wallRunMs > 0); i++) {
      stepPlatformer(body, { ...alongWall, jumpPressed: i === 0 }, 1 / 60, world, scratch, wide);
      if (scratch.wallRunMs > 0) ranTicks++;
      lowest = Math.min(lowest, body.z);
    }
    expect(ranTicks).toBeGreaterThan(120);
    expect(body.energy).toBeLessThan(10);
    expect(lowest).toBeGreaterThan(-0.1);
  });

  it('drops without a leap when a key is let go', () => {
    const body = groundedBody({ y: 0.1 });
    const scratch = createSimScratch();
    stepPlatformer(body, { ...alongWall, jumpPressed: false }, 1 / 60, world, scratch, wide);
    for (let i = 0; i < 20; i++) stepPlatformer(body, { ...alongWall, jumpPressed: i === 0 }, 1 / 60, world, scratch, wide);
    expect(scratch.wallRunMs).toBeGreaterThan(0);
    // W released.
    stepPlatformer(body, { ...alongWall, moveX: 0, moveY: 1, jumpPressed: false }, 1 / 60, world, scratch, wide);
    expect(scratch.wallRunMs).toBe(0);
    expect(body.vz).toBeLessThan(3);
  });

  it('kicks off away from the wall when jump is pressed again', () => {
    const body = groundedBody({ y: 0.1 });
    const scratch = createSimScratch();
    stepPlatformer(body, { ...alongWall, jumpPressed: false }, 1 / 60, world, scratch, wide);
    for (let i = 0; i < 20; i++) stepPlatformer(body, { ...alongWall, jumpPressed: i === 0 }, 1 / 60, world, scratch, wide);
    stepPlatformer(body, { ...alongWall, jumpPressed: false }, 1 / 60, world, scratch, wide);
    const outBefore = body.y;
    stepPlatformer(body, { ...alongWall, jumpPressed: true }, 1 / 60, world, scratch, wide);
    expect(scratch.wallRunMs).toBe(0);
    expect(body.vz).toBeGreaterThan(3);
    expect(body.y).toBeLessThan(outBefore);
  });

  it('does not run without the side key', () => {
    const body = groundedBody({ y: 0.1 });
    const scratch = createSimScratch();
    const forwardOnly = { ...alongWall, moveY: 0 };
    stepPlatformer(body, { ...forwardOnly, jumpPressed: false }, 1 / 60, world, scratch, wide);
    stepPlatformer(body, { ...forwardOnly, jumpPressed: true }, 1 / 60, world, scratch, wide);
    expect(scratch.wallRunMs).toBe(0);
  });

  it('jumps with coyote after walking off a ledge', () => {
    const body = groundedBody();
    const scratch = createSimScratch();
    stepPlatformer(
      body,
      { moveX: 0, moveY: 0, jumpPressed: false, sprint: false, crouch: false },
      1 / 30,
      [floor],
      scratch,
      bounds
    );
    expect(body.isGrounded).toBe(true);

    body.x = 5;
    stepPlatformer(
      body,
      { moveX: 1, moveY: 0, jumpPressed: false, sprint: false, crouch: false },
      1 / 30,
      [floor],
      scratch,
      bounds
    );
    stepPlatformer(
      body,
      { moveX: 0, moveY: 0, jumpPressed: true, sprint: false, crouch: false },
      1 / 30,
      [floor],
      scratch,
      bounds
    );
    expect(body.vz).toBeGreaterThan(5);
    expect(body.isGrounded).toBe(false);
  });

  it('double-jumps in air (Foundry jump_count === 1)', () => {
    const body = groundedBody();
    const scratch = createSimScratch();
    stepPlatformer(
      body,
      { moveX: 0, moveY: 0, jumpPressed: true, sprint: false, crouch: false },
      1 / 30,
      [floor],
      scratch,
      bounds
    );
    expect(body.vz).toBeCloseTo(10 - 20 / 30, 5);
    expect(scratch.jumpCount).toBe(1);
    // Release then press again for double jump
    stepPlatformer(
      body,
      { moveX: 0, moveY: 0, jumpPressed: false, sprint: false, crouch: false },
      1 / 60,
      [floor],
      scratch,
      bounds
    );
    stepPlatformer(
      body,
      { moveX: 0, moveY: 0, jumpPressed: true, sprint: false, crouch: false },
      1 / 60,
      [floor],
      scratch,
      bounds
    );
    // Double-jump sets 8, then same-frame gravity applies (GRAVITY=20).
    expect(body.vz).toBeCloseTo(8 - 20 / 60, 5);
    expect(scratch.jumpCount).toBe(2);
  });

  it('pulls feet back onto a pad when barely past the capsule rim', () => {
    const body = groundedBody({ x: 3.08, y: 0, z: 0.05 });
    const scratch = createSimScratch();
    stepPlatformer(
      body,
      { moveX: 0, moveY: 0, jumpPressed: false, sprint: false, crouch: false },
      1 / 30,
      [floor],
      scratch,
      bounds
    );
    expect(body.isGrounded).toBe(true);
    expect(Math.abs(body.x)).toBeLessThan(3.4);
  });

  it('stops at thin solid wall surface + capsule radius (not an inflated gap)', () => {
    const wall: SimPad = {
      x: 2,
      y: 0,
      z: 3,
      width: 0.2,
      depth: 4,
      height: 3,
      kind: 'solid',
    };
    const body = groundedBody({ x: 2.6, y: 0, z: 0 });
    const scratch = createSimScratch();
    // Walk into the wall for several frames
    for (let i = 0; i < 20; i++) {
      stepPlatformer(
        body,
        { moveX: -1, moveY: 0, jumpPressed: false, sprint: false, crouch: false },
        1 / 30,
        [floor, wall],
        scratch,
        bounds
      );
    }
    // Wall surface at x=2.1; capsule radius 0.35 → center rests at ~2.45
    expect(body.x).toBeCloseTo(2.35, 2);
    // Must be able to stand closer than the old inflated 0.35-thick pad + 0.4 radius (~2.575)
    expect(body.x).toBeLessThan(2.5);
  });

  it('auto-steps onto a short solid slab without jumping (curb-height, <= LAND_STEP_CLIMB)', () => {
    // Regression: a plain Solid prop short enough to count as a step (a
    // slab, a low crate) must be walkable straight onto, not blocked like a
    // wall requiring a jump. Only pads explicitly flagged topOnly used to
    // get this treatment — any other solid, no matter how short, blocked
    // sideways at every height and forced a jump.
    const slab: SimPad = { x: 2, y: 0, z: 0.4, width: 2, depth: 2, height: 0.4, kind: 'solid' };
    const body = groundedBody({ x: 0, y: 0, z: 0 });
    const scratch = createSimScratch();
    // Stop once atop the slab (x~2), well before walking off its far edge
    // (~3.35) — this test is about the step-up, not edge-of-map falling.
    for (let i = 0; i < 15; i++) {
      stepPlatformer(
        body,
        { moveX: 1, moveY: 0, jumpPressed: false, sprint: false, crouch: false },
        1 / 30,
        [floor, slab],
        scratch,
        bounds
      );
    }
    // Walked up onto the slab's top, not stopped at its side face.
    expect(body.x).toBeGreaterThan(1.2);
    expect(body.isGrounded).toBe(true);
    expect(body.z).toBeCloseTo(0.4, 1);
  });

  it('still blocks a solid taller than LAND_STEP_CLIMB — must be jumped, not walked up', () => {
    const tallBlock: SimPad = { x: 2, y: 0, z: 1.2, width: 2, depth: 2, height: 1.2, kind: 'solid' };
    const body = groundedBody({ x: 0, y: 0, z: 0 });
    const scratch = createSimScratch();
    for (let i = 0; i < 40; i++) {
      stepPlatformer(
        body,
        { moveX: 1, moveY: 0, jumpPressed: false, sprint: false, crouch: false },
        1 / 30,
        [floor, tallBlock],
        scratch,
        bounds
      );
    }
    // Stopped at the block's side face (x=1, plus capsule radius), still on the ground floor.
    expect(body.x).toBeLessThan(1.4);
    expect(body.z).toBeCloseTo(0, 1);
  });

  it('respects rotYaw for OBB wall collision (parity with server platforms.ts)', () => {
    const bigFloor: SimPad = { x: 0, y: 0, z: 0, width: 20, depth: 20, kind: 'solid', height: 0.25, topOnly: true };
    // Same thin/wide wall as the unrotated test above, but rotated 90° — the
    // 4-unit depth now spans world X instead of the 0.2-unit width. Before
    // this fix, Play Test ignored rotYaw entirely and would have let the
    // player walk to the old (unrotated) thin-wall surface — a real map
    // built with an angled wall collided differently in Play Test than in
    // the live match, which uses server/src/sim/platforms.ts's OBB math.
    const rotatedWall: SimPad = {
      x: 2,
      y: 0,
      z: 3,
      width: 0.2,
      depth: 4,
      height: 3,
      kind: 'solid',
      rotYaw: Math.PI / 2,
    };
    const body = groundedBody({ x: 8, y: 0, z: 0 });
    const scratch = createSimScratch();
    for (let i = 0; i < 60; i++) {
      stepPlatformer(
        body,
        { moveX: -1, moveY: 0, jumpPressed: false, sprint: false, crouch: false },
        1 / 30,
        [bigFloor, rotatedWall],
        scratch,
        bounds
      );
    }
    // Rotated surface at x = wall.x + depth/2 = 4, plus the body radius 0.25.
    expect(body.x).toBeCloseTo(4.25, 1);
    expect(body.x).toBeGreaterThan(4);
  });

  it('applies constant Foundry gravity (no apex hang)', () => {
    const body = groundedBody({ z: 2, vz: 1, isGrounded: false });
    const scratch = createSimScratch();
    scratch.jumpCount = 1;
    scratch.coyoteMs = 0;
    const vzBefore = body.vz;
    stepPlatformer(
      body,
      { moveX: 0, moveY: 0, jumpPressed: false, sprint: false, crouch: false },
      1 / 60,
      [floor],
      scratch,
      bounds
    );
    // gravity 20 * dt ≈ 0.333
    expect(vzBefore - body.vz).toBeCloseTo(20 / 60, 2);
  });

  it('slide (crouch while sprinting) boosts speed when enabled, no-ops when not', () => {
    const physOpts = {
      slideEnabled: true,
      slideMult: 2.2,
      slideDurationMs: 600,
      slideCooldownMs: 1000,
    };

    // Enabled: sprinting forward, then a slide-key *edge* while still
    // sprinting triggers a slide burst well above plain sprint speed.
    const body = groundedBody();
    const scratch = createSimScratch();
    stepPlatformer(
      body,
      { moveX: 1, moveY: 0, jumpPressed: false, sprint: true, crouch: false, slidePressed: false },
      1 / 30,
      [floor],
      scratch,
      bounds,
      physOpts
    );
    stepPlatformer(
      body,
      { moveX: 1, moveY: 0, jumpPressed: false, sprint: true, crouch: false, slidePressed: true },
      1 / 30,
      [floor],
      scratch,
      bounds,
      physOpts
    );
    expect(scratch.velX).toBeCloseTo(5 * 2.2, 5);
    expect(scratch.slideMs).toBeGreaterThan(0);

    // Cooldown gates an immediate retrigger even if the slide key is released/re-pressed.
    scratch.slideMs = 0;
    scratch.slideCooldownMs = 500;
    stepPlatformer(
      body,
      { moveX: 1, moveY: 0, jumpPressed: false, sprint: true, crouch: false, slidePressed: false },
      1 / 30,
      [floor],
      scratch,
      bounds,
      physOpts
    );
    stepPlatformer(
      body,
      { moveX: 1, moveY: 0, jumpPressed: false, sprint: true, crouch: false, slidePressed: true },
      1 / 30,
      [floor],
      scratch,
      bounds,
      physOpts
    );
    expect(scratch.slideMs).toBe(0);

    // Disabled (default): the same crouch-while-sprinting input is plain
    // crouch-reduced speed, matching pre-existing behavior exactly.
    const plainBody = groundedBody();
    const plainScratch = createSimScratch();
    stepPlatformer(
      plainBody,
      { moveX: 1, moveY: 0, jumpPressed: false, sprint: true, crouch: false },
      1 / 30,
      [floor],
      plainScratch,
      bounds,
      { slideEnabled: false }
    );
    stepPlatformer(
      plainBody,
      { moveX: 1, moveY: 0, jumpPressed: false, sprint: true, crouch: true },
      1 / 30,
      [floor],
      plainScratch,
      bounds,
      { slideEnabled: false }
    );
    expect(plainScratch.velX).toBeCloseTo(5 * 0.275, 5);
    // Crouch while sprinting also triggers slide
    const crouchSlideBody = groundedBody();
    const crouchSlideScratch = createSimScratch();
    stepPlatformer(
      crouchSlideBody,
      { moveX: 1, moveY: 0, jumpPressed: false, sprint: true, crouch: false },
      1 / 30,
      [floor],
      crouchSlideScratch,
      bounds,
      physOpts
    );
    stepPlatformer(
      crouchSlideBody,
      { moveX: 1, moveY: 0, jumpPressed: false, sprint: true, crouch: true },
      1 / 30,
      [floor],
      crouchSlideScratch,
      bounds,
      physOpts
    );
    expect(crouchSlideScratch.velX).toBeCloseTo(5 * 2.2, 5);
    expect(crouchSlideScratch.slideMs).toBeGreaterThan(0);
  });

  it('cancels a slide on jump', () => {
    const physOpts = {
      slideEnabled: true,
      slideMult: 2.2,
      slideDurationMs: 400,
      slideCooldownMs: 1000,
    };
    const body = groundedBody();
    const scratch = createSimScratch();
    const sprintFwd = {
      moveX: 1,
      moveY: 0,
      jumpPressed: false,
      sprint: true,
      crouch: false,
      slidePressed: false,
    };
    stepPlatformer(body, sprintFwd, 1 / 30, [floor], scratch, bounds, physOpts);
    stepPlatformer(
      body,
      { ...sprintFwd, slidePressed: true },
      1 / 30,
      [floor],
      scratch,
      bounds,
      physOpts
    );
    expect(scratch.slideMs).toBeGreaterThan(0);

    stepPlatformer(
      body,
      { ...sprintFwd, slidePressed: true, jumpPressed: true },
      1 / 30,
      [floor],
      scratch,
      bounds,
      physOpts
    );
    expect(scratch.slideMs).toBe(0);
    expect(body.vz).toBeGreaterThan(0);
  });

  it('jumps when jump key (Space) is pressed', () => {
    const body = groundedBody();
    const scratch = createSimScratch();
    stepPlatformer(
      body,
      { moveX: 0, moveY: 0, jumpPressed: true, sprint: false, crouch: false },
      1 / 30,
      [floor],
      scratch,
      bounds
    );
    expect(body.vz).toBeGreaterThan(0);
    expect(body.isGrounded).toBe(false);
  });

  it('sets horizontal velocity directly to wish * speed', () => {
    const body = groundedBody();
    const scratch = createSimScratch();
    stepPlatformer(
      body,
      { moveX: 1, moveY: 0, jumpPressed: false, sprint: false, crouch: false },
      1 / 30,
      [floor],
      scratch,
      bounds
    );
    expect(scratch.velX).toBeCloseTo(5, 5);
    expect(body.x).toBeCloseTo(5 / 30, 2);
  });

  it('deals landing fall damage above FALL_DAMAGE_SPEED, reduced by fallDamageReduction', () => {
    const body = groundedBody({ z: 0.15, vz: -20, isGrounded: false });
    const scratch = createSimScratch();
    scratch.coyoteMs = 0;
    scratch.jumpCount = 1;
    scratch.minAirVz = -20;
    stepPlatformer(
      body,
      { moveX: 0, moveY: 0, jumpPressed: false, sprint: false, crouch: false },
      1 / 30,
      [floor],
      scratch,
      bounds
    );
    expect(body.isGrounded).toBe(true);
    // excess = 20 - 14 = 6; 6 * 8 = 48
    expect(scratch.fallDamageThisTick).toBeCloseTo(48, 5);

    const body2 = groundedBody({ z: 0.15, vz: -20, isGrounded: false });
    const scratch2 = createSimScratch();
    scratch2.coyoteMs = 0;
    scratch2.jumpCount = 1;
    scratch2.minAirVz = -20;
    stepPlatformer(
      body2,
      { moveX: 0, moveY: 0, jumpPressed: false, sprint: false, crouch: false },
      1 / 30,
      [floor],
      scratch2,
      bounds,
      { fallDamageReduction: 0.5 }
    );
    expect(scratch2.fallDamageThisTick).toBeCloseTo(24, 5);
  });

  it('consumes extraAirJumps after the normal double jump', () => {
    const body = groundedBody();
    const scratch = createSimScratch();
    scratch.extraAirJumps = 1;
    stepPlatformer(
      body,
      { moveX: 0, moveY: 0, jumpPressed: true, sprint: false, crouch: false },
      1 / 30,
      [floor],
      scratch,
      bounds
    );
    expect(scratch.jumpCount).toBe(1);
    stepPlatformer(
      body,
      { moveX: 0, moveY: 0, jumpPressed: false, sprint: false, crouch: false },
      1 / 60,
      [floor],
      scratch,
      bounds
    );
    stepPlatformer(
      body,
      { moveX: 0, moveY: 0, jumpPressed: true, sprint: false, crouch: false },
      1 / 60,
      [floor],
      scratch,
      bounds
    );
    expect(scratch.jumpCount).toBe(2);
    expect(scratch.extraAirJumps).toBe(1);
    stepPlatformer(
      body,
      { moveX: 0, moveY: 0, jumpPressed: false, sprint: false, crouch: false },
      1 / 60,
      [floor],
      scratch,
      bounds
    );
    stepPlatformer(
      body,
      { moveX: 0, moveY: 0, jumpPressed: true, sprint: false, crouch: false },
      1 / 60,
      [floor],
      scratch,
      bounds
    );
    expect(scratch.jumpCount).toBe(2);
    expect(scratch.extraAirJumps).toBe(0);
    expect(body.vz).toBeCloseTo(8 - 20 / 60, 5);
  });

  it('lets the player walk through an open doorControlled pad', () => {
    const door: SimPad = {
      x: 1.2,
      y: 0,
      z: 1.1,
      width: 0.35,
      depth: 3,
      height: 2.2,
      kind: 'solid',
      doorControlled: true,
      open: false,
    };
    const closed = groundedBody({ x: 0, y: 0, z: 0 });
    const scratchClosed = createSimScratch();
    for (let i = 0; i < 20; i++) {
      stepPlatformer(
        closed,
        { moveX: 1, moveY: 0, jumpPressed: false, sprint: false, crouch: false },
        1 / 30,
        [floor, door],
        scratchClosed,
        bounds
      );
    }
    expect(closed.x).toBeLessThan(1.0);

    door.open = true;
    const opened = groundedBody({ x: 0, y: 0, z: 0 });
    const scratchOpen = createSimScratch();
    for (let i = 0; i < 20; i++) {
      stepPlatformer(
        opened,
        { moveX: 1, moveY: 0, jumpPressed: false, sprint: false, crouch: false },
        1 / 30,
        [floor, door],
        scratchOpen,
        bounds
      );
    }
    expect(opened.x).toBeGreaterThan(1.2);
  });

  it('lets the player walk through an fxHidden pad', () => {
    const wall: SimPad = {
      x: 1.2,
      y: 0,
      z: 1.1,
      width: 0.35,
      depth: 3,
      height: 2.2,
      kind: 'solid',
      fxHidden: false,
    };
    const blocked = groundedBody({ x: 0, y: 0, z: 0 });
    const scratchBlocked = createSimScratch();
    for (let i = 0; i < 20; i++) {
      stepPlatformer(
        blocked,
        { moveX: 1, moveY: 0, jumpPressed: false, sprint: false, crouch: false },
        1 / 30,
        [floor, wall],
        scratchBlocked,
        bounds
      );
    }
    expect(blocked.x).toBeLessThan(1.0);

    wall.fxHidden = true;
    const ghost = groundedBody({ x: 0, y: 0, z: 0 });
    const scratchGhost = createSimScratch();
    for (let i = 0; i < 20; i++) {
      stepPlatformer(
        ghost,
        { moveX: 1, moveY: 0, jumpPressed: false, sprint: false, crouch: false },
        1 / 30,
        [floor, wall],
        scratchGhost,
        bounds
      );
    }
    expect(ghost.x).toBeGreaterThan(1.2);
  });
});

describe('walk, run and sprint', () => {
  const after = (over: { walk?: boolean; sprint?: boolean }, energy = 100) => {
    const body = { x: 0, y: 0, z: 0, vz: 0, isGrounded: true, energy };
    const scratch = createSimScratch();
    scratch.exhausted = energy <= 0;
    for (let i = 0; i < 30; i++) {
      stepPlatformer(
        body,
        { moveX: 1, moveY: 0, jumpPressed: false, sprint: false, crouch: false, ...over },
        1 / 30,
        [{ x: 0, y: 0, z: -1, width: 200, depth: 200, height: 1, kind: 'solid' }],
        scratch,
        { minX: -100, maxX: 100, minY: -100, maxY: 100 }
      );
    }
    return body;
  };

  it('moves faster and spends more energy with each gait', () => {
    const walk = after({ walk: true }, 50);
    const run = after({ walk: false }, 50);
    const sprint = after({ sprint: true }, 50);
    expect(run.x).toBeGreaterThan(walk.x * 1.4);
    expect(sprint.x).toBeGreaterThan(run.x * 1.2);
    expect(walk.energy).toBeGreaterThan(50);
    expect(run.energy).toBeLessThan(50);
    expect(sprint.energy).toBeLessThan(run.energy);
  });

  it('can only walk when out of energy', () => {
    expect(after({ sprint: true }, 0).x).toBeCloseTo(after({ walk: true }, 0).x, 1);
  });
});

describe('wall climb, wall kick', () => {
  const bounds2 = { minX: -40, maxX: 40, minY: -40, maxY: 40 };
  const ground: SimPad = { x: 0, y: 0, z: 0, width: 80, depth: 80, kind: 'solid', height: 0.25, topOnly: true };
  /** A wall across the way at x = 3, `top` high. */
  const wallOf = (top: number): SimPad => ({ x: 3, y: 0, z: top, width: 1, depth: 20, kind: 'solid', height: top });
  const sprint = { moveX: 1, moveY: 0, jumpPressed: false, sprint: true, crouch: false, cameraYaw: 0 };

  function runInto(top: number, ticks: number, jumpAt = -1) {
    const body: SimBody = { x: 0, y: 0, z: 0, vz: 0, isGrounded: true, energy: 100 };
    const scratch = createSimScratch();
    const seen = new Set<number>();
    let peakZ = 0;
    for (let i = 0; i < ticks; i++) {
      const input = { ...sprint, jumpPressed: i === jumpAt || (i === jumpAt + 1 && jumpAt >= 0 && false) };
      stepPlatformer(body, input, 1 / 60, [ground, wallOf(top)], scratch, bounds2);
      seen.add(scratch.wallAction);
      peakZ = Math.max(peakZ, body.z);
    }
    return { body, scratch, seen, peakZ };
  }

  it('climbs a wall it can reach and ends up standing on top', () => {
    const body: SimBody = { x: 0, y: 0, z: 0, vz: 0, isGrounded: true, energy: 100 };
    const scratch = createSimScratch();
    let climbed = false;
    for (let i = 0; i < 120; i++) {
      stepPlatformer(body, climbed && scratch.climbMs <= 0 ? { ...sprint, moveX: 0 } : sprint, 1 / 60, [ground, wallOf(2)], scratch, bounds2);
      if (scratch.climbMs > 0) climbed = true;
    }
    expect(climbed).toBe(true);
    expect(body.z).toBeCloseTo(2, 1);
    expect(body.x).toBeGreaterThan(2.1);
    expect(body.isGrounded).toBe(true);
  });

  it('does not climb a wall that is too tall, and kicks off it on jump', () => {
    const noJump = runInto(6, 200);
    expect(noJump.seen.has(1)).toBe(false);
    expect(noJump.body.z).toBeLessThan(0.5);
    // Run up to it, then press jump while facing it.
    const kick = runInto(6, 200, 120);
    expect(kick.seen.has(2)).toBe(true);
    expect(kick.peakZ).toBeGreaterThan(2);
    // Thrown back away from the wall (wall is at +x).
    expect(kick.body.x).toBeLessThan(2.5);
  });

  it('walks up to a wall without climbing it', () => {
    const body: SimBody = { x: 0, y: 0, z: 0, vz: 0, isGrounded: true, energy: 100 };
    const scratch = createSimScratch();
    for (let i = 0; i < 200; i++) {
      stepPlatformer(body, { ...sprint, sprint: false, walk: true }, 1 / 60, [ground, wallOf(2)], scratch, bounds2);
    }
    expect(body.z).toBeLessThan(0.5);
  });

  it('lets go of the climb when forward is released', () => {
    const body: SimBody = { x: 0, y: 0, z: 0, vz: 0, isGrounded: true, energy: 100 };
    const scratch = createSimScratch();
    let climbed = false;
    let released = false;
    for (let i = 0; i < 240; i++) {
      if (climbed && body.z > 0.6) released = true;
      stepPlatformer(body, released ? { ...sprint, moveX: 0 } : sprint, 1 / 60, [ground, wallOf(1.8)], scratch, bounds2);
      if (scratch.climbMs > 0) climbed = true;
    }
    expect(climbed).toBe(true);
    expect(body.z).toBeLessThan(0.5);
  });
});

describe('jumping at a climbable wall', () => {
  const b = { minX: -40, maxX: 40, minY: -40, maxY: 40 };
  const ground: SimPad = { x: 0, y: 0, z: 0, width: 80, depth: 80, kind: 'solid', height: 0.25, topOnly: true };
  const wall: SimPad = { x: 3, y: 0, z: 2, width: 6, depth: 20, kind: 'solid', height: 2 };
  it('climbs instead of just hopping when jump is pressed at the wall', () => {
    const body: SimBody = { x: 1.5, y: 0, z: 0, vz: 0, isGrounded: true, energy: 100 };
    const scratch = createSimScratch();
    let climbed = false;
    let peak = 0;
    for (let i = 0; i < 200; i++) {
      // Walk up (no sprint), tap jump once next to the wall.
      const input = { moveX: 1, moveY: 0, jumpPressed: i >= 20 && i < 24, sprint: false, crouch: false, cameraYaw: 0 };
      stepPlatformer(body, input, 1 / 60, [ground, wall], scratch, b);
      if (scratch.wallAction === 1) climbed = true;
      peak = Math.max(peak, body.z);
    }
    expect(climbed).toBe(true);
    expect(peak).toBeGreaterThan(1.9);
  });
});
