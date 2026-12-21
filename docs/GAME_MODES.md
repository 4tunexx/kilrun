# Game modes — full specification

Source of truth: `src/lib/game-modes.ts` (catalog), `server/src/rooms/*` (rules), `server/src/sim/constants.ts`.
Every mode has a **live room** (matchmade, rewards on) and a **practice room** (`*_practice`: private, one player,
free shop, no rewards) used by the editor's *Play Test (Live)*.

| Mode id | Room names | Class | Players | Seats |
| --- | --- | --- | --- | --- |
| `deathrun` | `deathrun`, `deathrun_practice` | `DeathrunRoom` | up to 8 | 9 (1 reserved staff seat) |
| `horde` | `horde`, `horde_practice` | `HordeRoom` | 1–4 co-op | 5 (1 staff) |
| `competitive` | `competitive`, `competitive_ranked`, `competitive_practice` | `CompetitiveRoom` | 4v4 | 9 (1 staff) |
| `battleroyale` | `battleroyale`, `battleroyale_ranked`, `battleroyale_practice` | `BattleRoyaleRoom` (extends Competitive) | 2v2v2 | 7 (1 staff) |
| plugin modes | registered by `plugin-rooms.ts` | reuse a core sim (`base`) | per plugin | per base |

Ranked rooms are filtered by `rankKey` (Colyseus `filterBy`). The client waits `mmWaitSec` for same-rank peers, then falls back to an `open` lobby.

## Shared phases

`lobby` → `countdown` (buy phase) → `playing` → `results` → back to `countdown`/`lobby`. State fields: `phase`, `countdownMs`,
`matchTimeRemainingMs`, `buyPhaseMs`, `roundIndex`, `scoreA/B/C`, `winnerRole`, `matchId`, `rewardsReady`, admin pause/message fields.
Admins (and the staff seat) can `forceStart`, pause, cancel, kick, mute and ban in-room (`/admin/live-matches` routes + `adminKick`).

## Deathrun

- One random **Trapper** operates traps; **Runners** race Start → Finish. The Trapper wins on time-out or when all runners die; runners win by reaching Finish.
- Minimum 1 player to start (`MIN_PLAYERS_TO_START`); lobby countdown 5 s, then buy phase, then the round. Rounds loop automatically.
- Roles are rolled after the buy window closes; a weapon bought in the buy menu overrides the role default (runners default to melee).
- Map entities: Start/Finish zones, Trapper and runner spawns, buttons/levers wired to timed or toggling traps, hazards, jump pads, death zones, moving platforms.
- Practice room can switch role with `practiceSetRole`.
- **Deathrun Hunt** (`shared/deathrun-hunt.ts`): optional hunt phase with hands / bayonet weapon swap (`buyWeapon {itemId}`).

## Horde

- Co-op wave survival against AI monsters. Waits for 4 players before auto-start; admins can **Launch now** with 1+. Capacity grows by one staff seat.
- Waves defined in `shared/horde-waves.ts`; monsters path through `server/src/sim/horde-nav.ts` (separation + attack-range stop).
- Intermission between waves is the buy phase. Revive pads, health floors, red zones and monster spawns come from the map.
- Roles: `survivor`. Rewards use waves cleared.

## Competitive (casual and ranked)

- 4v4 team elimination, **6 rounds**, 120 s per round, 4 s round countdown plus buy time. First to 4 round wins takes the match (`floor(maxRounds/2)+1`).
- Minimum 2 players. Casual gives XP/VP and no KP; **ranked** (Premium or the free Ranked week) moves KP (Elo) and records peak KP / rank.
- Map settings can override `roundTimeSec` and `roundCount` (1–12) and team size.
- Buyable weapons, power-ups and weapon skins during the countdown. `abandonMatch` leaves with close code 4002 and counts as an abandon (`match-abandon.ts`).

## Battle Royale (casual and ranked)

- **2v2v2**: Team A/B/C, one life, one round, up to 20 min. The match ends when a single team has players alive; placement 1st/2nd/3rd is recorded by elimination order. Ranked KP uses `computeBattleRoyaleKpDelta`.
- **Closing zone** (`DEFAULT_ZONE_PHASES`): hold/shrink/target scale/damage-per-second per phase — 60 s hold, 30 s shrink to 60 % at 3 dps; 45/25 → 35 % at 6 dps; 35/20 → 18 % at 10 dps; 25/15 → 8 % at 16 dps; 20/12 → 0 % at 25 dps. Map settings (`zonePhases`, up to 8) override these.
- **Loot crates** (target 14, respawn 15 s; `lootCount`, `lootRespawnSec`), **contracts** (kills / survive a phase / loot, with VP-style rewards; `contracts`), and an **always-open buy menu** while alive.
- **Queue fill**: with ≥ 2 players the room waits `queueFillSec` (default 20 s) to fill, then starts smaller; zone size, pacing and loot density scale with the seated player count.
- Map needs Team A/B/C spawn markers; the editor's *Battle Royale* template provides a loot-free arena layout.

## Team Deathmatch (Competitive rule)

Competitive maps have a **Team Deathmatch kill limit** (Map Editor > Settings, 0 = off). With a limit set, the first team to that many kills wins the round; when the round timer runs out the team with more kills wins (a tie falls back to the usual overtime / alive-count rules). Kills on a teammate (friendly fire) do not count. For a classic deathmatch use: kill limit 25, **Respawn mid-round** on, rounds 1. The editor warns if a limit is set without respawn. Ranked and Battle Royale keep their own rules.

## King of the Hill (Competitive objective)

Place **Control point** entities (toolstrip flag button; radius, capture time and points per second in Properties). A team standing alone inside a zone drags it towards them over *capture time*; both teams inside = contested, nothing moves; the owner keeps it until it is pulled back through neutral and earns points per second while holding it. Set **King of the Hill score limit** in Settings: first team to the limit wins the round, at the timer the higher score wins (a tie falls back to the usual rules). Up to 8 zones. The server broadcasts `hill` about 4 times a second and the client shows a top-centre HUD with both scores and each zone's capture bar. Combine with *Respawn mid-round* and rounds = 1 for a classic hill match. The zone is drawn as a yellow ring (it does not change colour with the owner yet).

## Capture the Flag (Competitive objective)

Place one **CTF flag** per team (toolstrip pink flag; pick the team in Properties). The flag's position is also that team's home base. An enemy touching a flag at home or dropped carries it away; the carrier scores a capture by touching their OWN flag's base while their own flag is at home (so you cannot score while yours is stolen). A carrier who dies drops the flag where they fell; a teammate touching a dropped flag returns it at once, otherwise it returns on its own after 20 s. Set **Flag capture limit** in Settings: first team to that many captures wins the round, at the timer more captures wins. The server broadcasts `ctf` (state, about 10 times a second and on every event) and `ctfEvent` (pickup, drop, return, capture); the client shows a scoreboard with each flag's status and an event line, and draws a flag mesh at each flag's live position (floating above its carrier). The editor warns unless there is exactly one flag per team and a limit. Hill, flags, push payload and kill limit can be combined; whichever finishes first ends the round.

## Trigger zones (every mode)

The violet **Trigger zone** tool (toolstrip lightning bolt, in every mode's palette) places a box that acts on whoever stands in it. Properties: **effect** (heal, damage, shield, energy, speed, jump, message), **amount** (HP / shield / energy per tick, or a 1.1 to 3 multiplier for speed and jump), **tick every** (ms) or **boost length** (ms), **message** text (shown once on each entry), **affects** (everyone, Team A only, Team B only; teams exist only in Competitive and Battle Royale) and the box size. The box sits on the entity's position (its floor). Speed and jump reuse the shop power-up boost, so they never stack and end on time. Up to 64 zones per map. It runs on the game server in Deathrun, Horde, Competitive and Battle Royale, and in Play Test (F5, single player, team filters treated as Team A). Message zones show a banner on screen. The editor warns about empty messages, zero amounts and team filters in modes without teams.

## Plugin modes

`.kplugin` packs may register a mode id (`^[a-z][a-z0-9-]{1,31}$`, not reserved) with a `base` core mode. The server publishes them via `/api/game/plugin-modes`; plugins requesting the `server` permission are admin-published only and run in an isolated worker (`plugin-isolate-worker.mjs`).

## Rewards and results

At match end the room POSTs `match-report.ts` → `/api/game/match-result` with `GAME_SERVER_ADMIN_SECRET` (timing-safe compare). The hub applies XP, VP, KP (ranked), missions, achievements and badges server-side. Practice rooms never report.

## Message protocol (client → room)

`input`, `forceStart`, `buyWeapon`, `buyWeaponSkin`, `buyPowerUp`, `activateAbility`, `usePowerup`, `reload`, `refreshAbilities`, `loadCustomMap`, `abandonMatch` (competitive family), chat and admin moderation messages, `practiceSetRole` (deathrun practice), `botSpawn/botUpdate/botRemove/botClear` (competitive family). Sending a type a room does not register disconnects that client (Colyseus default, close code 4002).
`input` payload: `moveX, moveY, aimAngle, aimPitch, cameraYaw, facingYaw?, crouch, sprint, walk, jumpPressed, shootPressed, heavyPunch?, aimHeld?, inspecting?, flourish?, interactPressed, meleeActive?, flipPressed?, slidePressed?, customMoveKeysHeld?`.
Max WebSocket payload is 8 MiB (map pushes are large).
