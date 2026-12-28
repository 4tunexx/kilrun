import * as THREE from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { createInkRenderer } from './cel-shading';
import { ShaderGate, withoutObjects } from './shader-gate';

export type BloomComposer = {
  setSize: (w: number, h: number) => void;
  setPixelRatio: (ratio: number) => void;
  /** False: something new isn't ready to draw yet, the last picture stays. */
  render: () => boolean;
  dispose: () => void;
};

type TransformOverlay = THREE.Object3D & {
  isTransformControlsRoot?: boolean;
  isTransformControlsGizmo?: boolean;
  isTransformControlsPlane?: boolean;
};

/** The editor's own handles are not part of the map: they are always there, and never wait for anything. */
function isOverlay(obj: THREE.Object3D): boolean {
  const typed = obj as TransformOverlay;
  return (
    obj.name === '__gizmos' ||
    !!(typed.isTransformControlsRoot || typed.isTransformControlsGizmo || typed.isTransformControlsPlane)
  );
}

export interface DrawnObjects {
  drawn: THREE.Object3D[];
  glowing: THREE.Mesh[];
  /** Which lights are on; every shader is built for exactly these. */
  lights: Record<string, number>;
}

/** Everything visible, in one walk: crowds of characters (hundreds of bones) make walking the scene costly. */
export function gatherDrawn(
  obj: THREE.Object3D,
  into: DrawnObjects = { drawn: [], glowing: [], lights: {} },
  glows = true
): DrawnObjects {
  if (!obj.visible || isOverlay(obj)) return into;
  if (obj.userData.skipBloom === true) glows = false;
  const kind = obj as THREE.Mesh & THREE.Line & THREE.Sprite & THREE.Points;
  if (kind.isMesh || kind.isLine || kind.isSprite || kind.isPoints) into.drawn.push(obj);
  const light = obj as THREE.Light;
  if (light.isLight) {
    const kind = `${light.type}${light.castShadow ? '+' : ''}`;
    into.lights[kind] = (into.lights[kind] ?? 0) + 1;
  }
  if (glows && kind.isMesh && obj.userData.bloom === true && Number(obj.userData.bloomStrength) > 0.01) into.glowing.push(kind);
  for (const child of obj.children) gatherDrawn(child, into, glows);
  return into;
}

const glowMaterials = new WeakMap<THREE.Mesh, { source: THREE.Material; glow: THREE.Material }[]>();
const tint = new THREE.Color();

/** What a glowing surface adds to the glow: only the colour it was given, as strong as its slider says. */
function glowMaterial(mesh: THREE.Mesh, source: THREE.Material, slot: number): THREE.Material {
  if (!('emissive' in source)) return source;
  const lit = source as THREE.MeshStandardMaterial;
  let slots = glowMaterials.get(mesh);
  if (!slots) glowMaterials.set(mesh, (slots = []));
  let entry = slots[slot];
  if (entry?.source !== source) {
    entry?.glow.dispose();
    entry = {
      source,
      glow: new THREE.MeshBasicMaterial({
        map: lit.emissiveMap,
        alphaMap: lit.alphaMap,
        alphaTest: lit.alphaTest,
        side: lit.side,
        transparent: lit.transparent,
        blending: lit.blending,
        toneMapped: false,
        depthWrite: false,
        // The depth it is compared with was smoothed at the edges.
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -4,
      }),
    };
    slots[slot] = entry;
  }
  const glow = entry.glow as THREE.MeshBasicMaterial;
  const strength = Number(mesh.userData.bloomStrength);
  tint.set(typeof mesh.userData.bloomColor === 'string' ? mesh.userData.bloomColor : '#00f0ff');
  // Linear with the Glow Intensity slider, no cliff around 1.0.
  glow.color.copy(tint).multiplyScalar(0.08 + strength * 0.72);
  glow.opacity = lit.opacity;
  return glow;
}

/**
 * Bloom only meshes marked `userData.bloom` (Glow & Emissive).
 * Halo strength comes from `userData.bloomStrength` (0–1), not from surface brightness,
 * so Brightness and Glow Intensity can be authored separately.
 *
 * The glowing meshes alone are drawn a second time, against the depth of the finished picture.
 */
export function createBloomComposer(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera
): BloomComposer {
  const ink = createInkRenderer(renderer);
  const gate = new ShaderGate(renderer, ink.target);
  const glowTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  glowTarget.depthTexture = ink.target.depthTexture;
  const pass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.32, 0.18, 0.12);
  const glowScene = new THREE.Scene();
  glowScene.matrixWorldAutoUpdate = false;
  /** Stand-ins that share everything with the real mesh except its material and children. */
  const standIns = new WeakMap<THREE.Mesh, THREE.Mesh>();
  const oldClear = new THREE.Color();

  const drawGlow = (glowing: THREE.Mesh[]): THREE.Texture => {
    const { width, height } = ink.target;
    if (glowTarget.width !== width || glowTarget.height !== height) {
      glowTarget.setSize(width, height);
      pass.setSize(width, height);
    }
    glowScene.fog = scene.fog;
    glowScene.children = glowing.map((mesh) => {
      let standIn = standIns.get(mesh);
      if (!standIn) {
        standIn = Object.create(mesh, { children: { value: [] }, material: { value: null, writable: true } }) as THREE.Mesh;
        standIns.set(mesh, standIn);
      }
      standIn.material = Array.isArray(mesh.material)
        ? mesh.material.map((m, i) => glowMaterial(mesh, m, i))
        : glowMaterial(mesh, mesh.material, 0);
      return standIn;
    });
    const auto = renderer.autoClear;
    const shadows = renderer.shadowMap.autoUpdate;
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(oldClear);
    renderer.autoClear = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0x000000, 0);
    try {
      renderer.setRenderTarget(glowTarget);
      renderer.clear(true, false, false);
      renderer.render(glowScene, camera);
      pass.render(renderer, glowTarget, glowTarget, 0, false);
    } finally {
      glowScene.children = [];
      renderer.autoClear = auto;
      renderer.shadowMap.autoUpdate = shadows;
      renderer.setClearColor(oldClear, alpha);
    }
    return glowTarget.texture;
  };

  return {
    setSize() {
      // Follows the drawing buffer, see drawGlow.
    },
    setPixelRatio() {},
    render() {
      const { drawn, glowing, lights } = gatherDrawn(scene);
      const unready = gate.check(scene, camera, drawn, JSON.stringify(lights));
      if (!unready) return false;
      const shown = unready.length ? glowing.filter((m) => !unready.includes(m)) : glowing;
      // Most views have nothing that glows.
      withoutObjects(unready, () => ink.render(scene, camera, shown.length ? () => drawGlow(shown) : null));
      return true;
    },
    dispose() {
      glowTarget.depthTexture = null;
      glowTarget.dispose();
      pass.dispose();
      ink.dispose();
    },
  };
}
