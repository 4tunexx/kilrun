import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { createInkRenderer } from './cel-shading';

export type BloomComposer = {
  setSize: (w: number, h: number) => void;
  setPixelRatio: (ratio: number) => void;
  render: () => void;
  dispose: () => void;
};

const darkMesh = new THREE.MeshBasicMaterial({ color: 0x000000 });
const darkLine = new THREE.LineBasicMaterial({ color: 0x000000 });
const darkSprite = new THREE.SpriteMaterial({ color: 0x000000 });

type BloomTweak = {
  mat: THREE.MeshStandardMaterial;
  color: THREE.Color;
  emissive: THREE.Color;
  emissiveIntensity: number;
  toneMapped: boolean;
};

type TransformOverlay = THREE.Object3D & {
  isTransformControlsRoot?: boolean;
  isTransformControlsGizmo?: boolean;
  isTransformControlsPlane?: boolean;
};

/**
 * Editor overlays (transform helper, collision pads) must never receive the
 * shared dark material. TransformControls highlights a hovered plate by
 * mutating `handle.material` to yellow during `updateMatrixWorld` — which
 * runs inside the bloom render. If that handle was swapped onto `darkMesh`,
 * every darkened surface (the selected hammer box) renders as a solid yellow
 * volume in the bloom buffer.
 */
function isOverlay(obj: THREE.Object3D): boolean {
  const typed = obj as TransformOverlay;
  return (
    obj.userData.skipBloom === true ||
    obj.name === '__gizmos' ||
    !!(typed.isTransformControlsRoot || typed.isTransformControlsGizmo || typed.isTransformControlsPlane)
  );
}

export interface DrawnObjects {
  drawn: THREE.Object3D[];
  /** Editor overlays; everything below one goes along with it and is not in `drawn`. */
  overlays: THREE.Object3D[];
  glows: boolean;
}

/** Everything visible, in one walk: crowds of characters (hundreds of bones) make walking the scene costly. */
export function gatherDrawn(obj: THREE.Object3D, into: DrawnObjects = { drawn: [], overlays: [], glows: false }): DrawnObjects {
  if (!obj.visible) return into;
  if (isOverlay(obj)) {
    into.overlays.push(obj);
    return into;
  }
  const kind = obj as THREE.Mesh & THREE.Line & THREE.Sprite;
  if (kind.isMesh || kind.isLine || kind.isSprite) into.drawn.push(obj);
  if (obj.userData.bloom === true && Number(obj.userData.bloomStrength) > 0.01) into.glows = true;
  for (const child of obj.children) gatherDrawn(child, into);
  return into;
}

function resetSharedDarkMaterials() {
  darkMesh.color.setHex(0x000000);
  darkMesh.opacity = 1;
  darkLine.color.setHex(0x000000);
  darkLine.opacity = 1;
  darkSprite.color.setHex(0x000000);
  darkSprite.opacity = 1;
}

/**
 * Bloom only meshes marked `userData.bloom` (Glow & Emissive).
 * Halo strength comes from `userData.bloomStrength` (0–1), not from surface brightness,
 * so Brightness and Glow Intensity can be authored separately.
 */
export function createBloomComposer(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera
): BloomComposer {
  const size = new THREE.Vector2();
  renderer.getSize(size);
  const w = Math.max(1, size.x);
  const h = Math.max(1, size.y);

  const saved: { obj: THREE.Mesh; mat: THREE.Material | THREE.Material[] }[] = [];
  const tweaks: BloomTweak[] = [];
  const bloomTint = new THREE.Color();

  const darken = (obj: THREE.Object3D) => {

    const strength = Number(obj.userData?.bloomStrength);
    const bloomOn = obj.userData?.bloom === true && Number.isFinite(strength) && strength > 0.01;
    const mesh = obj as THREE.Mesh;
    const line = obj as THREE.Line;
    const sprite = obj as THREE.Sprite;

    if (bloomOn && mesh.isMesh) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m || !('emissive' in m)) continue;
        const mat = m as THREE.MeshStandardMaterial;
        tweaks.push({
          mat,
          color: mat.color.clone(),
          emissive: mat.emissive.clone(),
          emissiveIntensity: mat.emissiveIntensity,
          toneMapped: mat.toneMapped,
        });
        const hex = typeof obj.userData.bloomColor === 'string' ? obj.userData.bloomColor : '#00f0ff';
        bloomTint.set(hex);
        mat.color.setRGB(0, 0, 0);
        mat.emissive.copy(bloomTint);
        // Linear with the Glow Intensity slider — no threshold cliff around 1.0.
        mat.emissiveIntensity = 0.08 + strength * 0.72;
        mat.toneMapped = false;
      }
      return;
    }

    if (mesh.isMesh) {
      saved.push({ obj: mesh, mat: mesh.material });
      mesh.material = darkMesh;
    } else if (line.isLine) {
      saved.push({ obj: mesh, mat: line.material });
      line.material = darkLine;
    } else if (sprite.isSprite) {
      saved.push({ obj: mesh, mat: sprite.material });
      sprite.material = darkSprite;
    }
  };

  const renderScene = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.32, 0.18, 0.12);
  const bloomComposer = new EffectComposer(renderer);
  bloomComposer.renderToScreen = false;
  bloomComposer.addPass(renderScene);
  bloomComposer.addPass(bloomPass);

  const ink = createInkRenderer(renderer);

  return {
    setSize(nw, nh) {
      const width = Math.max(1, nw);
      const height = Math.max(1, nh);
      bloomComposer.setSize(width, height);
    },
    setPixelRatio(ratio) {
      bloomComposer.setPixelRatio(ratio);
    },
    render() {
      // Most views have nothing that glows: drawing the scene twice for them would be wasted.
      const { drawn, overlays, glows } = gatherDrawn(scene);
      if (!glows) {
        ink.render(scene, camera);
        return;
      }
      saved.length = 0;
      tweaks.length = 0;
      resetSharedDarkMaterials();
      for (const overlay of overlays) overlay.visible = false;
      for (const obj of drawn) darken(obj);
      try {
        bloomComposer.render();
      } finally {
        for (const overlay of overlays) overlay.visible = true;
        resetSharedDarkMaterials();
        for (const t of tweaks) {
          t.mat.color.copy(t.color);
          t.mat.emissive.copy(t.emissive);
          t.mat.emissiveIntensity = t.emissiveIntensity;
          t.mat.toneMapped = t.toneMapped;
        }
        tweaks.length = 0;
        for (const { obj, mat } of saved) obj.material = mat;
        saved.length = 0;
      }
      // Nothing moved since the glow was drawn, so places need not be worked out again.
      const auto = scene.matrixWorldAutoUpdate;
      scene.matrixWorldAutoUpdate = false;
      try {
        ink.render(scene, camera, bloomComposer.renderTarget2.texture);
      } finally {
        scene.matrixWorldAutoUpdate = auto;
      }
    },
    dispose() {
      bloomComposer.dispose();
      ink.dispose();
    },
  };
}
