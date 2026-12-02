# Model Studio

Map Editor → **Model Studio** (full screen). It edits the map's player avatar.

## Animate

| Do | How |
|---|---|
| Select | Click a joint, Shift-click to add, Shift-drag for a box, or use **Body parts** |
| Group | Select bones, name them under **My groups** |
| Pose | **Rotate** (R), **Drag limb** (T, hands and feet), **Move hips** (G) |
| Mirror | **Symmetry** (X) while dragging, or **Paste mirrored** / **Mirror clip** |
| Key | Auto key, **Key** (K), **Key + step** for stop-motion |
| Record | **Record**, wait for the countdown, drag while it plays |
| Adjust a whole take | **Edit whole clip**, then drag |
| Combine takes | Select parts, then **Combine animations → Copy onto selected parts** |
| Timeline | Drag diamonds to retime; **Length** with or without **Stretch** |
| Import / export | Animation JSON, FBX or GLB (bones matched by name) |

Saving under an existing name overrides that take on this map; **Revert to original**
removes the override. **Save & use for…** also assigns it to a gameplay slot.

Shortcuts: Space play, ← → frame, `,` `.` previous / next key, Delete, Ctrl+Z / Ctrl+Y,
Ctrl+C / Ctrl+V (Shift: mirrored), Ctrl+S, A select all, Esc clear.

## Test Play & Controller

Left: which animation each gameplay slot plays, and the blend time. Right and
keyboard: drive the avatar with the game's own animation controller (WASD, Shift,
C, Space, Q, V, T, F, R, H, K, X, 1-4, custom move keys). Unsaved edits from
Animate are included. The movement is a sandbox, not the match physics, and gun
recoil is only added by the match.

## Weapon Attach

Pick a weapon (map, catalog, pack, or a model URL), choose a pose, then move,
rotate or scale it with the gizmo or the number fields. Placement is stored per
model in `MapDocument.weaponGrips` and read by the match and Play Test. A weapon
with no saved placement keeps the automatic grip. Check holstered too.

## Where it lives

`src/components/game/editor/model-studio/`: `anim-doc.ts` (clip editing),
`studio-viewport.ts` (3D view and gizmos), `animate-mode.tsx`, `play-mode.tsx`,
`attach-mode.tsx`, `test-play.ts`, `bone-groups.ts`.

Saved animations are `playerAuthoredClips` on the player entity, so they travel
with the map.
