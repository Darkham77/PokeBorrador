# Purpose

Manage the logic and assets of modals.

## Ownership

Frontend Developers / Systems Engineers.

## Local Contracts

- **Indigo Plateau Map Backdrop & Cycle Resolution (`IndigoPlateauModal.vue`)**: When resolving a map backdrop via `getAssetUrl(ASSET_TYPES.MAP, ...)` for a route ID mapped to a cycle-enabled map in `MAP_ROUTE_MAPPING` (e.g. `MAP_ROUTE_MAPPING.indigo_plateau` -> `'callevictoria'`), always pass `MAP_ROUTE_MAPPING.<routeId>` with `{ cycle: 'day' }`, because `resolveMapAsset` does not consult `MAP_ROUTE_MAPPING` and passing `'indigo_plateau'` directly resolves to a 404.
- Follow standard repository modularity guidelines.
- **Arena Milestone Track Direct Claiming (`ArenaMilestoneTrack.vue`)**: Renders the ranked milestone track with scroll navigation and direct in-modal reward claiming. Claims rewards via `pvp.claimReward(id)` without closing the Arena modal or redirecting to Home.
- **Arena Match History Card Decomposition (`ArenaMatchHistorySection.vue`, `ArenaMatchHistoryCard.vue`)**: Isolates individual PvP and casual match cards into `ArenaMatchHistoryCard.vue`, displaying result badges, ELO deltas, opponent meta, turns count, and replay/code actions (`watch-replay`, `copy-code`), reducing template render complexity.
- **Live Profile Reactivity**: Profile and trainer modal composables (e.g. `useTrainerProfile`) must dynamically read live active `gameStore.state` for the authenticated user (`isOwnProfile`) rather than static fetched snapshots, ensuring reactive state updates without requiring modal reopen.
- **Ranked Season Conclusion & Reward Modal Contract**: When a monthly ranked season concludes and the player has pending rewards in `public.awards`, `RankedSeasonRewardModal.vue` is triggered via `modalStore.open('RankedSeasonReward', ...)` rendering a celebratory Retro-Modern layout: the highest Tier badge achieved (with GSAP scale-in bounce), global rank position (or Top 10 podium medal if applicable), list of unlocked rewards (Battle Coins, dungeon tickets, and seasonal Pokémon), and a prominent `RECLAMAR RECOMPENSAS` action executing `claim_award(p_award_id)`.
- **Cosmetics & Avatar Frame Cards Decomposition (`AvatarFrameSelector.vue`, `AvatarFrameCard.vue`, `CosmeticsModal.vue`, `CosmeticsNickStyleCard.vue`)**: Encapsulates avatar preview frames and nickname text preview cards into dedicated subcomponents (`AvatarFrameCard.vue` and `CosmeticsNickStyleCard.vue`), sharing requirement formatting via `formatCosmeticRequirement` and eliminating template render complexity.
- **Immediate Own Profile Hydration & Background Sync (`useTrainerProfile.ts`)**: When inspecting the authenticated player's own profile (`isOwnProfile = true`), `useTrainerProfile` must initialize `loading = false` immediately, reading all trainer stats, levels, inventories, and progress directly from reactive `gameStore.state` without blocking modal entrance. Querying `game_saves` (and parsing full save JSONs) MUST be omitted for own profile views, while auxiliary tables (`awards`, `competition_entries`) must be queried in the background via `Promise.all` without resetting reactive data.
- **Public Trainer Profiles Projection View Contract (`useTrainerProfileFetcher.ts`, `useTrainerProfileStats.ts`)**: When inspecting another player's profile (`isOwnProfile = false`), `useTrainerProfileFetcher` queries the zero-data-duplication secure view `trainer_public_profiles` via `db.from('trainer_public_profiles').select('*').eq('id', id).maybeSingle()`, and NEVER queries `game_saves`. Public metrics (`pokedex_caught`, `pokedex_seen`, `trainers_defeated`, `wild_wins`, `war_coins`, `defeated_gyms`) are projected directly on `profile.value` and consumed reactively by `useTrainerProfileStats`, preserving strict RLS privacy on player game saves.
- **Reusable Modal State Synchronization**: Reusable modal components that remain mounted in the background must synchronize their local state refs on open (`watch(() => props.show)`) and on game state mutations (`watch(() => gameStore.state.<field>)`) rather than relying solely on `onMounted`.
- **Concluded Competition Events & Reward Decoupling**: Global event views (`HomeEventsSection.vue`) must maintain a dedicated, scrollable history of recent concluded reward-bearing competitions (`PastEventsList.vue`, capped at a maximum of 20 items) displaying podium winners and enabling direct reward claims. If an event is custom or not present in `events_config`, its title must display "Evento desconocido" instead of raw IDs (`custom_XXX`), its schedule must display the full date with day, month, year, and time (`DD/MM/YYYY · HH:mm hs`), and its info button (`ℹ️`) must open `EventDetailModal` when configured or be disabled (`disabled`) when archived/unknown. Non-competitive/passive bonus events without rewards must be excluded from this history, ensuring players can always inspect results and claim their deserved prizes even after an event's active schedule window has concluded.
- **Event Reward Validation, Safe Discard & Legacy Award Protection (`HomePendingRewardsWidget.vue`, `PastEventCard.vue`)**:
  - Pending event rewards must be evaluated against `isAwardClaimable` before presenting claim actions.
  - Legacy/archived rewards (awards whose structure or event ID does not match current configured prize packages in `events_config`) MUST display a warning badge `⚠️ ARCHIVADO / NO DISPONIBLE`, hide/disable the `RECLAMAR` action, and present ONLY the `DESCARTAR` button in danger style.
  - Valid awards must display both `RECLAMAR` and a secondary `DESCARTAR` button (allowing voluntary discard when storage/box is full).
  - All discard actions MUST invoke `ConfirmModal` (`modalStore.open('Confirm', ...)`) in retro danger variant with explicit confirmation before executing `discardAward` to prevent accidental deletion.
- **Multi-Category Reward Banners & Bulk Claim Guard (`PastEventCard.vue`, `PastEventCardClaimAction.vue`, `PastEventCategoryPodiumBlock.vue`, `PastEventAwardRow.vue`)**:
  - In multi-category competitions, each category block in the podium won by the player MUST display a dedicated reward banner (`TU PREMIO:`) via `PastEventCategoryPodiumBlock.vue` and `PastEventAwardRow.vue` with its own `RewardPillsGroup`, individual `[🎁 RECLAMAR]` and `[🗑️ DESCARTAR]` actions (with retro danger confirmation), and transition to `[✓ RECLAMADA]` when claimed.
  - The card top bar action slot is isolated into `PastEventCardClaimAction.vue`, displaying a consolidated `[🎁 RECLAMAR TODAS (X)]` action when more than 1 reward is pending.
  - The card only transitions to the global `[✓ RECLAMADA]` badge when ALL sub-competition rewards in `myAwards` have been claimed.
  - **Storage Pre-Flight Protection**: Claiming (both individual and bulk) is strictly guarded against Pokémon storage capacity limits (`6 - team.length` + `boxCount * 50 - box.length`). If a reward grants Pokémon and capacity is full, the action is blocked with a descriptive toast warning.
- **Interactive Winner Sprites with Pokédex Inspection & Canonical Dual Display (`PastEventWinnerItem.vue`)**:
  - Winners in `PastEventCard.vue` must display interactive, pixelated Pokémon sprites with shiny support and tooltips.
  - Display format MUST follow the canonical pattern `APODO (Especie)` (e.g. `GOKU (Pikachu)`) when a nickname exists, or simply `Especie` when none is present.
  - Clicking either the sprite or the name opens Pokédex inspection (`PokedexDetail`).
- **Event Multi-Category Sub-Competition Slots (`EventCard.vue`)**: Multi-category competitions must render interactive category slots: a prominent Global IVs slot at the top, accompanied by species selector tabs for multi-species events to view and register each species' distinct intra-species Weight and Height slots. Opening Pokémon selection (`PokemonSelection`) MUST pre-filter the user's team and box via `allowedIds` calculated from `isPokemonEligibleForSubCompetition` (matching species and excluding Pokémon already enrolled in other categories of the event), preventing the selection of ineligible Pokémon.
- **Event Participant Sprites Pokédex Inspection**: All participant Pokémon sprites and pills rendered across event cards (`EventCard.vue`) and event detail modals (`EventDetailModal.vue`) MUST be interactive (`clickable`) and trigger `useModalStore().open('PokedexDetail', { speciesId, context: 'pokedex' })` on click, allowing users to inspect the species' Pokédex entry, base stats, and details directly from event views.
- **Upcoming 7-Day Schedule Grouping & Visual Dividers**: The 7-day upcoming events schedule (`WorldEventsUpcomingSchedule.vue`, `HomeEventsSection.vue`) must group occurrences by calendar day (`upcomingDayGroups`), rendering same-day events inside a compact list (`gap: 4px`) preceded by a styled day header badge (`HOY · Viernes`, `MAÑANA · Sábado`, etc.) and a gradient divider line separating distinct days.
- **Multi-Species Competition Tabbed Panel Container**: Species selection for physical dimensions (Weight/Height) in `EventCard.vue` must be structured as a unified tabbed panel container (`.species-tabs-panel`), where the tabs strip forms the integrated top header with non-clipped hover effects and smooth horizontal scrolling. Each tab displays an active enrollment checkmark (`✓`) when the user has already entered a Pokémon for that species.
- **Canonical Formula Reuse & Zero Logic Duplication in UI Formatters**: Components and cards rendering competition metrics, IV totals, or physical dimensions MUST NOT reimplement manual conditional ladders or hardcoded formulas. They must import and delegate directly to canonical domain functions (`getTierFromTotalIvs` in `@/logic/pokemon/tierEngine`, `getPhysicalDimensionTier` in `@/logic/pokemon/physicalDimensionsMath`). Display formatters must dynamically calculate enriched labels (`186 / 186 IVs (S+)`, `10.5 kg / 11.5 kg (XXL)`) instead of falling back to legacy raw strings.
- **Official Tooltip Implementation in Modals & Cards**: `EventCard.vue`, `PastEventCard.vue`, `EventDetailModal.vue`, and sub-competition slots MUST use `<PVTooltip>` for category chips, prizes, and participant sprites, strictly forbidding browser-native `title="..."` tooltips.
- **Dynamic Thematic Parity Across Modals and Lists**: Concluded competition cards (`PastEventCard.vue`) and active event cards (`EventCard.vue`) MUST delegate title resolution strictly to `getEventDisplayName(event, ...)`, maintaining 100% database-driven naming parity across modals.
- **Concrete Sub-Competition Direction & Semantic Metric Icons (`PastEventCard.vue`, `EventCard.vue`, `EventSubCompetitionsSection.vue`, `eventSubCompHelper.ts`)**: Event cards, detail sections, and concluded competition podiums MUST resolve and display the concrete sub-competition rule and direction (e.g. `"Menor Peso"`, `"Menor Altura"`, `"Mayor IVs"`) via pure helper `getSubCompTitle()` in `eventSubCompHelper.ts`, strictly forbidding ambiguous slash labels (`"Mayor/Menor Peso"`). Interactive category chips and slots MUST display the semantic metric icon (`⚖️` for Weight, `📏` for Height, `🧬` for IVs, `💖` for Friendship, `⭐` for Level via `getSubCompDefaultIcon()`) rather than generic hardcoded fallbacks (such as DNA `🧬` for physical dimensions).
- **Modular Podium Prizes Presentation (`EventPodiumPrizesList.vue`)**: Reusable podium prize rows (1° Gold, 2° Silver, 3° Bronze) with `RewardPillsGroup` are encapsulated in `EventPodiumPrizesList.vue` to eliminate duplicate markup and nested conditional trees across event sections.
- **Ranked Season Prize Item Modularization (`RankedSeasonPrizeItem.vue`)**: Polymorphic competitive reward rendering across Pokémon, inventory items, Battle Coins, and ranked tier medals is encapsulated in `RankedSeasonPrizeItem.vue` to simplify `RankedSeasonRewardModal.vue`.
- **Event Card Header Flex Badge Containment & Box Sizing (`EventCard.styles.scss`)**: Compact preview headers and card meta rows where pixel titles and dynamic enrollment badges coexist (`.compact-competition-preview`, `.comp-preview-header`) MUST declare `box-sizing: border-box; width: 100%;` and `flex-wrap: wrap;`, paired with compact typography (`font-size: 6.5px`, `padding: 2px 5px`), ensuring badges like `[✓ N Inscriptos]` never overflow outside component container borders on narrow or minmax-constrained grid viewports (~280px).
- **Modal Lifecycle, Identification & Universal Hierarchy Integration**: All modal components must be registered in `MODAL_REGISTRY` and orchestrated exclusively via `useModalStore().open(name, props)` instead of maintaining bespoke boolean flags in `uiStore`. Modals rendered in `ModalHost` automatically receive stack context from `ModalHierarchyProvider` (`provide('modalId')`), consumed by `BaseModal` (`inject('modalId')`). Modal components MUST define standard `Props { id?: string; show?: boolean }` (with default `show: true`), bind `:show="show"`, and emit `@close`. Hardcoding `:show="true"` or bypassing `props.show` is strictly forbidden.
- **Zero Concurrent Tween Collisions on Modal Opening**: Modal subcomponents (such as inventory item grids or category sidebars) MUST NOT trigger internal GSAP opacity or transform entrance tweens during the modal entrance animation tick. Any watchers handling tab/category resets upon modal opening MUST include an active guard (`if (!props.show) return`) to prevent overriding `BaseModal`'s entrance timeline.
- **Responsive Mobile Layout & Multiline Line-Height Integrity (`PastEventWinnerItem.vue`, `PastEventsList.vue`, `HomeEventsSection.vue`)**:
  - Modal components and list items MUST inherit a safe multiline line-height (`line-height: 1.35`) via `@mixin pixelated` and avoid rigid `line-height: 1` declarations on text containers that may wrap across multiple lines, preventing pixel font ascender/descender overlap.
  - Competition podium items (`PastEventWinnerItem.vue`) must use a 2-column structure: Column 1 holds the standalone rank badge/medal, and Column 2 holds the content which renders inline on wide viewports and dynamically partitions into 2 rows on mobile viewports (`<= 480px`) (Row 1: avatar + player nickname; Row 2: enrolled Pokémon + score/metric details) to guarantee zero text overflow across narrow screens.
- **Modal SFC Modularization, CSS Reintegration & Shared Type Contracts**:
  - When modularizing complex modal components into sub-components (e.g. `WorldEventsUpcomingSchedule.vue`, `PastEventWinnerItem.vue`, `EventCardMetaTags.vue`, `EventCardActionFooter.vue`), developers MUST ensure 100% CSS and DOM visual parity. Scoped SCSS, mixins (`@include pixelated`), GSAP animation bindings (`v-gsap-nick`), and asset URLs must be strictly preserved or modularized into sub-sheets (`_event_species_tabs.scss`, `_event_category_slots.scss`).
  - Shared data types and interfaces consumed across multiple components or stores MUST be declared in canonical TypeScript contract files under `src/types/` (such as `src/types/system/stores.ts` for `CompetitionParticipant`), strictly prohibiting exporting TypeScript interfaces directly from Vue SFC files (`<script setup>`) to prevent type resolution failures and linter errors.
- **Event Card Visual Hierarchy, Aspect-Ratio & Smooth Banner Rendering (`EventCard.vue`, `EventDetailModal.vue`)**:
  - **Fixed 16:9 Aspect Ratio Mandate**: Event banner boxes (`.banner-box`, `.event-banner-header`) MUST enforce `aspect-ratio: 16 / 9` with inner artwork configured as `width: 100%`, `height: 100%`, and `object-fit: cover`, ensuring uniform card heights and preventing layout misalignment regardless of raw source image proportions.
  - **Active vs. Upcoming Contrast**: Active event cards (`.is-active-card`) must feature a radiant warm amber/obsidian background with solid glowing gold borders (`1.5px solid rgba(250, 204, 21, 0.45)`), golden headers (`#fef08a`), and emerald live badges (`✨ ACTIVO`), sharply distinguishing them from cool slate-navy dashed upcoming cards (`.is-upcoming-card`).
  - **GSAP Banner Hover Zoom & GPU Layer Retention**: All event card banners (`.banner-box img`, `.pokecenter-banner .banner-bg`) must smoothly scale via component GSAP hover tweens (`gsap.to(bannerImg, { scale: 1.04, duration: 0.35, ease: 'power2.out' })`) synchronized with card elevation (`y: -4`), strictly prohibiting static CSS `:hover { transform: scale(...) }` rules without transitions. On hover exit (leave), tweens MUST smoothly animate back to `{ scale: 1 }` **without** calling `clearProps: 'transform,scale'`. Clearing inline transforms strips the element's GPU compositor promotion, causing Chromium to discard hardware filtering and revert to the jagged 2D nearest-neighbor rasterizer.
  - **High-Resolution Event Banner Exception**: In exception to the global `image-rendering: pixelated` mandate, high-resolution event artwork and illustration banners (`.banner-box img`, `.event-banner-img`, `.event-banner`) MUST declare classes `event-banner-img allow-aliasing` and use `@include allow-aliasing` (or `image-rendering: auto !important`, `-webkit-optimize-contrast: auto !important`, `-ms-interpolation-mode: bicubic !important`, `transform: translateZ(0)`, `will-change: transform`, `backface-visibility: hidden`) to override global nearest-neighbor rules and retain hardware texture filtering at rest, keeping banners smooth while leaving game sprites pixelated.

- **Occurrence-Aware Event Details & Weekly Rotation Propagation (`EventDetailModal.vue`, `EventDetailShowcase.vue`, `EventCard.vue`, `WorldEventsUpcomingSchedule.vue`)**:
  - Modal openings (`EventDetailModal.vue`), event cards (`EventCard.vue`), and schedule lists (`WorldEventsUpcomingSchedule.vue`) MUST pass and consume `occurrence` when inspecting upcoming or recurring rotation events (`rotationTheme: 'weekly_4'`).
  - `EventDetailShowcase.vue` encapsulates the event's top showcase area (16:9 banner image, animated Pokémon carousel with shiny support and dot indicators, or fallback emoji icon).
  - `EventDetailModal.vue` must compute its reference date dynamically (`targetZdt`, prioritizing `occurrence.startInstant` -> `event.start_at` -> `getGMT3Date()`) to resolve the exact rotation title, banner, involved species, and sub-competitions corresponding to the inspected future date, preventing fallbacks to the current system date.
  - `WorldEventsUpcomingSchedule.vue` MUST resolve upcoming card titles strictly via `getEventDisplayName(occ.event, occ)` to reflect thematic rotation names.
- **Vue SFC Template Linter Suppression Directive Stacking**:
  - In Vue Single-File Components (SFCs), when disabling template rules (such as `vue/no-v-html`) alongside Fallow CWE security annotations (`<!-- fallow-ignore-next-line cwe-79 -->`), developers MUST wrap the node in block directives (`<!-- oxlint-disable vue/no-v-html -->` or `<!-- eslint-disable vue/no-v-html --> ... <!-- eslint-enable vue/no-v-html -->`) to prevent multi-line comments from misaligning line-by-line linter disables with target DOM nodes.
- **Modal Callback Binding vs Event Emission Separation (`ModalHost.vue`)**: Reusable modal components mounted via `ModalHost` receive their props through `v-bind="modal.props"`. Because Vue automatically binds `on<Event>` callback props as event listeners, modal components MUST NOT manually execute `props.onWin?.(...)` or `props.onFail?.(...)` when emitting `emit('win', ...)` or `emit('fail')`. Doing so causes double callback invocation, duplicate game state mutations, and duplicated toast notifications. All modal SFCs must exclusively emit standard `defineEmits` events and maintain an internal single-trigger completion guard (`const isFinished = ref(false)`).
- **Wild Encounter Minigame Suspense & Surprise Mechanics (`FishingModal.vue`)**: Minigame modals preceding wild battle encounters (such as Fishing) MUST NOT prematurely reveal the target Pokémon's species name or level in header/hint texts before the minigame is successfully resolved. The modal must present generic suspense copy (_"¡Algo picó el anzuelo!..."_) to preserve discovery excitement upon entering the battle phase.
- **Competition Pokémon Selection & Automatic Contextual Sorting (`PokemonSelectionModal.vue`, `PokemonSelectionItem.vue`, `EventCard.vue`)**:
  - When opening Pokémon selection for a competition category or tournament slot:
    - `EventCard.vue` MUST resolve the concrete direction (`'min'` | `'max'`) via `resolveSubCompetitionDirection` before opening `PokemonSelection`, ensuring dynamic `'auto'` sub-competitions transmit concrete direction to the modal.
    - `PokemonSelectionModal.vue` MUST immediately and reactively calibrate its `sortBy` and `sortOrder` state based on `props.subCompetition` (`weight` + `min` -> `sortBy: 'weight'`, `sortOrder: 'asc'`; `height` + `max` -> `sortBy: 'height'`, `sortOrder: 'desc'`; `total_ivs` -> `sortBy: 'ivs'`, `sortOrder: 'desc'`; `friendship` -> `sortBy: 'friendship'`, `sortOrder: 'desc'`), taking absolute precedence over any persisted general filter storage.
    - `PokemonSelectionItem.vue` MUST render a dedicated `.competition-item-meta` sub-element without altering the card layout, encapsulating the category icon inside `<span class="emoji competition-icon">`, the category name/direction, and the formatted evaluated metric score (`displayValue`) with physical size tiers and target references.
- **Deferred Multi-Step Item Modals & Rollback Guarantee**: Secondary item interaction modals (`MoveRelearnerModal.vue`, `MoveLearningModal.vue`, `NaturePatchModal.vue`, `AbilityPillModal.vue`, `PPUpModal.vue`) must isolate their inventory deduction to the final explicit confirmation action (`inventoryStore.removeItem(...)`). If the user cancels the interaction, rejects learning, or closes the modal, the item MUST NOT be consumed and game state must remain untouched.
- **PvP Challenge & Offline Modals (`PvPChallengeModal.vue`, `PvPOpponentOfflineModal.vue`)**: `PvPChallengeModal` provides format (3v3 vs 6v6) and level rule (Real vs Flat 50) selection, arena configuration (defaulting to Celadon Gym), validates teams from `allPokes` and UIDs, and dispatches invites via `livePvPStore.sendInvite`. `PvPOpponentOfflineModal` informs the user cleanly when a challenged player disconnects or is no longer present.
- **Local PvP Arena & Sandbox Accessibility (`ArenaModal.vue`)**: The Battle Arena (`ArenaModal.vue`) must remain fully functional and accessible in local/offline environments (`isOffline` or local accounts), strictly prohibiting blocking overlays (`offline-mask` / `"ARENA DESCONECTADA"`). In local mode, the modal header MUST display a distinctive `MODO LOCAL` badge (`.offline-badge`), while granting full access to local ELO ratings, rank tier calculation, defense team configuration, and matchmaking/challenge actions.
- **Modal Sub-Panels & Tab Layout Modernization Standard (`ArenaModal.vue`, etc.)**: Sub-panels within multi-tab or complex modals (such as `ArenaRankedPanel.vue`, `ArenaCasualPanel.vue`, `ArenaReplaysPanel.vue`, `ArenaPassivePanel.vue`) MUST adhere strictly to the Retro-Modern card architecture:
  1. **Card Containers**: Styled with dark translucent glassmorphism (`background: rgba(255, 255, 255, 0.02)` or `rgba(0, 0, 0, 0.35)`), subtle relief borders (`border: 1px solid rgba(255, 255, 255, 0.07)`), inner glow (`box-shadow: inset 0 0 12px rgba(255, 255, 255, 0.02)`), and smooth border radii (12px to 16px).
  2. **Header Hierarchy**: Semantic emoji inside `<span class="emoji">`, high-contrast pixelated title (`@include pixelated`, font-size 8.5-9px) with `.text-outline`, and secondary subtext/descriptions strictly tokenized to `$gray: #94a3b8` (Slate-400) **WITHOUT** `.text-outline`.
  3. **Segmented Option Pills**: Option selectors (format, level rules, mode filters) must be structured as retro segmented pill buttons with glowing active states (`box-shadow: 0 0 10px rgba(41, 182, 246, 0.25)`) and semantic emoji prefixes (`⚡`, `💥`, `⚖️`, `📈`).
  4. **Enriched Retro Empty States**: Leaving raw unstyled italic text for empty lists or absent records is strictly prohibited. Components MUST construct a dedicated `.empty-*-box` with a dashed/muted border, circular icon halo (`<div class="empty-icon-halo"><span class="emoji empty-icon">📺</span></div>`), pixel title, and helpful action-oriented explanation in `$gray: #94a3b8`.
- **Leaderboard Cards & Row Modernization (`RankingModal.vue`, `RankingPlayerRow.vue`)**:
  - `RankingPlayerRow.vue` isolates individual leaderboard entry rendering (top 3 metallic podium badges, mini ELO medals, trainer avatars with online indicators, animated nicknames, faction badges, and dynamic score pills).
- **Ranked Overview & Passive Defense Cross-View Modularity (`ArenaRankedOverview.vue`, `HomePassiveDefenseWidget.vue`, `ArenaPassivePanel.vue`)**:
  - To prevent code duplication and visual CSS drift between Home dashboard widgets and Coliseum modal panels, competitive components MUST be strictly modularized:
    - `ArenaRankedOverview.vue` is the canonical SSoT for the tournament card (16:9 uncropped banner, title, description, rule badges, shiny reward) and rank card (tier medal, stats, matchmaking button), shared 100% identically between `ArenaRankedPanel.vue` and `HomeRankedWidget.vue`.
    - In `.rank-card`, action button groups (`.actions-buttons-group`) must maintain explicit separation (`margin-top: 20px`) from data/stats rows (`.rank-summary-row`) above them, avoiding flush contact while preserving clean negative space below.
    - `ArenaPassivePanel.vue` reuses `HomePassiveDefenseWidget.vue` with `:in-modal="true"` and `:columns="props.columns"`, eliminating bifurcated layouts or stretched buttons.
- **PVP Team Management & Season Rules Architecture (`TeamManagementModal.vue`, `useSlotReorder.ts`)**:
  - `TeamManagementModal.vue` is the canonical SSoT team configurator for all game formats: Adventure, PVP 3v3, PVP 6v6, and Clan War.
  - In PVP 3v3 and 6v6 tabs, it displays the active seasonal tournament header with rule badges and provides an atomic "⚡ AUTO-AJUSTAR" button powered by `buildAutoRankedTeam`.
  - Evaluates active slots in real-time against `currentRules` via `evaluatePokemonForSeason`. Any Pokémon violating rules (level cap, banned species, types, Little Cup) is dynamically grayed out with an alarm cartel (`⚠️ {{ reason }}`).
  - Adheres strictly to the **No-Delete / Swap-Only Mandate**: competitive teams must never have empty slots if the player owns sufficient Pokémon. Eradicates delete actions (`✕`) in favor of slot reordering (drag & drop and tap-to-swap) and in-place slot replacements via `PokemonSelectionModal`.
- **Event Post-Capture Auto-Enrollment Modal Contract (`EventAutoEnrollModal.vue`)**:
  - Modal element `#event-auto-enroll-modal` automatically appears during the post-wild-capture rewards phase whenever a newly caught Pokémon sets a new personal record across active competition categories.
  - Renders the captured Pokémon's animated sprite via canonical `requirePokemonSpeciesId`, shiny sparkle badge if applicable, qualifying category icon and name, previous record vs new record with delta gain pill (`+XX`), and interactive category switcher when qualifying for multiple categories.
  - Actions: `#btn-enroll-confirm` (commits entry, marks `pokemon.onEvent = true`, frees previous category participant, and displays success toast) and `#btn-enroll-dismiss` (dismisses modal and proceeds to map exploration without modifying competition entries).
  - Must strictly adhere to: (1) Dart Sass uppercase `Rgba(`, (2) zero manual CSS `transition:` (GSAP exclusive), (3) emoji encapsulation inside `<span class="emoji">`, and (4) strict domain IDs.
- **Compact Fixed-Content Modals & `disable-auto-grow` Mandate (`BlackMarketModal.vue`)**:
  - In `BaseModal.vue`, declaring `:max-width >= 800px` without `disable-auto-grow` triggers large-modal rules (`isLargeModal`), which automatically forces `height: 80dvh` (~860px) and expands width to `1100px` on desktop viewports (screen height >= 900px).
  - Modals designed for a fixed, small set of items (such as `BlackMarketModal.vue` with exactly 3 daily items, short forms, or small grids) MUST declare `disable-auto-grow` on `<BaseModal>`. This guarantees `height` defaults to `'auto'`, wrapping snugly around the content (header, banner, and cards) and preventing hundreds of pixels of blank, dead navy card background at the bottom.
  - The inner modal scrollable body must use `flex: 1` so that in mobile fullscreen mode (`type="fullscreen"`) the modal background gradient covers the entire screen seamlessly without color leakage.
- **Black Market Modal Modularization (`BlackMarketModal.vue`, `BlackMarketHeader.vue`, `BlackMarketCard.vue`, `BlackMarketModal.styles.scss`)**: The Black Market modal is cleanly decomposed into `BlackMarketHeader.vue` (Rocket rank, title and currency counter) and `BlackMarketCard.vue` (individual item showcase with tier badge, sprite, discount calculations, sold stamp, and buy action), sharing modular styles via `BlackMarketModal.styles.scss`.
- **Idempotent `@close` Binding on Hosted Modals**: Hosted modals managed by `@francogp/auditor/modals` (`ModalHost`) MUST bind `@close` to an explicit close action (e.g. `() => uiStore.close('TeamManagement')` or `emit('close')`) and NEVER to a `toggle*` helper, because `stackManager.requestClose()` transitions the entry to `'closing'` (`isOpen() === false`) before emitting `close-start` -> `@close`, which causes `toggle*` to immediately re-open the modal.
- **Unified PokéDollar Symbol (`₱`) & Canonical Starters Export**: All modals and components under `src/components/` MUST render currency exclusively with `₱` (never `₽`), enforced by `tests/unit/modals/modalArchitectureContract.spec.ts`; starter species configurations must be imported from `STARTER_POKEMON` in `@/data/pokemon/starters` (never `STARTERS`).

## Key Files

- `ArchaeologyModal.vue`: Module implementation.
- `ArenaLeaderboardSection.vue`: Module implementation.
- `ArenaMilestoneTrack.vue`: Module implementation.
- `ArenaReplaysPanel.styles.scss`: Module implementation.
- `BCShopModal.vue`: Module implementation.
- `BottleCapStatPickerModal.vue`: Stat picker modal for MMO Silver/Gold Bottle Cap Hyper Training (+1/+3 non-inheritable IVs).
- `ClassMissionsModal.vue`: Module implementation.
- `ClassSelectionModal.vue`: Module implementation.
- `ConfirmModal.vue`: Module implementation.
- `CosmeticsCardMeta.vue`: Reusable card metadata and lock badge for cosmetics styles and frames.
- `DailyLoginModal.vue`: Weekly 7-day daily login stamp card and action streak modal.
- `DaycareModal.vue`: Module implementation.
- `DebugStackTestModal.vue`: Module implementation.
- `DebugWeatherRouteSection.vue`: Module implementation.
- `DebugWeatherTablesModal.vue`: Module implementation.
- `EventMissionsModal.vue`: Module implementation.
- `EventSlotActionModal.vue`: Module implementation.
- `FactionChoiceModal.vue`: Module implementation.
- `FactionWarModal.vue`: Module implementation.
- `GlobalMarketModal.vue`: Module implementation.
- `GymDetailModal.vue`: Single-gym challenge modal opened from Kanto gym buildings and quest beacons without leaving the fullscreen HUD.
- `HallOfFameModal.vue`: Champion ceremony and historical Hall of Fame gallery modal.
- `HealModal.vue`: Module implementation.
- `IndigoPlateauModal.vue`: Kanto Pokémon League hub modal (Nurse Joy, Shop, Challenge, Hall of Fame).
- `InventoryModal.styles.scss`: Module implementation.
- `InventoryModal.vue`: Module implementation.
- `InventoryModalHeader.vue`: Module implementation.
- `LeagueCorridorModal.vue`: Inter-room hallway modal between Elite Four and Champion battles.
- `LeagueDraftModal.vue`: Rental Draft selection (3 rounds) and post-room enemy recruit/swap modal for Indigo Plateau Draft runs.
- `LibraryModal.vue`: Module implementation.
- `MoveDetailModal.vue`: Module implementation.
- `MovePpPickerModal.vue`: Move selection modal for restoring PP with Ether consumables.
- `PassiveTeamEditorModal.vue`: Module implementation.
- `PastEventCard.styles.scss`: Module implementation.
- `PastEventPodiumBadge.vue`: Module implementation.
- `PokemonSelectionFilters.vue`: Module implementation.
- `PokemonSelectionItem.styles.scss`: Module implementation.
- `ProfileFactionWarCard.vue`: Module implementation.
- `ProfileIdentityCard.vue`: Module implementation.
- `ProfileModal.vue`: Module implementation.
- `ProfileStatsSection.vue`: Module implementation.
- `PromptModal.vue`: Module implementation.
- `PvPChallengeModal.styles.scss`: Module implementation.
- `RankedTournamentDetailModal.vue`: Module implementation.
- `RankingModal.styles.scss`: Module implementation.
- `RankingPlayerRow.styles.scss`: Module implementation.
- `RenameModal.vue`: Module implementation.
- `ReputationShopModal.vue`: Module implementation.
- `RouteSpawnsModal.styles.scss`: Module implementation.
- `RouteSpawnsModal.vue`: Module implementation.
- `RouteSpawnsTable.vue`: Module implementation.
- `SeasonTournamentCard.vue`: Module implementation.
- `SettingsModal.vue`: Module implementation.
- `ShopModal.vue`: Module implementation.
- `StonePickerModal.vue`: Module implementation.
- `TeamManagementModal.styles.scss`: Module implementation.
- `TrainerProfileModal.styles.scss`: Module implementation.
- `TrainerProfileModal.vue`: Module implementation.
- `UnifiedPokemonDetailModal.vue`: Module implementation.
- `archaeologyGameHelper.ts`: Module implementation.
- `arenaLeaderboardHelper.ts`: Module implementation.
- `arenaRankedOverviewHelper.ts`: Module implementation.
- `cosmeticsFilterHelper.ts`: Module implementation.
- `debugWeatherTypes.ts`: Module implementation.
- `eventCardHelper.ts`: Module implementation.
- `fishingGameHelper.ts`: Module implementation.
- `healModalHelper.ts`: Module implementation.
- `inventoryModalHelper.ts`: Module implementation.
- `pastEventMetricFormatter.ts`: Module implementation.
- `renameHelpers.ts`: Module implementation.
- `trainerProfileResolver.ts`: Module implementation.
- `useTrainerProfileFetcher.ts`: Module implementation.
- `useTrainerProfileStats.ts`: Module implementation.
- [`AbilityPillModal.vue`](./AbilityPillModal.vue): Module implementation.
- [`ArenaCasualPanel.vue`](./ArenaCasualPanel.vue): Module implementation.
- [`ArenaMatchHistoryCard.vue`](./ArenaMatchHistoryCard.vue): Module implementation.
- [`ArenaMatchHistorySection.vue`](./ArenaMatchHistorySection.vue): Module implementation.
- [`ArenaModal.vue`](./ArenaModal.vue): Module implementation.
- [`ArenaPassivePanel.vue`](./ArenaPassivePanel.vue): Module implementation.
- [`ArenaRankedOverview.vue`](./ArenaRankedOverview.vue): Module implementation.
- [`ArenaRankedPanel.vue`](./ArenaRankedPanel.vue): Module implementation.
- [`ArenaReplaysPanel.vue`](./ArenaReplaysPanel.vue): Module implementation.
- [`AvatarFrameCard.vue`](./AvatarFrameCard.vue): Module implementation.
- [`AvatarFrameSelector.vue`](./AvatarFrameSelector.vue): Module implementation.
- [`BlackMarketCard.vue`](./BlackMarketCard.vue): Module implementation.
- [`BlackMarketHeader.vue`](./BlackMarketHeader.vue): Module implementation.
- [`BlackMarketModal.styles.scss`](./BlackMarketModal.styles.scss): Module implementation.
- [`BlackMarketModal.vue`](./BlackMarketModal.vue): Module implementation.
- [`CosmeticsModal.vue`](./CosmeticsModal.vue): Module implementation.
- [`CosmeticsNickStyleCard.vue`](./CosmeticsNickStyleCard.vue): Module implementation.
- [`EventAutoEnrollModal.vue`](./EventAutoEnrollModal.vue): Module implementation.
- [`EventCard.vue`](./EventCard.vue): Module implementation.
- [`EventCardActionFooter.vue`](./EventCardActionFooter.vue): Module implementation.
- [`EventCardMetaTags.vue`](./EventCardMetaTags.vue): Module implementation.
- [`EventDetailModal.vue`](./EventDetailModal.vue): Module implementation.
- [`EventDetailShowcase.vue`](./EventDetailShowcase.vue): Module implementation.
- [`EventPodiumPrizesList.vue`](./EventPodiumPrizesList.vue): Module implementation.
- [`EventSubCompetitionsSection.vue`](./EventSubCompetitionsSection.vue): Module implementation.
- [`FishingModal.vue`](./FishingModal.vue): Module implementation.
- [`MoveLearningModal.vue`](./MoveLearningModal.vue): Module implementation.
- [`MoveRelearnerModal.vue`](./MoveRelearnerModal.vue): Module implementation.
- [`NaturePatchModal.vue`](./NaturePatchModal.vue): Module implementation.
- [`PPUpModal.vue`](./PPUpModal.vue): Module implementation.
- [`PastEventAwardRow.vue`](./PastEventAwardRow.vue): Module implementation.
- [`PastEventCard.vue`](./PastEventCard.vue): Module implementation.
- [`PastEventCardClaimAction.vue`](./PastEventCardClaimAction.vue): Module implementation.
- [`PastEventCategoryPodiumBlock.vue`](./PastEventCategoryPodiumBlock.vue): Module implementation.
- [`PastEventWinnerItem.vue`](./PastEventWinnerItem.vue): Module implementation.
- [`PastEventsList.vue`](./PastEventsList.vue): Module implementation.
- [`PokemonSelectionItem.vue`](./PokemonSelectionItem.vue): Module implementation.
- [`PokemonSelectionModal.vue`](./PokemonSelectionModal.vue): Module implementation.
- [`PvPChallengeModal.vue`](./PvPChallengeModal.vue): Module implementation.
- [`PvPOpponentOfflineModal.vue`](./PvPOpponentOfflineModal.vue): Module implementation.
- [`RankedSeasonPrizeItem.vue`](./RankedSeasonPrizeItem.vue): Module implementation.
- [`RankedSeasonRewardModal.vue`](./RankedSeasonRewardModal.vue): Module implementation.
- [`RankingModal.vue`](./RankingModal.vue): Module implementation.
- [`RankingPlayerRow.vue`](./RankingPlayerRow.vue): Module implementation.
- [`RouteTerritoryModal.vue`](./RouteTerritoryModal.vue): Territory flag control, dominance balance, and weekend bonus details modal.
- [`TeamManagementModal.vue`](./TeamManagementModal.vue): Module implementation.
- [`WorldEventsUpcomingSchedule.vue`](./WorldEventsUpcomingSchedule.vue): Module implementation.
- [`_event_category_slots.scss`](./_event_category_slots.scss): Module implementation.
- [`_event_species_tabs.scss`](./_event_species_tabs.scss): Module implementation.
- [`eventSubCompHelper.ts`](./eventSubCompHelper.ts): Module implementation.
- [`useTrainerProfile.ts`](./useTrainerProfile.ts): Module implementation.

## Work Guidance

- Ensure clean decoupling and zero-warning type safety.

## Verification

- Run standard validation scripts.

## Child DOX Index

- [bc-shop/](./bc-shop/AGENTS.md): Domain module documentation for bc-shop.
- [class/](./class/AGENTS.md): Domain module documentation for class.
- [debug-weather/](./debug-weather/AGENTS.md): Modular weather inspection and debug subcomponents.
- [inventory/](./inventory/AGENTS.md): Domain module documentation for inventory.
- [reputation-shop/](./reputation-shop/AGENTS.md): Domain module documentation for reputation-shop.
- [selection/](./selection/AGENTS.md): Subcomponents for Pokémon selection modal item rendering.
- [spawns/](./spawns/AGENTS.md): Modular row components for route spawns, NPC encounters, and archaeology tables.
- [shop/](./shop/AGENTS.md): Domain module documentation for shop.
- [war-shop/](./war-shop/AGENTS.md): Domain module documentation for war-shop.
