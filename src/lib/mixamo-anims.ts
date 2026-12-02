/**
 * Mixamo takes baked onto the pack's DEF-* rig by
 * `scripts/build-mixamo-anims.mjs` (`npm run anims:build`). They ship already
 * in three.js space, so unlike the Unity pack clips nothing is converted —
 * only bone names are resolved against the loaded skeleton.
 */
import * as THREE from 'three';

export interface MixamoClipData {
  name: string;
  source: string;
  duration: number;
  loop: boolean;
  /** Ground speed the take was authored at (m/s on the unscaled rig); 0 = n/a. */
  speed: number;
  tracks: Record<string, { t: number[]; v: number[] }>;
}

export interface MixamoAnimsFile {
  version: number;
  clips: MixamoClipData[];
}

export const MIXAMO_ANIMS_URL = '/game/skins/anim/mixamo-anims.json';

const clipSpeeds = new Map<string, number>();

/** Authored ground speed for a baked clip, or 0 when unknown / not locomotion. */
export function mixamoClipSpeed(name: string): number {
  return clipSpeeds.get(name) ?? 0;
}

export function buildMixamoClips(
  file: MixamoAnimsFile,
  resolveBone: (name: string) => string | null = (n) => n
): THREE.AnimationClip[] {
  return file.clips.map((data) => {
    const tracks: THREE.KeyframeTrack[] = [];
    for (const [name, key] of Object.entries(data.tracks)) {
      const dot = name.lastIndexOf('.');
      const bone = resolveBone(name.slice(0, dot));
      if (!bone) continue;
      const prop = name.slice(dot + 1);
      const Track = prop === 'quaternion' ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
      tracks.push(new Track(`${bone}.${prop}`, key.t, key.v));
    }
    if (data.speed > 0) clipSpeeds.set(data.name, data.speed);
    return new THREE.AnimationClip(data.name, data.duration, tracks);
  });
}

let cache: Promise<MixamoAnimsFile> | null = null;
export function loadMixamoAnimsFile(url: string = MIXAMO_ANIMS_URL): Promise<MixamoAnimsFile> {
  if (!cache) {
    cache = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`mixamo-anims fetch ${r.status}`);
      return r.json() as Promise<MixamoAnimsFile>;
    });
    // A failed fetch must not poison every later avatar load.
    cache.catch(() => {
      cache = null;
    });
  }
  return cache;
}
