/**
 * Scan public/game/weapons/Animes/*.fbx (Mixamo takes exported on the pack's
 * DEF-* rig) and bake them into public/game/skins/anim/mixamo-anims.json,
 * which the game loads next to pack-anims.json.
 *
 * Usage: npm run anims:build   (re-run after adding or replacing an FBX)
 *
 * The takes carry root motion, but movement is server-authoritative here, so
 * horizontal travel is removed from the hips. Known files get a gameplay name
 * and processing below; any other FBX in the folder is picked up automatically
 * under its filename and shows up in the editor's clip lists.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = path.join(ROOT, 'public', 'game', 'weapons', 'Animes');
const OUT = path.join(ROOT, 'public', 'game', 'skins', 'anim', 'mixamo-anims.json');
const BODY = path.join(ROOT, 'public', 'game', 'skins', 'bodies', 'Body_Blue_001.fbx');

// FBXLoader touches the DOM only for embedded textures, which we don't need.
const stubEl = () => ({ style: {}, addEventListener() {}, removeEventListener() {} });
globalThis.self ??= globalThis;
globalThis.window ??= globalThis;
globalThis.document ??= { createElementNS: stubEl, createElement: stubEl };

const quiet = (fn) => {
  const { log, warn } = console;
  console.log = console.warn = () => {};
  try {
    return fn();
  } finally {
    console.log = log;
    console.warn = warn;
  }
};

function loadFbx(file) {
  const b = fs.readFileSync(file);
  return quiet(() =>
    new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '')
  );
}

const FPS = 30;

/**
 * file → clips to bake from it.
 *  loop      cyclic take (travel removed as a linear drift, pose kept centred)
 *  trim      [start, end] seconds
 *  reverse   play backwards
 *  mirror    swap left / right
 *  hold      freeze the pose at this time into a breathing idle
 *  hipY      remap hip height (world metres, unscaled rig)
 *  override  wins over a take of the same name baked from another file
 */
const RECIPES = {
  'Running.fbx': [{ name: 'Jog', loop: true }],
  'Sprint.fbx': [{ name: 'Sprint', loop: true }],
  'Pistol Idle.fbx': [{ name: 'Pistol Idle', loop: true }],
  'Pistol Run.fbx': [{ name: 'Pistol Run', loop: true }],
  'Walk With Rifle.fbx': [{ name: 'Rifle Walk', loop: true }],
  'Knife Idle.fbx': [{ name: 'Knife Idle', loop: true }],
  'Stabbing.fbx': [{ name: 'Knife Stab', trim: [0.3, 1.9] }],
  'Reloading.fbx': [{ name: 'Reload' }],
  'Left Strafe Walking.fbx': [{ name: 'Strafe Left', loop: true, override: true }],
  'Right Strafe Walking.fbx': [{ name: 'Strafe Right', loop: true, override: true }],
  'Crouch Walk Strafe Left.fbx': [{ name: 'Crouch Strafe Left', loop: true }],
  'Crouch Walk Strafe Right.fbx': [{ name: 'Crouch Strafe Right', loop: true }],
  // Dive and skid only: the run-up and the stand-up belong to other takes.
  'Running Slide.fbx': [{ name: 'Slide', trim: [0.1, 0.8], override: true }],
  // Feet go left of the head, so the wall is on the left; the physics does the lift.
  'Wall Run.fbx': [
    { name: 'Wall Run Left', loop: true, trim: [0.2, 0.75], hipY: (y) => compress(y, 0.52, 0.2) },
    { name: 'Wall Run Right', loop: true, mirror: true, trim: [0.2, 0.75], hipY: (y) => compress(y, 0.52, 0.2) },
  ],
  // The physics does the lifting, so the take keeps the body at standing height.
  // Climb: the run-up is cut, it starts as the hands meet the wall.
  'Sprint To Wall Climb.fbx': [
    { name: 'Wall Climb', trim: [0.4, 1.75], hipY: (y) => compress(y, 0.52, 0.12) },
  ],
  // Facing a wall too tall to climb: kick off it and flip away.
  'Flip Kick.fbx': [{ name: 'Wall Kick', trim: [0.55, 1.65], hipY: (y) => compress(y, 0.52, 0.25) }],
  'Jump From Wall.fbx': [{ name: 'Wall Jump', hipY: (y) => compress(y, 0.52, 0.25) }],
  // Shop power-up activated: a one-shot cast, played over the running legs.
  'Power-up.fbx': [{ name: 'Power Up', hipY: (y) => compress(y, 0.52, 0.25) }],
  'Strafe.fbx': [
    { name: 'Strafe Left', loop: true },
    { name: 'Strafe Right', loop: true, mirror: true },
  ],
  'Crouched Walking.fbx': [{ name: 'Crouch Walk', loop: true }],
  'Standing To Crouched.fbx': [
    { name: 'Crouch Enter' },
    { name: 'Crouch', loop: true, hold: 0.633 },
  ],
  'Crouched To Standing.fbx': [{ name: 'Crouch Exit' }],
  'Crouch To Stand.fbx': [{ name: 'Kneel Rise' }],
  'Crouched To Sprinting.fbx': [{ name: 'Crouch To Sprint' }],
  'Run To Flip.fbx': [
    // The game's flip is a backwards hop, so the forward somersault is played
    // in reverse. Height is compressed: the physics hop already lifts the body.
    { name: 'Back Flip', trim: [0.19, 1.49], reverse: true, hipY: (y) => compress(y, 0.52, 0.25) },
    { name: 'Front Flip', trim: [0.19, 1.49], hipY: (y) => compress(y, 0.52, 0.25) },
  ],
  'Jumping Down.fbx': [
    // Airborne part, re-based to standing hip height (physics does the falling).
    { name: 'Fall', loop: true, trim: [1.22, 1.46], pingpong: true, hipY: () => 0.54 },
    { name: 'Heavy Impact', trim: [1.76, 2.66] },
  ],
  'Running (1).fbx': [{ name: 'Run Tumble' }],

  // Takes still missing from the set: save a Mixamo export (on the pack rig)
  // under one of these names and re-run. It replaces any derived stand-in.
  'Rifle Idle.fbx': [{ name: 'Rifle Idle', loop: true }],
  'Rifle Run.fbx': [{ name: 'Rifle Sprint', loop: true }],
  'Rifle Reload.fbx': [{ name: 'Rifle Reload' }],
  'Rifle Aim.fbx': [{ name: 'Rifle Aim', loop: true }],
  'Pistol Aim.fbx': [{ name: 'Pistol Aim', loop: true }],
  'Crouch Idle.fbx': [{ name: 'Crouch', loop: true, override: true }],
  'Walking Backwards.fbx': [{ name: 'Walk Back', loop: true }],
  // Backpedal (S while the camera faces away from the travel direction).
  'Walking Backward.fbx': [{ name: 'Walk Back', loop: true, override: true }],
  'Strafe Right.fbx': [{ name: 'Strafe Right', loop: true, override: true }],
  'Slide.fbx': [{ name: 'Slide', loop: true }],
  'Landing.fbx': [{ name: 'Land' }],
  // Braking from a walk, run or sprint to a standstill: a one-shot played over the idle.
  'To Stop.fbx': [{ name: 'To Stop' }],
  // Slam power: leap, then the strike on the way down. Physics does the leap.
  'Inspecting.fbx': [{ name: 'Inspect', hipY: (y) => compress(y, 0.52, 0.25) }],
  // Fly power: take-off into the glide (held while airborne), then a hard touchdown.
  'Flying.fbx': [{ name: 'Fly', hipY: (y) => compress(y, 0.52, 0.25) }],
  'Hard Landing.fbx': [{ name: 'Fly Land', trim: [0, 1.6], hipY: (y) => compress(y, 0.52, 0.25) }],
  // Grapple Hook: the rope swing as the pull starts (held until touchdown), then the swing-to-land.
  'Rope Swinging.fbx': [{ name: 'Grapple', trim: [0, 1.6], hipY: (y) => compress(y, 0.52, 0.25) }],
  'Swing To Land.fbx': [{ name: 'Grapple Land', trim: [0, 1.5], hipY: (y) => compress(y, 0.52, 0.25) }],
  'Jump Attack.fbx': [{ name: 'Jump Attack', trim: [0.35, 2.1], hipY: (y) => compress(y, 0.52, 0.25) }],
};

function compress(y, base, k) {
  return y > base ? base + (y - base) * k : y;
}

const round = (v) => Math.round(v * 1e4) / 1e4;

/** Sample a take at fixed rate into per-track value arrays. */
function sample(group, clip, times) {
  const mixer = new THREE.AnimationMixer(group);
  const action = mixer.clipAction(clip);
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  const names = clip.tracks.map((t) => t.name);
  const tracks = new Map(names.map((n) => [n, []]));
  const hips = [];
  for (const t of times) {
    mixer.setTime(Math.min(t, clip.duration - 1e-5));
    group.updateMatrixWorld(true);
    for (const n of names) {
      const dot = n.lastIndexOf('.');
      const node = group.getObjectByName(n.slice(0, dot));
      const prop = n.slice(dot + 1);
      tracks.get(n).push(node[prop].toArray().slice(0, prop === 'quaternion' ? 4 : 3));
    }
    hips.push(group.getObjectByName('DEF-spine').getWorldPosition(new THREE.Vector3()));
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(group);
  return { tracks, hips };
}

const swapSide = (node) =>
  /^DEF-.*[LR]$/.test(node) ? node.slice(0, -1) + (node.endsWith('L') ? 'R' : 'L') : node;

function mirrorTracks(tracks) {
  const out = new Map();
  for (const [name, frames] of tracks) {
    const dot = name.lastIndexOf('.');
    const prop = name.slice(dot + 1);
    const key = `${swapSide(name.slice(0, dot))}.${prop}`;
    out.set(
      key,
      frames.map((v) => (prop === 'quaternion' ? [v[0], -v[1], -v[2], v[3]] : [-v[0], v[1], v[2]]))
    );
  }
  return out;
}

function bake(file, recipe, bindHip) {
  const group = loadFbx(file);
  const clip = group.animations[0];
  if (!clip) return null;
  const [start, end] = recipe.trim ?? [0, clip.duration];

  let times;
  if (recipe.hold !== undefined) {
    times = [recipe.hold, recipe.hold];
  } else {
    const n = Math.max(2, Math.round((end - start) * FPS) + 1);
    times = Array.from({ length: n }, (_, i) => start + ((end - start) * i) / (n - 1));
  }
  let { tracks, hips } = sample(group, clip, times);

  // Remove travel: horizontal hip motion minus its start→end line. Loops are
  // re-centred on the bind pose; one-shots start and end exactly on it.
  const last = hips.length - 1;
  const travel = Math.hypot(hips[last].x - hips[0].x, hips[last].z - hips[0].z);
  const span = times[last] - times[0];
  const residual = hips.map((h, i) => {
    const k = last ? i / last : 0;
    return {
      x: h.x - (hips[0].x + (hips[last].x - hips[0].x) * k),
      z: h.z - (hips[0].z + (hips[last].z - hips[0].z) * k),
    };
  });
  const centre = { x: 0, z: 0 };
  if (recipe.loop) {
    for (const r of residual) {
      centre.x += r.x / residual.length;
      centre.z += r.z / residual.length;
    }
  }
  const rigPos = tracks.get('rig.position');
  if (rigPos) {
    hips.forEach((h, i) => {
      const wantX = bindHip.x + residual[i].x - centre.x;
      const wantZ = bindHip.z + residual[i].z - centre.z;
      const wantY = recipe.hipY ? recipe.hipY(h.y) : h.y;
      rigPos[i] = [rigPos[i][0] + wantX - h.x, rigPos[i][1] + wantY - h.y, rigPos[i][2] + wantZ - h.z];
    });
  }

  if (recipe.mirror) tracks = mirrorTracks(tracks);

  let outTimes = times.map((t) => t - times[0]);
  if (recipe.reverse) for (const f of tracks.values()) f.reverse();
  if (recipe.pingpong) {
    const dur = outTimes[outTimes.length - 1];
    outTimes = outTimes.concat(outTimes.slice(0, -1).reverse().map((t) => 2 * dur - t));
    for (const f of tracks.values()) f.push(...f.slice(0, -1).reverse());
  }
  if (recipe.hold !== undefined) {
    // Gentle breathing so the held pose doesn't read as frozen.
    outTimes = [0, 1.2, 2.4];
    for (const [name, f] of tracks) {
      const base = f[0];
      if (name === 'DEF-spine002.quaternion') {
        const q = new THREE.Quaternion().fromArray(base);
        const q2 = q.clone().multiply(
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.025)
        );
        tracks.set(name, [base, q2.toArray(), base]);
      } else {
        tracks.set(name, [base, base, base]);
      }
    }
  }

  return {
    name: recipe.name,
    source: path.basename(file),
    duration: round(outTimes[outTimes.length - 1]),
    loop: !!recipe.loop,
    /** Ground speed the take was authored at (m/s on the unscaled rig). */
    speed: recipe.loop && span > 0 && travel > 0.3 ? round(travel / span) : 0,
    tracks: encodeTracks(tracks, outTimes),
  };
}

function encodeTracks(tracks, times) {
  const out = {};
  for (const [name, frames] of tracks) {
    const flat = frames.map((v) => v.map(round));
    const constant = flat.every((v) => v.every((x, i) => Math.abs(x - flat[0][i]) < 2e-4));
    out[name] = constant
      ? { t: [0], v: flat[0] }
      : { t: times.map(round), v: flat.flat() };
  }
  return out;
}

/**
 * Mixamo's moving gun takes carry the weapon at face height on the pack body,
 * whose head is far bigger than a human's. Both arms are swung down on every
 * frame. With `keepAngle` the hands hold their angle, so the gun still points
 * the same way; without it the muzzle comes down with the arms.
 */
function lowerCarry(clips, rigFile, { name, drop, keepAngle }) {
  const walk = clips.find((c) => c.name === name);
  if (!walk || !fs.existsSync(rigFile)) return;
  const pose = poser(walk, rigFile);
  const sideways = new THREE.Vector3(1, 0, 0);
  const frames = Math.max(...Object.values(walk.tracks).map((t) => t.t.length));
  const times = Object.values(walk.tracks).find((t) => t.t.length === frames).t;
  const changed = new Map();
  for (let i = 0; i < frames; i++) {
    for (const [name, track] of Object.entries(walk.tracks)) {
      const dot = name.lastIndexOf('.');
      const size = name.endsWith('.quaternion') ? 4 : 3;
      const at = track.t.length === 1 ? 0 : i * size;
      pose.node(name.slice(0, dot))?.[name.slice(dot + 1)].fromArray(track.v, at);
    }
    pose.rig.updateMatrixWorld(true);
    for (const side of ['L', 'R']) {
      const hand = pose.node(`DEF-hand${side}`);
      const held = hand.getWorldQuaternion(new THREE.Quaternion());
      pose.turn(`DEF-upper_arm${side}`, new THREE.Quaternion().setFromAxisAngle(sideways, drop[side]));
      if (keepAngle) {
        pose.turn(
          `DEF-hand${side}`,
          held.multiply(hand.getWorldQuaternion(new THREE.Quaternion()).invert())
        );
      }
      for (const bone of [`DEF-upper_arm${side}`, `DEF-hand${side}`]) {
        const list = changed.get(bone) ?? [];
        list.push(pose.node(bone).quaternion.toArray());
        changed.set(bone, list);
      }
    }
  }
  for (const [bone, list] of changed) {
    Object.assign(walk.tracks, encodeTracks(new Map([[`${bone}.quaternion`, list]]), times));
  }
}

/**
 * Two-handed rifle idle: pistol idle's upright, breathing body holding the gun
 * the way the rifle walk does. The walk leans forward, so its arm bones are
 * matched by their direction in body space; copying their local rotations onto
 * an upright torso swings the arms up over the face.
 */
function deriveRifleIdle(clips, rigFile) {
  const idle = clips.find((c) => c.name === 'Pistol Idle');
  const walk = clips.find((c) => c.name === 'Rifle Walk');
  if (!idle || !walk || !fs.existsSync(rigFile)) return null;
  const from = poser(walk, rigFile);
  const to = poser(idle, rigFile);
  const tracks = { ...idle.tracks };
  // Parents first: each bone is solved against the already-posed one above it.
  for (const name of ['shoulder', 'upper_arm', 'forearm', 'hand'].flatMap((b) => [
    `DEF-${b}L`,
    `DEF-${b}R`,
  ])) {
    const want = from.node(name).getWorldQuaternion(new THREE.Quaternion());
    const have = to.node(name).getWorldQuaternion(new THREE.Quaternion());
    to.turn(name, want.multiply(have.invert()));
    tracks[`${name}.quaternion`] = { t: [0], v: to.value(`${name}.quaternion`) };
  }
  for (const [name, track] of Object.entries(walk.tracks)) {
    if (/^DEF-(thumb|f_)/.test(name)) tracks[name] = { t: [0], v: firstFrame(name, track) };
  }
  return { ...idle, name: 'Rifle Idle', source: 'derived: Pistol Idle + Rifle Walk', tracks };
}

/** Bend one arm so the hand lands on `target` (body space), elbow towards `pole`. */
function reach(pose, side, target, pole) {
  const [upper, fore, hand] = ['upper_arm', 'forearm', 'hand'].map((b) => `DEF-${b}${side}`);
  const shoulder = pose.worldP(pose.node(upper));
  const a = shoulder.distanceTo(pose.worldP(pose.node(fore)));
  const b = pose.worldP(pose.node(fore)).distanceTo(pose.worldP(pose.node(hand)));
  const to = new THREE.Vector3(...target).sub(shoulder);
  const d = THREE.MathUtils.clamp(to.length(), Math.abs(a - b) + 0.01, a + b - 0.002);
  const along = to.normalize();
  const out = new THREE.Vector3(...pole).addScaledVector(along, -along.dot(new THREE.Vector3(...pole))).normalize();
  const cos = (a * a + d * d - b * b) / (2 * a * d);
  const elbow = along.clone().multiplyScalar(cos * a).addScaledVector(out, Math.sin(Math.acos(cos)) * a);
  const end = along.clone().multiplyScalar(d);
  pose.aim(upper, fore, ...elbow.toArray());
  pose.aim(fore, hand, ...end.sub(elbow).toArray());
}

/**
 * Sights up to the face, for while the player is zoomed in. Torso, legs and
 * breathing come from the stance's idle and the hands keep their angle, so the
 * gun stays level; only the arms are re-solved onto the targets.
 */
function deriveAim(clips, rigFile, { name, from, bladed, hands }) {
  const idle = clips.find((c) => c.name === from);
  if (!idle || !fs.existsSync(rigFile)) return null;
  const pose = poser(idle, rigFile);
  const held = Object.fromEntries(
    ['L', 'R'].map((s) => [s, pose.node(`DEF-hand${s}`).getWorldQuaternion(new THREE.Quaternion())])
  );
  // The game turns a long gun's torso until the hands line up with the barrel
  // (see stanceReference); the targets are given in that turned body space.
  const gap = pose.worldP(pose.node('DEF-handL')).sub(pose.worldP(pose.node('DEF-handR')));
  const twist = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    bladed ? -Math.atan2(gap.x, gap.z) : 0
  );
  pose.turn('DEF-spine001', twist.clone());
  for (const side of ['L', 'R']) {
    reach(pose, side, hands[side].at, hands[side].elbow);
    const hand = pose.node(`DEF-hand${side}`);
    const want = twist.clone().multiply(held[side]);
    pose.turn(`DEF-hand${side}`, want.multiply(hand.getWorldQuaternion(new THREE.Quaternion()).invert()));
  }
  const tracks = { ...idle.tracks };
  for (const bone of ['upper_arm', 'forearm', 'hand'].flatMap((b) => [`DEF-${b}L`, `DEF-${b}R`])) {
    tracks[`${bone}.quaternion`] = { t: [0], v: pose.value(`${bone}.quaternion`) };
  }
  return { ...idle, name, source: `derived: posed from ${from}`, tracks };
}

/** Where the hands go when aiming (body space on the unscaled rig, +X = left). */
const AIM_POSES = [
  {
    // Arms out, sights level with the eyes. SMGs use this too.
    name: 'Pistol Aim',
    from: 'Pistol Idle',
    bladed: false,
    hands: {
      R: { at: [-0.06, 1.35, 0.37], elbow: [-1, -0.6, 0] },
      L: { at: [0.02, 1.32, 0.37], elbow: [1, -0.6, 0] },
    },
  },
  {
    // Stock at the shoulder, gun against the right cheek.
    name: 'Rifle Aim',
    from: 'Rifle Idle',
    bladed: true,
    hands: {
      R: { at: [-0.19, 1.29, 0.16], elbow: [-1, -0.45, -0.2] },
      L: { at: [-0.14, 1.31, 0.46], elbow: [0.5, -1, 0] },
    },
  },
];

/** A track's value on the first frame. */
const firstFrame = (name, track) => track.v.slice(0, name.endsWith('.quaternion') ? 4 : 3);

/**
 * A rig standing in the first frame of a baked take, with helpers to pose it.
 * Used to build the stand-ins for takes the folder doesn't have.
 */
function poser(take, rigFile) {
  const rig = loadFbx(rigFile);
  const node = (name) => rig.getObjectByName(name);
  const reset = () => {
    for (const [name, track] of Object.entries(take.tracks)) {
      const dot = name.lastIndexOf('.');
      node(name.slice(0, dot))?.[name.slice(dot + 1)].fromArray(firstFrame(name, track));
    }
    rig.updateMatrixWorld(true);
  };
  reset();

  const worldQ = (o) => o.getWorldQuaternion(new THREE.Quaternion());
  const worldP = (o) => o.getWorldPosition(new THREE.Vector3());
  const turn = (name, delta) => {
    const bone = node(name);
    const next = delta.multiply(worldQ(bone));
    bone.quaternion.copy(worldQ(bone.parent).invert().multiply(next));
    rig.updateMatrixWorld(true);
  };
  /** Point the segment bone → child along a body-space direction (+Z ahead). */
  const aim = (name, child, x, y, z) => {
    const now = worldP(node(child)).sub(worldP(node(name))).normalize();
    const want = new THREE.Vector3(x, y, z).normalize();
    turn(name, new THREE.Quaternion().setFromUnitVectors(now, want));
  };
  /** The posed value of one of the take's tracks. */
  const value = (name) => {
    const dot = name.lastIndexOf('.');
    const target = node(name.slice(0, dot));
    const first = firstFrame(name, take.tracks[name]);
    return target ? target[name.slice(dot + 1)].toArray().slice(0, first.length).map(round) : first;
  };
  return { rig, node, reset, worldP, turn, aim, value };
}

/** Aim one arm: upper arm direction, then forearm direction (+X is the body's left). */
function arm(pose, side, upper, fore) {
  pose.aim(`DEF-upper_arm${side}`, `DEF-forearm${side}`, ...upper);
  pose.aim(`DEF-forearm${side}`, `DEF-hand${side}`, ...fore);
}

/** Bake hand-authored key poses (each starting from the take's first frame). */
function keyframed(name, source, take, rigFile, keys) {
  const pose = poser(take, rigFile);
  const frames = keys.map(([, shape]) => {
    pose.reset();
    shape?.(pose);
    return Object.fromEntries(Object.keys(take.tracks).map((n) => [n, pose.value(n)]));
  });
  const tracks = new Map(Object.keys(take.tracks).map((n) => [n, frames.map((fr) => fr[n])]));
  const times = keys.map(([t]) => t);
  return {
    name,
    source,
    duration: times[times.length - 1],
    loop: false,
    speed: 0,
    tracks: encodeTracks(tracks, times),
  };
}

/** Drop the gun, fetch a magazine from the hip, seat it, slap it, shoulder again. */
function deriveRifleReload(clips, rigFile) {
  const idle = clips.find((c) => c.name === 'Rifle Idle');
  if (!idle || !fs.existsSync(rigFile)) return null;
  const lowered = (left) => (p) => {
    arm(p, 'R', [-0.35, -0.8, 0.25], [0.25, 0.1, 1]);
    arm(p, 'L', ...left);
  };
  const atGun = [
    [0.35, -0.75, 0.35],
    [-0.7, 0.15, 0.6],
  ];
  return keyframed('Rifle Reload', 'derived: posed from Rifle Idle', idle, rigFile, [
    [0, null],
    [0.35, lowered(atGun)],
    [0.55, lowered(atGun)],
    [
      0.95,
      lowered([
        [0.3, -1, 0.05],
        [-0.1, -0.7, 0.5],
      ]),
    ],
    [1.45, lowered([[0.35, -0.75, 0.35], [-0.75, 0.05, 0.6]])],
    [1.65, lowered([[0.35, -0.85, 0.3], [-0.7, -0.15, 0.6]])],
    [1.8, lowered([[0.35, -0.7, 0.4], [-0.7, 0.35, 0.6]])],
    [2.4, null],
  ]);
}

/** A sideways cut to go with the stab: wind up, sweep across, recover. */
function deriveKnifeSwipe(clips, rigFile) {
  const idle = clips.find((c) => c.name === 'Knife Idle');
  if (!idle || !fs.existsSync(rigFile)) return null;
  const cut = (twist, upper, fore) => (p) => {
    p.turn('DEF-spine002', new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), twist));
    arm(p, 'R', upper, fore);
  };
  return keyframed('Knife Swipe', 'derived: posed from Knife Idle', idle, rigFile, [
    [0, null],
    [0.22, cut(-0.45, [-0.85, 0.15, -0.3], [-0.35, 0.8, 0.2])],
    [0.36, cut(0.1, [-0.45, -0.15, 0.85], [0.15, 0.05, 1])],
    [0.48, cut(0.45, [0.05, -0.45, 0.85], [0.9, -0.25, 0.4])],
    [0.62, cut(0.4, [0.1, -0.65, 0.7], [0.8, -0.5, 0.3])],
    [0.95, null],
  ]);
}

/**
 * There is no slide take, so pose one from the crouch: hips on the floor,
 * torso laid back, right leg out in front, left knee tucked, left hand trailing.
 */
function deriveSlide(clips, rigFile) {
  const crouch = clips.find((c) => c.name === 'Crouch');
  if (!crouch || !fs.existsSync(rigFile)) return null;
  const { rig, node, worldP, aim, value } = poser(crouch, rigFile);

  // Drop the whole body until the pelvis is just off the ground.
  const mover = node('rig') ?? rig;
  const sink = worldP(node('DEF-spine')).y - 0.2;
  const to = worldP(mover).add(new THREE.Vector3(0, -sink, 0));
  mover.position.copy(mover.parent ? mover.parent.worldToLocal(to) : to);
  rig.updateMatrixWorld(true);

  // Torso first: the limbs hang off it and are aimed afterwards.
  aim('DEF-spine001', 'DEF-spine004', 0, 0.75, -0.66);
  aim('DEF-spine004', 'DEF-spine006', 0, 1, 0.1);
  aim('DEF-thighR', 'DEF-shinR', -0.12, -0.18, 1);
  aim('DEF-shinR', 'DEF-footR', -0.08, -0.26, 1);
  aim('DEF-thighL', 'DEF-shinL', 0.25, 0.3, 0.9);
  aim('DEF-shinL', 'DEF-footL', 0.05, -0.75, -0.65);
  aim('DEF-upper_armL', 'DEF-forearmL', 0.5, -0.55, -0.65);
  aim('DEF-forearmL', 'DEF-handL', 0.25, -0.95, -0.15);
  aim('DEF-upper_armR', 'DEF-forearmR', -0.55, -0.5, 0.4);
  aim('DEF-forearmR', 'DEF-handR', -0.15, -0.05, 1);

  const tracks = Object.fromEntries(
    Object.keys(crouch.tracks).map((name) => [name, { t: [0], v: value(name) }])
  );
  return { name: 'Slide', source: 'derived: posed from Crouch', duration: 1, loop: true, speed: 0, tracks };
}

/** A quick knee dip for touching down: stand → part way into a crouch → stand. */
function deriveLand(clips) {
  const down = clips.find((c) => c.name === 'Crouch Enter');
  if (!down) return null;
  const tracks = {};
  for (const [name, track] of Object.entries(down.tracks)) {
    const size = name.endsWith('.quaternion') ? 4 : 3;
    const stand = firstFrame(name, track);
    if (track.t.length === 1) {
      tracks[name] = { t: [0], v: stand };
      continue;
    }
    const mid = Math.floor(track.t.length * 0.6) * size;
    const deep = track.v.slice(mid, mid + size);
    const dip =
      size === 4
        ? new THREE.Quaternion().fromArray(stand).slerp(new THREE.Quaternion().fromArray(deep), 0.75).toArray()
        : stand.map((v, i) => v + (deep[i] - v) * 0.75);
    tracks[name] = { t: [0, 0.09, 0.28], v: [...stand, ...dip.map(round), ...stand] };
  }
  return { name: 'Land', source: 'derived: Standing To Crouched', duration: 0.28, loop: false, speed: 0, tracks };
}

function autoName(file) {
  return path.basename(file, path.extname(file)).replace(/\s+/g, ' ').trim();
}

function main() {
  if (!fs.existsSync(SOURCE)) {
    console.error(`Missing animation folder: ${SOURCE}`);
    process.exit(1);
  }
  const body = loadFbx(BODY);
  body.updateMatrixWorld(true);
  const bindHip = body.getObjectByName('DEF-spine').getWorldPosition(new THREE.Vector3());
  const rigBones = new Set();
  body.traverse((o) => o.name && rigBones.add(o.name));

  const clips = [];
  const files = fs.readdirSync(SOURCE).filter((f) => /\.fbx$/i.test(f)).sort();
  for (const file of files) {
    const full = path.join(SOURCE, file);
    const probe = loadFbx(full).animations[0];
    if (!probe) {
      console.warn(`  skip ${file}: no animation take`);
      continue;
    }
    const foreign = probe.tracks.filter((t) => !rigBones.has(t.name.slice(0, t.name.lastIndexOf('.'))));
    if (foreign.length > probe.tracks.length / 2) {
      console.warn(`  skip ${file}: not on the DEF-* pack rig (e.g. ${foreign[0].name})`);
      continue;
    }
    for (const recipe of RECIPES[file] ?? [{ name: autoName(file) }]) {
      const baked = bake(full, recipe, bindHip);
      if (!baked) continue;
      const same = clips.findIndex((c) => c.name === baked.name);
      if (same >= 0) {
        if (!recipe.override) continue;
        clips.splice(same, 1);
      }
      clips.push(baked);
      console.log(
        `  ${baked.name.padEnd(18)} ${baked.duration.toFixed(2)}s ${baked.loop ? 'loop' : 'once'}` +
          `${baked.speed ? ` ${baked.speed.toFixed(2)} m/s` : ''}  ← ${file}`
      );
    }
  }
  const rigFile = path.join(SOURCE, 'Standing To Crouched.fbx');
  // Rifle amounts are uneven to keep the two hands level with each other.
  lowerCarry(clips, rigFile, { name: 'Rifle Walk', drop: { L: 0.15, R: 0.4 }, keepAngle: true });
  // The pistol run also points upwards, which lowering the whole arm corrects.
  lowerCarry(clips, rigFile, { name: 'Pistol Run', drop: { L: 0.28, R: 0.28 }, keepAngle: false });
  // In order: later stand-ins pose themselves from earlier ones.
  const derived = [
    () => deriveRifleIdle(clips, rigFile),
    () => deriveRifleReload(clips, rigFile),
    ...AIM_POSES.map((spec) => () => deriveAim(clips, rigFile, spec)),
    () => deriveKnifeSwipe(clips, rigFile),
    () => deriveSlide(clips, rigFile),
    () => deriveLand(clips),
  ];
  for (const make of derived) {
    const clip = make();
    if (!clip || clips.some((c) => c.name === clip.name)) continue;
    clips.push(clip);
    console.log(`  ${clip.name.padEnd(18)} ${clip.duration.toFixed(2)}s ${clip.source}`);
  }

  fs.writeFileSync(OUT, JSON.stringify({ version: 1, clips }));
  console.log(
    `Baked ${clips.length} clips from ${files.length} FBX → ${path.relative(ROOT, OUT)} ` +
      `(${Math.round(fs.statSync(OUT).size / 1024)} KB)`
  );
}

main();
