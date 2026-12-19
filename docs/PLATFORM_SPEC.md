# Web platform specification

## Stack and layout

Next.js 15 App Router (React 19, Tailwind, Radix/ShadCN), NextAuth v5 (JWT sessions, Steam OpenID 2.0 handshake in `src/lib/api-routes/auth/steam`), Clerk only for the optional email-OTP "Arcade Verification Key", Prisma 6 on MongoDB. API routes are thin catch-alls (`src/app/api/<group>/[...path]/route.ts`) that dispatch to handlers in `src/lib/api-routes/<group>/` through `api-route-dispatcher.ts`.

### Routes

| Route | Purpose |
| --- | --- |
| `/` | Signed-in hub (`GameHubInterface`); signed-out visitors get a 307 to `/landing` |
| `/landing` | Public landing, Steam login/register, live player/match/VP counters |
| `/verify-email` | Clerk email OTP (welcome bonus) |
| `/engine` | Web Engine Studio, invite-only (admin invite cookie or admin role) |
| `/embed/profile/[userId]` | Embeddable public profile card |
| `/anim-test` | Developer animation studio — **404 in production** |
| `/api/auth/*` | NextAuth + Steam login/callback; `dev-login` exists only when `NODE_ENV !== 'production'` |
| `/api/game/*` | Game server ↔ hub: `match-result`, `abandon-match`, `active-map`, `player-loadout`, `admin-action`, `chat-flag`, `progression`, definitions for powers/power-ups/weapons, `plugin-modes`, `plugins` |
| `/api/engine/*` | Engine desktop: `session`, `desktop-login`, `maps`, `catalog`, `plugins`, `ghosts`, `download`, `version`, `accept-invite`, `join-token` |
| `/api/admin/*`, `/api/clan/*`, `/api/webhooks/clerk`, `/api/site-favicon` | Uploads, clan images, Clerk webhook, favicon |
| `/api/cron/expire-vip` | Expires VIP; requires `Authorization: Bearer $CRON_SECRET` |

Error handling: `src/app/error.tsx`, `not-found.tsx` and `global-error.tsx` render branded failure pages. The home page uses a Suspense boundary (not a route `loading.tsx`) because redirecting from behind `loading.tsx` crashes the client router.

### Hub views (`src/components/views`)

Home, Play (queue per mode, party), Lobby, Leaderboard (XP · VP · Combat · Ranked), Missions, Badges/Achievements, Store (shop, bundles, cases, boosters, emotes), Premium, Profile and public profile, Stats, Friends, Messages, Notifications, Community (forum/discussions), Clans (lobbies, wars), News, Guides, Support, Admin.

### Data model (Prisma, `prisma/schema.prisma`)

Players and economy: `User`, `Purchase`, `InventoryItem`, `ActiveBooster`, `StoreItem`, `StoreBundle`, `CaseDefinition`, `CaseItem`, `CaseOpenLog`, `UserCaseAutoGrant`, `PowerupDef`, `UserPowerup`, `ActivePowerup`.
Progression: `MissionTemplate`, `ActiveMission`, `AchievementDefinition`, `UserAchievement`, `BadgeDefinition`, `UserBadge`, `MatchStat`, `MatchResult`, `MatchRewardClaim`, `MatchAbandonPenalty`.
Social: `Friendship`, `Message`, `GlobalChatMessage`, `ForumPost`, `ForumReply`, `ProfileComment`, `ReputationVote`, `Notification`, `Party`, `Clan`, `ClanMember`, `ClanJoinRequest`, `ClanLobby`, `ClanWarChallenge`, `ClanWarResult`.
Content and platform: `GameMap`, `GamePrefab`, `MapPrefabModel`, `MapGhostRun`, `GamePlugin`, `PowerDefinition`, `SoundDefinition`, `WeaponDefinition`, `Asset`, `NewsPost`, `Guide`, `SupportTicket`, `SiteSettings`, `SiteSecret`, `AdminVault`, `AuditLog`.

### Economy and roles

- **VP** is the soft currency; **XP** drives level; **KP** is the ranked Elo. Rewards are server-authored only.
- **VIP**: 30-day subscription (2,500 VP default, admin-editable), stacks on renewal; expiry via the cron route. **Premium**: 5,000 VP / 30 days or request; required for Ranked except during the free Ranked week.
- Roles: `user`, `vip`, `moderator`, `admin`. Moderators cannot ban/mute staff. VP minting is admin-only. All admin-named server actions guard with a staff/admin check.

### Security notes

HMAC join tokens (`GAME_JOIN_TOKEN_SECRET`), timing-safe secret compares on every game-server → hub route, `trustHost` enabled for self-hosting, production game server refuses to start without a join secret, `dev-login` hard-gated off in production.
