/**
 * Drag handles for one add-on on the Skin Maker's gun: move, turn or stretch it
 * in the view, then turn where it ended up back into the piece's numbers.
 */
import * as THREE from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import type { WeaponAddon } from '@/lib/weapon-addons';

export type AddonTool = 'translate' | 'rotate' | 'scale';

const round = (v: number, step: number) => Math.round(v / step) * step;
const clamp = THREE.MathUtils.clamp;

function findPiece(weapon: THREE.Object3D | null, id: string | null): THREE.Object3D | null {
  if (!weapon || !id) return null;
  let hit: THREE.Object3D | null = null;
  weapon.traverse((o) => {
    if (!hit && o.userData.addonId === id) hit = o;
  });
  return hit;
}

export class AddonGizmo {
  private controls: TransformControls;
  private piece: THREE.Object3D | null = null;
  private before = new THREE.Vector3();
  dragging = false;

  constructor(
    camera: THREE.Camera,
    element: HTMLElement,
    private scene: THREE.Scene,
    private onDone: (id: string, patch: (addon: WeaponAddon) => Partial<WeaponAddon>) => void
  ) {
    this.controls = new TransformControls(camera, element);
    this.controls.setSize(0.75);
    scene.add(this.controls.getHelper());
    this.controls.addEventListener('dragging-changed', (e) => {
      this.dragging = Boolean((e as unknown as { value: boolean }).value);
      if (this.dragging) this.before.copy(this.piece?.scale ?? this.before);
      else this.commit();
    });
  }

  /** True while the pointer is over a handle. */
  get busy() {
    return this.dragging || Boolean(this.controls.axis);
  }

  attach(weapon: THREE.Object3D | null, id: string | null, tool: AddonTool) {
    if (this.dragging) return;
    this.piece = findPiece(weapon, id);
    if (!this.piece) {
      this.controls.detach();
      return;
    }
    this.controls.attach(this.piece);
    this.controls.setMode(tool);
    this.controls.setSpace(tool === 'translate' ? 'world' : 'local');
  }

  detach() {
    this.piece = null;
    this.controls.detach();
  }

  private commit() {
    const piece = this.piece;
    const mount = piece?.userData.mount as { origin: [number, number, number]; unit: number } | undefined;
    if (!piece || !mount) return;
    const id = piece.userData.addonId as string;
    const mode = this.controls.getMode();
    const [ox, oy, oz] = mount.origin;
    if (mode === 'translate') {
      const at = piece.position;
      const along = round(clamp((at.x - ox) / mount.unit, -1, 1), 0.001);
      const up = round(clamp((at.y - oy) / mount.unit, -1, 1), 0.001);
      const side = round(clamp((at.z - oz) / mount.unit, -1, 1), 0.001);
      this.onDone(id, () => ({ along, move: [0, up, side] }));
    } else if (mode === 'rotate') {
      const turn = [piece.rotation.x, piece.rotation.y, piece.rotation.z].map((v) =>
        round(THREE.MathUtils.radToDeg(v), 1)
      ) as [number, number, number];
      this.onDone(id, () => ({ turn }));
    } else {
      const ratio = [0, 1, 2].map((k) => Math.abs(piece.scale.getComponent(k) / (this.before.getComponent(k) || 1))) as [number, number, number];
      this.onDone(id, (addon) => ({
        stretch: addon.stretch.map((v, k) => round(clamp(v * ratio[k]!, 0.2, 4), 0.01)) as [number, number, number],
      }));
    }
  }

  dispose() {
    this.controls.detach();
    this.scene.remove(this.controls.getHelper());
    this.controls.dispose();
  }
}
