'use client';

/**
 * Model Studio: full-screen workspace for the player avatar.
 *  - Animate: create and edit animations (select, group, pose, record),
 *  - Test Play: drive the avatar with the game's controller and assign slots,
 *  - Weapon Attach: inspect and place weapon models in the hand / on the back.
 */
import { confirmDialog } from '@/components/ui/ask-dialog';
import { confirmLeaveStudio, useUnsavedGuard } from '../studio-guard';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as THREE from 'three';
import type { EditorEntity, MapDocument } from '../map-document';
import { authoredClipsToThree } from '../player-mesh-edits';
import { toAuthored } from './anim-doc';
import { AnimateMode, type AnimateKeep } from './animate-mode';
import { AttachMode } from './attach-mode';
import { PlayMode } from './play-mode';
import { StudioViewport, type CameraView } from './studio-viewport';
import { Btn, type ModeHandlers, type PoseRequest, type StudioContext } from './studio-ui';

type Mode = 'animate' | 'play' | 'attach';

const MODES: [Mode, string][] = [
  ['animate', 'Animate'],
  ['play', 'Test Play & Controller'],
  ['attach', 'Weapons & Inspect'],
];

const VIEWS: CameraView[] = ['angle', 'front', 'side', 'back', 'top', 'face', 'hand'];

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    (target instanceof HTMLInputElement && !['checkbox', 'range', 'radio'].includes(target.type)));

export function ModelStudio({
  entity,
  doc,
  onPatchEntity,
  onChangeDoc,
  onClose,
}: {
  entity: EditorEntity;
  doc: MapDocument;
  onPatchEntity: (patch: Partial<EditorEntity>) => void;
  onChangeDoc: (change: (doc: MapDocument) => MapDocument) => void;
  onClose: () => void;
}) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [vp, setVp] = useState<StudioViewport | null>(null);
  const [model, setModel] = useState<{ base: THREE.AnimationClip[]; bones: string[]; version: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('animate');
  const [notice, setNotice] = useState<{ title: string; description?: string } | null>(null);
  const handlers = useRef<ModeHandlers>({});
  const keep = useRef<AnimateKeep | null>(null);
  const poseRequest = useRef<PoseRequest | null>(null);

  useEffect(() => {
    if (!host) return;
    const next = new StudioViewport(host, {
      onPickBones: (names, additive) => handlers.current.onPickBones?.(names, additive),
      onGestureStart: () => handlers.current.onGestureStart?.(),
      onPose: (pose) => handlers.current.onPose?.(pose),
      onGrip: (patch) => handlers.current.onGrip?.(patch),
      onKeyDrag: (change) => handlers.current.onKeyDrag?.(change),
      onPickPart: (part) => handlers.current.onPickPart?.(part),
      onArmDrag: (turns) => handlers.current.onArmDrag?.(turns),
      onGestureEnd: () => handlers.current.onGestureEnd?.(),
    });
    next.onFrame = (dt) => handlers.current.frame?.(dt);
    setVp(next);
    return () => {
      next.dispose();
      setVp(null);
      setModel(null);
    };
  }, [host]);

  // Reload only when the model itself changes; saved animations merge in below.
  const modelKey = JSON.stringify([
    entity.id,
    entity.model,
    entity.customModelUrl,
    entity.playerExtraBones,
    entity.playerMeshEdits,
  ]);
  useEffect(() => {
    if (!vp) return;
    let cancelled = false;
    setError(null);
    vp.load({ ...entity, playerAuthoredClips: undefined })
      .then((loaded) => {
        if (cancelled || !loaded) return;
        setModel((m) => ({ base: loaded.clips, bones: loaded.bones, version: (m?.version ?? 0) + 1 }));
      })
      .catch((err) => {
        console.error('[ModelStudio]', err);
        if (!cancelled) setError('The player model could not be loaded.');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vp, modelKey]);

  // Unsaved animation edits are carried into the other screens so they can be tried.
  const unsaved = mode !== 'animate' && keep.current?.dirty ? keep.current.clip : null;
  const avatar = useMemo(() => {
    if (!model) return null;
    const merged = new Map(model.base.map((c) => [c.name, c]));
    const edits = [...(entity.playerAuthoredClips ?? []), ...(unsaved ? [toAuthored(unsaved)] : [])];
    for (const c of authoredClipsToThree(edits)) merged.set(c.name, c);
    const clips = [...merged.values()];
    // Set during render so a mode's start-up effect already sees them.
    vp?.setClips(clips);
    return { clips, clipNames: clips.map((c) => c.name), bones: model.bones };
  }, [model, entity.playerAuthoredClips, unsaved, vp]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);
  const notify = useCallback((title: string, description?: string) => setNotice({ title, description }), []);

  const close = async () => {
    if (!(await confirmLeaveStudio())) return;
    // An edit made in the last half second is not registered yet.
    if (!animateDirty && keep.current?.dirty && !(await confirmDialog('Close and lose the unsaved animation changes?'))) return;
    onClose();
  };

  // Unsaved animation edits also block leaving Model Studio from the map editor.
  // (The Animate screen keeps them while you visit the other two screens.)
  const [animateDirty, setAnimateDirty] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => setAnimateDirty(Boolean(keep.current?.dirty)), 500);
    return () => clearInterval(timer);
  }, []);
  useUnsavedGuard('the animation you are editing', animateDirty);

  // The map editor listens on the window too: nothing typed here may reach it.
  useEffect(() => {
    const route = (e: KeyboardEvent) => {
      e.stopPropagation();
      const down = e.type === 'keydown';
      if (isTyping(e.target)) {
        if (down && (e.key === 'Enter' || e.key === 'Escape')) (e.target as HTMLElement).blur();
        return;
      }
      if (handlers.current.key?.(e, down)) e.preventDefault();
    };
    window.addEventListener('keydown', route, true);
    window.addEventListener('keyup', route, true);
    return () => {
      window.removeEventListener('keydown', route, true);
      window.removeEventListener('keyup', route, true);
    };
  }, []);

  const ctx: StudioContext | null =
    vp && avatar
      ? {
          vp,
          avatar,
          entity,
          doc,
          saveEntity: onPatchEntity,
          saveDoc: onChangeDoc,
          handlers,
          notify,
          poseWeapon: (request) => {
            poseRequest.current = request;
            handlers.current = {};
            setMode('animate');
          },
          takePoseRequest: () => {
            const request = poseRequest.current;
            poseRequest.current = null;
            return request;
          },
        }
      : null;

  return createPortal(
    // Above the map editor overlay (z-9999), which this portals out of.
    <div className="fixed inset-0 z-[10020] flex flex-col bg-[#0a101b] text-white">
      <header className="flex flex-wrap items-center gap-2 border-b border-white/10 px-3 py-2">
        <h3 className="mr-2 text-sm font-semibold">Model Studio</h3>
        {MODES.map(([id, label]) => (
          <Btn
            key={id}
            active={mode === id}
            onClick={async () => {
              if (id === mode) return;
              if (mode === 'attach' && !(await confirmLeaveStudio())) return;
              handlers.current = {};
              setMode(id);
            }}
          >
            {label}
          </Btn>
        ))}
        {unsaved && <span className="text-[11px] text-amber-300">Includes your unsaved “{unsaved.name}”</span>}
        <span className="ml-auto flex flex-wrap items-center gap-1">
          <span className="text-[10px] text-white/40">View</span>
          {VIEWS.map((v) => (
            <Btn key={v} onClick={() => vp?.setView(v)}>
              {v === 'hand' ? 'weapon' : v}
            </Btn>
          ))}
          <Btn danger onClick={close} className="ml-2">
            Close
          </Btn>
        </span>
      </header>
      <div
        className="grid min-h-0 flex-1 grid-cols-[minmax(9rem,15rem)_minmax(0,1fr)_minmax(10rem,17rem)] grid-rows-[minmax(0,1fr)_auto]"
        style={{ gridTemplateAreas: '"left view right" "left bottom right"' }}
      >
        <div className="relative min-h-0 overflow-hidden [grid-area:view]">
          <div ref={setHost} className="absolute inset-0 touch-none" />
          {!ctx && (
            <p className="absolute inset-0 grid place-items-center text-xs text-white/60">
              {error ?? 'Loading model…'}
            </p>
          )}
          {notice && (
            <div className="pointer-events-none absolute left-1/2 top-3 max-w-[90%] -translate-x-1/2 rounded border border-emerald-400/40 bg-black/85 px-3 py-2 text-xs">
              <b>{notice.title}</b>
              {notice.description && <p className="text-white/65">{notice.description}</p>}
            </div>
          )}
        </div>
        {ctx && model && mode === 'animate' && (
          <AnimateMode key={model.version} ctx={ctx} baseClips={model.base} keep={keep} />
        )}
        {ctx && model && mode === 'play' && <PlayMode key={model.version} ctx={ctx} />}
        {ctx && model && mode === 'attach' && <AttachMode key={model.version} ctx={ctx} />}
      </div>
    </div>,
    document.body
  );
}
