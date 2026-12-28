/** Fits collision away from the page, so nothing on screen waits for it. */
import * as THREE from 'three';
import { voxelizeGeometryToPads, type VoxelizeOptions } from './voxelize-core';

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<{ id: number; positions: Float32Array; opts?: VoxelizeOptions }>) => void) | null;
  postMessage: (message: unknown) => void;
};

scope.onmessage = ({ data: { id, positions, opts } }) => {
  try {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    scope.postMessage({ id, pads: voxelizeGeometryToPads(geometry, opts) });
  } catch (err) {
    scope.postMessage({ id, error: err instanceof Error ? err.message : 'Bake failed.' });
  }
};
