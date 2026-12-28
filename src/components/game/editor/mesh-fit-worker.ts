import type * as THREE from 'three';
import type { CsgLocalPad } from './map-document';
import { VOXELIZER_VERSION, voxelizeGeometryToPads, type VoxelizeOptions } from './voxelize-core';

type Answer = { id: number; pads?: CsgLocalPad[]; error?: string };
type Waiting = { done: (pads: CsgLocalPad[]) => void; failed: (err: Error) => void; geometry: THREE.BufferGeometry; opts?: VoxelizeOptions };

let workers: Worker[] | null = null;
let turn = 0;
let nextId = 1;
const waiting = new Map<number, Waiting>();

/** Workers are out: do what they still had to do right here. */
function giveUp() {
  workers?.forEach((w) => w.terminate());
  workers = [];
  for (const [id, job] of [...waiting]) {
    waiting.delete(id);
    try {
      job.done(voxelizeGeometryToPads(job.geometry, job.opts));
    } catch (err) {
      job.failed(err as Error);
    }
  }
}

function start(): Worker[] {
  if (workers) return workers;
  workers = [];
  if (typeof Worker === 'undefined') return workers;
  try {
    const count = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 4) - 2));
    for (let i = 0; i < count; i++) {
      const worker = new Worker(new URL('./voxelize.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<Answer>) => {
        const job = waiting.get(data.id);
        if (!job) return;
        waiting.delete(data.id);
        if (data.pads) job.done(data.pads);
        else job.failed(new Error(data.error));
      };
      worker.onerror = giveUp;
      workers.push(worker);
    }
  } catch {
    giveUp();
  }
  return workers;
}

/** `geometry` has loose triangles only, and has to stay as it is until this is done. */
export function fitInBackground(geometry: THREE.BufferGeometry, opts?: VoxelizeOptions): Promise<CsgLocalPad[]> {
  const list = start();
  if (!list.length) return Promise.resolve().then(() => voxelizeGeometryToPads(geometry, opts));
  return new Promise((done, failed) => {
    const id = nextId++;
    waiting.set(id, { done, failed, geometry, opts });
    const positions = new Float32Array(geometry.getAttribute('position').array);
    list[turn++ % list.length]!.postMessage({ id, positions, opts }, [positions.buffer]);
  });
}

const KEPT = `kilrun.meshPads.v${VOXELIZER_VERSION}`;
const KEEP = 300;
let kept: Record<string, CsgLocalPad[]> | null = null;
let saving = false;

function store(): Record<string, CsgLocalPad[]> {
  if (kept) return kept;
  try {
    kept = JSON.parse(localStorage.getItem(KEPT) ?? '{}') as Record<string, CsgLocalPad[]>;
  } catch {
    kept = {};
  }
  return kept;
}

/** What this model was fitted with before, also in an earlier session. */
export function keptPads(key: string): CsgLocalPad[] | null {
  return store()[key] ?? null;
}

export function keepPads(key: string, pads: CsgLocalPad[]): void {
  // Only our own files: they never change under the same name.
  if (typeof localStorage === 'undefined' || !/\|\/game\//.test(key)) return;
  store()[key] = pads;
  if (saving) return;
  saving = true;
  setTimeout(() => {
    saving = false;
    try {
      localStorage.setItem(KEPT, JSON.stringify(Object.fromEntries(Object.entries(store()).slice(-KEEP))));
    } catch {
      // Browser storage is full: maps come first, this can be worked out again.
    }
  }, 500);
}
