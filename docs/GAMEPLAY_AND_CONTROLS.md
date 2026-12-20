# Gameplay, controls, powers and animation

## Default controls (rebindable; admin-global via `SiteSettings`, source `shared/key-bindings.ts`)

| Action | Key | Action | Key |
| --- | --- | --- | --- |
| Move | W A S D | Jump | Space |
| Run (tap, then hold = Sprint) | Shift | Crouch | C (Ctrl also supported) |
| Slide (while running) | G | Back Flip (free move) | V |
| Interact | E | Reload | R |
| Inspect weapon (F) / flourish (F F) | F | Aim / ADS | Right mouse |
| Scoreboard | Tab | Free mouse | Alt |
| Pause menu | Esc | Camera turn (keyboard fallback) | J |
| Power: Grapple Hook | H | Power: Berserk | B |
| Power: Bullet | U | Power: Thunder Bolt | T |
| Power: Visibility | Z | Power: Fly | X |
| Power: Backflip dash | Q | Power: Shockwave Slam | Y |
| Shop power-ups | 1–5 | Weapons (Play Test) | 1 guns · 2 pistols · 3 melee · 4 hands |

Ctrl-bindings are guarded so Ctrl+W cannot close the tab (`src/lib/ctrl-bind-guard.ts`). Map-authored **custom moves** (`shared/custom-moves.ts`) share the same conflict checks.

## Movement

Server-authoritative simulation in `shared/sim-core.ts` (identical code runs in Play Test and client prediction). Features: walk/run/sprint pacing, crouch (half speed, body lean without dropping the held weapon), slide, back-flip hop, wall run, wall climb, wall kick, wall jump, jump pads, moving platforms, weighted physics for heavy weapons (`shared/weapon-weight.ts`), reactive materials (10 kinds) and Solid FX appear/vanish solids.

## Powers and abilities

Skill-tree powers: Grapple Hook, Berserk, Bullet, Thunder Bolt (also hits props), Visibility, Fly, Backflip, Shockwave Slam. Definitions live in `shared/power-definitions.ts` (+ `.js` for the server) and are editable per map in the **Power Editor**; levels/skill points in `shared/ability-progression.ts`. Shop **power-ups** (Blink, Medkit, Shield Cell, Second Wind, Rocket Boots …) are slots 1–5 (`shared/powerups.ts`).

## Weapons

Hitscan and melee, definitions from `shared/weapon-pack.ts` plus admin catalog overrides and the **Weapon Editor** (hold pose, grip, recoil pattern, ADS, magazine/reserve, reload, stance). Stance — pistol, rifle, melee or unarmed — is derived from the model (`shared/weapon-stance.ts`). Weapon skins are equipped per weapon type; a Skin Maker finish never changes stats.

## Animation system

Pipeline: pack clips (`public/game/skins/anim/pack-anims.json`, from Unity `.anim`) + Mixamo takes (`mixamo-anims.json`, built by `npm run anims:build` from `public/game/weapons/Animes/*.fbx`; source copies are in `Animations/`). Clips are bound to gameplay **slots** (`PlayerAnimSlot` in `src/components/game/editor/map-document.ts`) by fuzzy name match (`PLAYER_ANIM_MATCH`) or by hand in the Player Model studio. `resolvePlayerBindings` layers an author's valid picks over fresh suggestions, so new slots work on old maps. `selectPlayerAnim` (`entities/player-anim-select.ts`) picks the base layer and the arms/torso layer each frame.

Baked Mixamo clips: Kneel Rise, Crouch Strafe Left/Right, Crouch To Sprint, Crouch Enter/Exit/Crouch/Crouch Walk, Wall Kick, Wall Jump, Wall Climb, Wall Run Left/Right, Fly, Fly Land, Grapple, Grapple Land, Inspect, Jump Attack, Fall, Heavy Impact, Land, To Stop, Slide, Jog, Sprint, Run Tumble, Back Flip, Front Flip, Power Up, Strafe Left/Right, Walk Back, Knife Idle/Stab/Swipe, Pistol Idle/Run/Aim, Rifle Idle/Walk/Reload/Aim, Reload.

| Trigger | Slot |
| --- | --- |
| Fly power active / hard landing | `fly` (held) / `fly_land` |
| Grapple pull + swing / touchdown | `grapple` / `grapple_land` |
| Wall run (wall left/right) | `wall_run_left` / `wall_run_right` |
| Wall climb / kick / jump | `wall_climb` / `wall_kick` / `wall_jump` |
| Shop power-up cast | `powerup` (arms only while moving) |
| Release move keys at speed | `to_stop` |
| F | `inspect` (standing only). Double tap = flourish, any time |
| Crouch enter/exit, crouch → sprint | `crouch_enter`, `crouch_exit`, `crouch_sprint` |
| Aiming crouched and strafing | `crouch_left` / `crouch_right` |
| Slam | `jump_attack`, then `heavy_land` |

Rules: one-shot slots are listed in `ONE_SHOT_SLOTS`; a locomotion clip may not be reused in `slide`/`flip`/`land`/`crouch`. Adding a take: drop an FBX on the pack rig in `Animations/` and `public/game/weapons/Animes/`, add a recipe in `scripts/build-mixamo-anims.mjs`, run `npm run anims:build`, add keys to `PLAYER_ANIM_MATCH`, and add the slot to `OPTIONAL_ANIM_SLOTS`.

## Weapon inspect and flourish

- **F once** (after a short 0.28 s wait to see if a second tap follows): a full look-over while standing still. The camera comes in close and swings round. The weapon is raised, turned to show both flanks, then the free hand runs along it and taps it. It lasts 4-5 s and ends on any movement, jump, shot, reload or aim. F again puts it away.
- **F F** (two taps within 0.28 s): a quick trick that does not move the camera and does not stop anything. You can run, jump, crouch or slide while it plays. A shot, a reload, a weapon swap or death ends it.
  - **Knife:** three fast spins about the grip with a wrist flick.
  - **Pistol:** Western twirl around the trigger finger (two turns, one back, into the palm).
  - **Compact two-hand guns (SMG, sawed-off):** the gun spins end over end twice while the free hand rides it.
  - **Big guns (rifles, shotguns, sniper):** a small throw, one turn about the gun's own length, and a two-hand catch.
- The trick is picked from the weapon's measured length (rifle stance up to 0.72 m counts as compact; the pack SMG is 0.69 m). Other players see both, synced through the `inspecting` and `flourish` input flags.
