import * as THREE from 'three';
import { ensureReactive, type ReactiveConfig } from '@shared/reactive-material';
import { ReactiveFx, type FxBox } from './reactive-fx';

/** What the server tells everyone when a reaction-material prop does something. */
export interface ReactiveNetEvent {
  t: 'hit' | 'break' | 'explode' | 'ignite' | 'shock' | 'toxic' | 'crumble' | 'respawn';
  id: string;
  kind: ReactiveConfig['kind'];
  /** Prop centre and half extents, sim space (x forward, y lateral, z up). */
  x: number;
  y: number;
  z: number;
  hx: number;
  hy: number;
  hz: number;
  dirX?: number;
  dirY?: number;
  radius?: number;
  ms?: number;
  source?: string;
  reason?: string;
  targets?: Array<{ x: number; y: number; z: number }>;
}

export interface ReactiveNetProp {
  id: string;
  phase: string;
  offX: number;
  offY: number;
  cloudUntil: number;
}

interface Tracked {
  root: THREE.Object3D;
  base: THREE.Vector3;
  baseScale: THREE.Vector3;
  amp: number;
}

const simToThree = (x: number, y: number, z: number) => new THREE.Vector3(y, z, x);

/**
 * Draws what the server's reaction-material props are doing: debris, blasts,
 * fire, arcs and clouds, plus hiding / shoving / wobbling the prop's mesh.
 */
export class ReactiveClientFx {
  readonly fx: ReactiveFx;
  private tracked = new Map<string, Tracked>();
  private props = new Map<string, ReactiveNetProp>();

  constructor(
    scene: THREE.Scene,
    private getRoot: (id: string) => THREE.Object3D | undefined,
    private configOf: (id: string) => ReactiveConfig | null,
    private playSound: (key: string) => void
  ) {
    this.fx = new ReactiveFx(scene);
  }

  private track(id: string): Tracked | null {
    let t = this.tracked.get(id);
    if (t) return t;
    const root = this.getRoot(id);
    if (!root) return null;
    t = { root, base: root.position.clone(), baseScale: root.scale.clone(), amp: 0 };
    this.tracked.set(id, t);
    return t;
  }

  private box(ev: ReactiveNetEvent): FxBox {
    const t = this.tracked.get(ev.id);
    return {
      center: simToThree(ev.x, ev.y, ev.z),
      size: new THREE.Vector3(Math.max(0.2, ev.hy * 2), Math.max(0.2, ev.hz * 2), Math.max(0.2, ev.hx * 2)).multiplyScalar(t ? 1 : 1),
    };
  }

  handle(ev: ReactiveNetEvent) {
    const cfg = this.configOf(ev.id) ?? ensureReactive({ kind: ev.kind });
    const t = this.track(ev.id);
    const box = this.box(ev);
    const dir = new THREE.Vector3(ev.dirY ?? 0, 0, ev.dirX ?? 0);
    switch (ev.t) {
      case 'hit': {
        if (t) t.amp = 1;
        this.fx.impact(ev.kind, box.center.clone().setY(box.center.y + box.size.y * 0.1), cfg.color);
        if (ev.kind === 'metal') this.playSound('hit_metal');
        break;
      }
      case 'break': {
        this.fx.debris(ev.kind, box, cfg.debris, dir, ev.kind === 'explosive' ? '' : cfg.color, cfg.intensity);
        if (ev.kind === 'flammable' && ev.reason === 'burned') this.fx.dust(box, 14);
        if (ev.kind !== 'explosive') this.playSound(ev.kind === 'glass' ? 'prop_glass' : 'prop_break');
        if (t) t.root.visible = false;
        break;
      }
      case 'explode':
        this.fx.explosion(box.center, ev.radius ?? cfg.blastRadius, cfg.color, cfg.intensity);
        this.playSound('prop_explode');
        break;
      case 'ignite':
        this.playSound('hit_metal');
        break;
      case 'shock': {
        const top = box.center.clone().setY(box.center.y + box.size.y / 2);
        for (const p of ev.targets ?? []) this.fx.arc(top, simToThree(p.x, p.y, p.z), cfg.color);
        const r = ev.radius ?? cfg.shockRadius;
        for (let i = 0; i < 3; i++) {
          const a = Math.random() * Math.PI * 2;
          this.fx.arc(top, top.clone().add(new THREE.Vector3(Math.cos(a) * r * 0.7, -box.size.y * 0.3 + Math.random() * 0.8, Math.sin(a) * r * 0.7)), cfg.color);
        }
        this.playSound('prop_zap');
        break;
      }
      case 'toxic':
        this.fx.pulse(box.center.clone().setY(box.center.y - box.size.y / 2), ev.radius ?? cfg.cloudRadius, 0x9dff3a);
        this.playSound('prop_break');
        break;
      case 'crumble':
        this.fx.dust(box, 8);
        this.playSound('prop_break');
        break;
      case 'respawn':
        if (t) {
          t.root.visible = true;
          t.root.scale.copy(t.baseScale);
        }
        this.fx.pulse(box.center.clone().setY(box.center.y - box.size.y / 2), Math.max(box.size.x, box.size.z), 0xffffff);
        break;
    }
  }

  /** Latest prop states from the room (call every frame, cheap). */
  sync(props: Iterable<ReactiveNetProp>) {
    this.props.clear();
    for (const p of props) {
      this.props.set(p.id, p);
      const t = this.track(p.id);
      if (!t) continue;
      const down = p.phase === 'down';
      if (t.root.visible === down) t.root.visible = !down;
    }
  }

  update(dt: number, camera: THREE.Camera) {
    const now = Date.now();
    for (const [id, p] of this.props) {
      const t = this.tracked.get(id);
      if (!t) continue;
      const cfg = this.configOf(id);
      t.amp = Math.max(0, t.amp - dt * 2.2);
      const shake = (s: number) => (Math.random() - 0.5) * s;
      let jx = 0;
      let jz = 0;
      if (p.phase === 'crumbling') {
        jx = shake(0.06);
        jz = shake(0.06);
      } else if (p.phase === 'burning') {
        jx = shake(0.004);
        jz = shake(0.004);
      } else if (t.amp > 0 && cfg && cfg.kind !== 'jelly') {
        jx = shake(t.amp * 0.02);
        jz = shake(t.amp * 0.02);
      }
      // Sim x = three z, sim y = three x.
      t.root.position.set(t.base.x + p.offY + jx, t.base.y, t.base.z + p.offX + jz);
      if (cfg?.kind === 'jelly') {
        const w = cfg.wobble * t.amp * Math.sin(now / 1000 * 24);
        t.root.scale.set(t.baseScale.x * (1 + w * 0.22), t.baseScale.y * (1 - w * 0.3), t.baseScale.z * (1 + w * 0.22));
      }
      if (p.phase === 'down') {
        if (p.cloudUntil > now && cfg) {
          const bx = new THREE.Box3().setFromObject(t.root);
          const c = bx.isEmpty() ? t.root.position.clone() : bx.getCenter(new THREE.Vector3());
          this.fx.cloud(c, cfg.cloudRadius, dt, cfg.color, cfg.intensity);
        }
        continue;
      }
      if (p.phase === 'burning' && cfg) {
        t.root.updateMatrixWorld(true);
        const bx = new THREE.Box3().setFromObject(t.root);
        if (!bx.isEmpty()) {
          this.fx.fire({ center: bx.getCenter(new THREE.Vector3()), size: bx.getSize(new THREE.Vector3()) }, dt, cfg.color, cfg.intensity);
        }
      }
    }
    this.fx.update(dt, camera);
  }

  consumeShake() {
    return this.fx.consumeShake();
  }

  dispose() {
    this.fx.dispose();
    this.tracked.clear();
    this.props.clear();
  }
}
