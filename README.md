# Kilrun

Kilrun is a real-time multiplayer arcade hub built on Next.js 15, with an authoritative Colyseus game server and a Three.js 3D client. Players sign in with Steam, optionally verify email for a welcome bonus, and play Deathrun, Horde, Competitive (casual + ranked) and Battle Royale (casual + ranked). Maps, models, weapons, powers and sounds are authored in the **Kilrun Engine** desktop editor; players can use the website or the **Kilrun** desktop game client.

Full specs: [`docs/README.md`](./docs/README.md) (index of every document).

## Game modes

| Mode | Status | Description |
| --- | --- | --- |
| **Deathrun** | Live | 1 random **Trapper** controls traps; **Runners** race the course. |
| **Horde** | Live | Co-op wave survival against AI monsters. |
| **Competitive Casual** | Live | Team elimination — XP/VP, no KP. |
| **Competitive Ranked** | Live | Premium (or free Ranked week) — KP Elo ladder. |
| **Battle Royale** (casual + ranked) | Live | 2v2v2, one life, closing zone, loot crates, contracts; ranked moves KP by placement. |
| **Plugin modes** | Live | Extra mode ids registered by `.kplugin` packs that reuse a core sim. |

Per-mode rules, limits and timings: [`docs/GAME_MODES.md`](./docs/GAME_MODES.md).

## Tech stack

- **Frontend**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, ShadCN UI
- **Auth**: Steam OpenID 2.0 + NextAuth.js v5 (primary), Clerk (email OTP verification)
- **Database**: MongoDB Atlas via Prisma ORM (`db push` — no SQL migration history)
- **Realtime game server**: [Colyseus](https://colyseus.io/) — see [`server/README.md`](./server/README.md)
- **Game rendering**: Three.js world + map/model editors (Pixi isometric path removed)
- **Desktop apps**: Tauri 2 (Rust + WebView2) — **Kilrun Engine** (`desktop/`, editor) and **Kilrun** game client (`game-desktop/`, player)
- **Tests**: Vitest (web, shared and server logic), `cargo test` (Engine), bot smoke tests against a local Colyseus server

## Project structure

```
src/
  app/                        # Next.js routes + API
    api/auth/steam/           # Steam OpenID login + callback
    api/webhooks/clerk/       # Email verification webhook
    api/game/match-result/    # Colyseus → hub server-authored rewards
  components/
    game/                     # Engine, net, Three.js renderer, modes, editors
    views/                    # Hub screens + admin panels
  lib/                        # Server actions, progression, prisma, join tokens
prisma/
  schema.prisma               # MongoDB models
server/                       # Separate Colyseus deployable (rooms, sim, schema)
shared/                       # Code shared by client and server (sim core, powers, weapons, keys)
desktop/                      # Kilrun Engine (Tauri) — editor, modules, installer
game-desktop/                 # Kilrun game client (Tauri) — fullscreen player app
Animations/                   # Source Mixamo FBX takes (baked by `npm run anims:build`)
scripts/                      # Seeds, asset/animation build tools, KilrunP setup wizard
docs/
  AUDIT.md                    # Modes / Premium / ranks / deploy checklist
  MODEL_EDITOR_AND_SKINS.md
  MAP_EDITOR_AND_PHYSICS_AUDIT.md
```

## Independent hosting

Kilrun is not a PHP application. Copying files by FTP alone cannot run it:
the host needs a Node.js process for the website, a separate persistent Node.js
process with WebSocket support for the game server, and a MongoDB deployment
compatible with Prisma transactions. HTTPS and a WebSocket-capable reverse
proxy are needed for a public installation. Steam and Clerk configuration is
also required, and uploads need persistent storage.

The private KilrunP browser setup wizard prepares configuration, installs
dependencies, initializes a new database and builds both services. DNS, HTTPS,
permanent process management and the Windows engine build still need separate
setup; an external end-to-end deployment has not yet been verified. See
[`docs/KILRUNP_INSTALL.md`](./docs/KILRUNP_INSTALL.md) for requirements,
security and buyer instructions.

## Getting started

Install **Kilrun Engine** with the Windows installer (no npm, no browser). After
`npm run engine:build`, share:

`desktop/dist/Kilrun Engine Setup.exe`

Maps save to `Documents/Kilrun/Projects`. The website hub is unchanged for players.

1. Copy `.env.example` → `.env` and fill values (MongoDB, Steam, Clerk, secrets).
2. Install and push schema:

   ```bash
   npm install
   npm run db:push
   npm run db:seed   # optional local seed
   ```

3. Hub:

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000).

4. Game server (second terminal):

   ```bash
   cd server && npm install && npm run dev
   ```

   See [`server/README.md`](./server/README.md).

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Next.js (Turbopack) |
| `npm run build` / `start` | Production build / serve |
| `npm run typecheck` | TypeScript (`tsc --noEmit`) — **preferred CI gate** |
| `npm run lint` | ESLint via `next lint` |
| `npm test` | Vitest unit tests |
| `npm run db:push` | Push Prisma schema to MongoDB |
| `npm run db:seed` | Seed progression catalogs locally |
| `npm run engine:dev` | Rebuild Kilrun Engine (developers only; players install the `.exe`) |
| `npm run engine:build` | Windows installer → `desktop/dist/Kilrun Engine Setup.exe` |
| `npm run engine:ui:dev` | Engine UI in a browser (Vite, port 1420) — needs a Tauri IPC mock for full use |
| `npm run game:build` | Windows game client installer (`game-desktop`) for the configured platform URL |
| `npm run game:dev` | Run the game client in Tauri dev mode |
| `npm run anims:build` | Bake Mixamo FBX in `public/game/weapons/Animes` into `mixamo-anims.json` |
| `npm run lint:server` | ESLint for the game server |
| `npm run db:seed-assets` / `db:seed-sounds` / `db:seed-guides` | Seed asset registry, default sound pack, guides |
| `npm run setup` | KilrunP private setup wizard |

Game server (`cd server`): `npm run dev` (tsx watch), `npm run build`, `npm start`, `npm run typecheck`.

### Verification routine

```bash
npm run typecheck && npm test && npm run lint:server
npm run build && npm run build --prefix server
cargo test --manifest-path desktop/src-tauri/Cargo.toml
```

See [`docs/QA_AND_RELEASE.md`](./docs/QA_AND_RELEASE.md) for the full release checklist and the bot smoke test.

See [`desktop/README.md`](./desktop/README.md) for the Engine architecture.

## Environment variables

See `.env.example` for the full commented list.

| Variable | Where | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Web | MongoDB Atlas (use `maxPoolSize=1` on Vercel) |
| `AUTH_SECRET` | Web | NextAuth session signing |
| `STEAM_API_KEY` | Web | Profile username/avatar after Steam login |
| `NEXT_PUBLIC_SITE_URL` | Web | Canonical site origin (emails, embeds) |
| `NEXT_PUBLIC_CLERK_*` / `CLERK_*` | Web | Email OTP verification |
| `NEXT_PUBLIC_GAME_SERVER_URL` | Web | `ws://` / `wss://` Colyseus URL (build-time) |
| `GAME_SERVER_ADMIN_SECRET` | **Web + game** | Restart Colyseus + authorize match-result POSTs |
| `GAME_JOIN_TOKEN_SECRET` | **Web + game** | HMAC join tokens (falls back to admin secret) |
| `WEB_APP_URL` | **Game** | HTTPS origin of Next.js so Colyseus can POST `/api/game/match-result` |
| `CLIENT_ORIGIN` | Game | CORS + fallback for `WEB_APP_URL` |
| `ADMIN_STEAM_IDS` | Web | Comma-separated SteamID64s promoted to admin on login |

For an independent self-hosted installation, set `KILRUN_SELF_HOSTED=1` and
put the new owner's SteamID64 in `ADMIN_STEAM_IDS`. This disables the original
site's built-in owner promotion without changing the existing deployment. It
does not revoke administrator roles already stored in an existing database; use
a fresh database for a new installation or review existing administrators.

> **Self-hosted auth**: `src/auth.ts` sets `trustHost: true`, so `next start` behind a reverse proxy works without extra Auth.js host config. Set `AUTH_SECRET` always.

> **Steam auth on Vercel**: login/callback derive origin + secure cookies from the request (`req.nextUrl`), not from `NEXTAUTH_URL`.

> **MongoDB Atlas**: Network Access must allow `0.0.0.0/0` for Vercel; cluster must not be paused; set `DATABASE_URL` with `maxPoolSize=1`.

---

## Admin panel (post-deploy checklist)

Admins open the hub → **Admin**. The original deployment promotes its built-in owner on login; add others via `ADMIN_STEAM_IDS`. Independent installations should set `KILRUN_SELF_HOSTED=1` as described above.

### After every schema / progression deploy

1. **Admin → Dashboard → Sync database schema**  
   - Runs `prisma db push` when the CLI is available, then verifies writable fields (KP, peak ranks, Premium, rank config, MatchResult, `equippedSkins`, etc.).  
   - Expected version constant: `2026-07-22-party-seasons` (see `src/lib/admin-db-sync.ts`).  
   - Dashboard shows **up to date** / **needs sync**. Safe on Mongo — does not wipe players.  
   - If cloud map publish fails with missing `GameMap`, run this sync first.  
   - Sync also creates the `Party` collection (invite-code squad queue).

2. **Admin → Dashboard → Load built-in Kilrun defaults** (Seed progression)  
   - Upserts mission / achievement / badge / shop catalog seeds. Does **not** delete player data.  
   - Also supports **Upload SQL / JSON seed** for custom catalogs.

3. **Admin → Dashboard → Restart Colyseus**  
   - Soft-restarts the game server (`POST /admin/restart`).  
   - Requires `GAME_SERVER_ADMIN_SECRET` on **both** web and game server, plus `NEXT_PUBLIC_GAME_SERVER_URL`.

4. **Admin → Map Editor**  
   - Set an **Active** map for Deathrun / Horde / Competitive / Battle Royale after deploy.

### Matchmaking notes

- **Horde** waits for **4 players** before auto-start. Admins can **Launch now** from the lobby with 1+ players.
- **Party** (Play view): invite **Steam friends** (needs public Steam friends list + `STEAM_API_KEY`) and hub friends, or share a 6-char code. Leader queues; members follow into the same room. Notifications have **Accept** for party invites.
- **Ranked seasons** (Admin → Ranks): set season name / dates / KP reset; **End season & reset KP** keeps peak KP/rank and bumps `seasonId`.

### Admin tabs (what each is for)

| Tab | Who | What |
| --- | --- | --- |
| **Dashboard** | Admin | Schema sync, seed/import, Colyseus restart, service toggles (game/chat), audit snapshot |
| **Site** | Admin | Logos, hero, background, hub layout / nav / chrome |
| **Users** | Staff | Lookup players, adjust VP (**admin only**), inspect inventory |
| **Moderation** | Staff | Ban / mute (mods cannot ban/mute other staff; admins can) |
| **Audit** | Staff | Staff action log |
| **Awards** | Admin | Award XP / VP / badges |
| **Missions / Achievements / Badges** | Staff | Edit definitions |
| **Support** | Staff | Tickets |
| **Shop** | Staff | Catalog, fire sales, cosmetics |
| **Premium** | Admin | VP/$ prices, offers, free Ranked week |
| **Ranks** | Admin | KP tiers, badge images, matchmaking wait / min same-rank, **ranked seasons** |
| **Map Editor** | Admin | Per-mode maps + Active publish (needs schema sync) |
| **Content** | Staff | News / guides |

### Local vs production schema

| Environment | How to sync |
| --- | --- |
| Local | `npm run db:push` (and optional `npm run db:seed`) |
| Production (Vercel) | Prefer **Admin → Sync database schema** (no laptop CLI required). Field verify still runs if Prisma CLI is missing on serverless. |

---

## Match rewards & join security

- **Join**: hub mints a short-lived HMAC token (`mintMyGameJoinToken`); Colyseus `onAuth` verifies admin / Premium / KP claims when a join secret is configured.
- **Rewards**: when a match ends, Colyseus POSTs to `${WEB_APP_URL}/api/game/match-result` with `GAME_SERVER_ADMIN_SECRET`. Results UI prefers room `xpEarned` / `vpEarned`; client `record*` is a local/dev fallback only.
- Set on the **game server**: `WEB_APP_URL=https://your-app.vercel.app` and the same `GAME_SERVER_ADMIN_SECRET` as Vercel.

## Deployment

- **Production branch**: `main` → `https://kilrun.vercel.app/`
- **Web**: Vercel — set all web env vars; redeploy after changing `NEXT_PUBLIC_*`
- **Game server**: always-on host (Koyeb / Fly / Railway) — see [`server/README.md`](./server/README.md)
- After merge: run Admin **Sync database schema** + **Seed defaults** + **Restart Colyseus** + set Active maps

## Further docs

- [`docs/AUDIT.md`](./docs/AUDIT.md) — modes, Premium, ranks, remaining product gaps (Stripe / anticheat deferred)
- [`docs/MODEL_EDITOR_AND_SKINS.md`](./docs/MODEL_EDITOR_AND_SKINS.md)
- [`docs/MAP_EDITOR_AND_PHYSICS_AUDIT.md`](./docs/MAP_EDITOR_AND_PHYSICS_AUDIT.md)
- [`server/README.md`](./server/README.md)
