# Purpose

Manage the logic and assets of pvp.

## Ownership

Frontend Developers / Systems Engineers.

## Local Contracts

- Follow standard repository modularity guidelines.
- **Monthly Competitive Season (Ranked Reset)**: Competitive seasons run on a monthly cycle. At the end of each monthly season, player ELO undergoes a proportional soft reset: `newElo = Math.floor(Math.max(1000, 1000 + (currentElo - 1000) / 2))`, preventing high-tier players from overwhelming novices on Day 1 while retaining competitive progression.
- **Tier-Based Seasonal Payout**: Seasonal rewards (`fn_award_ranked_season_automated`) scale by the highest Tier attained during the season (Bronze, Silver, Gold, Platinum, Diamond, Master) with minimum activity threshold (e.g. 5 completed matches). Master/Diamond tiers grant guaranteed shiny thematic Pokémon tied directly to that month's competitive cup (e.g. Shiny Kanto Starters for Kanto Classic, Shiny Gastly/Gengar for Halloween Cup, Shiny Riolu for Little Cup) with 3 guaranteed 31 IVs for Diamond and 4 guaranteed 31 IVs for Master (remaining stats randomized between 0-31 to preserve breeding/training progression) alongside dungeon tickets and Battle Coins, while intermediate tiers receive proportional coins and tickets. The Top 10 global podium receives exclusive distinction and bonus prizes.
- **Canonical ELO Rating Formula**: Post-match ELO updates follow canonical competitive ELO calculation based on rating differential between combatants ($E_A = 1 / (1 + 10^{(R_B - R_A) / 400})$, $\Delta R = K \cdot (S_A - E_A)$ with $K=32$ for initial tiers, $K=16$ for high tiers). Rating has an absolute floor at `MIN_INITIAL_ELO = 1000`. Defeating a higher-ranked opponent yields higher reward than beating a lower-ranked opponent.
- **Ranked vs Casual Match Mode Contract**: `PvPChallengeModal.vue` allows selecting `mode: 'ranked' | 'casual'`. In 'ranked' mode, teams must validate against seasonal rules (`validateTeamForRanked`), level normalization is fixed to Level 50 flat, and the battle outcome updates both combatants' ELO rating in `profiles.elo_rating`. In 'casual' mode, players can battle with any format/level without affecting ranking ELO or competitive stats.
- **Ranked Matchmaking Queue Contract**: The public queue table `public.ranked_queue` orchestrates automated matchmaking. `livePvPStore.startSearch()` inserts the player into the queue with their current ELO and polls for compatible opponents within rank tolerance (`isAllowedRankGap`). Upon match discovery, it creates a `battle_invites` record with `status: 'ranked_match'`, deletes both participants from `ranked_queue`, and seamlessly launches the competitive battle.
- **Offline Opponent Asynchronous Combat & Team Auto-Fill Contract**: When challenging any player who is currently offline, the match proceeds as an asynchronous combat against their dedicated PvP team (`pvpTeam` for 3v3 or `pvpTeam6` for 6v6) controlled by the apex Rival AI preset (`AI_CONFIG_PRESETS.rival` / `trainerArchetype: 'rival'` via `HeuristicAI`). Dedicated PvP teams must NEVER be empty; if an offline player's saved PvP slots are incomplete, the engine automatically backfills missing slots using available Pokémon from their team or PC boxes. Combat outcomes are recorded to `public.passive_battle_reports` via RPC `record_passive_battle_result` to notify the defender upon their next login.
- **Rotating Seasonal Thematic Formats (Client Calendar + SQL Override)**: Competitive monthly seasons rotate across a canonical 12-month annual thematic calendar (e.g., January: Monotype Cup, February: Kanto Classic, March: Little Cup, April: Weather Masters, May: Elemental Duo, June: No Legendaries, July: Speed Cup, August: Elemental Triad, September: Kanto/Johto, October: Ghost/Dark Halloween, November: Clash of Titans, December: Master All-Stars) declared in `src/data/system/rankedData.ts`. If an override or custom season is registered in the database table `ranked_seasons` / `ranked_rules_config`, the database definition takes precedence, allowing runtime format modifications without requiring code deployments.
- **Seasonal Format Compliance & Assisted Auto-Fill**: When entering Ranked matchmaking or challenging in Ranked mode, the player's team is validated against the active seasonal rules (`validateTeamForRanked`). If any slot violates format restrictions (banned species or prohibited types), the UI offers an assisted one-click auto-fill action ("Autofill with legal team") that scans the player's team and PC boxes for compliant Pokémon with the highest level/stats to fulfill the legal lineup.
- **Battle Replay Theater & Battle Code Contract**: Competitive matches can be published to `public.battle_replays`, storing the full Showdown turn-by-turn choice stream, initial seed, combatant metadata, and team configurations. Access follows a hybrid triple-layer model: (1) A public featured feed of Top 10 Hall of Fame matches in `SocialRankings.vue`, (2) A personal showcase of up to 5 pinned favorite replays in the player profile, and (3) A unique alphanumeric Battle Code (e.g. `BTL-A7X9-K24`) for sharing and launching replays directly from chat or search bar.
- **PvP Turn Timer & 2-Strike AFK Resolution Contract**: Turn timer runs at 45s. The initial turn timer MUST NOT start during the rival trainer entrance presentation; it begins strictly upon resolution of `battleStore.startBattle(...)` when the FSM reaches `ACTIVE_BATTLE`, `WAIT_INPUT` and `isIntroAnimating` is `false`. Strike 1: When 45s elapse without action, the engine executes `determineLegalAutoPick`, marks Strike 1/2, commits the pick with `isManual = false` (preserving accumulated strikes), and notifies the player. Strike counts MUST ONLY be reset when the player performs an explicit manual action (`isManual = true`). Strike 2: If 45s elapse again without manual player action, the engine triggers immediate automatic surrender (Forfeit), broadcasts `pvp_forfeit`, ends the battle cleanly in Showdown, transitions `battleStore.fsm` to `EXIT_BATTLE`, updates ELO, and closes the arena.
- **PvP Reconnection & State Re-hydration Contract**: Active PvP match metadata (`matchId`, `isHost`, `isRanked`, `opponentId`, `format`, `startedAt`) is persisted to `sessionStorage` (`pvp_active_match`). If the player reloads (F5) or network drops, on boot/auth initialization, if an active match is found within the 60s reconnection window, the application seamlessly and directly enters the Battle Arena, joins the channel, and broadcasts `pvp_reconnect`. The online peer stops the reconnect timer, sends a `pvp_state_sync` snapshot, and the combat continues without losing progress. If 60s elapse without reconnection, the match is awarded as a forfeit victory to the remaining player.
- **Tactical Step-by-Step Replay Player Engine**: The replay spectator UI mounts over the battle arena with tactical playback controls: Play, Pause, and manual "Next Turn" progression. Replays execute sequentially on the Showdown worker stream without arbitrary non-deterministic seeking, guaranteeing 1:1 event parity, flawless GSAP animation synchronization, and deep competitive decision analysis.
- **Strict Fog-of-War Replay Information Disclosure**: To protect competitors' private builds and preserve suspense, replays enforce strict authentic fog of war: Pokémon moves, held items, and abilities are revealed to spectators only dynamically as they are explicitly triggered or revealed in combat events, never disclosing unrevealed movesets or secret spreads.
- **Replay Upload & Top 10 Auto-Archival Policy**: Competitive replays are stored in `public.battle_replays` on-demand via a "Save and Generate Battle Code" prompt on the end-of-battle summary. However, if either combatant is ranked within the active season's Top 10 leaderboard, the system automatically persists the replay to the public Hall of Fame feed, ensuring high-tier competitive matches are readily available for community spectating. Replays include an automatic 30-day retention cycle aligned with monthly seasons.
- **Modular Room Actions & Spectator Synchronization (`pvpRoomActionsHelper.ts`)**: To preserve strict single-responsibility modularity and maintain low cognitive complexity in `livePvPStore` under Fallow code quality governance, custom room operations (`executeCreateRoom`, `startRoomHostPoller`, `executeCancelRoom`, `executeJoinRoom`) are delegated to `src/logic/pvp/pvpRoomActionsHelper.ts`, while spectator state broadcasting (`buildSpectateSyncPayload`) is centralized in `src/logic/pvp/pvpSpectatorHelper.ts`.
- **BroadcastChannel & Realtime Proxy Unwrapping Mandate (`cloneReactive`)**: When broadcasting teams, state updates, or actions over offline `BroadcastChannel` in `DBRouter.channel().send()` or store event channels, all payloads MUST be pre-processed with `cloneReactive` (from `@/logic/utils/cloneUtils.ts`). Because Vue 3 reactive proxies throw `DataCloneError` when serialized by native browser `postMessage`, deep unwrapping via recursive `deepToRaw` is mandatory to guarantee zero serialization failures and zero runtime crashes.
- **Wall-Clock PvP Turn Timer & Minimization Immunity Mandate**: Competitive turn timers (45s turn countdown) and reconnection windows (60s reconnect timer) in `pvpTimerHelper.ts` and `PvPTimerManager` MUST NEVER pause or stall when the browser tab is minimized, unfocused, or throttled by operating system power management. Timers MUST calculate remaining duration against authoritative high-precision wall-clock timestamps (`Temporal.Now.instant().epochMilliseconds`), listen actively to `document.visibilitychange` and `window.focus`, and run background heartbeat intervals via `createWallClockInterval` from `@/logic/utils/timeUtils.ts`. If the timer expires while the tab is minimized, auto-pick (Strike 1) or automatic forfeit (Strike 2) MUST execute immediately upon time exhaustion or the moment the user refits focus.
- **PvP Format Party Isolation & Switch Mapping SSoT**: All PvP combat actions, team preview lineups, voluntary switches, and forced faint switches MUST resolve through `getActiveCombatTeam(ctx)` in `battleTeamCoordinator.ts`. Directly mutating or accessing `gameStore.state.team` during 3v3 matches is strictly prohibited to prevent party slot mismatching.

## Key Files

- `eloRatingMath.ts`: Module implementation.
- `livePvPBattleSetupHandler.ts`: Module implementation.
- `livePvPEndBattleHandler.ts`: Module implementation.
- `livePvPMatchmakingHandler.ts`: Module implementation.
- `livePvPPassiveFallbackHandler.ts`: Module implementation.
- `livePvPReconnectionHandler.ts`: Module implementation.
- `livePvPTurnExecutionHandler.ts`: Module implementation.
- `passiveMatchmakingHelper.ts`: Module implementation.
- `pvpDefenseReportsHelper.ts`: Module implementation.
- `pvpMatchHistoryHelper.ts`: Module implementation.
- `pvpReconnectHelper.ts`: Module implementation.
- `pvpRewardConstants.ts`: Pure Battle Coin reward constants (`PVP_WIN_BATTLE_COINS`, `PVP_LOSS_BATTLE_COINS`) shared with Economy Shield tests.
- `pvpRoomCodeHelper.ts`: Module implementation.
- `pvpSpectatorHelper.ts`: Module implementation.
- `pvpTeamHelper.ts`: Module implementation.
- `rankedEngine.ts`: Module implementation.
- `rankedSeasonRewardEngine.ts`: Module implementation.
- `replayCodeGenerator.ts`: Module implementation.
- `seasonTeamFilter.ts`: Module implementation.
- [`pvpRoomActionsHelper.ts`](./pvpRoomActionsHelper.ts): Module implementation.
- [`pvpTimerHelper.ts`](./pvpTimerHelper.ts): Module implementation.

## Work Guidance

- Ensure clean decoupling and zero-warning type safety.
- **Database Procedure Parity & Automated Awarding**: Season conclusion and payout distribution MUST execute via a dedicated PostgreSQL stored procedure `public.fn_award_ranked_season_automated(target_season_name TEXT)` with `SECURITY DEFINER` and full SQLite companion emulation (`rpcEmulations/rankedRpc.ts`). It must atomically evaluate Tiers, write rewards to `public.awards`, store podium history in `public.competition_results`, apply the proportional ELO soft reset to `profiles.elo_rating`, advance `ranked_rules_config` to the next month, and lock double awarding with `last_awarded_at`.
- Tier rewards must be claimed through the canonical `awards` table via `claim_award(award_id)`.

## Verification

- Run standard validation scripts.

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
