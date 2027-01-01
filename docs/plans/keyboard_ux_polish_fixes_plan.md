# Implementation Plan: Keyboard UX Polish & Universal Modal Navigation

## 1. Scoped Goal

Resolve all 6 manual-QA keyboard UX issues across overworld, battle, and **every** interactive modal:

1. **Orbit Route Cycling (`AdventureOrbitNav.vue`)**: Cycle through all routes in the same cardinal direction (`groupButtons`, including locked routes so multi-route directions never get stuck on a single unlocked route).
2. **Universal Modal Tabs (`Q`/`E`), Categories & Search Focus (`useModalChromeKeyboard`)**:
   - Add `Q` / `E` main-tab switching with visible `[Q]` / `[E]` `<kbd class="modal-tab-keycap">` badges (desktop only, hidden on touch) across `InventoryModal`, `ShopModal`, `BCShopModal`, `ReputationShopModal`, `WarShopModal`, and `SettingsModal`.
   - Allow `ArrowUp` from row 0 (or an empty filtered grid) via `useGridKeyboardNav`'s `onReachTop` to focus the modal's search `<input>`, and `ArrowDown` inside that `<input>` to blur and return to the grid/list, plus `PageUp`/`PageDown` to cycle `UnifiedSidebar` categories.
3. **Pokéball Keycap Badge (`BattleBallPicker.vue`)**: Always show `[E]` (or configured `battle_ball` keybind) on `.catch-btn-wrapper` on desktop regardless of ball variety count.
4. **Battle Finish Keycap Badge (`BattleFinishOverlay.vue`)**: Show `[ESPACIO]` `<kbd class="finish-keycap-badge">` on the primary confirm button (`#kanto-continue-hunt-btn`, `#start-encounter-btn`, or `#exit-battle-btn`).
5. **Shop Selection Ring Visibility (`src/styles/components/_shop_cards.scss`)**: Move `.is-kb-selected` from `src/styles/components/_shop.scss` (where Vue scoped CSS prevented it from matching child card roots) into `src/styles/components/_shop_cards.scss` (shared by `ShopItemCard`, `BCShopItemCard`, `ReputationShopItemCard`, `WarShopItemCard`) using `outline-offset: -2px` so `overflow` never clips it.
6. **Tienda de Bicis Voucher-Only (`src/data/world/kantoQuests.ts`)**: Remove the `₽1.000.000` (`KANTO_BICYCLE_PRICE` / `alternativePriceMoney`) cash-purchase joke from `cerulean_bicycle` so the Cerulean Bike Shop only grants the Bicycle when the player delivers the `bike_voucher` quest ticket.

---

## 2. Non-Negotiable Invariants & Protecting Tests

| #   | Invariant                                                                                                                                                                                                                                                                                                                                                                                                               | Protecting Test                                                      |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| 1   | **All-Route Cardinal Cycling**: Pressing `ArrowUp/Down/Left/Right` cycles through every route in `groupButtons` (including locked routes), while `Space` only travels when `!target.isLocked` and notifies `getButtonTitle(target)` when locked.                                                                                                                                                                        | `tests/unit/components/adventure/AdventureOrbitNav.keyboard.test.ts` |
| 2   | **Universal Modal Tabs (`Q`/`E`), Categories & Search Bridge**: In all tabbed/searchable modals (`InventoryModal`, `ShopModal`, `BCShopModal`, `ReputationShopModal`, `WarShopModal`, `PokemonSelectionModal`, `SettingsModal`), `Q`/`E` cycles tabs, `PageUp`/`PageDown` cycles categories, `ArrowUp` from row 0 (or empty grid) focuses search input, and `ArrowDown` from search input blurs back to grid index `0`. | `tests/unit/composables/useModalChromeKeyboard.test.ts`              |
| 3   | **Scoped Visual Selection & Desktop-Only Badges**: Every shop card (`ShopItemCard`, `BCShopItemCard`, `ReputationShopItemCard`, `WarShopItemCard`), `BattleBallPicker`, `BattleFinishOverlay`, and modal tabs render `.is-kb-selected` / `<kbd>` cues on desktop and hide them when `uiStore.isTouchDevice` is true.                                                                                                    | `tests/unit/components/modals/shopModalsKeyboard.test.ts`            |
| 4   | **Tienda de Bicis Voucher-Only**: `cerulean_bicycle` (`cerulean_bike_shop`) is only completable with `bike_voucher`, never via `₽1.000.000` cash.                                                                                                                                                                                                                                                                       | `tests/unit/world/kantoQuestEngine.test.ts`                          |

---

## 3. Compliance Section

- **`@/architecture`**: Single shared `useModalChromeKeyboard` composable (`useKeyboardRouter` `'modal'` context + targeted `ArrowDown` listener for search input), shared `getOrderedSidebarCategories` helper, and `onReachTop` hook in `useGridKeyboardNav.ts`.
- **`@/project-standards`**: `var(--yellow)` focus contrast, `@media (hover: none) and (pointer: coarse) { display: none; }` + `!uiStore.isTouchDevice` mobile suppression.
- **`@/domain-type-first`**: Typed `UseModalChromeKeyboardOptions` and `BagMainTab` / `SettingsTabId` unions without naked `any` or `Record<string, ...>`.
- **`npm run auditor`**: Pass `npm run lint`, `npm run auditor:md`, and targeted Vitest suites.

---

## 4. Phased Execution Plan

### Phase 1: Orbit Cycling & Battle Keycap Badges

- **`src/components/adventure/AdventureOrbitNav.vue` `[MODIFY]`**:
  - In `registerKeyboardHandler('overworld', ...)`, replace `const selectable = groupButtons.filter((b) => !b.isLocked); const pool = selectable.length > 0 ? selectable : groupButtons;` with `const pool = groupButtons;` so pressing the same arrow key cycles across all routes in that cardinal direction (even when one is locked).
  - In the `Space` handler, keep blocking travel when `!target || target.isLocked` and add `if (target?.isLocked) uiStore.notify(getButtonTitle(target), '🔒');` (using the existing `uiStore` in `AdventureOrbitNav.vue`) before returning `true`.
- **`src/components/battle/BattleBallPicker.vue` `[MODIFY]`**:
  - Import `useHudLayoutStore` and compute `ballKeyLabel` from `hudLayout.keybinds.battle_ball` (`key === ' ' ? 'ESPACIO' : key.toUpperCase()`).
  - Render `<kbd v-if="!uiStore.isTouchDevice" class="battle-ball-keycap">{{ ballKeyLabel }}</kbd>` inside `.catch-btn-wrapper` as a sibling of `#battle-catch-ball-btn` (NOT inside `#battle-catch-ball-btn`, because `.btn-catch-ball` has `overflow: hidden` which would clip a corner badge).
  - Style `.battle-ball-keycap` in `<style scoped lang="scss">` (`position: absolute; bottom: -4px; right: -4px; pointer-events: none; z-index: 2; padding: 2px 5px; border: 1px solid var(--yellow); border-radius: 4px; background: Rgb(15 23 42 / 92%); color: var(--yellow); font-size: var(--font-9); font-weight: 700;`, plus `@media (hover: none) and (pointer: coarse) { display: none; }`).
- **`src/components/battle/BattleFinishOverlay.vue` `[MODIFY]`**:
  - Define a new `computed<boolean>`:

    ```ts
    const shouldShowExitAsPrimary = computed(
      () =>
        !(battleStore.isSearching && battleStore.state?.wasSearching !== false) &&
        (battleStore.isReadyToExit || props.isRewardsWait)
    );
    ```

    so when `#start-encounter-btn` is visible, `[ESPACIO]` appears only on `#start-encounter-btn` (matching `Space` handler priority); otherwise it appears on `#exit-battle-btn`.

  - Render `<kbd v-if="!uiStore.isTouchDevice" class="finish-keycap-badge">ESPACIO</kbd>` inside `#kanto-continue-hunt-btn`, `#start-encounter-btn`, and `#exit-battle-btn` (`v-if="!uiStore.isTouchDevice && shouldShowExitAsPrimary"`).
  - Style `.finish-keycap-badge` in `<style scoped lang="scss">` (`margin-left: 8px; padding: 2px 6px; border: 1px solid Rgb(250 204 21 / 60%); border-radius: 4px; background: Rgb(15 23 42 / 80%); color: var(--yellow); font-size: var(--font-9); font-weight: 700;`, plus `@media (hover: none) and (pointer: coarse) { display: none; }`).

- **`src/data/world/kantoQuests.ts` `[MODIFY]`**:
  - Remove `export const KANTO_BICYCLE_PRICE = 1_000_000;` and `alternativePriceMoney: KANTO_BICYCLE_PRICE` from `cerulean_bicycle`.
  - Update `cerulean_bicycle.description` to `'Canjeá tu Vale por una Bici en la Tienda de Bicis de Ciudad Celeste (se consume el vale).'` and `missingHint` to `'Necesitás el Vale por una Bici (Club de Fans de Ciudad Carmín).'`.

### Phase 2: Universal Modal Chrome (`Q`/`E` Tabs, Categories & Search Input Bridge)

- **`src/logic/inventory/sidebarCategories.ts` `[NEW]`**:
  - Extract the ordered category list builder from `UnifiedSidebar.vue` into `getOrderedSidebarCategories(mainTab: BagMainTab, availableCategories?: string[]): readonly SidebarCategoryItem[]` (`{ id: string; label: string; icon: string }`).
  - Update `src/components/common/UnifiedSidebar.vue` `[MODIFY]` to import and call `getOrderedSidebarCategories(props.mainTab, props.availableCategories)`.
- **`src/composables/ui/useGridKeyboardNav.ts` `[MODIFY]`**:
  - Add optional `onReachTop?: () => void` to `UseGridKeyboardNavOptions`.
  - Handle `e.key === 'ArrowUp'` **before** `if (total <= 0) return false;` **only when `onReachTop` is provided**: if `onReachTop && (total <= 0 || selectedIndex.value < cols)`, invoke `onReachTop()`, prevent default, and return `true`.
  - Expose `resetSelection(): void` (sets `selectedIndex.value = 0`, consistent with `watch(itemCount)`).
- **`src/composables/ui/useModalChromeKeyboard.ts` `[NEW]`**:
  - Export `UseModalChromeKeyboardOptions`:

    ```ts
    export interface UseModalChromeKeyboardOptions {
      isActive: Ref<boolean>;
      containerRef: Ref<HTMLElement | null>;
      searchInputSelector?: string;
      onPrevTab?: () => void;
      onNextTab?: () => void;
      onPrevCategory?: () => void;
      onNextCategory?: () => void;
      onReturnToGrid?: () => void;
    }
    ```

  - Register a `'modal'` handler (priority `9`, below grid `10`) with `useKeyboardRouter`:
    - Return `false` immediately if `!options.isActive.value`, and return `false` whenever the matching callback for the pressed key is `undefined` (so modals without tabs like `PokemonSelectionModal` do not swallow `Q`/`E`).
    - `q` / `e` (case-insensitive): invoke `onPrevTab ?? onPrevCategory` / `onNextTab ?? onNextCategory` when defined and return `true`.
    - `PageUp` / `PageDown`: invoke `onPrevCategory` / `onNextCategory` when defined and return `true`.
  - **Direct `ArrowDown` listener for focused search `<input>`**: Because `useKeyboardRouterMount()` returns early whenever `isEditableHotkeyTarget(e.target)` is `true`, register a dedicated `useWindowListener('keydown', ...)` in `useModalChromeKeyboard` that checks `options.isActive.value && options.searchInputSelector && e.key === 'ArrowDown' && e.target instanceof HTMLElement && e.target.matches(options.searchInputSelector) && (options.containerRef.value?.contains(e.target) ?? false)`. When matched, call `e.preventDefault()`, `e.target.blur()`, and `options.onReturnToGrid?.()`.
  - Return `{ focusSearchInput: () => void }` which queries `containerRef.value?.querySelector<HTMLInputElement>(searchInputSelector)` and calls `.focus()` when present.
- **Wire `modalContainerRef` (modal root, NOT grid wrapper) + `useModalChromeKeyboard` + `[Q]`/`[E]` `<kbd class="modal-tab-keycap">` across ALL Modals**:
  - `src/components/modals/InventoryModal.vue` `[MODIFY]`:
    - Add `ref="modalContainerRef"` on `.inventory-modal-container`.
    - Add `isChromeActive = computed(() => props.show && isModalTop.value && !itemActionMenu.value && !quantitySelectionItem.value)` (keeps `Q`/`E` working even when `showKeyItemsTab` is `true`).
    - When `!battleMode`, `Q`/`E` cycles `['productos', 'materiales', 'key_items']` (`activeMainTab` + `showKeyItemsTab`); `PageUp`/`PageDown` (guarded by `!showKeyItemsTab.value`) cycles `getOrderedSidebarCategories(activeMainTab.value)` modulo length; `onReturnToGrid` calls `resetSelection()`. In `battleMode`, `Q`/`E` and `PageUp`/`PageDown` are no-ops, while `ArrowUp`/`ArrowDown` bridges to `.premium-search-input`.
    - Render `<kbd v-if="!uiStore.isTouchDevice" class="modal-tab-keycap">Q</kbd>` / `E` beside the main tabs (`!battleMode`).
  - `src/components/modals/ShopModal.vue` `[MODIFY]`:
    - Add `ref="modalContainerRef"` on `.shop-modal-container`; `searchInputSelector: '.shop-search-bar'`; `Q`/`E` toggles `'productos'` / `'materiales'` with `[Q]`/`[E]` `<kbd class="modal-tab-keycap">` badges; `PageUp`/`PageDown` cycles `getOrderedSidebarCategories(activeMainTab.value, availableCategories.value)`; `onReachTop: focusSearchInput`; `onReturnToGrid: resetSelection`.
  - `src/components/modals/BCShopModal.vue` `[MODIFY]`:
    - Same wiring as `ShopModal.vue` (`modalContainerRef` on `.shop-modal-container`, `searchInputSelector: '.shop-search-bar'`, `Q`/`E` `'productos'`/`'materiales'` + `[Q]`/`[E]` badges, `PageUp`/`PageDown`, `onReachTop` / `onReturnToGrid`).
  - `src/components/modals/ReputationShopModal.vue` `[MODIFY]`:
    - Add `ref="modalContainerRef"` on `.shop-modal-container`; `searchInputSelector: '.shop-search-bar'`; `Q`/`E` and `PageUp`/`PageDown` cycle categories; `onReachTop: focusSearchInput`; `onReturnToGrid: resetSelection`.
  - `src/components/modals/war-shop/WarShopModal.vue` `[MODIFY]`:
    - Add `ref="modalContainerRef"` on `.shop-modal-container`; `searchInputSelector: '.shop-search-bar'`; `Q`/`E` and `PageUp`/`PageDown` cycle categories; `onReachTop: focusSearchInput`; `onReturnToGrid: resetSelection`.
  - `src/components/modals/PokemonSelectionModal.vue` `[MODIFY]`:
    - Add `ref="modalContainerRef"` on `.selection-container`; `searchInputSelector: '#pokemon-selection-filters-input-searchquery'`; `onReachTop: focusSearchInput`; `onReturnToGrid: resetSelection`.
  - `src/components/modals/SettingsModal.vue` `[MODIFY]`:
    - Capture `const props = withDefaults(defineProps<Props>(), { show: false });`, add `const isModalTop = inject<Ref<boolean>>('isModalTop', ref(false));`, and add `ref="modalContainerRef"` on `.settings-container`.
    - Define `visibleTabs = computed<SettingsTabId[]>(() => uiStore.isTouchDevice ? ['general', 'hud', 'audio'] : ['general', 'hud', 'audio', 'controls'])`.
    - Wire `useModalChromeKeyboard` with `isActive: computed(() => props.show && isModalTop.value && capturingAction.value === null)` and `onPrevTab`/`onNextTab` cycling `visibleTabs.value` modulo length.
    - Render `[Q]`/`[E]` `<kbd v-if="!uiStore.isTouchDevice" class="modal-tab-keycap">` badges flanking `.settings-tabs`.

### Phase 3: Shared Shop Card `.is-kb-selected` & `.modal-tab-keycap` Styling (SSoT)

- **`src/styles/core/mixins/_shop-standards.scss` `[MODIFY]`**:
  - Define `@mixin modal-tab-keycap` (forwarded automatically via `src/styles/core/_mixins.scss`, including `@media (hover: none) and (pointer: coarse) { display: none; }`).
- **`src/styles/components/_shop.scss` `[MODIFY]`**:
  - Remove the broken `.shop-item-card, .bc-shop-item-card, .rep-shop-item-card, .war-shop-item-card { &.is-kb-selected { ... } }` block (lines 273–281) and add `.modal-tab-keycap { @include modal-tab-keycap; }` (imported by `ShopModal`, `BCShopModal`, `ReputationShopModal`, `WarShopModal`).
- **`src/components/modals/InventoryModal.styles.scss` `[MODIFY]` & `src/components/modals/SettingsModal.vue` `[MODIFY]`**:
  - Add `.modal-tab-keycap { @include modal-tab-keycap; }` so `<kbd class="modal-tab-keycap">` is styled and hidden on touch inside `InventoryModal` and `SettingsModal` as well.
- **`src/styles/components/_shop_cards.scss` `[MODIFY]`**:
  - Add `&.is-kb-selected` inside `%shop-card-unified-base` (and on `.shop-item-card, .bc-shop-item-card, .rep-shop-item-card, .war-shop-item-card` if any card does not extend `%shop-card-unified-base`):

    ```scss
    &.is-kb-selected {
      outline: 2px solid var(--yellow);
      outline-offset: -2px;
      box-shadow: 0 0 12px Rgb(250 204 21 / 45%);
    }
    ```

    so all 4 shop card components (`ShopItemCard`, `BCShopItemCard`, `ReputationShopItemCard`, `WarShopItemCard`) inherit the scoped highlight without duplicating `<style scoped>` blocks.

### Phase 4: Tests, DOX & Verification

- **`tests/unit/composables/useModalChromeKeyboard.test.ts` `[NEW]`**:
  - `Q`/`E` invokes `onPrevTab`/`onNextTab` (or falls back to category callbacks) when `isActive` is true and outside editable inputs.
  - `Q`/`E`/`PageUp`/`PageDown` are blocked when `isEditableHotkeyTarget` is true.
  - `ArrowDown` inside `searchInputSelector` blurs the input and invokes `onReturnToGrid` (even though `useKeyboardRouter` ignores editable targets).
  - `useGridKeyboardNav` invokes `onReachTop` on `ArrowUp` at row 0 AND when `itemCount === 0`.
- **`tests/unit/components/modals/shopModalsKeyboard.test.ts` `[NEW]`**:
  - `InventoryModal`: `Q`/`E` cycles `productos` -> `materiales` -> `key_items` -> `productos`, `ArrowUp` focuses `.premium-search-input`, `ArrowDown` blurs back, `battleMode` hides tab badges and disables `Q`/`E`.
  - `ShopModal`, `BCShopModal`, `ReputationShopModal`, `WarShopModal`: `Q`/`E` tab/category switching, `ArrowUp`/`ArrowDown` search bridge, and `.is-kb-selected` class propagation to card roots.
  - `PokemonSelectionModal`: `ArrowUp` from index 0 focuses `#pokemon-selection-filters-input-searchquery`, `ArrowDown` blurs back.
  - `SettingsModal`: `Q`/`E` cycles tabs, skips `'controls'` on touch, suppresses tab switch while `capturingAction !== null`, hides `<kbd>` on touch.
  - `BattleBallPicker` & `BattleFinishOverlay`: `<kbd>` badge visibility on desktop (`!isTouchDevice`), hidden when `isTouchDevice` is true, custom `battle_ball` keybind reflection, and `shouldShowExitAsPrimary` exclusivity on `#start-encounter-btn` vs `#exit-battle-btn`.
- **`tests/unit/components/adventure/AdventureOrbitNav.keyboard.test.ts` `[MODIFY]`**:
  - Verify arrow key cycles through locked + unlocked routes in `groupButtons`, and `Space` on a locked route calls `uiStore.notify(...)` without traveling.
- **`tests/unit/world/kantoQuestEngine.test.ts` `[MODIFY]`**:
  - Remove `KANTO_BICYCLE_PRICE` import and replace the `'allows buying Bicycle directly for ₽1,000,000 without voucher'` test with `'requires bike_voucher even with ₽1,000,000+ (no cash alternative)'` asserting `canCompleteKantoQuest('cerulean_bicycle', ...).eligible === false` without `bike_voucher`.
- **DOX Updates**: Update `src/composables/ui/AGENTS.md` `[MODIFY]`, `src/logic/inventory/AGENTS.md` `[MODIFY]`, `tests/unit/composables/AGENTS.md` `[MODIFY]`, and `tests/unit/components/modals/AGENTS.md` `[MODIFY]`.
- **Verification**: Run `npm run lint`, `npm run auditor:md`, and `npm run test:unit` (all targeted keyboard/modal/battle/orbit suites).
