# Implementation Plan: PC Keyboard Control System

## 1. Scoped Goal

Implement a unified, context-aware PC keyboard control system for Poké Vicio covering:

1. **Context-aware keyboard router** (`useKeyboardRouter` / `useKeyboardRouterMount`) resolving `editable > modal > battle > overworld` priority.
2. **Overworld directional orbit navigation** (`ArrowUp/Down/Left/Right` to select/cycle routes around Red + `Space` to confirm travel).
3. **Bottom action bar shortcuts** (`W, A, S, D` for the first 4 visible enabled actions and `F, G` for indices 4–5 when `showParkedBar` is true, plus `W` for `#btn-stop-hunt` when `showHuntBar` is true).
4. **Quick Radar ("Radar Rápido")** (configurable `'radar'` keybind + `Arrow*` / `Space` city selection in `#adv-radar-modal`).
5. **Battle keyboard controls** (dual ergonomics: configurable quick hotkeys via `resolveKeybindAction(key, 'battle')` AND 2D `Arrow*` + `Space` cursor navigation, plus `Space`/`Enter` on `BattleFinishOverlay`).
6. **Shop modal keyboard navigation** (`Arrow*` grid navigation, `+`/`-` quantity adjustment where supported, and `Space` to purchase on the selected card).

---

## 2. Non-Negotiable Invariants & Protecting Tests

| #   | Invariant                                                                                                                                                                                                                                                                                                                                                  | Protecting Test                                                         |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| 1   | **Input Isolation & Context Priority**: Shortcuts never fire when `isEditableHotkeyTarget(e.target)` is true; when `uiStore.isChatOpen` is true and focus is outside an input, `Escape` or `'chat'` closes chat. Overworld keys never fire when `uiStore.isOverworldOccluded` is true, during active battles, or when non-battle blocking modals are open. | `tests/unit/composables/useKeyboardRouter.test.ts`                      |
| 2   | **Orbit Selection & Space Semantics**: `Arrow*` selects and cycles through routes in the matching cardinal group (`N/S/W/E`); `Space` triggers `travel-adjacent` only when `showOrbitNav` is true and a non-locked route is selected, and is a no-op when unselected.                                                                                      | `tests/unit/components/adventure/AdventureOrbitNav.keyboard.test.ts`    |
| 3   | **Bottom Bar Deterministic Mapping**: Visible enabled actions in `AdventureLocationHud.vue` (`showParkedBar`) bind deterministically to `['w', 'a', 's', 'd', 'f', 'g']` (indices `0..5`) without colliding with `DEFAULT_KEYBINDS`, and `W` triggers `#btn-stop-hunt` only when `showHuntBar` is true.                                                    | `tests/unit/components/adventure/AdventureLocationHud.keyboard.test.ts` |
| 4   | **Battle FSM & Per-Action Guard**: No battle keyboard action executes when `isControlsDisabled` is true; individual actions mirror `isBattleMoveDisabled`, `allowCatch`, `allowBag`, `allowFlee`, and switch-trapped/locked guards.                                                                                                                        | `tests/unit/components/battle/BattleArenaControls.keyboard.test.ts`     |
| 5   | **Strict Domain Typing & Context-Scoped Persistence**: All keybind action IDs, `KeyboardContext`, and `KeybindContext` values use `as const` tuples and derived union types, persisted via `safeStorage` (`poke_vicio_hud_layout_v2`) with context-scoped `resolveKeybindAction(key, context)`.                                                            | `tests/unit/stores/hudLayoutKeybinds.test.ts`                           |
| 6   | **Grid Navigation Bounds & Focus Safety**: `useGridKeyboardNav` clamps `selectedIndex` to `[0, itemCount - 1]` on list changes, resets to `0` on activation, and ignores editable targets.                                                                                                                                                                 | `tests/unit/composables/useGridKeyboardNav.test.ts`                     |

---

## 3. Compliance Section

- **`@/architecture`**: Single global `keydown` listener via `useWindowListener('keydown', ...)` in `useKeyboardRouterMount`, O(1) `Map`/`Record` key-to-action lookups, and shared `useGridKeyboardNav` composable across all 4 shops.
- **`@/project-standards`**:
  - GSAP-only animations for `.is-kb-selected` focus rings (zero CSS `transition` on GSAP-animated properties; never mutate `boxShadow`/`borderColor` on `BattleMoveSlot` `rootEl` where `updateGlow()` calls `clearProps`).
  - Retro-Modern contrast (`$gray: #94a3b8`, WCAG-compliant focus rings) and no `#` in GBA pixel text.
  - `storeToRefs` for Pinia Setup Store consumption; zero `JSON.stringify` inside `watch` handlers.
  - Client-only `safeStorage` persistence (`poke_vicio_hud_layout_v2`), keeping `DBRouter` / `game_saves.save_data` untouched.
- **`@/domain-type-first`**: Extend `KEYBIND_ACTION_IDS` (`as const`) and `KeybindActionId` in `src/types/ui/hudLayout.ts`; define `KEYBOARD_CONTEXTS` and `KEYBIND_CONTEXTS` in `src/types/ui/hudLayout.ts`.
- **`npm run auditor`**: All changes must pass `npm run lint`, `npm run auditor` (0 errors, 0 new warnings), `npm run test`, and `npm run auditor:md`.

---

## 4. Phased Execution Plan

### Phase 1: Domain Types, Keybind Store & Context Router

- **Files**:
  - `src/types/ui/hudLayout.ts`:
    - Define internal `KEYBOARD_CONTEXTS = ['editable', 'modal', 'battle', 'overworld'] as const` (exporting `KeyboardContext` union) and `KEYBIND_CONTEXTS = ['global', 'overworld', 'battle'] as const` (exporting `KeybindContext` union).
    - Extend `KEYBIND_ACTION_IDS` with `'quick_radar'`, `'battle_move_1'`, `'battle_move_2'`, `'battle_move_3'`, `'battle_move_4'`, `'battle_switch'`, `'battle_ball'`, `'battle_bag'`, `'battle_flee'`.
    - Add `DEFAULT_KEYBINDS` entries: `quick_radar: 'r'`, `battle_move_1: '1'`, `battle_move_2: '2'`, `battle_move_3: '3'`, `battle_move_4: '4'`, `battle_switch: 'q'`, `battle_ball: 'e'`, `battle_bag: 'b'`, `battle_flee: 'x'`.
    - Add `KEYBIND_ACTION_LABELS` entries: `quick_radar: 'Radar Rápido'`, `battle_move_1: 'Movimiento 1'`, `battle_move_2: 'Movimiento 2'`, `battle_move_3: 'Movimiento 3'`, `battle_move_4: 'Movimiento 4'`, `battle_switch: 'Cambiar Pokémon'`, `battle_ball: 'Lanzar Pokéball'`, `battle_bag: 'Mochila (Combate)'`, `battle_flee: 'Huir'`.
    - Export `KEYBIND_ACTION_CONTEXT: Readonly<Record<KeybindActionId, KeybindContext>>` (`'overworld'` for HUD/radar keys, `'battle'` for `battle_*`).
  - `src/stores/hudLayout.ts`:
    - Keep `loadInitialSnapshot` additive merge (`{ ...DEFAULT_KEYBINDS }`); update `resolveKeybindAction(key, context: KeybindContext)` to match only actions in `context` or `'global'`.
  - `src/stores/ui.ts`:
    - Add `isOverworldOccluded = ref(false)` and `setOverworldOccluded(val: boolean)` (updated by `KantoMmoHudOverlay.vue` when `activeViewModal` changes).
  - `src/composables/ui/useKeyboardRouter.ts`, `src/composables/ui/useGlobalModalHotkeys.ts`, and `src/views/game/MainGameView.vue`:
    - Export `useKeyboardRouterMount()` (called once in `src/views/game/MainGameView.vue` `[MODIFY]` using `useWindowListener('keydown', ...)`) and `useKeyboardRouter()` (`src/composables/ui/useKeyboardRouter.ts` `[NEW]`) returning `{ registerKeyboardHandler, activeContext }`.
    - Before resolving or dispatching, `useKeyboardRouterMount()` ignores events with `e.ctrlKey || e.metaKey || e.altKey || e.repeat` so browser shortcuts (`Ctrl+R`, `Ctrl+C`, `Alt+ArrowLeft`) and held-key repeats never collide.
    - `activeContext` (reactive `ComputedRef<KeyboardContext>`) resolves in strict order:
      1. `'editable'` if `isEditableHotkeyTarget(globalThis.document?.activeElement ?? null)` (and on `keydown`, `isEditableHotkeyTarget(e.target)`), avoiding stale `focusout` state when focused inputs unmount.
      2. `'modal'` if `modalStore.snapshot.entries.some((m) => !m.closing && m.kind !== 'battle-arena-modal')` (reactively covers both hosted and standalone `<BaseModal>` dialogs like `#adv-radar-modal` while excluding `#battle-arena-modal`).
      3. `'battle'` if `battleStore.isBattleActive`.
      4. `'overworld'` otherwise (when `uiStore.isOverworldOccluded` is true, overworld handlers are skipped; when `uiStore.isChatOpen` is true and focus is outside an input, `useKeyboardRouterMount` checks `hudLayout.resolveKeybindAction(e.key, 'overworld') === 'chat'` to toggle `uiStore.isChatOpen = false` and short-circuits all `'overworld'` handlers—leaving `Escape` to `modalDomController`'s existing `dismissUnhandledSecondaryUi` in `src/App.vue`).
    - Refactor `useGlobalModalHotkeys.ts` to register its HUD modal shortcuts (`map`, `box`, `bag`, `daycare`, `pokedex`, `team`, `chat`, `menu`) via `useKeyboardRouter` in `'overworld'` context.
  - `src/components/modals/SettingsModal.vue`:
    - Display grouped keybinds (`Overworld / HUD`, `Combate`).
    - During `startCapturing`, check collisions only against actions sharing the same `KeybindContext` (or `'global'`); on collision, display a non-blocking inline warning `.keybind-conflict-warning` and reject saving the duplicate until a free key is pressed.

### Phase 2: Overworld Navigation (`AdventureOrbitNav`, `AdventureLocationHud`, Quick Radar)

- **Files**:
  - `src/components/adventure/AdventureOrbitNav.vue`:
    - Own `selectedNeighborId = ref<DisplayText | null>(null)` and register an `'overworld'` handler via `useKeyboardRouter`.
    - Watch `[() => props.adjacentButtons, showOrbitNav, activeContext]` and reset `selectedNeighborId` to `null` whenever `adjacentButtons` changes, `showOrbitNav.value` becomes `false`, or `activeContext.value !== 'overworld'`.
    - `ArrowUp` (`N`), `ArrowDown` (`S`), `ArrowLeft` (`W`), `ArrowRight` (`E`) select the first non-locked route in that cardinal group (or cycle to the next route in the same group when pressed again).
    - Render a dedicated `.kb-focus-ring` element inside `#btn-neighbor-${btn.id}` when `btn.id === selectedNeighborId`, animated via `gsap.fromTo` (cleaned up on unmount/change) without interfering with `v-gsap-hover="'button'"`.
    - `Space` confirms `emit('travel-adjacent', selectedNeighborId.value)` only when `showOrbitNav.value && selectedNeighborId.value !== null` and the target is not locked; no-op otherwise.
  - `src/components/adventure/AdventureLocationHud.vue`:
    - Suppress all keyboard handling when `props.isEditMode || props.isHiddenByLayout`.
    - Gate the hunting `W` shortcut (`emit('stop-hunt')` when `!isStoppingHunt`) on `showHuntBar.value`.
    - Gate parked shortcuts on `showParkedBar.value`: compute `visibleHudActions` in render order (`hunt`, `huntWater`, `fish`, `explore`, `...buildingHotspots.slice(0, 5)`), excluding hidden or blocked actions. Bind indices `0..5` to `['w', 'a', 's', 'd', 'f', 'g']` and render `<kbd class="hud-keycap-badge">` on those buttons.
  - `src/views/adventure/KantoAdventureView.vue` & `src/components/adventure/KantoMmoHudOverlay.vue`:
    - `KantoMmoHudOverlay.vue` syncs `activeViewModal !== null` to `uiStore.setOverworldOccluded(...)`.
    - Wire `'quick_radar'` keybind in `KantoAdventureView.vue` (`'overworld'` context) to call `toggleRadarModal()`.
    - Do **NOT** add a duplicate `Escape` handler on `#adv-radar-modal` (handled by `<BaseModal>` + `useBaseModalStackBridge`).
    - When `showRadarModal` is true, register a `'modal'` handler (priority `10`) for `ArrowUp`/`ArrowLeft` (`-1`) and `ArrowDown`/`ArrowRight` (`+1`), clamped to `[0, radarDiscoverableCities.length - 1]`, over `radarDiscoverableCities` (`selectedRadarIndex`, `scrollIntoView({ block: 'nearest' })`, `.is-kb-selected`) and `Space`/`Enter` to call `focusRadarCity(city)`.

### Phase 3: Battle Keyboard Controls

- **Files**:
  - `src/components/battle/BattleArenaControls.vue` `[MODIFY]`, `src/components/battle/BattleMovesGrid.vue` `[MODIFY]`, `src/components/battle/BattleMoveSlot.vue` `[MODIFY]`, `src/components/battle/battleMoveSlotHelpers.ts` `[NEW]`, `src/components/battle/StruggleOverlay.vue` `[MODIFY]`, `src/components/battle/BattleActionButtons.vue` `[MODIFY]`, `src/components/battle/BattleFinishOverlay.vue` `[MODIFY]`:
    - `BattleArenaControls.vue` registers a `'battle'` handler via `useKeyboardRouter` guarded strictly by `!isControlsDisabled.value`.
    - **2D Cursor State**: `kbCursorZone = ref<'moves' | 'actions'>('moves')` and `kbCursorIndex = ref<number>(0)` passed as props (`kbSelectedMoveIndex` to `BattleMovesGrid.vue` -> `BattleMoveSlot.vue`; `kbSelectedActionIndex` to `BattleActionButtons.vue` -> `BattleBallPicker.vue` `:is-kb-selected="kbSelectedActionIndex === 1"`).
      - Grid navigation clamps at edges (no wrap): `ArrowLeft/Right/Up/Down` move across moves `0..3` (2x2); `ArrowDown` from row 1 (`2 -> 0`, `3 -> 2`) enters `actions` (`0: switch`, `1: catch`, `2: bag`); `ArrowUp` from `actions` (`0 -> 2`, `1 -> 2`, `2 -> 3`) returns to `moves`.
      - `Space` confirms the highlighted move (no-op if `moves[idx] === null` or `isBattleMoveDisabled(...)`, or calls `battleStore.executeStruggle()` if `isBattleStruggleMode` is true) or action button (mirroring exact `BattleActionButtons.vue` guards; `catch` invokes `BattleActionButtons.vue`'s exposed `toggleBallPicker()`, which forwards to `BattleBallPicker.vue`'s existing `defineExpose({ toggleBallMenu })`).
    - Extract `isBattleStruggleMode(activePokemon, isLocked)` into `src/components/battle/battleMoveSlotHelpers.ts` `[NEW]` so both `StruggleOverlay.vue` and `BattleArenaControls.vue` share the exact same check.
    - **Configurable Quick Hotkeys**: Resolve `hudLayout.resolveKeybindAction(e.key, 'battle')`:
      - `'battle_move_1'`..`'battle_move_4'` execute moves `0..3` (or `battleStore.executeStruggle()` when `isBattleStruggleMode` is true).
      - `'battle_switch'` calls `execShowBattleSwitch()`.
      - `'battle_ball'` calls `toggleBallMenu()` on `BattleBallPicker` (exact same behavior as clicking `#battle-catch-ball-btn`).
      - `'battle_bag'` calls `execShowBattleBag()`.
      - `'battle_flee'` calls `battleStore.flee()` only when `battleStore.uiConfig.allowFlee` is true. Do **NOT** add a duplicate `Escape` handler (already routed by `BattleArena.vue`'s `<BaseModal @close="handleClose">`).
    - **GSAP Safety**: `BattleMoveSlot.vue` renders `.kb-focus-ring` as a child element rather than animating `boxShadow`/`borderColor` on `rootEl` (which `updateGlow()` clears).
    - `BattleFinishOverlay.vue`: registers a `'battle'` handler (priority `10` when visible); `Space`/`Enter` triggers `#kanto-continue-hunt-btn` (Kanto hunt mode), else `#start-encounter-btn` (search mode), else `#exit-battle-btn` (Gym/Arena/PvP/Gauntlet/legacy exit).

### Phase 4: Shop Modals Keyboard Navigation (`Space` to Buy)

- **Files**:
  - `src/composables/ui/useGridKeyboardNav.ts` `[NEW]`:
    - Shared composable accepting `{ itemCount, containerRef, cardSelector, isActive, onConfirm, onAdjustQuantity? }` (where `onAdjustQuantity?: (index: number, delta: 1 | -1) => void`) and returning `{ selectedIndex: Ref<number> }`.
    - Resets `selectedIndex` to `0` when `isActive` becomes `true`, and clamps `selectedIndex` to `[0, Math.max(0, itemCount.value - 1)]` when `itemCount` changes. No-ops on `Space`/`+`/`-` when `itemCount.value <= 0`.
    - Registers a `'modal'` handler via `useKeyboardRouter` (priority `10`) gated by `isActive.value`, ignoring `isEditableHotkeyTarget(e.target)`.
    - Measures responsive column count dynamically from card `offsetTop` positions inside `containerRef` for `ArrowUp`/`ArrowDown`, scrolls the active card with `scrollIntoView({ block: 'nearest' })`, and maps `+`/`=` and `-` to `onAdjustQuantity(selectedIndex, 1 | -1)` and `Space` to `onConfirm(selectedIndex)`.
  - `src/stores/inventory/shop.ts` `[MODIFY]`:
    - Add `buyReputationItem(item: { id: string; name: string; repCost: number; givesId: ItemId; givesQty: number })` (checking `playerClass === 'entrenador'` and `reputation >= item.repCost`) so `ReputationShopModal.vue` and `ReputationShopItemCard.vue` share one canonical purchase action without duplicating `REPUTATION_SHOP_ITEMS`.
  - Shop Modal + Card Pairs (hosted in `src/components/common/ModalHost.vue`, gated via `isModalTop = inject<Ref<boolean>>('isModalTop', ref(false))` so `isActive = computed(() => props.show && isModalTop.value)`):
    - `src/components/modals/ShopModal.vue` + `src/components/modals/shop/ShopItemCard.vue` `[MODIFY]`: attach `containerRef` to `.shop-grid-wrapper` (outside `v-if="filteredItems.length > 0"`), `.shop-item-card` selector, pass `:is-kb-selected="isActive && index === selectedIndex"`; `onConfirm` checks `trainerLevel >= unlockLv` before `shopStore.buyItem(item.id)`; `onAdjustQuantity` calls `shopStore.setQuantity`.
    - `src/components/modals/BCShopModal.vue` + `src/components/modals/bc-shop/BCShopItemCard.vue` `[MODIFY]`: attach `containerRef` to `.bc-shop-grid-wrapper` (outside `v-if`), `.bc-shop-item-card` selector, `:is-kb-selected`; `onConfirm` -> `shopStore.buyItemBC(item.id)` (store action enforces `hasEnoughBC` & `unlockLv`).
    - `src/components/modals/ReputationShopModal.vue` + `src/components/modals/reputation-shop/ReputationShopItemCard.vue` `[MODIFY]`: reuse existing `gridRef` as `containerRef`, `.rep-shop-item-card` selector, `:is-kb-selected`; `onConfirm` -> `shopStore.buyReputationItem(item)`.
    - `src/components/modals/war-shop/WarShopModal.vue` + `src/components/modals/war-shop/WarShopItemCard.vue` `[MODIFY]`: attach `containerRef` to `.war-shop-grid`, `.war-shop-item-card` selector, `:is-kb-selected`; `onConfirm` -> `shopStore.buyItemWar(item.id)` guarded by an `isBuying` ref mutex.

### Phase 5: Tests, DOX & Verification

- **Test Files & Required Cases**:
  - `tests/unit/composables/useKeyboardRouter.test.ts`: Context precedence (`editable > modal > battle > overworld`), `#battle-arena-modal` not shadowing `'battle'`, `isChatOpen` `Escape`/toggle behavior, `isOverworldOccluded` suppression, handler priority & `true` consumption.
  - `tests/unit/stores/hudLayoutKeybinds.test.ts`: `DEFAULT_KEYBINDS` completeness, context-scoped `resolveKeybindAction(key, context)`, `setKeybind`/`resetKeybinds` persistence.
  - `tests/unit/components/adventure/AdventureOrbitNav.keyboard.test.ts`: `Arrow*` cardinal selection & cycling, `Space` confirm vs no-op when unselected/locked, reset on `showOrbitNav` false.
  - `tests/unit/components/adventure/AdventureLocationHud.keyboard.test.ts`: `W/A/S/D/F/G` mapping on `showParkedBar`, `W` stop-hunt on `showHuntBar` (even when `props.visible === false`), suppression in `isEditMode`/`isHiddenByLayout`.
  - `tests/unit/components/battle/BattleArenaControls.keyboard.test.ts`: `isControlsDisabled` rejection, `1-4`/`Q`/`E`/`B`/`X` hotkeys, `Arrow*` + `Space` 2D cursor clamping, `allowFlee === false` guard, `isStruggleMode` execution, `BattleFinishOverlay` `Space` fallback (`#kanto-continue-hunt-btn` / `#start-encounter-btn` / `#exit-battle-btn`).
  - `tests/unit/composables/useGridKeyboardNav.test.ts`: `Arrow*` grid navigation & dynamic column calculation, clamping on `itemCount` shrink, reset to `0` on `isActive`, `+`/`-` quantity adjust, `Space` confirm, editable-target suppression.
- **DOX Indices**:
  - `src/composables/AGENTS.md`, `src/stores/AGENTS.md`, `src/types/AGENTS.md`, `src/components/AGENTS.md`, `src/views/AGENTS.md`, `tests/AGENTS.md`.
- **Verification Commands**:
  - `npm run lint`
  - `npm run auditor`
  - `npm run test`
  - `npm run auditor:md`
