# Kilrun Pulsar anti-cheat

Pulsar is a small Windows app (`pulsar/`, Tauri + Rust, 340x520 window) that players download and keep running while they play **Ranked** (`competitive_ranked`, `battleroyale_ranked`). Ranked rooms refuse anyone whose Pulsar is not online and clean.

## How it works

1. Player opens the hub → Pulsar panel → **Link this PC**. The hub creates an 8-character one-time code (`PulsarLinkCode`, 10 min, stored hashed).
2. Player runs Pulsar and types the code. `POST /api/pulsar/register` swaps it for a random device token. Only its SHA-256 is stored (`PulsarDevice.tokenHash`); the raw token stays in `%APPDATA%\KilrunPulsar\device.json`. Max 3 PCs per account.
3. Every 15 s Pulsar fetches rules (`GET /api/pulsar/config`: blocklist, interval, minimum version) and sends `POST /api/pulsar/heartbeat` with its version and any blocklisted process names it found.
4. The hub marks the install **online** only when the newest heartbeat is clean and younger than 45 s (`HEARTBEAT_TTL_MS`). A flagged, paused or outdated report does not refresh the clock, so it lapses.
5. `mintMyGameJoinToken` adds `pulsar: true/false` to the signed join token. `CompetitiveRoom.onJoin` throws "Kilrun Pulsar anti-cheat must be running for Ranked" in ranked rooms when it is false. Admins are exempt (testing). Without a join secret (local dev) the gate is open.
6. A first flagged report writes a `pulsar_flagged` audit log entry.

The token lives 120 s and the check happens at join time, so Pulsar is required to *enter* a ranked match.
7. **During the match** the room asks the website every 20 s (`POST /api/game/pulsar-status`, shared-secret auth like `abandon-match`) which players still have Pulsar online. A player offline for 4 checks in a row (~80 s) is removed with close code `4003`; the client shows "Kilrun Pulsar anti-cheat went offline" and does not auto-reconnect. If the website is unreachable nobody is removed. Admins are exempt. The watch only runs when `WEB_APP_URL` and `GAME_SERVER_ADMIN_SECRET` are set on the game server.

## The app

The window shows the shield with the Kilrun K pulsing in the status colour (green protected, red blocked program, amber offline / not linked), the player's real name, avatar and rank + KP (from `GET /api/pulsar/me`), last scan / next scan / scan count, a Start with Windows switch, Open Kilrun and Scan now. Styling matches the website: square panels with the top-left / bottom-right corners cut. Minimise and close both hide it to the tray icon (K in a shield); it keeps scanning. Quit from the tray menu or the footer. Started by Windows it opens straight to the tray (`--hidden`). A second launch just brings the first to the front.

Design preview without Tauri: `npm run pulsar:preview`, then open `http://localhost:4177/?status=protected|flagged|unlinked|offline|outdated`.

## Admin panel (Admin > Pulsar, admins and moderators)

- Tiles: players linked, PCs linked, online now, flagged now, flags in 24 h, players flagged in 24 h. Refreshes every 15 s.
- List of linked PCs with the player, PC name, Pulsar version, OS, last scan, state (online / flagged / offline / revoked) and the program names it found. Search by username, filter by state, **Revoke** a PC (audit-logged as `pulsar_revoke_device`; the player must link again).
- Recent activity: `linked`, `flagged`, `revoked` events (`PulsarEvent`), with a repeat-flag count for the week.
- On a new flag, every admin and moderator gets an in-hub notification (once per player per 30 min) and a `pulsar_flagged` audit entry.
- Nothing is banned automatically. Ranked locks by itself while a player is flagged.

## Reports, match logs and pausing (Admin > Reports)

Pulsar only knows which programs run on a PC. How someone *played* comes from the game server:

- **Match log** (`MatchLog`): every Competitive / Battle Royale match (casual and ranked, not practice) records kills with weapon, damage dealt and taken, joins/leaves, pauses and reports. It is posted to `/api/game/match-log` when the match ends or is cancelled (and when the room is disposed). Capped at 1500 events. Admin > Reports > Match logs: search by username, open a match for the scoreboard and timeline.
- **Report player / Call admin**: Pause menu (Esc) > "Report player / Call admin". Pick a player and a reason (cheating, abuse, griefing, other) or call an admin without a target. One report per player per minute. The room forwards it to `/api/game/report`, which saves a `PlayerReport` and notifies every admin and moderator.
- **Admin > Reports** (admins and moderators): open / reviewing / closed lists, repeat count ("N reports in 30 days"), **Pause match** and **Resume** for the match the report came from (moderators can pause too), the match log, "Take it" and "Close" with a note (audit-logged as `player_report_update`).
- Logs of a match that is still running are not visible until it ends.

## What it detects, and what it does not

Detects: running processes whose name is on the blocklist (Cheat Engine, x64dbg, IDA, Process Hacker, injectors, WeMod, …; list in `src/lib/pulsar.ts`, extendable with the `PULSAR_EXTRA_BLOCKLIST` env var, no new installer needed).

Does **not**: read game memory, take screenshots, scan files, or run a kernel driver. A determined cheater can rename a tool, or run Pulsar next to a different PC. This is an honest "raise the bar" layer, not an unbreakable one. Real protection still comes from the server-authoritative simulation (`shared/sim-core.ts`) and bans. Ideas not built: kernel driver, signed-binary attestation, in-match heartbeat kicks, screenshot review.

## Files

- `pulsar/` — the app: `src-tauri/` (Rust: scan loop, tray, linking), `ui/index.html` (window), `scripts/make-icon.mjs` (K-in-shield icons from `public/K2.png`). Needs WebView2 (built into Windows 10/11 with Edge).
- `src/lib/pulsar.ts` (+ test) — rules shared by the API and join token. `src/lib/pulsar-server.ts`, `src/lib/pulsar-actions.ts` — status and linking.
- `src/lib/api-routes/pulsar/*` — `register`, `heartbeat`, `config`, `download`; `src/lib/api-routes/game/pulsar-status.ts` (game server only); `server/src/lib/pulsar-watch.ts` (in-match watch).
- `src/components/pulsar-panel.tsx` — hub dialog. `prisma/schema.prisma` — `PulsarDevice`, `PulsarLinkCode` (run `prisma db push`).

## Shipping it

`npm run pulsar:build` builds the exe and copies it to `public/downloads/Kilrun-Pulsar.exe` and packs `Kilrun-Pulsar.zip` (exe + how-to). The zip is committed so every deploy serves it at `/api/pulsar/download`; the exe is git-ignored; `npm run pulsar:test` runs its tests. Deploy it with the site, or host it elsewhere and set `PULSAR_DOWNLOAD_URL`. Point the client at another hub with `KILRUN_HUB_URL`; the default is `https://kilrun.vercel.app`. The exe is unsigned: Windows SmartScreen will warn until it is code-signed.

## Not verified

Collections `PulsarDevice` and `PulsarLinkCode` exist in the database (`prisma db push` ran). Register/heartbeat against the live site were not exercised end to end. Verified: scan unit tests, rule unit tests, the signed-token ranked gate on a local server (refused without `pulsar`, accepted with it, admin exempt).
