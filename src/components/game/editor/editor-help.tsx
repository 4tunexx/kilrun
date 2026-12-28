'use client';

import React, { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ChevronLeft, ChevronRight, SkipForward, BookOpen, X } from 'lucide-react';
import { EDITOR_SHORTCUTS, EDITOR_SHORTCUT_GROUPS } from './editor-shortcuts';

export interface TutorialStep {
  id: string;
  title: string;
  body: string;
  tip?: string;
  /** Suggested sidebar tab to open */
  tab?: 'assets' | 'layers' | 'outliner' | 'world' | 'textures' | 'prefabs' | 'help';
}

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: 'welcome',
    title: 'Welcome to the Map Editor',
    body: 'Admin creator tool for Kilrun maps — floors by level, props, spawns, skins, prefabs. Play Test locally or Play Test (Live) in a private room, then Set as MAIN for Deathrun, Horde, or Competitive.',
    tip: 'Tip: Save often (autosave runs too). Hide UI for a clear canvas; Level strip switches Floor → Props.',
  },
  {
    id: 'place',
    title: 'Place models',
    body: 'Open Assets, click a floor (e.g. floor-square) to arm the Brush, then click the ground to paint. Use the arrow Select tool (V) on the bottom bar to pick objects without placing. In Brush mode, clicking the same model on its cell selects it; Alt+click stacks another on top.',
    tip: 'Click the Fly button (top toolbar) for free fly — WASD + mouse look, click Fly again to exit. Placement is off while flying. B toggles Brush.',
    tab: 'assets',
  },
  {
    id: 'transform',
    title: 'Move, rotate, scale',
    body: 'Use Select (V) then click an object. W (move), E (rotate), R (scale) switch to Select and show the gizmo. Drag any move handle (including the center) near another piece and release — it clicks onto the nearest face. Magnet does the same, or pick a side when 2+ are selected. Click Rotate for 90° / flip presets. Hold Shift while dragging to snap to the exact grid.',
    tip: 'F focuses the camera on your selection. Delete removes it. Ctrl+Z undoes.',
  },
  {
    id: 'layers',
    title: 'Layers',
    body: 'Build by level: Floor (0) for platforms, Props (1) for decoration, Spawns (2) for starts. Use Build here to paint onto a level, the eye to hide it while you check the course, and Solo to inspect one level alone. Add Level for more floors stacked above.',
    tip: 'The Level strip under the viewport switches and hides levels without opening the sidebar.',
    tab: 'layers',
  },
  {
    id: 'spawns',
    title: 'Spawns, Player & Buttons',
    body: 'Green START flag = default / runner spawn (click once to place; Select/Esc cancels). Competitive also needs Team A / Team B spawns. Horde uses monster spawns + wave anchors. Player Model (left nav) = avatar look & animations — it is not a spawn. Yellow button = walk-on activator (live match); Action markers can use Interact (E), proximity, or collide.',
    tip: 'Place floors with Solid on, then START on that floor, then open Player Model (left rail) for the avatar. Hammer solids only need Material + size in Properties.',
  },
  {
    id: 'anim',
    title: 'Animated models',
    body: 'Select a prop and upload an animated GLB (or pick one with clips). Properties → Animation lists clips. Set Trigger: Proximity, Interact (E), Collide, or Signal from a Button. Default = closed/idle, Active = open/play.',
    tip: 'Use Auto-pick clips + Preview open to test without Play Test.',
  },
  {
    id: 'prefabs',
    title: 'Prefabs (stamps)',
    body: 'Multi-select pieces (Shift+click), then Save Prefab. Later pick the prefab and stamp it — great for repeating jump pads or arch sections.',
    tab: 'prefabs',
  },
  {
    id: 'traps',
    title: 'Buttons & traps',
    body: 'Place a Trap, then a Button or Action. Wire Activates trap / door (or Listen To on the door). Buttons arm on proximity in a live match; Action Interact needs E / Use. Death zones and Spinners damage on touch.',
  },
  {
    id: 'weapons-powers',
    title: 'Weapons, Powers, Sounds & Combat',
    body: 'Beyond the map itself, the left rail has Weapon Editor, Power Editor, Sound Studio, and Combat Editor. Weapon Editor and Combat Editor are per-map (only this map, save to apply). Power Editor and Sound Studio are account-wide (every map, every mode, applies immediately) — both are labeled "Account-wide, not per-map" in their header.',
    tip: 'See the Help tab → "Weapons, Powers, Sounds & Combat" section for the full breakdown.',
    tab: 'help',
  },
  {
    id: 'play',
    title: 'Play Test & publish',
    body: 'Play Test is 3rd-person TPS: you see your body, crosshair is aim, WASD / left stick moves, mouse / right stick looks. Needs a Start (or role spawn) on a Solid floor. Use Play Test (Live) to exercise shop, teams, and net sim for the current mode.',
    tip: 'Finish with a clear end pad and test falling into the void. Open HELP anytime for the full guide.',
    tab: 'help',
  },
];

export const HELP_SECTIONS: { id: string; title: string; paragraphs: string[] }[] = [
  {
    id: 'overview',
    title: 'Overview',
    paragraphs: [
      'Admin map editor: build 3D courses with Kenney / custom GLBs, lighting, animation triggers, prefabs, and skins — then Play Test and Set as MAIN for Deathrun, Horde, or Competitive.',
      'Maps save in this browser (Save / Export JSON). Autosave runs every 30s while you have unsaved changes. Import JSON to move a map between admin machines.',
      'Build solid: use Levels (Floor 0 → Props 1), lock finished levels, validate before MAIN, keep embeds small, and Play Test before you ship.',
    ],
  },
  {
    id: 'camera',
    title: 'Camera & controls',
    paragraphs: [
      'Orbit: drag with left mouse (short click places in Brush mode; long drag orbits). Scroll to zoom.',
      'Tools: Select (V) picks objects without placing. Brush (B) paints the active model from Assets. In Brush, click the same model on its cell to select it; Alt+click stacks on top. Alt+drag = box select.',
      'Free Fly: click the Fly button (top toolbar) — WASD move, mouse look, Space up, C down. Placement disabled while flying. Click Fly (now labeled Edit) again to exit.',
      'W / E / R = translate / rotate / scale (also switches to Select so the gizmo can drag). Click Rotate on the toolbar for 90° turns and horizontal / vertical flips — groups rotate as one. Hold Shift = exact grid snap (move by cell, rotate 90°, scale to cell sizes, edges align). Properties: Visible / Lock / Group / Ungroup (works on multi-select). G = grid snap toggle. F = frame the selection (the whole map when nothing is selected). Alt+drag = box select. Measure tool = click two ground points.',
      'Build (the blocks button beside the Hammer, or Ctrl+K) adds a room with a doorway, stairs, a jumping platform run, a ziggurat, a ring of pillars, a bridge, scattered cover, or a whole Horde arena with player and enemy spawns. It lands where the camera is looking and is one undo step.',
      'Publish opens a checklist. Problems must be fixed before a map can go live, and most have a one-click button that adds the missing start, finish, spawn or pad.',
      'Ctrl+K searches everything: commands, objects in this map (picking one flies the camera to it) and models to place.',
      'Ctrl+C / Ctrl+X / Ctrl+V copy, cut and paste objects, also from one map into another. Ctrl+A selects everything visible and unlocked, Ctrl+I inverts. Arrow keys move the selection one grid step (Shift = five), PageUp / PageDown raise and lower it. Shift+H hides the selection, Alt+H shows everything.',
      'With two or more objects selected, Properties shows "All selected": type a number to set position, rotation or scale on all of them, or +=2, -=2, *=2, /=2 to change each from its own value.',
      'Ctrl+D duplicate +X, Ctrl+Shift+D +Z. Ctrl+Z / Ctrl+Y undo/redo. Ctrl+S save. F5 starts Play Test. Red wire boxes = death zones; yellow lines = button→trap links.',
      'Hide UI (View menu, toolbar, or Ctrl+H) clears chrome for placing. A Show UI chip appears at the top-left of the 3D view — the Engine menu bar stays visible, and View → Show UI / Esc / Ctrl+H also restore. Do not hunt under the Engine bar; the restore control lives in the viewport.',
      'Texture copy/paste: with the Paint tool active, right-click any textured solid to copy its exact texture, tile density, offset, and rotation, then left-click another solid to paste it — it lines up seam-free, matching the source exactly (no re-tiling or re-aligning by hand). A "Copied" chip appears in the Textures tab confirming what is loaded; Clear reverts to the plain paint brush.',
    ],
  },
  {
    id: 'menus',
    title: 'Menus & UI',
    paragraphs: [
      'Top bar (Engine): File, Edit, View, Modules, Assets, Studios (3rd View, Player Model, Model Studio, Skin Editor, Weapon Editor, Skin Maker, Combat, Powers, Sound, HUD, Controls, Buy Menu), Build, Play, Settings, Help.',
      'Left rail: Assets, Layers, Outliner, World, Prefabs, Textures, then the same studios, then Settings (match timings) and Help.',
      'The Settings menu has bloom, pixel ratio, collision wires, and hide floor/sky/fog. These are editor-only and never saved into the map. Play Test and live matches still render full quality.',
      'Hover any toolbar icon or Properties section header for a short explanation and its shortcut.',
      'From Engine home, Help → Editor guide and Keyboard shortcuts open even without a map. Settings still lists the Projects folder, plugins, and Perf HUD. The switches for the map view need a map open.',
    ],
  },
  {
    id: 'shortcuts',
    title: 'Keyboard shortcuts',
    paragraphs: [
      'Shortcuts ignore the field you are typing in (name, numbers). During Play Test they are disabled so WASD is movement.',
      'Help → Keyboard shortcuts shows the same list as a floating overlay.',
    ],
  },
  {
    id: 'properties',
    title: 'Properties',
    paragraphs: [
      'Select an object to open Properties on the right (unless Hide UI is on). Top: Name, Visible, Lock, Group. Then Position / Rotation / Scale. Opacity (0–1, Reset restores the model default) and Color (Reset restores GLB albedo). Glow is emissive + bloom; it does not stack darker with Color.',
      'Material (Solid / Water / Sand / Ice / Walkthrough) is what Play Test collides with. Jump pad, conveyor, moving platform, and Teleporter (target + cooldown) work on props and Hammer solids. Death zone / trap: always, timed pulse, or button-armed. Spinner, push rail, and push block have their own sections.',
      'Buttons and Actions: Trigger (Interact / Proximity / Collide), Activates trap / door, and Press cooldown. Doors need a trigger or a Listen-To button. Lights: type (point / spot / flashlight / beam), color, intensity, pitch, beam length. Mesh collision bake is for non-hammer models with openings.',
      'Amber banners warn when a trap will not damage, a button activates nothing, a door has no trigger, a teleporter has no destination, or a moving platform offset is zero. Fix the field the banner names before Set as MAIN.',
      'Hammer solids: pick the shape on the toolbar (H), then set Material + size in Properties. Interaction and death-zone toggles are on the same panel. Player Model in the left rail (or Studios menu) is the platform avatar — it is not a spawn.',
    ],
  },
  {
    id: 'graphics',
    title: 'World & graphics',
    paragraphs: [
      'World tab: sky, floor, fog, mood presets, grid overlay. The Settings menu at the top toggles editor bloom, 1× pixel ratio, collision wireframes, and hiding floor/sky/fog while you edit a heavy map.',
      'Those performance toggles do not change Play Test, live matches, or the saved JSON.',
    ],
  },
  {
    id: 'building',
    title: 'Building a course',
    paragraphs: [
      '1) Lay floor pieces on Floor (level 0) and keep Solid checked. 2) Place START on that floor (Play Test spawn). Competitive: also Team A / Team B. Horde: monster spawns + wave anchors. 3) Player Model is look/animations only, not spawn. 4) Add Finish, traps, Checkpoints, doors/buttons. 5) Play Test, then Play Test (Live) for the mode. 6) Save and Set as MAIN for that mode.',
      'If Play Test looks empty: you probably only placed a Player figurine with no Start, or floors are not Solid. Use Layers / Level strip; snap size 1 for modular floors.',
    ],
  },
  {
    id: 'animation',
    title: 'Animation & doors',
    paragraphs: [
      'Only GLBs with embedded AnimationClips show options. Many static kenney props have zero clips — that’s expected.',
      'Door pattern: door mesh → Trigger Interact or Signal; defaultClip=closed; activeClip=open; loopActive off so it stays open.',
      'Button pattern: kind=Button, Trigger Interact → door Listen To = that button.',
      'Player entity: map Idle/Walk/Run/Jump… to clip names, then Play Test to verify.',
    ],
  },
  {
    id: 'prefabs',
    title: 'Prefabs',
    paragraphs: [
      'Select multiple objects with Shift+click, open Prefabs tab, name and Save Prefab. Click a prefab then click ground to stamp copies.',
      'Prefabs store relative offsets so stamps keep the same layout.',
      'Assets → Upload adds a 3D model to the website library for every mapper. In the Windows app, Build → Link live game first (staff Steam). Local files in Documents/Kilrun still place without linking.',
    ],
  },
  {
    id: 'traps',
    title: 'Buttons, traps & death zones',
    paragraphs: [
      'Trap workflow: place a Trap, size/rotate it, set Default + Active clips if animated. Place a Button or Action, Properties → Activates trap / door. Live match: buttons arm on walk-in; Action Interact needs E. Local Play Test now opens wired Solid doors the same way.',
      'Death zones: place a Death Zone (skull) or enable “Damages player on touch”. Spinners rotate visually and damage using a sweep of their spin plane. Play Test shows an HP bar.',
      'Match: buttons/traps/doors/actions run on the live match server (same volumes as local Play Test). Floors always load as collision when you Set as MAIN. Play Test (Live) uses a private practice room for Deathrun, Horde, and Competitive (Team A/B).',
    ],
  },
  {
    id: 'weapons-powers',
    title: 'Weapons, Powers, Sounds & Combat',
    paragraphs: [
      'The studios live in the left rail below the map tabs — among them Weapon Editor, Power Editor, Sound Studio, and Combat Editor. They are not entity properties, so nothing here shows up by placing an object.',
      'Weapon Editor and Combat Editor (including weapon sway, under Combat → Sway) are PER-MAP — changes only affect the map currently open, and only take effect for other people once you Save/publish that map.',
      'Power Editor (skill-tree Powers) and Sound Studio are ACCOUNT-WIDE — changes apply to every map, in every mode, immediately, not just the one you have open. Both panels are labeled "Account-wide, not per-map" in their header as a reminder.',
      'If a weapon or power change "isn\'t showing up" on one map but is on another, that\'s the usual sign you changed something in the wrong scope — check which of the two categories above it falls into.',
    ],
  },
  {
    id: 'match',
    title: 'Publishing a match map',
    paragraphs: [
      'Green wire pads on solids are collision helpers (not multi-select). They only show on the selected object unless you turn on the toolbar toggle titled "Show all solid/collision pads".',
      'Set as MAIN stores which JSON that mode should load. Floor pieces convert to collision platforms; Start / role spawns become starts. Checkpoints export as respawn pads. Shop settings and custom moves travel with the map on active-map fetch.',
      'Decorative props, traps, buttons, and spinners appear from your map overlay on the client. Restart / rejoin after publishing so the server reloads platforms.',
    ],
  },
];

const TUTORIAL_FLAG = 'kilrun.editorTutorialDone.v1';

export function hasCompletedTutorial(): boolean {
  if (typeof window === 'undefined') return true;
  return localStorage.getItem(TUTORIAL_FLAG) === '1';
}

export function markTutorialDone() {
  localStorage.setItem(TUTORIAL_FLAG, '1');
}

export function resetTutorialFlag() {
  localStorage.removeItem(TUTORIAL_FLAG);
}

/** Full-screen step tour overlay. */
export function EditorTutorial({
  open,
  onClose,
  onStep,
}: {
  open: boolean;
  onClose: () => void;
  onStep?: (step: TutorialStep) => void;
}) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (open) setI(0);
  }, [open]);
  useEffect(() => {
    if (open) onStep?.(TUTORIAL_STEPS[i]);
  }, [i, open, onStep]);

  if (!open) return null;
  const step = TUTORIAL_STEPS[i];
  const last = i >= TUTORIAL_STEPS.length - 1;

  return (
    <div className="absolute inset-0 z-[450] pointer-events-none">
      <div className="absolute inset-0 bg-black/55 pointer-events-auto" onClick={() => {}} />
      <div className="absolute bottom-20 left-1/2 -translate-x-1/2 w-[min(520px,92vw)] pointer-events-auto rounded-2xl border border-cyan-400/30 bg-[#0f1724] p-5 shadow-2xl">
        <div className="flex items-center justify-between mb-2">
          <p className="text-[10px] tracking-widest text-cyan-300/90 uppercase">
            Tutorial {i + 1} / {TUTORIAL_STEPS.length}
          </p>
          <button
            type="button"
            className="text-xs text-white/50 hover:text-white flex items-center gap-1"
            onClick={() => {
              markTutorialDone();
              onClose();
            }}
          >
            <SkipForward className="w-3.5 h-3.5" /> Skip
          </button>
        </div>
        <h3 className="text-lg font-black text-white mb-2">{step.title}</h3>
        <p className="text-sm text-white/75 leading-relaxed mb-2">{step.body}</p>
        {step.tip && <p className="text-xs text-amber-200/90 mb-4">{step.tip}</p>}
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={i === 0}
            onClick={() => setI((v) => Math.max(0, v - 1))}
          >
            <ChevronLeft className="w-4 h-4 mr-1" /> Back
          </Button>
          <div className="flex-1" />
          {!last ? (
            <Button size="sm" onClick={() => setI((v) => v + 1)}>
              Next <ChevronRight className="w-4 h-4 ml-1" />
            </Button>
          ) : (
            <Button
              size="sm"
              className="bg-emerald-600 hover:bg-emerald-500"
              onClick={() => {
                markTutorialDone();
                onClose();
              }}
            >
              Finish
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/** HELP tab content: docs + restart tour. */
export function HelpTabPanel({
  onStartTutorial,
}: {
  onStartTutorial?: () => void;
}) {
  const [section, setSection] = useState(HELP_SECTIONS[0].id);
  const current = HELP_SECTIONS.find((s) => s.id === section) ?? HELP_SECTIONS[0];

  return (
    <div className="flex-1 overflow-hidden flex flex-col min-h-0">
      <div className="p-2 border-b border-white/10 space-y-2">
        {onStartTutorial ? (
          <Button size="sm" className="w-full" onClick={onStartTutorial}>
            <BookOpen className="w-4 h-4 mr-1" /> Start interactive tutorial
          </Button>
        ) : (
          <p className="text-[11px] text-white/50 px-1">
            Open a map to start the interactive tutorial. This guide works from the Engine home screen.
          </p>
        )}
        <div className="flex flex-wrap gap-1">
          {HELP_SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSection(s.id)}
              className={`text-[10px] px-2 py-1 rounded border ${
                section === s.id
                  ? 'border-cyan-400 bg-cyan-500/15 text-cyan-100'
                  : 'border-white/10 text-white/55 hover:border-white/30'
              }`}
            >
              {s.title}
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        <h3 className="text-sm font-black text-white tracking-wide">{current.title}</h3>
        {current.paragraphs.map((p, idx) => (
          <p key={idx} className="text-xs text-white/70 leading-relaxed">
            {p}
          </p>
        ))}
        {section === 'shortcuts' && (
          <div className="space-y-3 pt-1">
            {EDITOR_SHORTCUT_GROUPS.map((group) => (
              <div key={group.id}>
                <p className="text-[10px] uppercase tracking-widest text-cyan-300/80 mb-1">{group.label}</p>
                <ul className="space-y-0.5">
                  {EDITOR_SHORTCUTS.filter((row) => row.group === group.id).map((row) => (
                    <li key={row.id} className="flex items-baseline justify-between gap-3 text-xs">
                      <span className="text-white/70">{row.action}</span>
                      <kbd className="shrink-0 font-mono text-[10px] text-cyan-100/90 bg-white/5 border border-white/10 rounded px-1.5 py-0.5">
                        {row.keys}
                      </kbd>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Floating overlay from Help → Keyboard shortcuts. */
export function KeyboardShortcutsOverlay({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[460] grid place-items-center bg-black/55 p-4" onClick={onClose}>
      <div
        className="w-full max-w-lg max-h-[min(80vh,640px)] overflow-hidden rounded-2xl border border-cyan-400/30 bg-[#0f1724] shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/10">
          <p className="text-sm font-black tracking-wide text-white">Keyboard shortcuts</p>
          <button
            type="button"
            className="w-8 h-8 rounded-lg grid place-items-center text-white/70 hover:bg-white/10"
            onClick={onClose}
            aria-label="Close shortcuts"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="overflow-y-auto p-4 space-y-4">
          {EDITOR_SHORTCUT_GROUPS.map((group) => (
            <div key={group.id}>
              <p className="text-[10px] uppercase tracking-widest text-cyan-300/80 mb-1.5">{group.label}</p>
              <ul className="space-y-1">
                {EDITOR_SHORTCUTS.filter((row) => row.group === group.id).map((row) => (
                  <li key={row.id} className="flex items-baseline justify-between gap-3 text-xs">
                    <span className="text-white/75">{row.action}</span>
                    <kbd className="shrink-0 font-mono text-[10px] text-cyan-100 bg-white/5 border border-white/10 rounded px-1.5 py-0.5">
                      {row.keys}
                    </kbd>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Full editor guide overlay — works from Engine home without a map open. */
export function HelpGuideOverlay({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[510] grid place-items-center bg-black/55 p-4" onClick={onClose}>
      <div
        className="w-full max-w-2xl h-[min(80vh,720px)] overflow-hidden rounded-2xl border border-red-500/30 bg-[#0f1724] shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/10 shrink-0">
          <p className="text-sm font-black tracking-wide text-white">Editor guide</p>
          <button
            type="button"
            className="w-8 h-8 rounded-lg grid place-items-center text-white/70 hover:bg-white/10"
            onClick={onClose}
            aria-label="Close guide"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <HelpTabPanel />
      </div>
    </div>
  );
}
