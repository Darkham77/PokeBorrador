# Master Plan: Full Keyboard Playability, Mobile Suppression & Regression Shield

## 1. Scoped Goal

Complete end-to-end PC keyboard playability across all battle sub-modals, post-battle modals, and core overworld modals, hide all keyboard UI on mobile/touch devices, and add an automated architectural test that **fails whenever a future modal is added without keyboard support or an explicit exemption**:

1. **Mobile / Touch Suppression (`isTouchDevice`)**: Detect touch-primary devices (`(hover: none) and (pointer: coarse)`) in `useUIStore`, hiding all `<kbd>` badges, `.kb-focus-ring`/`.is-kb-selected` highlights, and the `#settings-tab-controls` tab in `SettingsModal.vue`.
2. **Battle & Post-Battle Modals**:
   - `PokemonSelectionModal.vue` (`ArrowUp/Down` + `Space` to select/toggle, `Enter` to confirm).
   - `InventoryModal.vue` + `InventoryActionMenu.vue` (`Arrow*` + `Space`/`Enter` in bag grid and action menu).
   - `BattleBallPicker.vue` (`ArrowUp/Down` + `Space`/`Enter` + `Escape` inside `.ball-dropdown-menu`).
   - `MoveLearningModal.vue` (`1-4` immediate replace, or `Arrow*` + `Space`/`Enter` across slots + `#btn-move-learn-cancel`).
   - `EvolutionDialogInfo.vue` & `HatchAnimationModal.vue` (stage-gated `Space`/`Enter`).
   - `ConfirmModal.vue` & `PromptModal.vue` (`ArrowLeft/Right` + `Space`/`Enter`).
3. **Overworld Essentials**:
   - `HealModal.vue` (`Space`/`Enter` to heal).
   - `KantoMmoHudOverlay.vue` (`Arrow*` + `Space`/`Enter` + `Escape` for `isRodPickerOpen` and `isMenuOpen`).
4. **Future-Proofing Architectural Shield (`MODAL_KEYBOARD_COVERAGE`)**:
   - Canonical `Readonly<Record<ModalRegistryKey, ModalKeyboardCoverageEntry>>` covering every key in `MODAL_REGISTRY`, plus a Vitest contract test failing if any new modal lacks coverage or `'supported'` wiring.

---

## 2. Non-Negotiable Invariants & Protecting Tests

| #   | Invariant                                                                                                                                                                                                                                                                             | Protecting Test                                             |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| 1   | **Zero Keyboard UI on Touch Devices**: When `uiStore.isTouchDevice` is true, `<kbd>` badges, `.kb-focus-ring`, `.is-kb-selected`, and `SettingsModal` `#settings-tab-controls` are hidden via DOM (`!uiStore.isTouchDevice`) and/or CSS `@media (hover: none) and (pointer: coarse)`. | `tests/unit/stores/uiTouchDevice.test.ts`                   |
| 2   | **Battle Sub-Modal Complete Flow**: `PokemonSelectionModal`, `InventoryModal`, and `BattleBallPicker` dropdown can be navigated and confirmed 100% with `Arrow*` + `Space`/`Enter` and closed with `Escape` (unless `preventClose`).                                                  | `tests/unit/components/modals/battleModalsKeyboard.test.ts` |
| 3   | **Post-Battle & System Dialogs**: `MoveLearningModal`, `EvolutionDialogInfo`, `HatchAnimationModal`, `ConfirmModal`, `PromptModal`, and `HealModal` respond to `Arrow*` / `Space` / `Enter` respecting stage/step locks and focused native buttons.                                   | `tests/unit/components/modals/systemModalsKeyboard.test.ts` |
| 4   | **Future-Proof Modal Coverage Shield**: Every key in `MODAL_REGISTRY` must exist in `MODAL_KEYBOARD_COVERAGE` (`'supported'` or `'exempt'` with reason); every `'supported'` modal (or its declared delegate component) must wire `useKeyboardRouter` or `useGridKeyboardNav`.        | `tests/unit/modals/modalKeyboardCoverage.test.ts`           |

---

## 3. Compliance Section

- **`@/architecture`**: Reuse `useKeyboardRouter` (`'modal'` / `'battle'` / `'overworld'` context) and `useGridKeyboardNav` across all new modals; zero duplicate `window.addEventListener('keydown', ...)`.
- **`@/project-standards`**: `storeToRefs` where applicable, GSAP-only animations, `var(--yellow)` focus contrast, WCAG 2.1.1 button-focus respect (`e.target.closest('button, a[href], [role="button"]')`, excluding grid cards that opt in via `data-kb-grid-card="true"`).
- **`@/domain-type-first`**: `MODAL_KEYBOARD_COVERAGE` typed strictly as `Readonly<Record<ModalRegistryKey, ModalKeyboardCoverageEntry>>` so missing keys fail TypeScript compilation immediately.
- **`npm run auditor`**: Pass `npm run lint`, `npm run auditor`, `npm run test`, and `npm run auditor:md`.

---

## 4. Phased Execution Plan

### Phase 1: Mobile / Touch Detection & UI Suppression

- **`src/stores/ui.ts` `[MODIFY]`**:
  - Add `isTouchDevice = ref(globalThis.matchMedia?.('(hover: none) and (pointer: coarse)')?.matches ?? false)` and attach a `change` listener via `MediaQueryList.addEventListener('change', ...)`. Export `isTouchDevice`.
- **`src/components/modals/SettingsModal.vue` `[MODIFY]`**:
  - Hide `#settings-tab-controls` and its panel with `v-if="!uiStore.isTouchDevice"`.
  - Add `.settings-tabs.is-touch-compact { grid-template-columns: repeat(3, 1fr); }` when `uiStore.isTouchDevice` is true.
  - Watch `() => uiStore.isTouchDevice`: if `true` while `activeTab.value === 'controls'`, set `activeTab.value = 'general'`.
- **Hide `<kbd>` badges & focus rings on touch devices**:
  - `src/components/adventure/AdventureLocationHud.vue` `[MODIFY]`: Keep store-free (`test_aventura` compatibility) by hiding `.hud-keycap-badge` via `@media (hover: none) and (pointer: coarse) { display: none; }` and suppressing `registerKeyboardHandler` when `globalThis.matchMedia?.('(hover: none) and (pointer: coarse)')?.matches`.
  - `src/components/battle/BattleMoveSlot.vue` `[MODIFY]` & `src/styles/components/_battle-move-slot.scss` `[MODIFY]`: Import `useUIStore()`, gate both `<kbd class="battle-move-keycap">` and `<div class="kb-focus-ring">` with `!uiStore.isTouchDevice`, and add `@media (hover: none) and (pointer: coarse) { display: none; }` to `.battle-move-keycap` and `.kb-focus-ring`.
  - `src/components/battle/BattleActionButtons.vue` `[MODIFY]`: Import `useUIStore()`, gate `<kbd class="battle-action-keycap">` with `!uiStore.isTouchDevice`, and add `@media (hover: none) and (pointer: coarse) { display: none; }`.
  - `src/components/adventure/AdventureOrbitNav.vue` `[MODIFY]`: Import `useUIStore()`, suppress `selectedNeighborId` highlight and keyboard handler when `uiStore.isTouchDevice` is true.

### Phase 2: Battle & Post-Battle Modal Keyboard Navigation

- **`src/composables/ui/useGridKeyboardNav.ts` `[MODIFY]`**:
  - Import `toValue, type MaybeRefOrGetter` from `'vue'` and add optional `confirmOnEnter?: MaybeRefOrGetter<boolean>` (default `true`) to `UseGridKeyboardNavOptions`.
  - Support `e.key === ' '` and (when `toValue(confirmOnEnter ?? true)`) `e.key === 'Enter'` for `onConfirm(selectedIndex.value)`.
  - Update the native button guard to `e.target.closest('button, a[href], [role="button"]:not([data-kb-grid-card="true"])') !== null` so grid cards with `role="button"` (like `InventoryItemCard.vue`) remain confirmable via keyboard.
- **`src/components/modals/PokemonSelectionModal.vue` `[MODIFY]` & `src/components/modals/PokemonSelectionItem.vue` `[MODIFY]`**:
  - Attach `listRef` to `.ps-vertical-list` and inject `isModalTop = inject<Ref<boolean>>('isModalTop', ref(false))`.
  - Wire `useGridKeyboardNav` (`itemCount: computed(() => availablePokemon.value.length)`, `containerRef: listRef`, `cardSelector: '.list-item'`, `isActive: computed(() => props.show && isModalTop.value)`, `confirmOnEnter: () => props.autoConfirm`, `onConfirm: (idx) => { const item = availablePokemon.value[idx]; if (item) toggleSelection(item); }`).
  - When `!props.autoConfirm`, register a `'modal'` handler (priority `11`) for `Enter` (outside `isEditableHotkeyTarget(e.target)` and native buttons) to call `confirm()` when `selectedUids.value.length >= (props.minSelect || 1)` and return `true`.
  - Add `isKbSelected?: boolean` prop to `PokemonSelectionItem.vue`, bind `.is-kb-selected`, and style `outline: 2px solid var(--yellow); outline-offset: -2px;`.
- **`src/components/modals/InventoryModal.vue` `[MODIFY]`, `src/components/modals/inventory/InventoryItemCard.vue` `[MODIFY]`, & `src/components/modals/inventory/InventoryActionMenu.vue` `[MODIFY]`**:
  - Inject `isModalTop = inject<Ref<boolean>>('isModalTop', ref(false))`, attach `gridWrapperRef` to `.inventory-grid-wrapper` (never `<TransitionGroup>`), and wire `useGridKeyboardNav` over `displayedItems` (`itemCount: computed(() => displayedItems.value.length)`, `cardSelector: '.inventory-item-card'`, `isActive: computed(() => props.show && isModalTop.value && !itemActionMenu.value && !quantitySelectionItem.value && !showKeyItemsTab.value)`, `onConfirm: (idx) => { const item = displayedItems.value[idx]; if (item) handleItemClick(item); }`).
  - Add `isKbSelected?: boolean` prop, `data-kb-grid-card="true"`, and `.is-kb-selected` (`outline: 2px solid var(--yellow); outline-offset: 2px;`) to `InventoryItemCard.vue`.
  - In `InventoryActionMenu.vue`: gate the `'modal'` handler (priority `15`) on `props.show && Boolean(props.item)` (since `InventoryActionMenu` wraps its own `<BaseModal>`), track `selectedActionIndex = ref(0)` over visible action buttons (`use`, `sell`, `release`), handle `ArrowUp`/`ArrowDown` + `Space`/`Enter`, and bind `.is-kb-selected`.
- **`src/components/battle/BattleBallPicker.vue` `[MODIFY]`**:
  - Track `selectedBallIndex = ref(0)` (reset to `0` when `isBallMenuOpen` becomes `true`) and `isClosingMenu = ref(false)` (cleared when `closeMenu` completes), register `'battle'` handler (priority `15` when `isBallMenuOpen.value && !isClosingMenu.value`):
    - `ArrowUp`/`ArrowDown` cycle `selectedBallIndex` over `availableBalls` (no-op if `availableBalls.value.length === 0`) and call `scrollIntoView?.({ block: 'nearest' })` on `#battle-ball-option-${ball.id}`.
    - `Space`/`Enter` call `selectBall(ball.id)` if `const ball = availableBalls.value[selectedBallIndex.value]` exists.
    - `Escape` calls `closeMenu()` and returns `true`.
  - Bind `:class="{ 'is-kb-selected': idx === selectedBallIndex }"` on `.ball-option-item` with `outline: 2px solid var(--yellow); outline-offset: -2px;`.
- **`src/components/modals/MoveLearningModal.vue` `[MODIFY]`**:
  - Assign `const props = defineProps<Props>();`, inject `isModalTop`, track `selectedSlot = ref<number>(0)` (`0..3` for the 4 moves, `4` for `#btn-move-learn-cancel`), reset to `0` when `currentData` changes.
  - Register `'modal'` handler (priority `10` when `props.show && !!currentData.value && isModalTop.value`):
    - `1`–`4` immediately call `handleReplace(Number(e.key) - 1)`.
    - `ArrowLeft`/`ArrowRight`/`ArrowUp`/`ArrowDown` move `selectedSlot` across `0..3` (2x2) and `4` (`ArrowDown` from `2`/`3` -> `4`, `ArrowUp` from `4` -> `2`).
    - `Space`/`Enter` call `handleReplace(selectedSlot.value)` for `0..3` or `handleForget()` for `4`.
  - Pass `:is-kb-selected="selectedSlot === Number(index)"` to `BattleMoveSlot` and bind `.is-kb-selected` (`outline: 2px solid var(--yellow)`) on `#btn-move-learn-cancel`.
- **`src/components/evolution/EvolutionDialogInfo.vue` `[MODIFY]` & `src/components/breeding/HatchAnimationModal.vue` `[MODIFY]`**:
  - `EvolutionDialogInfo.vue`: Inject `isModalTop = inject<Ref<boolean>>('isModalTop', ref(true))` (since `EvolutionScene.vue` is rendered inside `ModalHierarchyProvider` via `ModalHost.vue`), register `'modal'` handler (priority `10` when `(props.step === 'final' || props.step === 'cancelled') && isModalTop.value`), calling `emit('close')` on `Space`/`Enter`.
  - `HatchAnimationModal.vue`: Register `'modal'` handler (priority `10` when `props.show`): call `handleContainerClick()` when `stage.value === 'egg'`, and `handleClose()` when `stage.value === 'reveal' || stage.value === 'final'`.
- **`src/components/modals/ConfirmModal.vue` `[MODIFY]` & `src/components/modals/PromptModal.vue` `[MODIFY]`**:
  - `ConfirmModal.vue`: Assign `const props = withDefaults(...)`, inject `isModalTop`, track `selectedAction = ref<'cancel' | 'confirm'>('confirm')` (reset to `'confirm'` when `props.show` becomes `true`), register `'modal'` handler (priority `10` when `props.show && isModalTop.value`): `ArrowLeft`/`ArrowRight` toggle `selectedAction`, `Space`/`Enter` (when `e.target` is not `#cancel-modal-btn` or `#confirm-modal-btn`) execute `handleCancel()` or `handleConfirm()`, bind `.is-kb-selected` (`outline: 2px solid var(--yellow); outline-offset: 2px;`) on `#cancel-modal-btn` / `#confirm-modal-btn`.
  - `PromptModal.vue`: Inject `isModalTop`, register `'modal'` handler (priority `10` when `props.show && isModalTop.value`): `Space`/`Enter` (only when `!isEditableHotkeyTarget(e.target)` and `e.target` is not `#prompt-modal-cancel-btn`) execute `handleConfirm()`.

### Phase 3: Overworld Essentials (`HealModal`, `KantoMmoHudOverlay`)

- **`src/components/modals/HealModal.vue` `[MODIFY]`**:
  - Assign `const props = defineProps<Props>()`, inject `isModalTop`, register `'modal'` handler (priority `10` when `props.show && isModalTop.value`): `Space`/`Enter` (outside `#heal-modal-cancel-btn` / `#heal-modal-primary-btn`) call `handleHeal()` when `cost.value > 0 && !isHealing.value && !healButtonState.value.disabled`.
- **`src/components/adventure/KantoMmoHudOverlay.vue` `[MODIFY]`**:
  - Add `selectedRodIndex = ref(0)` (reset to `0` on open) and register `'overworld'` handler (priority `20` when `isRodPickerOpen.value`): `ArrowUp`/`ArrowDown` move index over `#kanto-rod-picker button`, `Space`/`Enter` click the selected rod button (`Escape` remains handled by `handleGlobalKeydown`).
  - Add `selectedMenuIndex = ref(0)` (reset to `0` on open) and register `'overworld'` handler (priority `20` when `isMenuOpen.value`): collect visible `.mmo-menu-item, .mmo-menu-group-toggle` buttons inside the menu drawer, navigate linearly with `ArrowLeft`/`ArrowUp` (`-1`) and `ArrowRight`/`ArrowDown` (`+1`), `Space`/`Enter` click the highlighted button (`Escape` remains handled by `handleGlobalKeydown`), and apply `.is-kb-selected` (`outline: 2px solid var(--yellow)`).

### Phase 4: Future-Proofing Architectural Shield (`MODAL_KEYBOARD_COVERAGE`) & Tests

- **`src/logic/modals/keyboardCoverage.ts` `[NEW]`**:
  - Export `MODAL_KEYBOARD_COVERAGE: Readonly<Record<ModalRegistryKey, ModalKeyboardCoverageEntry>>` where `ModalKeyboardCoverageEntry` is `{ status: 'supported'; file: string } | { status: 'exempt'; reason: string }` (with `file` as a canonical repo-relative path from project root, e.g. `'src/components/evolution/EvolutionDialogInfo.vue'`).
  - **Supported modals (exact repo-relative `file` paths)**:
    - `BattleSwitch`, `PokemonSelection` (`'src/components/modals/PokemonSelectionModal.vue'`)
    - `Inventory` (`'src/components/modals/InventoryModal.vue'`)
    - `MoveLearning` (`'src/components/modals/MoveLearningModal.vue'`)
    - `Evolution` (`'src/components/evolution/EvolutionDialogInfo.vue'`)
    - `HatchAnimation` (`'src/components/breeding/HatchAnimationModal.vue'`)
    - `Confirm` (`'src/components/modals/ConfirmModal.vue'`)
    - `Prompt` (`'src/components/modals/PromptModal.vue'`)
    - `PokemonCenter`, `HealOverlay` (`'src/components/modals/HealModal.vue'`)
    - `Shop` (`'src/components/modals/ShopModal.vue'`), `BCShop` (`'src/components/modals/BCShopModal.vue'`), `ReputationShop` (`'src/components/modals/ReputationShopModal.vue'`), `WarShop` (`'src/components/modals/war-shop/WarShopModal.vue'`)
  - **Explicitly Exempt modals (with documented `reason`)**:
    - `Settings`, `Profile`, `TrainerProfile`, `Ranking`, `Library`, `Cosmetics`, `DailyLogin`, `Rename`, `PokemonDetail`, `PokedexDetail`, `MoveDetail`, `MoveRelearner`, `MovePpPicker`, `NaturePatch`, `PPUp`, `AbilityPill`, `BottleCapStatPicker`, `StonePicker`, `TeamManagement`, `BoxPokemonMenu`, `BoxMove`, `GlobalMarket`, `BlackMarket`, `Trade`, `BattleReplay`, `Arena`, `PvPChallenge`, `PvPOpponentOffline`, `RankedSeasonReward`, `RankedTournamentDetail`, `Daycare`, `GymDetail`, `IndigoPlateau`, `LeagueCorridor`, `LeagueDraft`, `HallOfFame`, `ClassSelection`, `ClassMissions`, `PassiveTeamEditor`, `FactionChoice`, `SocialCenter`, `FactionWar`, `SessionConflict`, `Fishing`, `Archaeology`, `EncounterSequence`, `DaycareMissions`, `EventMissions`, `EventDetail`, `EventSlotAction`, `EventAutoEnroll`, `RouteSpawns`, `RouteTerritory`, `DebugStackTest`, `DebugWeatherTables` (exempted as non-core/debug/complex management overlays covered in future phases, or Escape-dismissable via `BaseModal`).
- **Tests**:
  - `tests/unit/modals/modalKeyboardCoverage.test.ts` `[NEW]`:
    1. Asserts `Object.keys(MODAL_REGISTRY).sort()` equals `Object.keys(MODAL_KEYBOARD_COVERAGE).sort()`.
    2. Reads each `'supported'` entry's `file` from disk and asserts it contains `useKeyboardRouter` or `useGridKeyboardNav`.
    3. Asserts `KEYBIND_ACTION_IDS` completeness (`DEFAULT_KEYBINDS`, `KEYBIND_ACTION_LABELS`, `KEYBIND_ACTION_CONTEXT`).
  - `tests/unit/stores/uiTouchDevice.test.ts` `[NEW]`: Verifies `isTouchDevice` detection + reactive `change` event and `SettingsModal` hiding `#settings-tab-controls`.
  - `tests/unit/components/modals/battleModalsKeyboard.test.ts` `[NEW]`: Verifies `PokemonSelectionModal` (autoConfirm & multi-select `Space`+`Enter`), `InventoryModal` (`displayedItems` + `InventoryActionMenu`), `BattleBallPicker` (`ArrowUp/Down` + `Space` + `Escape`), and `MoveLearningModal` (`1-4`, `Arrow*`, cancel slot).
  - `tests/unit/components/modals/systemModalsKeyboard.test.ts` `[NEW]`: Verifies `ConfirmModal`, `PromptModal`, `HealModal`, `EvolutionDialogInfo` (`step === 'final'`), and `HatchAnimationModal` (`'egg'` 3 taps -> `'final'` close).
- **DOX & Verification**:
  - `src/logic/modals/AGENTS.md` `[MODIFY]` and `tests/unit/modals/AGENTS.md` `[MODIFY]`.
  - Run `npm run lint`, `npm run auditor`, `npm run test`, `npm run auditor:md`.
