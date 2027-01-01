# Implementation Plan: Universal Spatial Keyboard Navigation Across All Modals

## 1. Scoped Goal

Make **every visible interactive control** (`button`, `a[href]`, `input`, `select`, `textarea`, `[role="button"]`, `[tabindex]:not([tabindex="-1"])`) inside **every modal** (all 69 `MODAL_REGISTRY` modals, all 4 `KantoMmoViewModal` hosted views in `src/views/adventure/KantoMmoViewModal.vue` including `Caja PC`, and `src/components/auth/SessionConflictModal.vue`) reachable via arrow keys and activatable via `Space` / `Enter` on desktop, while staying suppressed on touch/mobile devices.

---

## 2. Non-Negotiable Invariants & Protecting Tests

| #   | Invariant                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Protecting Test                                     |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| 1   | **Universal Spatial Reachability**: Any visible, enabled interactive element inside an active `BaseModal` (or `SessionConflictModal`) is reachable via `ArrowUp/Down/Left/Right` using 2D bounding-box nearest-neighbor scoring, and `[role="button"]` / `[tabindex]` targets activate on `Space`/`Enter`.                                                                                                                                                                    | `tests/unit/composables/useModalSpatialNav.test.ts` |
| 2   | **Editable Boundary Escape & Grid-Edge Sync**: `<input>` / `<textarea>` / `<select>` exit spatially on boundary arrows without breaking text editing; `useGridKeyboardNav` returns `false` and focuses the current card at grid edges (`ArrowLeft` col 0, `ArrowRight` last col, `ArrowUp` row 0 without `onReachTop`, `ArrowDown` last row), clears `selectedIndex` (`-1`) when focus leaves the grid to avoid dual highlights, and syncs `selectedIndex` on card `focusin`. | `tests/unit/composables/useModalSpatialNav.test.ts` |
| 3   | **Zero `exempt` Coverage Gaps & Desktop-Only Ring**: Every modal in `MODAL_REGISTRY`, `src/views/adventure/KantoMmoViewModal.vue`, and `src/components/auth/SessionConflictModal.vue` is verified by `modalKeyboardCoverage.test.ts` (zero `'exempt'` entries), and `.is-kb-selected` is hidden when `uiStore.isTouchDevice` or `@media (hover: none) and (pointer: coarse)`.                                                                                                 | `tests/unit/modals/modalKeyboardCoverage.test.ts`   |

---

## 3. Compliance Section

- **`@/architecture`**: Single shared `useModalSpatialNav` composable mounted in `BaseModal.vue` (priority `1` below specialized handlers `10`/`11`), zero per-modal duplication.
- **`@/project-standards`**: `var(--yellow)` focus contrast, `@media (hover: none) and (pointer: coarse)` + `!uiStore.isTouchDevice` mobile suppression.
- **`@/domain-type-first`**: Exported `SpatialDirection` (`'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'`) and `ModalKeyboardCoverageEntry` (`via: 'BaseModal' | 'custom'`) without `any` or `'exempt'` bypasses.
- **`npm run auditor`**: Pass `npm run lint`, `npm run auditor:md`, and targeted Vitest suites.

---

## 4. Phased Execution Plan

### Phase 1: Universal Spatial Navigation Engine (`useModalSpatialNav`)

- **`src/composables/ui/useModalSpatialNav.ts` `[NEW]`**:
  - Export `SPATIAL_DIRECTIONS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'] as const;` and `export type SpatialDirection = (typeof SPATIAL_DIRECTIONS)[number];`.
  - Export `UseModalSpatialNavOptions`: `{ panelRef: Ref<HTMLElement | null>; isActive: Ref<boolean>; context?: RoutableKeyboardContext }`, returning `void`.
  - Query visible, enabled interactive candidates inside `panelRef.value` matching:
    `button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [role="button"]:not([aria-disabled="true"]), [tabindex]:not([tabindex="-1"]):not(:disabled)`
    filtered by `rect.width > 0 && rect.height > 0`, `getComputedStyle(el).visibility !== 'hidden'`, and `!el.closest('[aria-hidden="true"], [inert]')`.
  - **Initial focus & origin rule**:
    - If `candidates.length === 0`, return `false`.
    - Determine the spatial search origin: (1) if `document.activeElement` is a candidate inside `panelRef.value`, use it; (2) else if `highlightedEl` or `panelRef.value.querySelector<HTMLElement>('.is-kb-selected')` exists inside `panelRef.value`, use its `getBoundingClientRect()` as origin (so non-focusable Vue grid cards like `.shop-item-card` still escape spatially into sidebars/sub-buttons); (3) else focus `candidates[0]` directly and return `true`.
  - **2D Nearest-Neighbor Scoring**: From the origin element's `getBoundingClientRect()` center `(cx, cy)` to candidate center `(tx, ty)`, filter strict half-plane (`ArrowRight`: `tx > cx`, `ArrowLeft`: `tx < cx`, `ArrowDown`: `ty > cy`, `ArrowUp`: `ty < cy`) and pick the minimum `primaryAxisDist + orthogonalDist * 2.5`. Return `false` if no half-plane candidate matches.
  - Register on `useKeyboardRouter()` under `options.context ?? 'modal'` at **`SPATIAL_NAV_PRIORITY = 1`** (below `useGridKeyboardNav` `10` and `useModalChromeKeyboard` `11`):
    - Return `false` immediately if `!options.isActive.value || uiStore.isTouchDevice`.
    - On `Arrow*`, if a best candidate is found, focus it, update `highlightedEl` (adding `.is-kb-selected` and clearing the previous `highlightedEl` only when it is not a Vue-managed grid card `[data-kb-grid-card="true"], .shop-item-card, .bc-shop-item-card, .rep-shop-item-card, .war-shop-item-card, .inventory-item-card`), call `best.scrollIntoView?.({ block: 'nearest' })`, and return `true`.
    - On `Space` / `Enter` when `document.activeElement` is a non-native `[role="button"]` or `[tabindex]` element inside `panelRef.value` (not `BUTTON`, `A`, `INPUT`, `SELECT`, `TEXTAREA`), call `el.click()` and return `true`.
  - Attach a direct `useWindowListener('keydown', ...)` for editable elements (`INPUT`, `TEXTAREA`, `SELECT`) inside `panelRef.value` when `options.isActive.value && !uiStore.isTouchDevice`:
    - Return immediately if `e.ctrlKey || e.metaKey || e.altKey || e.repeat`.
    - Skip if `e.target.dataset.chromeSearch === 'true'` and `e.key` is `'ArrowDown'` or `'ArrowRight'` (so `useModalChromeKeyboard` retains precedence on `searchInputSelector`).
    - `<input>`: `ArrowUp`/`ArrowDown` exits spatially; `ArrowLeft`/`ArrowRight` exit spatially when `selectionStart === null || selectionEnd === null` (except `type === 'range'`, which keeps native slider stepping) or at caret boundaries (`0`/`0` for `ArrowLeft`, `value.length`/`value.length` for `ArrowRight`).
    - `<textarea>`: `ArrowLeft` at `0/0`, `ArrowRight` at `length/length`, `ArrowUp` on first line (no `\n` before `selectionStart`), `ArrowDown` on last line (no `\n` after `selectionEnd`).
    - `<select>`: `ArrowLeft`/`ArrowRight` exits spatially.
    - Call `e.preventDefault()` **only** when a spatial candidate is found and focused; otherwise return without preventing default.
  - Track `highlightedEl: HTMLElement | null` and clear `.is-kb-selected` (skipping Vue-managed grid cards) on `pointerdown` and whenever `options.isActive.value` becomes `false` or `uiStore.isTouchDevice` becomes `true`.
- **`src/composables/ui/useModalChromeKeyboard.ts` `[MODIFY]`**:
  - Add a `watchEffect` (with `onWatcherCleanup`) that queries `options.containerRef.value?.querySelector<HTMLElement>(options.searchInputSelector)` when `options.searchInputSelector` is provided and sets `input.dataset.chromeSearch = 'true'` (removing it on cleanup).

### Phase 2: Mount in `BaseModal.vue`, Grid-Edge Escape, `SessionConflictModal` & `Caja PC`

- **`src/components/common/BaseModal.vue` `[MODIFY]`**:
  - Inject `isModalTop = inject<Ref<boolean> | null>('isModalTop', null)` and compute `resolvedIsTop = computed(() => (isModalTop ? isModalTop.value : (activeEntry.value?.isActiveTop ?? true)))` using `activeEntry` from `useBaseModalStackBridge`.
  - Mount `useModalSpatialNav({ panelRef, isActive: computed(() => isSurfaceRendered.value && !isClosing.value && resolvedIsTop.value) })`.
- **`src/composables/ui/useKeyboardRouter.ts` `[MODIFY]`**:
  - In `resolveActiveContext`, treat `[data-hosted-view]` OR `[data-modal-spatial-root]` in the DOM as `'modal'` context so standalone spatial-nav dialogs (`SessionConflictModal`) receive `'modal'` events even outside `ModalsManager`.
- **`src/composables/ui/useGridKeyboardNav.ts` `[MODIFY]`**:
  - Add `if (selectedIndex.value < 0) return false;` at the top of `useGridKeyboardNav`'s registered handler so when focus is outside the grid (`selectedIndex === -1`), `useModalSpatialNav` handles all `Arrow*` / `Space` / `Enter` keys cleanly.
  - On grid edges (`ArrowLeft` when `selectedIndex.value % cols === 0`, `ArrowRight` when `(selectedIndex.value + 1) % cols === 0 || selectedIndex.value === total - 1`, `ArrowUp` when `selectedIndex.value < cols && !onReachTop`, `ArrowDown` when `selectedIndex.value + cols >= total`): focus the current card (`cards[selectedIndex.value]?.focus?.()`) and return `false` so `useModalSpatialNav` (`priority = 1`) moves focus into adjacent sidebars, inspector panels, tabs, or filters.
  - Add a `useWindowListener('focusin', ...)` when `isActive.value`: if focus lands on a card inside `containerRef.value`, sync `selectedIndex.value` to that card's index; if `e.target instanceof HTMLElement`, `!containerRef.value?.contains(e.target)`, `e.target.closest('.base-modal-card, [data-modal-spatial-root]') !== null`, and `e.target.matches('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [role="button"]:not([aria-disabled="true"]), [tabindex]:not([tabindex="-1"]):not(:disabled)')` (excluding `tabindex="-1"` dialog roots), set `selectedIndex.value = -1` to prevent dual highlights.
- **`src/components/box/BoxPokemonCard.vue` `[MODIFY]`**:
  - Add `data-kb-grid-card="true"` on `#box-pokemon-card-div-1` so `useGridKeyboardNav` handles arrow keys when a `BoxPokemonCard` has DOM focus.
- **`src/components/auth/SessionConflictModal.vue` `[MODIFY]`**:
  - Capture `const props = withDefaults(defineProps<Props>(), { show: false });`, move `v-if="props.show"` to `<div v-if="props.show" ref="dialogRef" role="dialog" aria-modal="true" data-modal-spatial-root="true">` (removing `v-if="show"` from `<PVLoadingOverlay>`), inject `isModalTop` (`ref(true)` fallback), and mount `useModalSpatialNav({ panelRef: dialogRef, isActive: computed(() => props.show && isModalTop.value) })`.
- **`src/styles/components/_modals.scss` `[MODIFY]`**:
  - Add shared focus ring:

    ```scss
    .base-modal-card
      .is-kb-selected:not(.shop-item-card):not(.bc-shop-item-card):not(.rep-shop-item-card):not(
        .war-shop-item-card
      ):not(.box-pokemon-card),
    [data-modal-spatial-root] .is-kb-selected {
      outline: 2px solid var(--yellow);
      outline-offset: 2px;

      @media (hover: none) and (pointer: coarse) {
        outline: none;
      }
    }
    ```

### Phase 3: Remove `exempt` Bypass & Enforce Universal Coverage

- **`src/logic/modals/keyboardCoverage.ts` `[MODIFY]`**:
  - Replace `ModalKeyboardCoverageEntry` union with:

    ```ts
    export type ModalKeyboardCoverageEntry =
      | { readonly status: 'supported'; readonly via: 'custom'; readonly file: string }
      | { readonly status: 'supported'; readonly via: 'BaseModal'; readonly file: string };
    ```

  - Convert all former `'exempt'` entries in `MODAL_KEYBOARD_COVERAGE` to `{ status: 'supported', via: 'BaseModal', file: ... }`, except `SessionConflict` which is `{ status: 'supported', via: 'custom', file: 'src/components/auth/SessionConflictModal.vue' }`.
- **`tests/unit/modals/modalKeyboardCoverage.test.ts` `[MODIFY]`**:
  - Assert zero `'exempt'` entries in `MODAL_KEYBOARD_COVERAGE`.
  - Assert `src/components/common/BaseModal.vue` wires `useModalSpatialNav` and `src/views/adventure/KantoMmoViewModal.vue` renders `<BaseModal`.
  - For `via === 'custom'`, assert `entry.file` wires `useKeyboardRouter`, `useGridKeyboardNav`, `useModalChromeKeyboard`, or `useModalSpatialNav`.
  - For `via === 'BaseModal'`, assert `source.includes('BaseModal')` (any modal delegating `BaseModal` or custom keyboard nav to a child component without importing `BaseModal` directly is classified as `via: 'custom'` pointing to the interactive component file).

### Phase 4: Tests, DOX & Verification

- **`tests/unit/composables/useModalSpatialNav.test.ts` `[NEW]`**:
  - Test 2D nearest-neighbor navigation across multi-column panels (left sidebar ↔ center grid ↔ right inspector ↔ top tabs ↔ bottom tags), initial-focus `ArrowDown` selecting `candidates[0]`, `<input>`/`<select>` boundary escape, `[role="button"]` `Space`/`Enter` activation, touch suppression (`uiStore.isTouchDevice = true`), and `BoxView` grid-edge escape into `EQUIPO` and `INSPECTOR` with `selectedIndex` sync (`-1` when outside grid).
- **DOX Updates**: Update `src/composables/ui/AGENTS.md` `[MODIFY]` and `tests/unit/composables/AGENTS.md` `[MODIFY]`.
- **Verification**: Run `npm run lint`, `npm run auditor:md`, and Vitest suites (`tests/unit/composables/useModalSpatialNav.test.ts`, `tests/unit/modals/modalKeyboardCoverage.test.ts`, `tests/unit/components/modals/shopModalsKeyboard.test.ts`, `tests/unit/composables/useModalChromeKeyboard.test.ts`), plus live Chromium verification on `Caja PC` (`EQUIPO` ↔ `BoxGrid` ↔ `INSPECTOR` ↔ `ETIQUETAS` ↔ `BoxTabs`) and `Poké Market`.
