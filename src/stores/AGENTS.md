# Purpose

Manage shared reactive application state using Pinia.

## Ownership

State Architects / Frontend Developers.

## Local Contracts

- **Boot Coordinator & Query Deduplication**: Secondary and feature stores (`events.ts`, `war.ts`, `breeding.ts`, `gts.ts`) MUST implement query deduplication flags (`isLoaded` and `inFlightPromise`) with an optional `force = false` parameter. During game boot (`gameStore.loadGame()`), sub-store data MUST be prefetched in parallel using `Promise.allSettled()`. Home widgets and subcomponents mounting concurrently MUST reuse the shared in-flight or cached store state without dispatching duplicate database queries or causing redundant network roundtrips.
- Strict data sanitization when updating/switching entities: auto-complete up to 4 moves with STAB guarantee, deduplicate via `Set`, filter empty/invalid entries.
- Bypassing static browser alias loading (`@/`) in Node.js test runs using dynamic store loading.
- **Decoupled Event Awards & History State**: The event store (`useEventStore`) must independently track active scheduled events, multi-category user entries indexed by `(event_id, category_id)`, pending user awards per category, and past competition results (`competition_results`), ensuring that claiming an award updates both pending awards and completed competition items immediately without requiring an active event window.
- **Login Award Notifications**: `checkPendingAwards(notifyOnPending)` in `useEventStore` must accept an optional notification flag to cleanly emit toast alerts on initial game session mount (`MainGameView.vue`) without emitting duplicate toasts during background hourly ticks.
- **Illegal Pokémon Quarantine Across Reactive Stores**: Any Pokémon marked with `isIllegal: true` (or failing Showdown legality checks) MUST be strictly quarantined across all application stores:
  1. **PC Box & Transfers (`box.ts`)**: Moving or swapping an illegal Pokémon into the active combat `team` is strictly forbidden. Releasing it (`doBoxRelease`) is permitted as a **Pure Release** (removes the entity permanently without returning held items, money, or rewards). Selling to Team Rocket / Black Market (`doBoxRocketSell`) is blocked and yields $0 value.
  2. **Market & Trade (`useMarketPublishPokemon.ts`, `trade.ts`)**: Illegal Pokémon cannot be published on the Market / GTS or offered in P2P trade requests.
  3. **Daycare & Breeding (`breeding.ts`, `daycareMissions.ts`)**: Illegal Pokémon cannot be deposited into Daycare slots, used in breeding algorithms, or counted towards daycare/event mission goals.
  4. **PvP & War Teams (`teamActions.ts`)**: Illegal Pokémon must be excluded from `autoFillPvpTeam`, `autoFillWarTeam`, and manual slot swaps.
- **Busy Pokémon Protection & Complete Lifecycle Mandate**: Any Pokémon engaged in active deployments (`onMission: true`), competition events (`onEvent: true`), daycare deposit (`inDaycare: true`), or passive defense (`onDefense: true`) is classified as busy (`isPokemonBusy`). Stores and actions MUST strictly enforce:
  1. **PC Box & Transfers (`box.ts`)**: Busy Pokémon cannot be selected for release (`doBoxRelease` skips them) or Team Rocket Black Market sale (`doBoxRocketSell` yields $0 and counts 0). Moving or swapping them into the active team is rejected.
  2. **P2P Trade & GTS Market (`trade.ts`, `gts.ts`)**: Offering or publishing busy Pokémon is rejected locally and on backend RPC emulations (`tradeRpc.ts`, `marketRpc.ts`).
  3. **Automatic Lifecycle Rehabilitation**: When mission rewards are collected (`playerClass.ts`), events conclude and sync (`events.ts`), or event awards are claimed (`claimAward`) or discarded (`discardAward`), busy flags MUST be cleared (`onMission = false`, `onEvent = false`) via pure deterministic recovery logic (`healStuckEventPokemon`), removing badges and immediately restoring full trading, selling, releasing, and team movement abilities.
- **Real-Time Environment Ticker & Simulation Freeze Protocol**:
  The map store (`useMapStore`) must sample server epoch time via a lightweight GSAP ticker every 10s of game time, dynamically updating `currentEpochHour`, `currentCycle` (day/dusk/night), and map weather for live players. To ensure deterministic execution during automated E2E simulations, fuzzer runs, and certified replays, the ticker must support instantaneous freezing via `setFreezeClock(true)` and fixed environment override via `window.__VITE_DEBUG__.setFixedTime(...)`.
- **Reactive O(1) State Indexing**: Persistent state arrays (`team`, `box`, `inventory`, `pokedex`) retain their serializable database contracts, while fast entity lookups MUST be exposed via reactive computed getters (`pokemonByUid: computed<ReadonlyMap<string, ...>>`, `caughtSpeciesSet`, `seenSpeciesSet`) guaranteeing $O(1)$ queries without modifying underlying SQL/Supabase schemas.
- **Mandatory Reactive Getters for Secondary Stores (No Stale Duplicate State)**: Secondary Pinia stores (`gymsStore`, `daycareMissionsStore`, etc.) MUST NOT duplicate persistence arrays in local state that rely on view-level lifecycle hooks (e.g., `loadGymProgress()` in `onMounted`) to become populated. All derived state MUST be implemented as reactive Pinia getters querying `gameStore.state` directly, ensuring instant $O(1)$ synchronization on page refresh across all views.
- **Debug Mode Daycare & Unreleased Species Compatibility**: In debug mode or local sandbox instances (`window.__VITE_DEBUG__`), Daycare deposit (`breeding.ts`), egg generation (`checkAndGenerateEgg`), and egg hatching actions (`executeHatch` in `breedingActions.ts`) MUST accept and process unreleased Pokémon species, propagating `bypassWhitelist: true` across `makePokemon` and `recalcPokemonStats`.
- **Canonical Domain IDs & Zero Runtime Fallbacks**: All reactive stores and actions (`breedingActions.ts`, `breeding.ts`, `box.ts`, `teamActions.ts`) MUST instantiate entities using canonical Showdown IDs (`NatureId`, `PokemonSpeciesId`, `MoveId`, `ItemId`). Hardcoding localized or capitalized placeholders (e.g., `'Serio'`, `'Hardy'`) is strictly prohibited. When entity properties are optional or not inherited (e.g. nature without Everstone), values must be rolled randomly from their respective domain catalogs (`NATURES`) rather than defaulting to silent static placeholders.
- **E2E PostgreSQL Session Mode Preservation**: When initializing or checking sessions (`checkSession()` in `authStore`), the engine MUST detect `__E2E_DRIVER__ === 'postgres'`. When active, it MUST preserve `sessionMode = 'online'` and retain the authenticated test user instead of falling back to `'offline'`, ensuring store database operations route through the PostgreSQL bridge instead of SQLite.
- **Daycare Warehouse State Synchronization & Multi-Device Persistence**:
  `warehouseEggs` in `src/stores/breeding.ts` MUST synchronize bidirectionally with `gameStore.state.daycareWarehouse` on every state mutation (`saveWarehouseEggs()`, `loadDaycare()`, `claimEgg()`, `deleteEgg()`). Storing warehouse eggs solely in `localStorage` without writing to `gameStore.state.daycareWarehouse` is strictly prohibited, as it isolates data from database saves (`game_saves.save_data`), causing permanent egg loss when players switch devices, clear cache, or play in private windows. `loadDaycare()` MUST prioritize `gameStore.state.daycareWarehouse` using an explicit type guard (`(e): e is DaycareEgg => 'isEgg' in e && Boolean(e.isEgg)`), eliminating fragmented legacy storage and relying on static SQL migrations for save structure evolution.
- **Local PvP Lifecycle & Season Rollover Resilience (`livePvP.ts`, `pvp.ts`)**:
  - `livePvP.ts`: In offline/local modes (`isOffline`), invite polling MUST route through local storage / `gameStore.db` or `BroadcastChannel` rather than cloud Supabase Realtime channels. `checkUserOnline` MUST tolerate and validate local player IDs (`local_*`) without throwing disconnect errors or aborting challenges.
  - `pvp.ts`: Season date range resolution (`seasonRange`) MUST automatically roll forward if the configured season end date has lapsed, maintaining `seasonActive: true` dynamically to prevent arena lockout during local testing or development sprints.
  - `pvp.ts`: Season Rollover Persistence: `checkSeasonRollover()` must persist `lastResolvedSeasonId` immediately via `gameStore.save(false)` upon initialization or rollover to prevent resetting `rankedRewardsClaimed` across page reloads.
- **Ranked Passive Defense Season Governance (`pvp.ts`)**: Passive defense registration in `passive_teams` enforces strict season eligibility parity. When loading PvP data (`loadPvPData`), defending teams are evaluated against active season rules; if any member is ineligible, defense is auto-deactivated and an alert toast is shown. If passive defense is disabled upon login, a non-intrusive reminder toast is dispatched (`pvp_login_reminder_pending`). Upon season rollover (`checkSeasonRollover`), all passive teams are deactivated (`is_active: false`) across multi-engine database drivers (PostgreSQL and SQLite) to prevent illegal roster carry-over between divergent seasonal formats.
- **Mandatory Centralized Asset Management Mandate**: Pinia stores and store actions MUST NEVER store, construct, or return hardcoded asset URL strings (such as `'/assets/sprites/...'`). Stores must only store canonical domain IDs (`ItemId`, `PokemonSpeciesId`, `GymId`, `RankedTierId`, `NpcSpriteId`). Any URL generation or computed asset mapping MUST delegate strictly to `getAssetUrl(ASSET_TYPES.<CATEGORY>, id, options)` from `@/logic/services/assetService`.
- **Pinia Reactive State Deep Cloning & Proxy Unwrapping Mandate (`cloneReactive`)**: When snapshotting, duplicating, or unlinking state entities (such as team members, box entries, combat teams, or daycare items) from Pinia stores, never use `JSON.parse(JSON.stringify(x))` or direct `structuredClone(toRaw(x))`. Because Vue 3's `toRaw()` is shallow, nested properties remain reactive proxies and cause `structuredClone` to throw `DataCloneError`. Always import and use `cloneReactive(entity)` from `@/logic/utils/cloneUtils.ts`.
- **Ingestion Boundary Metadata Invariant (`addPokemon`)**: When adding or creating Pokémon into the player's active team or PC boxes via `addPokemon`, factory creators MUST guarantee valid instantiation of `obtainedAt` and `obtainedMethod`. Persisted entities with missing capture fields must be resolved at the SQL migration layer, ensuring zero un-timestamped entities enter user saves.
- **Centralized Update & Version Compatibility Store (`update.ts`)**: All client, server, and database version compatibility checks, Service Worker updates, and dynamic chunk load failure triage across Poké Vicio MUST route strictly through `useUpdateStore` (`src/stores/update.ts`). Fragmented or duplicate update routines are strictly prohibited. The update flow MUST guarantee:
  1. **Unconditional Safe Logout**: Before applying an update, `executeCleanUpdate` terminates active Web Workers, sets `sessionStorage.block_autologin = 'true'`, and invokes `authStore.logout(true, true)` with `preventSave: true` (Save Shield) to prevent writing invalid/incompatible schema payloads to the database.
  2. **Deterministic Navigation to `/login`**: Any exit, update completion, or compatibility failure redirect MUST navigate directly to `${origin}${baseUrl}login?reload_t=${timestamp}`, never reloading the protected root (`/`) or leaving the user trapped in an infinite modal loop.
  3. **Selective Cache Busting**: Selective purging of outdated code caches while preserving heavy multimedia asset buckets (`game-images-*`, `game-audio-*`, `game-event-banners-*`).
- **Boot Readiness Gate Latch (`loading.ts`)**: `useLoadingStore.isBootComplete` (`sealBoot()` / `resetBoot()`) MUST act as the monotonic boot latch across async route mounts (`MainGameView` → `CroquisKantoEmbed`) so the global loading overlay never flickers open between boot phases. Global post-boot UI (`RadioBroadcastBanner`, `ToastNotification`, and `DailyLoginModal` auto-prompt) MUST wait for `isBootComplete` (and `@after-leave` for radio playback) so broadcasts, welcome toasts, and modals never appear during boot. Boot-phase `loadingStore.start(...)` calls SHOULD pass `{ timeoutMs }` so `loadingStore` owns the nonce-guarded `gsap.delayedCall` failsafe and cancels it cleanly on `finish()` / `clearAll()`.
- **Fast Mode vs. Low Power Mode Governance (`ui.ts`, `isFastMode`, `isLowPowerActive`)**:
  - **Modo Rápido (`isFastMode`)**: Automatically activated whenever an obscuring modal is opened in `modalStore.stack`. Signals background layers to suspend animations, unmount heavy decorative DOM elements (e.g., 420 falling leaves in `AtmosphereLeavesOverlay.vue`), and disable background weather rendering. Active foreground views (such as active battle in `BattleArenaView.vue`) MUST NOT activate `isFastMode` for themselves. Underneath views (such as `MapCard.vue`) activate fast mode independently when `uiStore.isFastMode || battleStore.isBattleActive`.
  - **Low Power Mode (`isLowPowerActive`)**: Governed by user preference (`'auto'`, `'enabled'`, `'disabled'`) or mobile viewport (< 768px). Controls asset resolution scaling (`_mobile.webp`) and secondary cosmetic parallax layer suppression, independently from modal-induced fast mode.
- **100% Pinia 4 Setup Store Mandate**: All 37 stores in `src/stores/` MUST be implemented strictly as Pinia 4 Setup Stores (`defineStore('name', () => { ... })`). Options API stores are strictly prohibited. All reactive computed values and state derivations must be pure and memory-leak free.
- **Component Store Consumption via `storeToRefs`**: Vue components and views consuming Pinia stores MUST destructure reactive state and computed properties using `storeToRefs(store)` from `'pinia'`. Direct object destructuring (`const { a, b } = useStore()`) is strictly forbidden (enforced by `validate_pinia_reactivity`), and writing verbose manual computed wrappers (`const a = computed(() => store.a)`) is discouraged in favor of `storeToRefs`.
- **Setup Store Internal Member Hygiene (Zero Unused Exported Members)**: In Pinia Setup Stores, state variables, helper computeds, and internal flags (such as internal loading tokens) that are exclusively consumed within the store itself MUST NOT be included in the store's return object (`return { ... }`). Exposing internal members without external consumers triggers Fallow `unused-store-members` quality errors.
- **Complete Entity Healing & Action Availability State**: When restoring Pokémon vitals in application stores (`healAllPokemon` in `inventory/shop.ts` or similar healing routines), stores must not only restore HP and PP values, but must also rehabilitate action availability (`move.disabled = false` for all moves with `pp > 0`) and clear volatile battle flags (`clearVolatileStatus(p)`).
- **Standard Library Modernization & Store Return Typing Mandate**:
  1. **Immutable Array Sorting (`toSorted`, `toReversed`)**: Array sorting and reversing operations that should not mutate the source collection MUST use native `Array.prototype.toSorted()` and `Array.prototype.toReversed()` instead of manual clone-and-sort idioms (`[...arr].sort(...)`).
  2. **Unconditional `crypto.randomUUID`**: Unique UUID generation MUST call `crypto.randomUUID()` directly, eliminating legacy environment checks or fallback branches.
  3. **Explicit Action Return Types for UUIDs**: In Pinia stores where actions return dynamic UUIDs (such as `modalStore.open()`), the return type MUST be explicitly typed as `string | null` rather than allowing TypeScript to infer a narrow template literal union (`\`${string}-${string}-${string}-${string}-${string}\` | null`), ensuring strict compatibility with unit test mocks.
- **Allocation-Free State Array Traversal over Spread Filtering**: When secondary stores or composables verify existence of eligible entities across primary state arrays (such as `gameStore.state.team` and `gameStore.state.box`), they MUST NOT use combined array spreads (`[...team, ...box].filter(...)` or `.some(...)`). Instead, implement an allocation-free early-exiting bounded loop (`for...of` directly reading `gameStore.state.team` followed by `gameStore.state.box`). This completely avoids intermediate array allocations, guarantees O(1) best-case complexity with zero `// o1-ok` bypasses, and ensures instant reactive responsiveness across unit tests where state arrays may be reassigned directly.
- **Dual Step Coordination in Breeding Store (`reduceHatchTimers`)**:
  - Calling `reduceHatchTimers(steps)` in `src/stores/breeding.ts` MUST process party walking friendship accumulation via `processWalkingFriendshipStepAccumulation(gameStore.state.team, steps)` **prior** to checking the active egg count.
  - Walking friendship steps accumulate on team members even when 0 eggs are currently incubating.
  - Any completed 128-step cycle that increments a Pokémon's friendship immediately schedules persistence via `gameStore.scheduleSave()` and emits a UI notification toast (`uiStore.notify`) with `'❤️'`.
- **Daily Quests & Login Stamp Event Wiring (`quests.ts`, `resolution.ts`, `battleCatchProcessor.ts`, `shop.ts`)**: `useQuestsStore()` MUST expose `todayKey` in its returned object so `maybeAutoOpenDailyLoginModal` evaluates the active GMT-3 day key accurately once `loadingStore.isBootComplete || loadingStore.isGateOpen`. Gameplay event producers MUST emit canonical `gameBus` payloads: `BATTLE_ENDED` captures `preVacationEnemyId` before `handleCombatantVacation(...)`, tracks `hadPlayerSuperEffectiveHit` when `-supereffective` hits `'enemy'`, and emits for both `'win'` and `'loss'`; `POKEMON_CAUGHT` includes both `type` and `type2`; `ITEM_BOUGHT` covers `'money' | 'bc' | 'war'` across all shop actions (`buyItem`, `buyItemBC`, `buyItemWar`, `buyBlackMarketItem`); `MINIGAME_COMPLETED` emits on both success and failure (`FishingModal.vue`, `ArchaeologyModal.vue`).
- **HUD Edge-Flush Drag Bounds & Center-Anchored Docks (`hudLayout.ts`)**: Keep `MAX_POS_PCT = 100` so draggable widgets can reach screen edges with safe pixel clamping via `WIDGET_EDGE_PADDING_PX` and `WIDGET_SAFE_FOOTPRINT`. Keep `notifications` footprint compact (`46×46px`) so edge-anchored notification controls stay flush against viewport edges without drift when transient toast previews hide. Wide dynamic-width docks in `CENTER_ANCHORED_HUD_WIDGETS` (`location_hud`) anchor horizontally by center (`left` + `translate: '-50% 0'`, `right: 'auto'`) via `resolveCenterAnchoredDragPct` (`16px` magnetic center snap + real-width edge clamping) and support per-widget `resetWidgetPosition(id)`.
- **Local Debug Host Check (`debug.ts`)**: `DBRouter.isLocal` reflects `mode === 'offline'`, not whether the configured server URL points to localhost. Local Docker debug access checks in `src/stores/debug.ts` MUST inspect `new URL(supabase.config?.url).hostname` (`localhost` / `127.0.0.1`) alongside `import.meta.env.DEV` and `role === 'admin'`.
- **Gauntlet Reload Persistence & Fail-Loud Restoration (`gauntlet.ts`, `battleSerializerHelper.ts`, `battleSchemas.ts`, `appSessionHelper.ts`)**: Active gauntlet battles persist `isGauntlet`, `gauntletId`, `gauntletFloorIndex`, and `uncatchable` cleanly (pure serializer without Pinia imports) and validate `gauntletId` via `picklist(GAUNTLET_IDS)`. On reload, `restoreActiveCombatOrMap` calls `useGauntletStore().restoreRunState(gauntletId, floorIndex)` and clears/saves `activeBattle = null` while redirecting to `/game/map` if persisted gauntlet metadata is corrupt or out of bounds.

## Key Files

- `audio.ts`: Module implementation.
- `auth.ts`: Module implementation.
- `debug.ts`: Module implementation.
- `errorStore.ts`: Module implementation.
- `evolution.ts`: Module implementation.
- `game.ts`: Module implementation.
- `gauntlet.ts`: Kanto dungeon gauntlet run state, completion rewards, and quest synchronization store.
- `gyms.ts`: Module implementation.
- `hudLayout.ts`: Persistent HUD widget layout, drag positioning, scale, and opacity store.
- `leaderboard.ts`: Module implementation.
- `league.ts`: Kanto Pokémon League run state, rewards, and Hall of Fame store.
- `loading.ts`: Module implementation.
- `map.ts`: Module implementation.
- `mapActions.ts`: Module implementation.
- `modals.ts`: Module implementation.
- `notifications.ts`: Module implementation.
- `pvpDataHelper.ts`: Module implementation.
- `quests.ts`: Daily login stamps, 7-day action streak, and atomic daily quests store.
- `radio.ts`: Live global radio broadcast queue and deduplication store.
- [`box.ts`](./box.ts): Module implementation.
- [`breeding.ts`](./breeding.ts): Module implementation.
- [`breedingActions.ts`](./breedingActions.ts): Module implementation.
- [`daycareMissions.ts`](./daycareMissions.ts): Module implementation.
- [`events.ts`](./events.ts): Module implementation.
- [`gameInitialState.ts`](./gameInitialState.ts): Module implementation.
- [`gts.ts`](./gts.ts): Module implementation.
- [`livePvP.ts`](./livePvP.ts): Module implementation.
- [`pvp.ts`](./pvp.ts): Module implementation.
- [`roamingBird.ts`](./roamingBird.ts): Global roaming bird state and radio broadcast sync.
- [`trade.ts`](./trade.ts): Module implementation.
- [`ui.ts`](./ui.ts): Module implementation.
- [`update.ts`](./update.ts): Module implementation.
- [`war.ts`](./war.ts): Module implementation.

## Work Guidance

- Zero serialization (`JSON.stringify`) in watch handlers to prevent severe CPU lag.
- Define explicit local type interfaces for mocks rather than using `any` (Zero-Any policy).
- Ensure explicit error propagation in dynamic imports (never silent `.catch(() => {})`).
- **Gender is a Save Property**: The player's gender (`'h'` | `'m'`) is set once at signup and persists in the save. Login flows MUST NEVER ask for gender — only signup/registration forms include the gender selector. Use separate components for login (no gender) and signup (with gender).
- When visual/state variables are modified, keep them atomic and fully initialized to prevent race conditions in HUD layers.
- **Save Shield (Zero-Pokemon Save Prohibition)**: It is strictly forbidden to save the game state (to LocalStorage, SQLite via OPFS, or Supabase) if the state contains 0 Pokémon (i.e. `team` and `box` are empty) OR if `starterChosen` is `false`. A valid active session must always have at least 1 Pokémon. Abort saving immediately if this condition is met.
- **No Runtime Sanitization Patches**: State loading or initialization hooks must not use dynamic patches to fix legacy identifiers at runtime. All data schema migrations must occur inside migration scripts.
- **isProcessing Gate Rule**: `isProcessing.value = true` MUST be set only after all synchronous and async pre-conditions that may abort the action have been evaluated. Setting it early (before a worker/network check that may reject the action) causes UI elements gated on `isProcessing` to flicker unnecessarily. Correct order: ① return early if already processing; ② await all blocking checks (e.g. `isPlayerTrappedInWorker()`); ③ abort with user notification if a check fails — **never touching `isProcessing`**; ④ only then set `isProcessing.value = true` and proceed.
- **State Corruption Detection & Fail-Fast Mandate**: When loading or reading persisted arrays and sub-entities (such as daycare missions, eggs, or inventories) that may contain legacy or malformed items lacking mandatory properties:
  1. Never introduce silent runtime fallbacks inside UI components or stores.
  2. The store MUST validate entity completeness (e.g. via an `isValid<Entity>` guard) and verify that dynamic reward IDs match canonical Showdown domain IDs (`isItemId(reward.id)`).
  3. In accordance with the _Absolute Prohibition on Runtime Auto-Heal Mandate_, stores MUST NOT attempt to dynamically auto-heal or synthesize corrupt data in memory; corrupt states MUST fail loudly via error logging and boundary locks (`saveBlocked = true`) so the corruption is resolved at the static SQL migration layer.
- **Store Action Decomposition & Sub-Directory DOX Registration**:
  - When Pinia stores exceed Fallow complexity thresholds, their business actions should be decomposed into dedicated domain action modules under a subdirectory (e.g. `src/stores/events/eventEnrollmentActions.ts` and `src/stores/events/eventAwardsActions.ts`).
  - Any newly created actions subdirectory under `src/stores/` MUST contain its own mandatory `AGENTS.md` file and be linked under the `## Child DOX Index` of `src/stores/AGENTS.md`.
- **Initial Game State Factory (`createInitialGameState`)**: Store reset actions (`$reset()`, `resetGame()`, `loadGame()`) MUST hydrate default state using the pure factory function `createInitialGameState(): GameState` from `@/stores/gameInitialState.ts` rather than deep cloning a shared mutable module-level `INITIAL_STATE` object.

## Verification

- Run `npm run auditor` to verify store types, state consistency, and project rules.
- Verify memory footprint and FPS stability during intense store updates.

## Child DOX Index

- [auth/](./auth/AGENTS.md): Domain module documentation for auth store helpers.
- [battle/](./battle/AGENTS.md): Domain module documentation for battle.
- [breeding/](./breeding/AGENTS.md): Domain module documentation for breeding store helpers.
- [debug/](./debug/AGENTS.md): Domain module documentation for debug.
- [events/](./events/AGENTS.md): Domain module documentation for events store actions.
- [game/](./game/AGENTS.md): Domain module documentation for game.
- [inventory/](./inventory/AGENTS.md): Domain module documentation for inventory.
- [player/](./player/AGENTS.md): Domain module documentation for player.
- [social/](./social/AGENTS.md): Domain module documentation for social.
- [war/](./war/AGENTS.md): Domain module documentation for war store helpers.
