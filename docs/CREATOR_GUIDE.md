# Creator guide: maps, rules and modes

How to make something playable in the Kilrun Engine, from a map to a whole mode. Everything here matches the code; the limits are listed at the end.

## 1. Make a map

1. Open the Engine, **New map**, pick a mode (Deathrun, Horde, Competitive, Battle Royale). Each starts with a working layout.
2. Build with Hammer solids, props, prefabs and the one-click builders (room, stairs, platform run, Horde arena, ziggurat, bridge, cover, parkour). Mirror, arrays, align, distribute, snap and the measure tool are in the toolstrip.
3. Add the entities your mode needs (the editor offers only the right ones per mode): Start/Finish/Checkpoint (Deathrun), Monster Spawn / Health Floor / Revive Pad (Horde), Team spawns / Push rail (Competitive), Team A/B/C spawns (Battle Royale). Wire Buttons to Traps and Doors; Jump Pads, Teleporters and moving platforms are properties on entities.
4. **Play Test (F5)** runs the same movement sim as a live match. **Play Test Live (Shift+F5)** joins a real practice room. Turn the **Ghost** on to race the world record.
5. **Publish** runs the validator. Errors block; warnings do not. Warnings include: unwired buttons/traps, missing spawns, invisible solids, collision gaps (amber COL gizmos), publish size, and **"Finish looks unreachable"** (the editor searches the platforms with real jump limits: about 11 m of gap and 4 m of rise; wall-run, grapple and fly are not counted).
6. **Set as MAIN** makes it the live map for its mode. If the top bar shows **Not on cloud**, the last upload failed: save again when online.

## 2. Change the rules (no code)

Map Editor > **Settings** has the rules for the map's mode: timers, rounds, players, friendly fire, respawn, wave flow, lives, trap cooldown and so on.

**Team Deathmatch**: in Competitive settings, set *Team Deathmatch kill limit* (e.g. 25), turn on *Respawn mid-round* and set rounds to 1. The first team to the limit wins; at the timer the team with more kills wins. Friendly-fire kills do not count.

**King of the Hill**: place Control point entities and set the *King of the Hill score limit* (see GAME_MODES.md). The editor warns if zones and the limit don't agree.

**Capture the Flag**: place one CTF flag per team and set the *Flag capture limit* (see GAME_MODES.md).

**Trigger zones** (any mode): heal, damage, shield, energy, speed or jump boost, or a message, in a box you size yourself (see GAME_MODES.md).

## 3. Ship a mode (plugin)

A mode is a `.kplugin` pack (a `plugin.json` plus an entry script). It picks a core sim as its `base` (`deathrun`, `horde` or `competitive`), gets its own name and queue, and can ship **rule presets** that become the default Settings for every map of the mode (a map can still override them).

```json
{
  "id": "tdm-pack",
  "name": "Team Deathmatch pack",
  "version": "1.0.0",
  "entry": "index.js",
  "kind": "plugin",
  "permissions": ["modes", "editor"],
  "modes": [
    {
      "id": "team-deathmatch",
      "title": "Team Deathmatch",
      "base": "competitive",
      "players": "3v3",
      "description": "First team to 25 kills.",
      "rules": {
        "competitive": { "killLimit": 25, "respawnInRound": true, "roundCount": 1, "roundTimeSec": 600, "maxPlayersPerTeam": 3 }
      }
    }
  ]
}
```

- Mode ids are lowercase letters, digits and `-`, 2 to 32 characters, and cannot reuse a core id.
- `rules` accepts only known keys, clamped to safe ranges (see `shared/mode-rules.ts`): competitive (`warmupSec buyTimeSec roundTimeSec roundCount overtimeSec maxPlayersPerTeam friendlyFire respawnInRound killLimit hillScoreLimit flagCaptureLimit`), horde (`warmupSec waveTimeSec intermissionSec maxPlayers startingWave totalWaves waveBuyTimeSec respawnOnWaveClear difficultyScale bossEvery`), deathrun (`warmupSec roundTimeSec maxRunners trapperEnabled livesPerRunner trapCooldownSec checkpointRespawn allowFly`).
- Other plugin powers (permissions in `plugin.json`): editor panels and tools, weapons, shop items, theme, textures, entity scripts (`onTouch`, `onTick`) and Play Test events. `server` is admin-published only and runs in an isolated worker.
- After publishing, restart the game server (Admin > Dashboard > Restart Colyseus) so the new room is defined.

## 4. Limits today

- A mode reuses a core sim: it can change rules and combine the built-in objectives (kills, push payload, King of the Hill, Capture the Flag), not invent new ones yet.
- Collision uses boxes and voxels, not raw mesh triangles; check the COL gizmos.
- Horde monsters walk (climb up to 1 m, drop up to 3 m); give them a route to every player area.
- Wall-run, grapple and fly routes are not checked by the reachability warning; always Play Test.
