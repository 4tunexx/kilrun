# QA and release checklist

## Automated

| Check | Command | Expected (2026-12-19) |
| --- | --- | --- |
| Web types | `npm run typecheck` | 0 errors |
| Unit tests | `npm test` | 154 files, 1037 tests pass |
| Server types / lint | `cd server && npx tsc --noEmit`; `npm run lint:server` | 0 errors (warnings only: `any`, unused args) |
| Web build | `npm run build` | succeeds |
| Server build | `npm run build --prefix server` | succeeds |
| Engine | `cargo test --manifest-path desktop/src-tauri/Cargo.toml` | passes (no Rust unit tests yet) |
| Game client | `cargo check --manifest-path game-desktop/src-tauri/Cargo.toml` | passes |

A stale `.next/types` folder can produce phantom `tsc` errors about removed pages; delete `.next/types` and re-run.

## Bot smoke test (game server)

Start `cd server && npm run dev` (no secrets set = dev join mode). Use `colyseus.js` to `joinOrCreate` each room (`deathrun`, `horde`, `competitive`, `competitive_ranked`, `battleroyale`, `battleroyale_ranked` and the `*_practice` rooms) with `{userId, steamId, username, isAdmin:true}`, send `forceStart`, stream `input` messages at 20 Hz for ~50 s and check: the phase advances (countdown → playing → results), players exist and move, the server log has no errors, and `/healthz` stays ok. 2026-12-19 result: all rooms passed; malformed payloads for every handled message type did not crash a room.

## Manual (needs a Steam login or a desktop Engine)

1. Signed-out `/` → `/landing` with no console errors; Steam login returns to the hub.
2. Hub: queue each mode, party invite, shop purchase (VP), case open, mission claim, leaderboard tabs.
3. Admin: Sync database schema, Load defaults, Restart Colyseus, set Active map for each mode.
4. Engine: new map per mode, Play Test (F5) and Play Test Live (Shift+F5), Set as MAIN.
5. Animations in Play Test: run/sprint, crouch strafe, slide, flip, wall run/climb/kick/jump, fly, grapple, power-up, inspect (F) and flourish (F F, also while running) per weapon class, stop, reload per stance.

## Release

Bump version in lockstep: `package.json`, `package-lock.json`, `src/lib/engine/version.ts` (`KILRUN_ENGINE_VERSION`) and `desktop/src-tauri/Cargo.toml`. Deploy web, deploy game server, then Admin → Dashboard actions (sync, seed, restart Colyseus). Build installers with `npm run engine:build` / `npm run game:build`.

## Fixes recorded in this pass (2026-12-19)

1. Signed-out `/` crashed with React #310 (route `loading.tsx` + `redirect`) — fixed with a Suspense boundary and client redirects.
2. Self-hosted installs returned 500 from `/api/auth/session` (UntrustedHost) — `trustHost: true`.
3. Wall Run and Crouch Strafe animations were never auto-bound; Jump auto-bound to "Wall Jump"; old maps never received newer movement slots — fixed in `map-document.ts` with tests.
4. Added `error.tsx`, `not-found.tsx`, `global-error.tsx`; `/anim-test` is dev-only.
5. Engine version drift (Cargo 0.1.14 vs package 0.1.13) corrected.
