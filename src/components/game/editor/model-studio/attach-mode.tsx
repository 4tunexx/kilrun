'use client';

import { confirmDialog } from '@/components/ui/ask-dialog';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_WEAPON_DEF,
  resolvePlayerBindings,
  type ArmPart,
  type ArmPose,
  type MapWeaponGrip,
  type WeaponMove,
  type WeaponMoveKind,
} from '../map-document';
import { ARM_LABELS, MovePanel, MOVE_NAMES } from './move-panel';
import * as THREE from 'three';
import { sampleMove, upsertKey, KEY_SNAP } from '../../entities/weapon-move-keys';
import type { WeaponMoveKey } from '../map-document';
import { useUnsavedGuard } from '../studio-guard';
import { gripFor, mapStanceFor, weaponGripKey } from '../../entities/weapon-grip';
import type { PlayerAnimFrame } from '../../entities/player-anim-controller';
import type { WeaponStance, WeaponStanceSetting } from '@shared/weapon-stance';
import { IDLE_FRAME, type GizmoTool } from './studio-viewport';
import { studioWeapons, weaponAttachment, weaponFor, type StudioWeapon } from './weapon-list';
import { Btn, fieldClass, NumberField, Section, type StudioContext } from './studio-ui';
import { weaponPoseSlot } from './weapon-poses';
import { shotKickStrength } from '../../entities/weapon-procedural-anim';
import { weaponSfxFamily } from '@shared/sound-events';

type PoseId = 'idle' | 'walk' | 'run' | 'sprint' | 'back' | 'crouch' | 'slide' | 'jump' | 'aim' | 'reload' | 'attack' | 'holstered';

const POSES: [PoseId, string][] = [
  ['idle', 'Standing'],
  ['walk', 'Walking'],
  ['run', 'Running'],
  ['sprint', 'Sprinting'],
  ['back', 'Backwards'],
  ['crouch', 'Crouched'],
  ['slide', 'Sliding'],
  ['jump', 'Airborne'],
  ['aim', 'Aiming'],
  ['reload', 'Reloading'],
  ['attack', 'Attacking'],
  ['holstered', 'Holstered'],
];

const FRAMES: Record<PoseId, Partial<PlayerAnimFrame>> = {
  idle: {},
  walk: { moving: true, speed: 3 },
  run: { moving: true, speed: 5 },
  sprint: { moving: true, speed: 6.8, sprint: true },
  back: { moving: true, speed: 3, fwd: -1 },
  crouch: { crouch: true },
  slide: { sliding: true, moving: true, speed: 7 },
  jump: { grounded: false },
  aim: { aiming: true },
  reload: {},
  attack: {},
  holstered: {},
};

const TOOLS: [GizmoTool, string, string][] = [
  ['weapon-move', 'Move', 'g'],
  ['weapon-rotate', 'Rotate', 'r'],
  ['weapon-scale', 'Scale', 's'],
];

/** Bends the arms for one weapon without touching the animation clips. */
function ArmSection({
  arms,
  part,
  onPart,
  onChange,
}: {
  arms: ArmPose | undefined;
  part: ArmPart;
  onPart: (part: ArmPart) => void;
  onChange: (arms: ArmPose | undefined) => void;
}) {
  const turn = arms?.[part] ?? [0, 0, 0];
  const set = (index: number, value: number) => {
    const next = [...turn] as [number, number, number];
    next[index] = value;
    onChange({ ...arms, [part]: next });
  };
  return (
    <Section title="Arms (this weapon only)">
      <select className={fieldClass} value={part} onChange={(e) => onPart(e.target.value as ArmPart)} aria-label="Joint">
        {ARM_LABELS.map(([id, label]) => (
          <option key={id} value={id}>
            {label}
            {arms?.[id]?.some(Boolean) ? ' •' : ''}
          </option>
        ))}
      </select>
      {(['Raise / lower', 'Out / in', 'Twist'] as const).map((label, i) => (
        <label key={label} className="block text-[10px] text-white/55">
          {label}: {turn[i]}°
          <input
            type="range"
            min={-180}
            max={180}
            step={1}
            value={turn[i]}
            onChange={(e) => set(i, Number(e.target.value))}
            className="block w-full"
          />
        </label>
      ))}
      <Btn disabled={!arms} onClick={() => onChange(undefined)}>
        Reset arms
      </Btn>
      <p className="text-[10px] text-white/40">Added on top of every pose. The animations are not changed.</p>
    </Section>
  );
}

/** Inspector for where an attached weapon model ends up on the avatar. */
export function AttachMode({ ctx }: { ctx: StudioContext }) {
  const { vp, avatar, entity, doc } = ctx;
  const bindings = useMemo(
    () => resolvePlayerBindings(entity.playerAnims, avatar.clipNames),
    [entity.playerAnims, avatar.clipNames]
  );
  const [custom, setCustom] = useState<StudioWeapon[]>([]);
  const weapons = useMemo(() => [...custom, ...studioWeapons(doc)], [custom, doc]);
  const [url, setUrl] = useState(() => weapons[0]?.url ?? '');
  const weapon = weapons.find((w) => w.url === url) ?? weapons[0];
  const saved = gripFor(doc, weapon?.url);

  const [draft, setDraft] = useState<MapWeaponGrip | null>(null);
  const [tool, setTool] = useState<GizmoTool>('weapon-move');
  const [poseId, setPoseId] = useState<PoseId>('idle');
  const [paused, setPaused] = useState(false);
  const [search, setSearch] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [stance, setStance] = useState<WeaponStance>('unarmed');
  const [ready, setReady] = useState(0);
  const [reseat, setReseat] = useState(0);
  const [anim, setAnim] = useState<WeaponMoveKind | null>(null);
  const [at, setAtState] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [builtInMs, setBuiltInMs] = useState(1500);
  const [keyTool, setKeyTool] = useState<'off' | 'weapon-move' | 'weapon-rotate' | 'hand-move'>('off');
  const dragKey = useRef<WeaponMoveKey | null>(null);
  /** What a click in the view picked: the gun, or one arm joint. */
  const [picked, setPicked] = useState<ArmPart | 'weapon'>('weapon');
  const [joint, setJoint] = useState<ArmPart>('rightUpper');
  const [armTool, setArmTool] = useState<'arm-rotate' | 'arm-reach'>('arm-rotate');
  const dragging = useRef(false);
  const [group, setGroup] = useState('');
  const undo = useRef<(MapWeaponGrip | null)[]>([]);
  const lastEdit = useRef(0);
  const clock = useRef({ anim, at, playing, speed });
  clock.current = { anim, at: clock.current.at, playing, speed };
  const setAt = (next: number) => {
    clock.current.at = next;
    setAtState(next);
  };

  const mapStance = weapon ? mapStanceFor(doc.weaponDef, weapon.url) : undefined;
  const defaults = (): MapWeaponGrip => {
    const att = weapon ? weaponAttachment(doc, weapon) : null;
    return { offset: [0, 0, 0], seat: 2, rotation: att?.rotation ?? [0, 0, 0], scale: att?.scale[0] ?? 1 };
  };
  const grip = draft ?? saved ?? null;
  const values = grip ?? defaults();
  const drawn = poseId !== 'holstered';
  const dirty = draft !== null;
  useUnsavedGuard('the weapon placement', dirty);

  const gripRef = useRef(values);
  gripRef.current = values;
  const live = useRef({ poseId, paused, drawn });
  live.current = { poseId, paused, drawn };
  const repeatAt = useRef(0);

  const change = (patch: Partial<MapWeaponGrip>, settle = true) => {
    // One undo step per burst of edits (a slider drag is one).
    const now = Date.now();
    if (now - lastEdit.current > 600) undo.current = [...undo.current.slice(-60), draft];
    lastEdit.current = now;
    const next = { ...gripRef.current, ...patch };
    gripRef.current = next;
    setDraft(next);
    vp.setGrip(next, live.current.drawn);
    if (settle) setReseat((n) => n + 1);
  };

  useEffect(() => {
    vp.setView('angle');
    return () => {
      vp.setSelection([], 'rotate');
      vp.stopSim();
    };
  }, [vp]);

  const pickPart = (part: ArmPart | 'weapon') => {
    setPicked(part);
    if (part !== 'weapon') {
      setJoint(part);
      // Hands are dragged around; shoulders and elbows are turned.
      setArmTool(part.endsWith('Hand') ? 'arm-reach' : 'arm-rotate');
      if (clock.current.anim) setPlaying(false);
    } else if (clock.current.anim) setKeyTool((t) => (t === 'off' || t === 'hand-move' ? 'weapon-move' : t));
  };

  // Handles for whatever is picked. Plain "rotate" shows none, as nothing is selected.
  useEffect(() => {
    const armed = picked !== 'weapon';
    vp.setKeyDrag(Boolean(anim) && !armed);
    vp.setArmPart(armed ? picked : null);
    vp.setSelection([], armed ? armTool : !anim ? tool : keyTool === 'off' ? 'rotate' : keyTool);
  }, [vp, tool, anim, keyTool, picked, armTool]);
  useEffect(() => {
    vp.setShowJoints(true);
    return () => {
      vp.setShowJoints(false);
      vp.setArmPart(null);
      vp.setKeyDrag(false);
    };
  }, [vp]);

  const bindingKey = JSON.stringify(bindings);
  useEffect(() => {
    vp.startSim(
      bindings,
      {
        frame: () => ({ ...IDLE_FRAME, ...FRAMES[live.current.poseId] }),
        paused: () => live.current.paused,
        drawn: () => live.current.drawn,
      },
      0.12
    );
    setReady((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vp, bindingKey, avatar.clips]);

  // Re-attach (and re-seat) after the model, its values or the pose change.
  useEffect(() => {
    if (!weapon || !ready) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void vp
        .setWeapon(weaponAttachment(doc, weapon), mapStance, grip ? gripRef.current : undefined)
        .then((resolved) => {
          if (cancelled) return;
          setStance(resolved);
          if (grip) vp.setGrip(gripRef.current, live.current.drawn);
        });
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vp, weapon?.url, ready, reseat, Boolean(grip), mapStance]);

  useEffect(() => {
    if (grip) vp.setGrip(gripRef.current, drawn);
    repeatAt.current = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawn, poseId]);

  const stepBack = () => {
    const last = undo.current.pop();
    if (last === undefined) return;
    lastEdit.current = 0;
    setDraft(last);
    const value = last ?? saved ?? defaults();
    gripRef.current = value;
    vp.setGrip(value, live.current.drawn);
    setReseat((n) => n + 1);
  };

  const changeMove = (kind: WeaponMoveKind, move: WeaponMove | undefined) => {
    const moves = { ...gripRef.current.moves };
    if (move) moves[kind] = move;
    else delete moves[kind];
    change({ moves: Object.keys(moves).length ? moves : undefined }, false);
    // A first edit gives the weapon a grip of its own, which has to be seated.
    // Mid-drag it waits: re-seating would swap the model under the handle.
    if (!grip && !dragging.current) setReseat((n) => n + 1);
  };

  const stopMove = () => {
    const controller = vp.animController();
    controller?.cancelInspect();
    controller?.cancelFlourish();
  };

  const showPose = (id: PoseId) => {
    stopMove();
    setAnim(null);
    setPoseId(id);
  };

  const showMove = (kind: WeaponMoveKind) => {
    stopMove();
    setPoseId('idle');
    setPaused(false);
    setAt(0);
    setPlaying(true);
    setAnim(kind);
  };

  const choose = async (next: string) => {
    if (next === weapon?.url) return;
    if (dirty && !(await confirmDialog(`Discard the unsaved placement of “${weapon?.label}”?`))) return;
    setDraft(null);
    undo.current = [];
    stopMove();
    setUrl(next);
  };

  const store = (urls: string[], value: MapWeaponGrip | null) => {
    ctx.saveDoc((d) => {
      const grips = { ...(d.weaponGrips ?? {}) };
      for (const u of urls) {
        if (value) grips[weaponGripKey(u)] = value;
        else delete grips[weaponGripKey(u)];
      }
      return { ...d, weaponGrips: grips };
    });
  };

  const save = () => {
    if (!weapon) return;
    store([weapon.url], gripRef.current);
    setDraft(null);
    ctx.notify('Placement saved', `${weapon.label} now sits like this in Play Test and matches.`);
  };

  const copyTo = async (target: StudioWeapon) => {
    if (!weapon) return;
    const ok = await confirmDialog(`Give “${target.label}” the same placement and animations as “${weapon.label}”?`);
    if (!ok) return;
    store([target.url], gripRef.current);
    ctx.notify('Setup copied', `${target.label} now matches ${weapon.label}.`);
  };

  const copyToType = async () => {
    if (!weapon) return;
    const same = weapons.filter((w) => w.stance === weapon.stance);
    if (!(await confirmDialog(`Use this placement on all ${same.length} ${weapon.stance} weapons?`))) return;
    store(
      same.map((w) => w.url),
      gripRef.current
    );
    setDraft(null);
    ctx.notify('Placement copied', `${same.length} weapons updated.`);
  };

  const reset = async () => {
    if (!weapon) return;
    if (saved && !(await confirmDialog('Remove the saved placement and use the automatic grip?'))) return;
    if (saved) store([weapon.url], null);
    setDraft(null);
    setReseat((n) => n + 1);
  };

  const poseArms = async () => {
    if (!weapon) return;
    if (dirty && !(await confirmDialog('Save this placement first? Cancel keeps you here.'))) return;
    if (dirty) save();
    ctx.poseWeapon({ weapon, slot: weaponPoseSlot(stance, poseId === 'holstered' ? 'idle' : poseId) });
  };

  useLayoutEffect(() => {
    ctx.handlers.current = {
      frame: (dt) => {
        const move = clock.current;
        const controller_ = vp.animController();
        const cls = controller_?.weaponClass();
        if (move.anim && controller_ && cls) {
          const own = gripRef.current.moves;
          controller_.setWeaponMoves(own);
          const standard = controller_.builtInMoveMs(move.anim);
          if (standard !== builtInMs) setBuiltInMs(standard);
          if (move.playing) {
            const ms = own?.[move.anim]?.ms ?? standard;
            // A short rest at the end before it plays again.
            const next = move.at + (dt * 1000 * move.speed) / ms;
            setAt(next > 1.25 ? 0 : next);
          }
          controller_.scrubMove(move.anim, clock.current.at);
        }
        const id = live.current.poseId;
        if ((id !== 'reload' && id !== 'attack') || live.current.paused) return;
        repeatAt.current -= dt;
        if (repeatAt.current > 0) return;
        const controller = vp.animController();
        if (!controller) return;
        if (id === 'reload') repeatAt.current = (controller.triggerReload() || 1500) / 1000 + 0.4;
        else {
          controller.triggerAttack(stance === 'unarmed' ? 'punch' : 'attack', 600);
          if (stance === 'pistol' || stance === 'rifle') {
            controller.triggerShot(shotKickStrength(weaponSfxFamily(weapon?.url)));
          }
          repeatAt.current = 1.4;
        }
      },
      key: (e, down) => {
        if (!down) return false;
        const k = e.key.toLowerCase();
        if ((e.ctrlKey || e.metaKey) && k === 's') save();
        else if ((e.ctrlKey || e.metaKey) && k === 'z') stepBack();
        else if (e.ctrlKey || e.metaKey) return false;
        else if (k === 'escape') pickPart('weapon');
        else if (picked !== 'weapon' && (k === 'r' || k === 'g')) {
          setArmTool(k === 'r' ? 'arm-rotate' : 'arm-reach');
        }
        else if (k === ' ') {
          if (clock.current.anim) setPlaying((p) => !p);
          else setPaused((p) => !p);
        } else if (k === 'f') showMove(clock.current.anim === 'inspect' ? 'flourish' : 'inspect');
        else if (k === 'arrowup' || k === 'arrowdown') {
          const index = listed.findIndex((w) => w.url === weapon?.url);
          const next = listed[index + (k === 'arrowup' ? -1 : 1)];
          if (next) void choose(next.url);
        }
        else {
          const hit = TOOLS.find((t) => t[2] === k);
          if (!hit) return false;
          setPicked('weapon');
          setTool(hit[0]);
        }
        return true;
      },
      onGrip: (patch) => change(patch, false),
      onPickPart: pickPart,
      onArmDrag: (turns) => {
        const kind = clock.current.anim;
        if (!kind) return change({ arms: { ...gripRef.current.arms, ...turns } }, false);
        const move = gripRef.current.moves?.[kind];
        const from = dragKey.current;
        if (move && from) changeMove(kind, upsertKey(move, { ...from, arms: { ...from.arms, ...turns } }));
      },
      onGestureStart: () => {
        dragging.current = true;
        const kind = clock.current.anim;
        if (!kind) return;
        let move = gripRef.current.moves?.[kind];
        if (!move) {
          // Dragging a built-in animation starts this weapon's own version.
          move = { ms: builtInMs, keys: [] };
          changeMove(kind, move);
          ctx.notify('Your own animation started', 'It replaces the built-in one for this weapon. Undo brings it back.');
        }
        setPlaying(false);
        const t = Math.min(1, clock.current.at);
        const here = move.keys.find((k) => Math.abs(k.t - t) <= KEY_SNAP);
        const s = sampleMove(move, t);
        dragKey.current = here ?? { t, pos: s.pos, rot: s.rot, arms: s.arms, hand: s.hand };
      },
      onKeyDrag: (drag) => {
        const kind = clock.current.anim;
        const move = kind ? gripRef.current.moves?.[kind] : undefined;
        const from = dragKey.current;
        if (!kind || !move || !from) return;
        const add = (a: [number, number, number], b: [number, number, number]) =>
          a.map((v, i) => v + b[i]!) as [number, number, number];
        const next = { ...from };
        if (drag.pos) next.pos = add(from.pos, drag.pos);
        if (drag.hand) next.hand = add(from.hand ?? [0, 0, 0], drag.hand);
        if (drag.turn) {
          const deg = THREE.MathUtils.radToDeg;
          const rad = THREE.MathUtils.degToRad;
          const q = new THREE.Quaternion()
            .setFromEuler(new THREE.Euler(rad(from.rot[0]), rad(from.rot[1]), rad(from.rot[2]), 'YXZ'))
            .multiply(drag.turn);
          const e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
          next.rot = [deg(e.x), deg(e.y), deg(e.z)];
        }
        changeMove(kind, upsertKey(move, next));
      },
      onGestureEnd: () => {
        dragging.current = false;
        setReseat((n) => n + 1);
      },
    };
  });

  const vector = (
    label: string,
    value: [number, number, number],
    step: number,
    apply: (v: [number, number, number]) => void
  ) => (
    <>
      <p className="text-[10px] text-white/45">{label}</p>
      <div className="grid grid-cols-3 gap-1">
        {value.map((v, i) => (
          <NumberField
            key={i}
            label={'xyz'[i]!}
            value={v}
            step={step}
            onChange={(n) => {
              const next = [...value] as [number, number, number];
              next[i] = n;
              apply(next);
            }}
          />
        ))}
      </div>
    </>
  );

  const groups = [...new Set(weapons.map((w) => w.group))];
  const listed = weapons.filter(
    (w) => (!group || w.group === group) && `${w.label} ${w.group}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <>
      <aside className="overflow-y-auto border-r border-white/10 [grid-area:left]">
        <Section title="Weapon models">
          <input className={fieldClass} placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className={fieldClass} value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Weapon type">
            <option value="">All types ({weapons.length})</option>
            {groups.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
          <p className="text-[9px] text-white/35">↑ ↓ picks the next weapon · F switches animation</p>
          <div className="flex gap-1">
            <input
              className={fieldClass}
              placeholder="Model URL (.glb / .fbx)"
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
            />
            <Btn
              disabled={!/^(\/|https?:\/\/).+\.(glb|gltf|fbx)(\?.*)?$/i.test(customUrl.trim())}
              onClick={() => {
                const next = customUrl.trim();
                const name = decodeURIComponent(next.split('?')[0]!.split('/').pop()!);
                setCustom((c) => [weaponFor(next, name, 'Added'), ...c.filter((w) => w.url !== next)]);
                setDraft(null);
                setUrl(next);
                setCustomUrl('');
              }}
            >
              Add
            </Btn>
          </div>
        </Section>
        <ul className="p-1">
          {listed.map((w) => (
            <li key={w.url}>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  choose(w.url);
                }}
                className={`flex w-full justify-between gap-1 rounded px-1.5 py-1 text-left text-[11px] ${
                  w.url === weapon?.url ? 'bg-amber-400/20 text-amber-100' : 'text-white/80 hover:bg-white/10'
                }`}
              >
                <span className="truncate">{w.label}</span>
                <span className="shrink-0 text-[9px] text-white/35">
                  {gripFor(doc, w.url) ? <b className="text-emerald-300">placed</b> : w.group}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <div className="space-y-1.5 border-t border-white/10 p-2 [grid-area:bottom]">
        <div className="flex flex-wrap gap-1">
          {POSES.map(([id, label]) => (
            <Btn key={id} active={!anim && poseId === id} onClick={() => showPose(id)}>
              {label}
            </Btn>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[10px] text-white/45">Weapon animations</span>
          {(Object.keys(MOVE_NAMES) as WeaponMoveKind[]).map((kind) => (
            <Btn key={kind} active={anim === kind} onClick={() => showMove(kind)}>
              {MOVE_NAMES[kind]}
              {values.moves?.[kind] ? ' •' : ''}
            </Btn>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[10px] text-white/45">Pick (or click it in the view)</span>
          <Btn active={picked === 'weapon'} onClick={() => pickPart('weapon')} title="Esc">
            Gun
          </Btn>
          {ARM_LABELS.map(([id, label]) => (
            <Btn key={id} active={picked === id} onClick={() => pickPart(id)}>
              {label}
            </Btn>
          ))}
        </div>
        {picked !== 'weapon' ? (
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[10px] text-white/45">Drag in the view</span>
            <Btn active={armTool === 'arm-rotate' || !picked.endsWith('Hand')} onClick={() => setArmTool('arm-rotate')} title="R">
              Turn joint
            </Btn>
            {picked.endsWith('Hand') && (
              <Btn active={armTool === 'arm-reach'} onClick={() => setArmTool('arm-reach')} title="G">
                Move hand (arm follows)
              </Btn>
            )}
            <span className="text-[10px] text-white/40">
              {anim ? 'Saves a key where the timeline is.' : 'Applies to every pose of this weapon.'}
            </span>
          </div>
        ) : (
          anim && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[10px] text-white/45">Drag in the view</span>
              {(
                [
                  ['off', 'Off'],
                  ['weapon-move', 'Move gun'],
                  ['weapon-rotate', 'Turn gun'],
                  ['hand-move', 'Left hand'],
                ] as const
              ).map(([id, label]) => (
                <Btn key={id} active={keyTool === id} onClick={() => setKeyTool(id)}>
                  {label}
                </Btn>
              ))}
            </div>
          )
        )}
        {anim ? (
          <div className="flex items-center gap-2">
            <Btn onClick={() => setPlaying(!playing)} title="Space">
              {playing ? '❚❚ Pause' : '▶ Play'}
            </Btn>
            <select
              className={`${fieldClass} !w-20`}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              aria-label="Playback speed"
            >
              {[0.1, 0.25, 0.5, 1, 2].map((s) => (
                <option key={s} value={s}>
                  {s}×
                </option>
              ))}
            </select>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={Math.min(1, at)}
              onChange={(e) => {
                setPlaying(false);
                setAt(Number(e.target.value));
              }}
              aria-label="Animation timeline"
              className="min-w-0 flex-1"
            />
            <span className="w-10 text-right text-[10px] tabular-nums text-white/55">
              {Math.round(Math.min(1, at) * 100)}%
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1">
            <Btn active={paused} onClick={() => setPaused(!paused)} title="Space">
              {paused ? '▶ Resume' : '❚❚ Freeze pose'}
            </Btn>
            <span className="text-[10px] text-white/40">
              Check each pose: this uses the same attachment code as the match.
            </span>
          </div>
        )}
      </div>

      <aside className="overflow-y-auto border-l border-white/10 [grid-area:right]">
        <Section title={weapon?.label ?? 'No weapon'}>
          <p className="text-[10px] text-white/40">
            {saved ? 'Custom placement saved on this map.' : 'Automatic grip (nothing saved yet).'}
          </p>
          <label className="block text-[10px] text-white/55">
            Animation set
            <select
              className={fieldClass}
              value={values.stance ?? 'auto'}
              onChange={(e) => change({ stance: e.target.value as WeaponStanceSetting })}
            >
              <option value="auto">Automatic ({stance})</option>
              <option value="pistol">Pistol / SMG</option>
              <option value="rifle">Long gun</option>
              <option value="melee">Melee</option>
            </select>
          </label>
          {stance === 'unarmed' && (
            <p className="text-[10px] text-amber-300">
              This model isn’t recognised as a weapon type. Pick an animation set to hold it.
            </p>
          )}
          <div className="flex flex-wrap gap-1">
            {TOOLS.map(([id, label, key]) => (
              <Btn key={id} active={picked === 'weapon' && tool === id} onClick={() => (setPicked('weapon'), setTool(id))} title={key.toUpperCase()}>
                {label}
              </Btn>
            ))}
            <Btn onClick={() => vp.setView('hand')}>Zoom to weapon</Btn>
          </div>
          <Btn onClick={poseArms} title="Open this pose in Animate with the weapon in hand">
            ✎ Pose arms &amp; record
          </Btn>
        </Section>

        {anim ? (
          <MovePanel
            key={`${weapon?.url}:${anim}`}
            kind={anim}
            move={values.moves?.[anim]}
            builtInMs={builtInMs}
            at={Math.min(1, at)}
            onScrub={(t) => {
              setPlaying(false);
              setAt(t);
            }}
            onChange={(move) => changeMove(anim, move)}
            part={joint}
            onPart={pickPart}
          />
        ) : drawn ? (
          <Section title="In hand">
            {vector('Offset from palm (m)', values.offset, 0.01, (offset) => change({ offset }))}
            {vector('Rotation (degrees)', values.rotation, 5, (rotation) => change({ rotation }))}
          </Section>
        ) : (
          <Section title="Holstered">
            {values.backPosition ? (
              <>
                {vector('Position on back', values.backPosition, 0.02, (backPosition) => change({ backPosition }))}
                {vector('Rotation (degrees)', values.backRotation ?? values.rotation, 5, (backRotation) =>
                  change({ backRotation })
                )}
                <Btn onClick={() => change({ backPosition: undefined, backRotation: undefined })}>
                  Keep in hand instead
                </Btn>
              </>
            ) : (
              <>
                <p className="text-[10px] text-white/45">This weapon stays in the hand when not in use.</p>
                <Btn
                  onClick={() =>
                    change({
                      // Clear of the chunky pack body, so it can be seen and adjusted.
                      backPosition: [0, DEFAULT_WEAPON_DEF.backPosition[1], -0.3],
                      backRotation: [...DEFAULT_WEAPON_DEF.backRotation],
                    })
                  }
                >
                  Carry on the back
                </Btn>
              </>
            )}
          </Section>
        )}

        {!anim && drawn && (
          <ArmSection arms={values.arms} part={joint} onPart={pickPart} onChange={(arms) => change({ arms }, false)} />
        )}

        <Section title="Size">
          <NumberField
            label="×"
            value={values.scale}
            step={0.05}
            onChange={(v) => v >= 0.1 && v <= 6 && change({ scale: v })}
          />
        </Section>

        <Section title="Save">
          <select
            className={fieldClass}
            value=""
            disabled={!grip}
            aria-label="Copy this setup to one weapon"
            onChange={(e) => {
              const target = weapons.find((w) => w.url === e.target.value);
              e.currentTarget.blur();
              if (target) void copyTo(target);
            }}
          >
            <option value="">Copy this setup to…</option>
            {weapons
              .filter((w) => w.url !== weapon?.url)
              .map((w) => (
                <option key={w.url} value={w.url}>
                  {w.label}
                  {gripFor(doc, w.url) ? ' (replaces its setup)' : ''}
                </option>
              ))}
          </select>
          <div className="flex flex-wrap gap-1">
            <Btn active={dirty} disabled={!dirty} onClick={save} title="Ctrl+S">
              Save placement
            </Btn>
            <Btn disabled={!undo.current.length} onClick={stepBack} title="Ctrl+Z">
              Undo
            </Btn>
            <Btn disabled={!dirty} onClick={() => (setDraft(null), setReseat((n) => n + 1))}>
              Discard
            </Btn>
            <Btn disabled={!grip} onClick={copyToType}>
              Apply to all {weapon?.stance} weapons
            </Btn>
            <Btn danger disabled={!saved && !dirty} onClick={reset}>
              Reset to automatic
            </Btn>
          </div>
          <p className="text-[10px] text-white/40">
            Then save the map. Matches use what is saved on your MAIN Deathrun map.
          </p>
        </Section>
      </aside>
    </>
  );
}
