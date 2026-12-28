import * as THREE from 'three';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';

/** Below this many corners, testing each triangle is as quick as a search tree. */
const WORTH_IT = 600;

type Searchable = THREE.BufferGeometry & { boundsTree?: MeshBVH };

function searchRaycast(this: THREE.Mesh, ray: THREE.Raycaster, hits: THREE.Intersection[]) {
  const geometry = this.geometry as Searchable;
  const { version } = geometry.attributes.position as THREE.BufferAttribute;
  if (!geometry.boundsTree || geometry.userData.treeOf !== version) {
    // Only when a ray gets near it: the sphere around the shape is checked first.
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    sphere.copy(geometry.boundingSphere!).applyMatrix4(this.matrixWorld);
    if (!ray.ray.intersectsSphere(sphere)) return;
    geometry.boundsTree = new MeshBVH(geometry, { indirect: true });
    geometry.userData.treeOf = version;
  }
  acceleratedRaycast.call(this, ray, hits);
}
const sphere = new THREE.Sphere();

/**
 * The camera, aiming and every bullet look for walls on every frame. Detailed models get a
 * search tree the first time something points at them, so that costs next to nothing.
 */
export function speedUpRays(roots: THREE.Object3D[]): THREE.Object3D[] {
  for (const root of roots) {
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      // Anything with its own way of being hit (skinned, instanced, lines) keeps it.
      if (!mesh.isMesh || mesh.raycast !== THREE.Mesh.prototype.raycast) return;
      const { index, attributes } = mesh.geometry;
      if ((index ?? attributes.position)?.count >= WORTH_IT && !mesh.geometry.morphAttributes.position?.length) {
        mesh.raycast = searchRaycast;
      }
    });
  }
  return roots;
}
