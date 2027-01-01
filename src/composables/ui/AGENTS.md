# Purpose

Manage the logic and assets of ui.

## Ownership

Frontend Developers / Systems Engineers.

## Local Contracts

- Follow standard repository modularity guidelines.
- `useSlotReorder.ts`: Composable managing slot reordering, tap-to-swap lifecycle, in-place replacements, and HTML5 drag-and-drop state without creating empty slots or duplicate entries.
- `useGridKeyboardNav.ts`: Must treat unlaid-out DOM (such as jsdom where all cards share the same `offsetTop` and `offsetLeft`) as a single-column list in `measureColumnCount`, preserving multi-column 2D grid navigation in real browsers without breaking layout-less unit tests.
- `useShopKeyboardNav.ts`: Shared keyboard navigation wiring for shop modals (`ShopModal`, `BCShopModal`, `ReputationShopModal`, `WarShopModal`), encapsulating `Q`/`E` tabs, `PageUp`/`PageDown` categories, search chrome focus, and 2D grid `Arrow*`/`Space` selection.
- `useTooltipPosition.ts`: Composable managing dynamic tooltip anchor coordinates, intelligent flipping (`top`, `bottom`, `left`, `right`), horizontal/vertical edge nudging, and strict viewport max-height calculation (`calculateTooltipMaxHeight`). It accounts for safe edge padding (`PADDING_PX = 15`), trigger spacing (`GAP_PX = 12`), wrapper padding/border chrome (`TOOLTIP_CHROME_VERTICAL_PX = 24`), and scales available screen height by `--app-zoom` before converting to internal CSS dimensions.

## Key Files

- `useBodyClass.ts`: Module implementation.
- [`useElementResizeObserver.ts`](./useElementResizeObserver.ts): ResizeObserver plus window resize/scroll measurement hook with `onWatcherCleanup`.
- `useElementVisibility.ts`: Module implementation.
- `useGameAnnouncer.ts`: Module implementation.
- `useGlobalModalHotkeys.ts`: Global desktop quick-switcher hotkeys registered via `useKeyboardRouter`.
- [`useGridKeyboardNav.ts`](./useGridKeyboardNav.ts): 2D grid keyboard navigation (`Arrow*`, `+`/`-`, `Space`) for shop modals.
- [`useModalChromeKeyboard.ts`](./useModalChromeKeyboard.ts): Modal chrome keyboard navigation (`Q`/`E` tabs, `PageUp`/`PageDown` categories, and `ArrowDown` search input bridge).
- [`useModalSpatialNav.ts`](./useModalSpatialNav.ts): Universal 2D spatial keyboard navigation across all visible interactive controls inside modals.
- [`useShopKeyboardNav.ts`](./useShopKeyboardNav.ts): Shared keyboard navigation wiring for shop modals (`Q`/`E` tabs, `PageUp`/`PageDown` categories, search chrome, and 2D grid selection).
- [`useKeyboardRouter.ts`](./useKeyboardRouter.ts): Context-aware global keyboard router (`editable > modal > battle > overworld`).
- `useGridTransitions.ts`: Module implementation.
- `useGsapTransition.ts`: Module implementation.
- `useInputAnimations.ts`: Module implementation.
- `useMainLayout.ts`: Module implementation.
- `useStatHover.ts`: Module implementation.
- `useVirtualPosition.ts`: Module implementation.
- `useWindowListener.ts`: Module implementation.
- [`useHorizontalScrollFade.ts`](./useHorizontalScrollFade.ts): IntersectionObserver composable driving horizontal edge-fade scroll affordances.
- [`useSlotReorder.ts`](./useSlotReorder.ts): Module implementation.
- [`useTooltipPosition.ts`](./useTooltipPosition.ts): Module implementation.

## Work Guidance

- Ensure clean decoupling and zero-warning type safety.

## Verification

- Run standard validation scripts.

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
