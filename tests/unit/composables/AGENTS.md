# Purpose

Unit tests for Vue composition functions and reactive composable helpers.

## Ownership

Frontend Developers / State Architects.

## Local Contracts

- Test reactive helpers, box filter predicates, and UI state composables under jsdom.
- `test_box_filter_predicates.spec.ts`: Unit tests verifying pure predicates for IV/EV/tags/friendship box filtering.
- `composable_helpers_suite.spec.ts`: Unit tests verifying pure helpers, date parsing, schedule window formatting, category icons, and sub-competition metric titles.
- [`useModalChromeKeyboard.test.ts`](./useModalChromeKeyboard.test.ts): Unit tests verifying `useModalChromeKeyboard` and `useGridKeyboardNav` search input bridge (`Q`/`E`, `PageUp`/`PageDown`, `ArrowUp`/`ArrowDown`).
- [`useModalSpatialNav.test.ts`](./useModalSpatialNav.test.ts): Unit tests verifying 2D spatial modal navigation, editable boundary escape, `role="button"` activation, and grid-edge escape.
- [`useGridKeyboardNav.test.ts`](./useGridKeyboardNav.test.ts): Unit tests verifying 2D grid keyboard navigation (`Arrow*`, `+`/`-`, `Space`).
- [`useKeyboardRouter.test.ts`](./useKeyboardRouter.test.ts): Unit tests verifying context-aware global keyboard routing (`editable > modal > battle > overworld`).

## Work Guidance

- Adhere to domain-type-first contracts without loose any/unknown or naked strings.
- Maintain high cohesion, low complexity, and test coverage across all module modifications.

## Verification

- Run `npm run test` to verify composable unit tests.

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
