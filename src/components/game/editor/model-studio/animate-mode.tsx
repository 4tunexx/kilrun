'use client';

import { confirmDialog } from '@/components/ui/ask-dialog';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from 'react';
import * as THREE from 'three';
import {
  ensureAnimation,
  generateId,
  PLAYER_ANIM_SLOTS,
  resolvePlayerBindings,
  type PlayerAnimSlot,
  type PlayerAuthoredClip,
} from '../map-document';
import { loadAnimatedPrefab } from '../model-scan';
import { listClipBones, retargetClip } from '../mixamo-import';
import { authoredClipsToThree } from '../player-mesh-edits';
import {
  clearRange,
  closeLoop,
  FPS,
  fromAuthored,
  fromThreeClip,
  graftTracks,
  isAuthoredClip,
  keyTimes,
  mirrorClip,
  mirrorPose,
  newClip,
  offsetKeys,
  parseTrackId,
  poseAt,
  removeKeys,
  moveKeys,
  reverseClip,
  setDuration,
  simplifyTracks,
  smoothKeys,
  snapTime,
  toAuthored,
  trackId,
  writePose,
  type EditClip,
  type Pose,
} from './anim-doc';
import { bodyParts, pickBones, shortBoneName } from './bone-groups';
import { canMove, canReach, type GizmoTool, type PoseWeapon, type StudioViewport } from './studio-viewport';
import { gripFor, mapStanceFor, stanceForWeapon } from '../../entities/weapon-grip';
import type { WeaponStance } from '@shared/weapon-stance';
import { studioWeapons, weaponAttachment, type StudioWeapon } from './weapon-list';
import { weaponPoseChoices } from './weapon-poses';
import { Timeline } from './timeline';
import { Btn, fieldClass, NumberField, Section, type StudioContext } from './studio-ui';

const COUNTDOWN_SEC = 3;
const NUDGE_M = 0.02;
const TILT_DEG = 5;

type Nudge = Parameters<StudioViewport['nudgeHands']>[0];
/** Buttons that move or tilt the hold in small, repeatable steps. */
const NUDGES: [string, Nudge, string][] = [
  ['↑ Up', { shift: [0, NUDGE_M, 0] }, 'Raise both hands'],
  ['↓ Down', { shift: [0, -NUDGE_M, 0] }, 'Lower both hands'],
  ['Forward', { shift: [0, 0, NUDGE_M] }, 'Push the hold away from the body'],
  ['Back', { shift: [0, 0, -NUDGE_M] }, 'Pull the hold towards the body'],
  ['← Left', { shift: [NUDGE_M, 0, 0] }, 'To the character’s left'],
  ['→ Right', { shift: [-NUDGE_M, 0, 0] }, 'To the character’s right'],
  ['Muzzle up', { turn: { axis: 'x', degrees: -TILT_DEG } }, 'Tilt up'],
  ['Muzzle down', { turn: { axis: 'x', degrees: TILT_DEG } }, 'Tilt down'],
  ['Muzzle left', { turn: { axis: 'y', degrees: TILT_DEG } }, 'Swing left'],
  ['Muzzle right', { turn: { axis: 'y', degrees: -TILT_DEG } }, 'Swing right'],
  ['Roll left', { turn: { axis: 'z', degrees: -TILT_DEG } }, 'Cant the gun'],
  ['Roll right', { turn: { axis: 'z', degrees: TILT_DEG } }, 'Cant the gun'],
];
const HISTORY_LIMIT = 80;

const only = (pose: Pose, bones: string[]) =>
  bones.length
    ? Object.fromEntries(Object.entries(pose).filter(([id]) => bones.includes(parseTrackId(id).bone)))
    : pose;

/** What survives a visit to another Model Studio screen. */
export interface AnimateKeep {
  clip: EditClip | null;
  dirty: boolean;
  selection: string[];
  time: number;
  past: EditClip[];
  weapon: StudioWeapon | null;
}

export function AnimateMode({
  ctx,
  baseClips,
  keep,
}: {
  ctx: StudioContext;
  /** The model's own takes, before any authored override. */
  baseClips: THREE.AnimationClip[];
  keep: MutableRefObject<AnimateKeep | null>;
}) {
  const { vp, avatar, entity, doc } = ctx;
  const authored = entity.playerAuthoredClips ?? [];
  const bindings = useMemo(
    () => resolvePlayerBindings(entity.playerAnims, avatar.clipNames),
    [entity.playerAnims, avatar.clipNames]
  );

  const [kept] = useState(() => keep.current);
  const [clip, setClipState] = useState<EditClip | null>(kept?.clip ?? null);
  const [time, setTimeState] = useState(kept?.time ?? 0);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [selection, setSelection] = useState<string[]>(kept?.selection ?? []);
  const [tool, setTool] = useState<GizmoTool>('rotate');
  const [symmetry, setSymmetry] = useState(false);
  const [autoKey, setAutoKey] = useState(true);
  const [wholeClip, setWholeClip] = useState(false);
  const [fingers, setFingers] = useState(false);
  const [trail, setTrail] = useState(false);
  const [dirty, setDirty] = useState(kept?.dirty ?? false);
  const [countdown, setCountdown] = useState(0);
  const [recording, setRecording] = useState(false);
  const [search, setSearch] = useState('');
  const [boneSearch, setBoneSearch] = useState('');
  const [groupName, setGroupName] = useState('');
  const [graftFrom, setGraftFrom] = useState('');
  const [stretch, setStretch] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const [held, setHeld] = useState<StudioWeapon | null>(kept?.weapon ?? null);
  const [heldStance, setHeldStance] = useState<WeaponStance>('unarmed');
  const [supportLock, setSupportLock] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);

  const past = useRef<EditClip[]>(kept?.past ?? []);
  const future = useRef<EditClip[]>([]);
  const pending = useRef<Pose>({});
  const clipboard = useRef<Pose | null>(null);
  const gesture = useRef<{ clip: EditClip; pose: Pose } | null>(null);
  const recorded = useRef(new Set<string>());
  const traceStale = useRef(true);
  const live = useRef({ clip, time, playing, loop, speed, recording, trail, selection });
  Object.assign(live.current, { clip, time, playing, loop, speed, recording, trail, selection });

  const setClip = (next: EditClip | null) => {
    live.current.clip = next;
    traceStale.current = true;
    setClipState(next);
  };
  const setTime = (t: number) => {
    live.current.time = t;
    setTimeState(t);
  };
  const clearPending = () => {
    pending.current = {};
    setPendingCount(0);
  };
  const seek = (t: number) => {
    const c = live.current.clip;
    if (!c) return;
    clearPending();
    setPlaying(false);
    setTime(Math.max(0, Math.min(c.duration, snapTime(t))));
  };
  const remember = () => {
    const c = live.current.clip;
    if (!c) return;
    past.current = [...past.current.slice(-HISTORY_LIMIT), c];
    future.current = [];
  };
  const edit = (change: (c: EditClip) => EditClip) => {
    const c = live.current.clip;
    if (!c) return;
    remember();
    setClip(change(c));
    setDirty(true);
  };
  const step = (from: typeof past, to: typeof past) => {
    const next = from.current.pop();
    if (!next || !live.current.clip) return;
    to.current.push(live.current.clip);
    clearPending();
    setClip(next);
    setTime(Math.min(live.current.time, next.duration));
    setDirty(true);
  };
  const undo = () => step(past, future);
  const redo = () => step(future, past);

  // Kept current on every render, so the shell can try or protect unsaved work.
  useLayoutEffect(() => {
    keep.current = { clip, dirty, selection, time, past: past.current, weapon: held };
  });

  // ── Library ──

  const editableOf = (name: string): EditClip | null => {
    const mine = authored.find((c) => c.name === name);
    if (mine) return fromAuthored(mine);
    const base = baseClips.find((c) => c.name === name);
    return base ? fromThreeClip(base, name) : null;
  };

  const show = (next: EditClip, isNew = false) => {
    past.current = [];
    future.current = [];
    clearPending();
    setClip(next);
    setTime(0);
    setDirty(isNew);
    setPlaying(!isNew);
  };

  // Callers test `dirty` first so a clean editor never yields to the event loop.
  const confirmDiscard = () => confirmDialog(`Discard unsaved changes to “${clip?.name}”?`);

  const open = async (name: string) => {
    if (dirty && !(await confirmDiscard())) return;
    const next = editableOf(name);
    if (next) show(next);
  };

  const freeName = (wanted: string) => {
    let name = wanted;
    for (let i = 2; avatar.clipNames.includes(name); i++) name = `${wanted} ${i}`;
    return name;
  };

  /** Open the take a slot plays, ready for posing the arms. */
  const openSlot = async (slot: PlayerAnimSlot) => {
    const name = bindings[slot];
    if (!name) {
      ctx.notify('No animation for that yet', 'Press + New, pose it, then “Save & use for…”.');
      return;
    }
    if (live.current.clip?.name !== name) {
      if (dirty && !(await confirmDiscard())) return;
      const next = editableOf(name);
      if (!next) return;
      show(next);
    }
    clearPending();
    setPlaying(false);
    setTool('hold');
    // Raising an arm should raise it through the whole take.
    setWholeClip(true);
  };

  useEffect(() => {
    const request = ctx.takePoseRequest();
    if (request) {
      setHeld(request.weapon);
      openSlot(request.slot);
    }
    if (!live.current.clip) {
      const first = bindings.idle ?? avatar.clipNames[0];
      const next = first ? editableOf(first) : null;
      if (next) show(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Weapon in hand ──

  const poseWeapon = (weapon: StudioWeapon): PoseWeapon => {
    const authoredGrip = gripFor(doc, weapon.url);
    return {
      att: weaponAttachment(doc, weapon),
      stance: mapStanceFor(doc.weaponDef, weapon.url),
      authored: authoredGrip,
    };
  };
  const stanceName =
    held && stanceForWeapon({ modelUrl: held.url, kind: held.kind, override: gripFor(doc, held.url)?.stance });
  // The gun is aimed by the stance's idle, so follow it live while it is edited.
  const editingReference = Boolean(clip && stanceName && bindings[`${stanceName}_idle` as PlayerAnimSlot] === clip.name);
  const followReference = () => {
    const current = live.current.clip;
    const [three] = current ? authoredClipsToThree([toAuthored(current)]) : [];
    if (three) vp.refreshPoseReference(three);
  };

  useEffect(() => {
    let cancelled = false;
    void vp.setPoseWeapon(held ? poseWeapon(held) : null, bindings).then((stance) => {
      if (cancelled) return;
      setHeldStance(held ? stance : 'unarmed');
      if (editingReference) followReference();
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vp, held?.url, avatar.clips, editingReference]);
  useEffect(() => {
    if (editingReference) followReference();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clip]);
  useEffect(() => () => void vp.setPoseWeapon(null, {}), [vp]);
  const twoHanded = Boolean(held) && heldStance !== 'melee';
  useEffect(() => vp.setSupportLock(supportLock && twoHanded), [vp, supportLock, twoHanded]);

  const storeClips = (clips: PlayerAuthoredClip[], extra: Record<string, string> = {}) => {
    const names = new Set(clips.map((c) => c.name));
    ctx.saveEntity({
      playerAuthoredClips: [...authored.filter((c) => !names.has(c.name)), ...clips],
      animation: {
        ...ensureAnimation(entity),
        availableClips: [...new Set([...avatar.clipNames, ...names])],
      },
      ...(Object.keys(extra).length ? { playerAnims: { ...bindings, ...extra } } : {}),
    });
  };

  const save = (slot?: PlayerAnimSlot) => {
    const c = live.current.clip;
    if (!c) return;
    const name = c.name.trim() || freeName('Animation');
    storeClips([toAuthored({ ...c, name })], slot ? { [slot]: name } : {});
    if (name !== c.name) setClip({ ...c, name });
    setDirty(false);
    ctx.notify(
      slot ? `Saved and bound to ${PLAYER_ANIM_SLOTS.find((s) => s.id === slot)?.label}` : 'Animation saved',
      `“${name}” is stored on this map's player.`
    );
  };

  const remove = async () => {
    if (!clip || !authored.some((c) => c.name === clip.name)) return;
    const hasBase = baseClips.some((c) => c.name === clip.name);
    const question = hasBase
      ? `Throw away your edit of “${clip.name}” and go back to the original?`
      : `Delete the animation “${clip.name}”?`;
    if (!(await confirmDialog(question))) return;
    ctx.saveEntity({
      playerAuthoredClips: authored.filter((c) => c.name !== clip.name),
      animation: {
        ...ensureAnimation(entity),
        availableClips: avatar.clipNames.filter((n) => hasBase || n !== clip.name),
      },
    });
    const base = baseClips.find((c) => c.name === (hasBase ? clip.name : bindings.idle));
    if (base) show(fromThreeClip(base, base.name));
    else {
      setClip(null);
      setDirty(false);
    }
  };

  const createNew = async () => {
    if (dirty && !(await confirmDiscard())) return;
    const next = newClip(freeName('New animation'), 1, vp.currentPose());
    show(next, true);
  };

  const duplicate = () => {
    if (!clip) return;
    show({ ...clip, name: freeName(`${clip.name} copy`) }, true);
  };

  const exportJson = () => {
    if (!clip) return;
    const blob = new Blob([JSON.stringify(toAuthored(clip))], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${clip.name.replace(/[^\w-]+/g, '_')}.anim.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importFile = async (file: File) => {
    if (dirty && !(await confirmDiscard())) return;
    try {
      if (/\.json$/i.test(file.name)) {
        const raw = JSON.parse(await file.text()) as unknown;
        const list = (Array.isArray(raw) ? raw : [raw]).filter(isAuthoredClip);
        if (!list.length) throw new Error('No animation found in that JSON file.');
        storeClips(list);
        show(fromAuthored(list[0]!));
        ctx.notify(`Imported ${list.length} animation(s)`);
        return;
      }
      const url = URL.createObjectURL(file);
      const loaded = await loadAnimatedPrefab(url, /\.fbx$/i.test(file.name)).finally(() =>
        URL.revokeObjectURL(url)
      );
      const stem = file.name.replace(/\.\w+$/, '');
      const imported: PlayerAuthoredClip[] = [];
      loaded.clips.forEach((source, i) => {
        const map: Record<string, string> = {};
        for (const { sourceBone, guess } of listClipBones(source, avatar.bones)) {
          if (guess) map[sourceBone] = guess;
        }
        const name = freeName(loaded.clips.length > 1 ? `${stem} ${i + 1}` : stem);
        const built = retargetClip(source, map, name);
        if (!built?.usedTracks) return;
        const [three] = authoredClipsToThree([built.authored]);
        if (three) imported.push(toAuthored(fromThreeClip(three, name)));
      });
      if (!imported.length) throw new Error('No bones in that file match this skeleton.');
      storeClips(imported);
      show(fromAuthored(imported[0]!));
      ctx.notify(
        `Imported ${imported.length} animation(s)`,
        'Bones were matched by name. For manual mapping use Player Model → Import.'
      );
    } catch (err) {
      ctx.notify('Import failed', err instanceof Error ? err.message : 'Unreadable file');
    }
  };

  // ── Pose operations ──

  const shownPose = (): Pose => {
    const c = live.current.clip;
    return c ? { ...poseAt(c, live.current.time), ...pending.current } : {};
  };
  const write = (pose: Pose) => {
    clearPending();
    edit((c) => writePose(c, live.current.time, pose, vp.restPose()));
  };
  const keyPose = () => {
    const all = only(vp.currentPose(), selection);
    write({ ...all, ...pending.current });
  };
  const deleteKeysHere = () =>
    edit((c) => removeKeys(c, live.current.time, selection.length ? selection : undefined));
  const copyPose = () => {
    clipboard.current = only(shownPose(), selection);
    ctx.notify('Pose copied', selection.length ? `${selection.length} bone(s)` : 'Whole body');
  };
  const pastePose = (mirrored: boolean) => {
    if (clipboard.current) write(mirrored ? mirrorPose(clipboard.current) : clipboard.current);
  };
  const resetPose = () => {
    const rest = only(vp.restPose(), selection);
    write(Object.fromEntries(Object.entries(rest).filter(([id]) => id.endsWith('.quaternion'))));
  };
  const keyAndStep = () => {
    const c = live.current.clip;
    if (!c) return;
    const at = live.current.time;
    const next = at + 0.2;
    edit((cur) => {
      const longer = next > cur.duration ? setDuration(cur, next, false) : cur;
      return writePose(longer, at, vp.currentPose(), vp.restPose());
    });
    clearPending();
    setTime(snapTime(next));
  };
  const jumpKey = (dir: 1 | -1) => {
    const c = live.current.clip;
    if (!c) return;
    const times = keyTimes(c, selection.length ? selection : undefined);
    const t = live.current.time;
    const target =
      dir > 0 ? times.find((x) => x > t + 0.01) : [...times].reverse().find((x) => x < t - 0.01);
    if (target !== undefined) seek(target);
  };

  // ── Recording ──

  const stopRecording = () => {
    live.current.recording = false;
    setRecording(false);
    setCountdown(0);
    setPlaying(false);
    const c = live.current.clip;
    if (c && recorded.current.size) {
      setClip(simplifyTracks(c, [...recorded.current]));
      setDirty(true);
      ctx.notify('Recording captured', `${recorded.current.size} track(s) written. Ctrl+Z to discard.`);
    }
    recorded.current.clear();
  };

  const startRecording = () => {
    if (!clip) return;
    clearPending();
    setPlaying(false);
    setTime(0);
    setCountdown(COUNTDOWN_SEC);
  };

  useEffect(() => {
    if (!countdown) return;
    const timer = setTimeout(() => {
      if (countdown === 1) {
        remember();
        recorded.current.clear();
        live.current.recording = true;
        setRecording(true);
        setPlaying(true);
      }
      setCountdown(countdown - 1);
    }, 1000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countdown]);

  // ── Viewport wiring ──

  useEffect(() => {
    vp.stopSim();
  }, [vp]);
  useEffect(() => {
    vp.setSelection(selection, tool, symmetry);
    traceStale.current = true;
  }, [vp, selection, tool, symmetry]);
  useEffect(() => vp.setShowFingers(fingers), [vp, fingers]);
  useEffect(() => {
    traceStale.current = true;
    if (!trail) vp.traceBone(null, []);
  }, [vp, trail]);
  useEffect(() => () => vp.traceBone(null, []), [vp]);

  const onFrame = (dt: number) => {
    const L = live.current;
    const c = L.clip;
    if (!c) return;
    if (L.playing) {
      const before = L.time;
      let t = before + dt * L.speed;
      let ended = false;
      if (t >= c.duration) {
        if (L.loop) t %= c.duration;
        else {
          t = c.duration;
          ended = true;
        }
      }
      setTime(t);
      if (L.recording) {
        const held = vp.heldPose();
        const ids = Object.keys(held);
        if (ids.length) {
          for (const id of ids) recorded.current.add(id);
          const cleared = clearRange(c, t < before ? 0 : before, t, ids);
          setClip(writePose(cleared, t, held, vp.restPose()));
        }
      }
      if (ended) {
        if (L.recording) stopRecording();
        else setPlaying(false);
      }
    }
    const now = live.current.clip!;
    if (L.trail && traceStale.current && !L.playing && !vp.isDragging()) {
      traceStale.current = false;
      const bone = L.selection[L.selection.length - 1] ?? null;
      vp.traceBone(bone, Array.from({ length: 41 }, (_, i) => poseAt(now, (now.duration * i) / 40)));
    }
    vp.applyPose({ ...poseAt(now, live.current.time), ...pending.current });
  };

  const onKey = (e: KeyboardEvent, down: boolean) => {
    if (!down) return false;
    const k = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (k === 'z') (e.shiftKey ? redo : undo)();
      else if (k === 'y') redo();
      else if (k === 'c') copyPose();
      else if (k === 'v') pastePose(e.shiftKey);
      else if (k === 's') save();
      else return false;
      return true;
    }
    if (k === ' ') {
      if (live.current.recording) stopRecording();
      else {
        clearPending();
        setPlaying((p) => !p);
      }
    } else if (k === 'k') keyPose();
    else if (k === 'delete' || k === 'backspace') deleteKeysHere();
    else if (k === 'arrowleft') seek(live.current.time - 1 / FPS);
    else if (k === 'arrowright') seek(live.current.time + 1 / FPS);
    else if (k === ',') jumpKey(-1);
    else if (k === '.') jumpKey(1);
    else if (k === 'r') setTool('rotate');
    else if (k === 't') setTool('reach');
    else if (k === 'g') setTool('move');
    else if (k === 'h') setTool('hold');
    else if (k === 'x') setSymmetry((s) => !s);
    else if (k === 'a') setSelection(avatar.bones.filter((b) => /^DEF-/.test(b)));
    else if (k === 'escape') {
      if (countdown || live.current.recording) stopRecording();
      else setSelection([]);
    } else return false;
    return true;
  };

  useLayoutEffect(() => {
    ctx.handlers.current = {
      frame: onFrame,
      key: onKey,
      onPickBones: (names, additive) => setSelection((s) => pickBones(s, names, additive)),
      onGestureStart: () => {
        const c = live.current.clip;
        if (!c || live.current.recording) return;
        setPlaying(false);
        remember();
        gesture.current = { clip: c, pose: shownPose() };
      },
      onPose: (pose) => {
        const c = live.current.clip;
        if (!c) return;
        if (live.current.recording) {
          // Also catches a flick or a nudge button that fits between two frames.
          for (const id of Object.keys(pose)) recorded.current.add(id);
          setClip(writePose(c, live.current.time, pose, vp.restPose()));
          return;
        }
        const start = gesture.current;
        if (wholeClip && start) {
          // Turn every key by what the drag changed at the current frame.
          const delta: Pose = {};
          const fresh: Pose = {};
          for (const [id, v] of Object.entries(pose)) {
            const from = start.pose[id];
            if (!from || !start.clip.tracks[id]) fresh[id] = v;
            else if (parseTrackId(id).prop === 'quaternion') {
              delta[id] = new THREE.Quaternion()
                .fromArray(from)
                .invert()
                .multiply(new THREE.Quaternion().fromArray(v))
                .toArray();
            } else delta[id] = v.map((x, i) => x - from[i]!);
          }
          setClip(writePose(offsetKeys(start.clip, delta), 0, fresh));
          setDirty(true);
        } else if (autoKey) {
          setClip(writePose(c, live.current.time, pose, vp.restPose()));
          setDirty(true);
        } else {
          Object.assign(pending.current, pose);
          setPendingCount(Object.keys(pending.current).length);
        }
      },
      onGestureEnd: () => {
        gesture.current = null;
        traceStale.current = true;
      },
    };
  });

  // ── Panels ──

  const primary = selection[selection.length - 1] ?? null;
  const parts = useMemo(() => bodyParts(avatar.bones), [avatar.bones]);
  const groups = doc.boneGroups ?? [];
  const slotsOf = (name: string) =>
    PLAYER_ANIM_SLOTS.filter((s) => bindings[s.id] === name).map((s) => s.label);
  const names = [...avatar.clipNames]
    .sort((a, b) => a.localeCompare(b))
    .filter((n) => n.toLowerCase().includes(search.toLowerCase()));

  const pose = clip ? { ...poseAt(clip, time), ...pending.current } : {};
  const rotationOf = (bone: string) => {
    const q = pose[trackId(bone, 'quaternion')] ?? vp.restPose()[trackId(bone, 'quaternion')];
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().fromArray(q ?? [0, 0, 0, 1]));
    return [e.x, e.y, e.z].map(THREE.MathUtils.radToDeg);
  };
  const positionOf = (bone: string) =>
    pose[trackId(bone, 'position')] ?? vp.restPose()[trackId(bone, 'position')] ?? [0, 0, 0];

  return (
    <>
      <aside className="overflow-y-auto border-r border-white/10 [grid-area:left]">
        <Section title="Animations">
          <div className="flex flex-wrap gap-1">
            <Btn onClick={createNew} title="New animation starting from the pose on screen">
              + New
            </Btn>
            <Btn onClick={duplicate} disabled={!clip}>
              Duplicate
            </Btn>
            <Btn onClick={() => fileRef.current?.click()} title="Animation JSON, FBX or GLB">
              Import
            </Btn>
            <Btn onClick={exportJson} disabled={!clip}>
              Export
            </Btn>
            <input
              ref={fileRef}
              type="file"
              accept=".json,.fbx,.glb,.gltf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void importFile(file);
              }}
            />
          </div>
          <input
            className={fieldClass}
            placeholder="Search…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </Section>
        <ul className="p-1">
          {names.map((name) => {
            const mine = authored.some((c) => c.name === name);
            const original = baseClips.some((c) => c.name === name);
            const used = slotsOf(name);
            return (
              <li key={name}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    open(name);
                  }}
                  className={`w-full rounded px-1.5 py-1 text-left text-[11px] ${
                    clip?.name === name ? 'bg-amber-400/20 text-amber-100' : 'text-white/80 hover:bg-white/10'
                  }`}
                >
                  <span className="flex justify-between gap-1">
                    <span className="truncate">{name}</span>
                    {mine && (
                      <span className="shrink-0 text-[9px] text-emerald-300">{original ? 'edited' : 'yours'}</span>
                    )}
                  </span>
                  {used.length > 0 && <span className="block truncate text-[9px] text-white/40">{used.join(', ')}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      <div className="border-t border-white/10 p-2 space-y-1.5 overflow-x-auto [grid-area:bottom]">
        {!clip ? (
          <p className="text-xs text-white/50">Pick an animation on the left, or press + New.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-1">
              <input
                className={`${fieldClass} !w-44`}
                value={clip.name}
                aria-label="Animation name"
                onChange={(e) => {
                  setClip({ ...clip, name: e.target.value });
                  setDirty(true);
                }}
              />
              <Btn onClick={() => save()} active={dirty} title="Ctrl+S">
                {dirty ? 'Save *' : 'Save'}
              </Btn>
              <select
                className={`${fieldClass} !w-36`}
                value=""
                onChange={(e) => e.target.value && save(e.target.value as PlayerAnimSlot)}
              >
                <option value="">Save & use for…</option>
                {PLAYER_ANIM_SLOTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
              <Btn danger onClick={remove} disabled={!authored.some((c) => c.name === clip.name)}>
                {baseClips.some((c) => c.name === clip.name) ? 'Revert to original' : 'Delete'}
              </Btn>
              <span className="mx-1 h-4 w-px bg-white/15" />
              <Btn onClick={undo} disabled={!past.current.length} title="Ctrl+Z">
                Undo
              </Btn>
              <Btn onClick={redo} disabled={!future.current.length} title="Ctrl+Y">
                Redo
              </Btn>
              <span className="mx-1 h-4 w-px bg-white/15" />
              <Btn onClick={() => jumpKey(-1)} title="Previous key ( , )">
                ⏮
              </Btn>
              <Btn
                active={playing && !recording}
                onClick={() => {
                  clearPending();
                  if (!playing && time >= clip.duration) setTime(0);
                  setPlaying(!playing);
                }}
                title="Space"
              >
                {playing ? '❚❚ Pause' : '▶ Play'}
              </Btn>
              <Btn onClick={() => jumpKey(1)} title="Next key ( . )">
                ⏭
              </Btn>
              <Btn active={loop} onClick={() => setLoop(!loop)}>
                Loop
              </Btn>
              <select className={`${fieldClass} !w-16`} value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
                {[0.1, 0.25, 0.5, 1, 1.5, 2].map((s) => (
                  <option key={s} value={s}>
                    {s}×
                  </option>
                ))}
              </select>
              {recording || countdown ? (
                <Btn danger active={recording} onClick={stopRecording}>
                  {countdown ? `Starting in ${countdown}…` : '■ Stop recording'}
                </Btn>
              ) : (
                <Btn
                  danger
                  onClick={startRecording}
                  title="Plays the clip; drag a bone while it plays to record your motion"
                >
                  ● Record
                </Btn>
              )}
              <label className="ml-auto flex items-center gap-1 text-[10px] text-white/50">
                Length (s)
                <input
                  key={`${clip.name}-${clip.duration}`}
                  type="number"
                  step={0.1}
                  min={0.1}
                  max={30}
                  className={`${fieldClass} !w-16`}
                  defaultValue={Number(clip.duration.toFixed(2))}
                  onBlur={(e) => {
                    const v = Number(e.target.value);
                    if (v > 0 && Math.abs(v - clip.duration) > 0.005) {
                      edit((c) => setDuration(c, v, stretch));
                      setTime(Math.min(time, v));
                    }
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                />
              </label>
              <Btn
                active={stretch}
                onClick={() => setStretch(!stretch)}
                title="On: changing length stretches the motion. Off: it cuts or holds the end."
              >
                Stretch
              </Btn>
            </div>
            <Timeline
              clip={clip}
              time={time}
              selection={selection}
              onSeek={seek}
              onMoveKey={(from, to, bones) => edit((c) => moveKeys(c, from, to, bones))}
            />
            <div className="flex flex-wrap gap-1">
              <Btn onClick={keyPose} title="K">
                ◆ Key {selection.length ? 'selection' : 'whole body'}
              </Btn>
              <Btn onClick={keyAndStep} title="Key the whole body and move on 0.2 s (stop-motion)">
                ◆ Key + step
              </Btn>
              <Btn onClick={deleteKeysHere} title="Delete">
                Delete key
              </Btn>
              <Btn onClick={copyPose} title="Ctrl+C">
                Copy pose
              </Btn>
              <Btn onClick={() => pastePose(false)} title="Ctrl+V">
                Paste
              </Btn>
              <Btn onClick={() => pastePose(true)} title="Ctrl+Shift+V">
                Paste mirrored
              </Btn>
              <Btn onClick={resetPose} title="Back to the model's rest pose">
                Rest pose
              </Btn>
              <span className="mx-1 h-4 w-px bg-white/15" />
              <Btn onClick={() => edit((c) => mirrorClip(c))} title="Swap left and right for the whole animation">
                Mirror clip
              </Btn>
              <Btn onClick={() => edit(reverseClip)}>Reverse</Btn>
              <Btn onClick={() => edit((c) => closeLoop(c, selection.length ? selection : undefined))} title="Make the end match the start">
                Close loop
              </Btn>
              <Btn onClick={() => edit((c) => smoothKeys(c, selection.length ? selection : undefined))}>
                Smooth
              </Btn>
              {pendingCount > 0 && <span className="text-[10px] text-amber-300">Unkeyed pose — press K to keep it</span>}
              {recording && (
                <span className="text-[10px] text-red-300">REC — drag a bone, hand or foot, or tap the hold buttons, while it plays</span>
              )}
            </div>
          </>
        )}
      </div>

      <aside className="overflow-y-auto border-l border-white/10 [grid-area:right]">
        <Section title="Pose tool">
          <div className="flex flex-wrap gap-1">
            <Btn active={tool === 'rotate'} onClick={() => setTool('rotate')} title="R">
              Rotate
            </Btn>
            <Btn
              active={tool === 'reach'}
              onClick={() => setTool('reach')}
              title="T — drag a hand or foot; the limb follows"
            >
              Drag limb
            </Btn>
            <Btn active={tool === 'move'} onClick={() => setTool('move')} title="G — move the hips / root">
              Move hips
            </Btn>
            <Btn
              active={tool === 'hold'}
              onClick={() => setTool('hold')}
              title="H — drag both hands and the weapon together"
            >
              Move hands + gun
            </Btn>
          </div>
          <div className="flex flex-wrap gap-1">
            <Btn active={symmetry} onClick={() => setSymmetry(!symmetry)} title="X — mirror edits to the other side">
              Symmetry
            </Btn>
            <Btn active={autoKey} onClick={() => setAutoKey(!autoKey)} title="Write a key whenever you drag">
              Auto key
            </Btn>
            <Btn
              active={wholeClip}
              onClick={() => setWholeClip(!wholeClip)}
              title="Drags adjust every key, e.g. raise an arm for the whole animation"
            >
              Edit whole clip
            </Btn>
            <Btn active={trail} onClick={() => setTrail(!trail)} title="Show the path of the selected bone">
              Motion path
            </Btn>
          </div>
          {tool === 'reach' && primary && !canReach(primary) && (
            <p className="text-[10px] text-amber-300">Select a hand or foot to drag the limb.</p>
          )}
          {tool === 'move' && primary && !canMove(primary) && (
            <p className="text-[10px] text-amber-300">Only the hips (spine) and root move; others rotate.</p>
          )}
        </Section>

        <Section title="Weapon in hand">
          <select
            className={fieldClass}
            value={held?.url ?? ''}
            aria-label="Weapon in hand"
            onChange={(e) => {
              e.target.blur();
              const list = studioWeapons(doc);
              setHeld(list.find((w) => w.url === e.target.value) ?? null);
              if (!e.target.value && tool === 'hold') setTool('rotate');
            }}
          >
            <option value="">None (empty hands)</option>
            {held && !studioWeapons(doc).some((w) => w.url === held.url) && (
              <option value={held.url}>{held.label}</option>
            )}
            {studioWeapons(doc).map((w) => (
              <option key={w.url} value={w.url}>
                {w.label} ({w.group})
              </option>
            ))}
          </select>
          {held && (
            <>
              <div className="flex flex-wrap gap-1">
                {weaponPoseChoices(heldStance).map(([slot, label]) => (
                  <Btn
                    key={slot}
                    active={Boolean(clip) && bindings[slot] === clip?.name}
                    onClick={() => openSlot(slot)}
                    title={`Open the animation the game plays for: ${label}`}
                  >
                    {label}
                  </Btn>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1">
                {NUDGES.map(([label, change, hint]) => (
                  <Btn
                    key={label}
                    disabled={!clip || (editingReference && Boolean(change.turn))}
                    title={`${hint} (${change.shift ? '2 cm' : '5°'})`}
                    onClick={() => {
                      // While recording, taps are performed into the running take.
                      if (!recording) setPlaying(false);
                      vp.nudgeHands(change);
                    }}
                  >
                    {label}
                  </Btn>
                ))}
              </div>
              {editingReference && (
                <p className="text-[10px] text-amber-300">
                  The standing take defines which way the weapon counts as level, so it can’t tilt here. Angle
                  it under Weapon Attach → Rotation, or tilt it in this weapon’s other takes.
                </p>
              )}
              {twoHanded && (
                <Btn
                  active={supportLock}
                  onClick={() => setSupportLock(!supportLock)}
                  title="Posing the right arm or torso keeps the left hand on the weapon"
                >
                  Left hand stays on gun
                </Btn>
              )}
              <p className="text-[10px] text-white/40">
                While a gun is held the game takes the arms and chest from these takes; legs come from movement.
              </p>
            </>
          )}
        </Section>

        <Section title="Body parts" extra={<Btn onClick={() => setSelection([])}>Clear</Btn>}>
          <div className="flex flex-wrap gap-1">
            {parts.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setSelection((s) => (e.shiftKey || e.ctrlKey ? pickBones(s, g.bones, true) : g.bones));
                }}
                className="rounded border border-white/15 px-1.5 py-0.5 text-[10px] text-white/80 hover:bg-white/10"
              >
                {g.label}
              </button>
            ))}
          </div>
          <p className="text-[10px] text-white/40">
            Click joints in the view · Shift-click adds · Shift-drag draws a box.
          </p>
        </Section>

        <Section title="My groups">
          {groups.map((g) => (
            <div key={g.id} className="flex gap-1">
              <Btn className="flex-1 text-left" onClick={() => setSelection(g.bones)}>
                {g.label} <span className="text-white/40">({g.bones.length})</span>
              </Btn>
              <Btn
                danger
                title="Delete group"
                onClick={() =>
                  ctx.saveDoc((d) => ({ ...d, boneGroups: (d.boneGroups ?? []).filter((x) => x.id !== g.id) }))
                }
              >
                ×
              </Btn>
            </div>
          ))}
          <div className="flex gap-1">
            <input
              className={fieldClass}
              placeholder="Group name"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
            />
            <Btn
              disabled={!selection.length || !groupName.trim()}
              onClick={() => {
                const group = { id: generateId(), label: groupName.trim(), bones: selection };
                ctx.saveDoc((d) => ({ ...d, boneGroups: [...(d.boneGroups ?? []), group] }));
                setGroupName('');
              }}
            >
              Group
            </Btn>
          </div>
        </Section>

        {primary && (
          <Section title={`${shortBoneName(primary)}${selection.length > 1 ? ` + ${selection.length - 1}` : ''}`}>
            <p className="text-[10px] text-white/40">Rotation (degrees)</p>
            <div className="grid grid-cols-3 gap-1">
              {rotationOf(primary).map((v, i) => (
                <NumberField
                  key={i}
                  label={'xyz'[i]!}
                  value={v}
                  step={5}
                  onChange={(n) => {
                    const r = rotationOf(primary);
                    r[i] = n;
                    const [x, y, z] = r.map(THREE.MathUtils.degToRad) as [number, number, number];
                    write({
                      [trackId(primary, 'quaternion')]: new THREE.Quaternion()
                        .setFromEuler(new THREE.Euler(x, y, z))
                        .toArray(),
                    });
                  }}
                />
              ))}
            </div>
            {canMove(primary) && (
              <>
                <p className="text-[10px] text-white/40">Position</p>
                <div className="grid grid-cols-3 gap-1">
                  {positionOf(primary).map((v, i) => (
                    <NumberField
                      key={i}
                      label={'xyz'[i]!}
                      value={v}
                      step={0.02}
                      onChange={(n) => {
                        const p = [...positionOf(primary)];
                        p[i] = n;
                        write({ [trackId(primary, 'position')]: p });
                      }}
                    />
                  ))}
                </div>
              </>
            )}
            <Btn onClick={() => write(vp.mirroredSelection())}>Mirror selection to other side</Btn>
          </Section>
        )}

        <Section title="Combine animations">
          <select className={fieldClass} value={graftFrom} onChange={(e) => setGraftFrom(e.target.value)}>
            <option value="">Take motion from…</option>
            {avatar.clipNames.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
          <Btn
            disabled={!clip || !graftFrom || !selection.length}
            onClick={() => {
              const source = editableOf(graftFrom);
              if (source) edit((c) => graftTracks(c, source, selection));
            }}
          >
            Copy onto selected parts
          </Btn>
          <p className="text-[10px] text-white/40">e.g. open Run, select Upper body, take it from Reload.</p>
        </Section>

        <Section title="Bones" extra={<Btn active={fingers} onClick={() => setFingers(!fingers)}>Finger dots</Btn>}>
          <input
            className={fieldClass}
            placeholder="Filter bones…"
            value={boneSearch}
            onChange={(e) => setBoneSearch(e.target.value)}
          />
          <ul className="max-h-52 overflow-y-auto">
            {avatar.bones
              .filter((b) => b.toLowerCase().includes(boneSearch.toLowerCase()))
              .map((b) => (
                <li key={b}>
                  <label className="flex items-center gap-1.5 py-px text-[11px] text-white/75">
                    <input
                      type="checkbox"
                      checked={selection.includes(b)}
                      onChange={(e) => {
                        e.currentTarget.blur();
                        setSelection((s) => pickBones(s, [b], true));
                      }}
                    />
                    {shortBoneName(b)}
                  </label>
                </li>
              ))}
          </ul>
        </Section>
      </aside>
    </>
  );
}
