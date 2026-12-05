import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  closeLoop,
  fromAuthored,
  fromThreeClip,
  graftTracks,
  keyTimes,
  mirrorPose,
  newClip,
  offsetKeys,
  poseAt,
  removeKeys,
  setDuration,
  toAuthored,
  writePose,
} from './anim-doc';
import { bodyParts, pickBones, withMirrored } from './bone-groups';
import { initialTestPlay, NO_INPUT, stepTestPlay, type TestPlayInput } from './test-play';

const q = (y: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, y, 0)).toArray();
const ARM = 'DEF-upper_armL.quaternion';

describe('animation editing', () => {
  it('keys a pose and interpolates towards it', () => {
    const clip = writePose(newClip('a', 1, { [ARM]: q(0) }), 1, { [ARM]: q(1) });
    expect(keyTimes(clip)).toEqual([0, 1]);
    expect(poseAt(clip, 0.5)[ARM]![1]).toBeCloseTo(q(0.5)[1]!, 4);
  });

  it('pins a new track to rest so the edit does not cover the whole clip', () => {
    const clip = writePose(newClip('a', 1, {}), 0.5, { [ARM]: q(1) }, { [ARM]: q(0) });
    expect(poseAt(clip, 0)[ARM]).toEqual(q(0));
  });

  it('never removes the last key of a track', () => {
    const clip = removeKeys(newClip('a', 1, { [ARM]: q(0) }), 0);
    expect(keyTimes(clip)).toEqual([0]);
  });

  it('thins a baked take and survives a save round trip', () => {
    const times = [0, 0.25, 0.5, 0.75, 1];
    const baked = new THREE.AnimationClip('spin', 1, [
      new THREE.QuaternionKeyframeTrack(ARM, times, times.flatMap((t) => q(t))),
    ]);
    const clip = fromThreeClip(baked);
    expect(clip.tracks[ARM]!.length).toBe(2);
    expect(poseAt(fromAuthored(toAuthored(clip)), 0.5)[ARM]![1]).toBeCloseTo(q(0.5)[1]!, 3);
  });

  it('stretches or trims the length', () => {
    const clip = writePose(newClip('a', 1, { [ARM]: q(0) }), 1, { [ARM]: q(1) });
    expect(keyTimes(setDuration(clip, 2, true))).toEqual([0, 2]);
    expect(poseAt(setDuration(clip, 0.5, false), 0.5)[ARM]![1]).toBeCloseTo(q(0.5)[1]!, 4);
  });

  it('mirrors left onto right', () => {
    const flipped = mirrorPose({ [ARM]: [0.1, 0.2, 0.3, 0.9] });
    expect(flipped['DEF-upper_armR.quaternion']).toEqual([0.1, -0.2, -0.3, 0.9]);
  });

  it('grafts only the chosen bones from another clip', () => {
    const base = newClip('run', 2, { [ARM]: q(0), 'DEF-thighL.quaternion': q(0) });
    const arms = writePose(newClip('reload', 1, { [ARM]: q(0), 'DEF-thighL.quaternion': q(1) }), 1, {
      [ARM]: q(1),
    });
    const out = graftTracks(base, arms, ['DEF-upper_armL']);
    expect(keyTimes(out, ['DEF-upper_armL'])).toEqual([0, 2]);
    expect(poseAt(out, 0)['DEF-thighL.quaternion']).toEqual(q(0));
  });

  it('offsets every key and closes loops', () => {
    const clip = writePose(newClip('a', 1, { [ARM]: q(0) }), 0.5, { [ARM]: q(0.5) });
    expect(poseAt(offsetKeys(clip, { [ARM]: q(0.2) }), 0)[ARM]![1]).toBeCloseTo(q(0.2)[1]!, 4);
    expect(poseAt(closeLoop(clip), 1)[ARM]).toEqual(q(0));
  });
});

describe('bone groups', () => {
  const bones = [
    'DEF-spine',
    'DEF-spine001',
    'DEF-upper_armL',
    'DEF-upper_armR',
    'DEF-f_index01L',
    'DEF-thighL',
  ];

  it('sorts bones into body parts', () => {
    const parts = Object.fromEntries(bodyParts(bones).map((g) => [g.id, g.bones]));
    expect(parts.armL).toEqual(['DEF-upper_armL']);
    expect(parts.handL).toEqual(['DEF-f_index01L']);
    expect(parts.lower).toEqual(['DEF-spine', 'DEF-thighL']);
    expect(parts.upper).not.toContain('DEF-thighL');
  });

  it('adds, removes and mirrors selections', () => {
    expect(pickBones(['a'], ['b'], true)).toEqual(['a', 'b']);
    expect(pickBones(['a', 'b'], ['a'], true)).toEqual(['b']);
    expect(pickBones(['a', 'b'], ['c'], false)).toEqual(['c']);
    expect(withMirrored(['DEF-upper_armL'], bones)).toEqual(['DEF-upper_armL', 'DEF-upper_armR']);
  });
});

describe('test play', () => {
  const run = (input: Partial<TestPlayInput>, seconds: number) => {
    let state = initialTestPlay();
    for (let i = 0; i < seconds * 60; i++) {
      ({ state } = stepTestPlay(state, { ...NO_INPUT, ...input }, 0, 1 / 60));
    }
    return state;
  };

  it('walks forward and strafes to the body’s right', () => {
    expect(run({ fwd: 1 }, 1).z).toBeGreaterThan(2.9);
    expect(run({ right: 1 }, 1).x).toBeLessThan(-2.9);
    expect(run({ fwd: 1, run: true }, 1).z).toBeGreaterThan(4.9);
  });

  it('jumps and lands again', () => {
    let { state, frame } = stepTestPlay(initialTestPlay(), { ...NO_INPUT, jump: true }, 0, 1 / 60);
    expect(frame.grounded).toBe(false);
    for (let i = 0; i < 90; i++) ({ state, frame } = stepTestPlay(state, NO_INPUT, 0, 1 / 60));
    expect(frame.grounded).toBe(true);
    expect(state.y).toBe(0);
  });
});
