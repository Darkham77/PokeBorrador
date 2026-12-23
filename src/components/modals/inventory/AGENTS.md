# Purpose

Helper components, item grid cells, and search views for the inventory modal interface.

## Ownership

Frontend Developers.

## Local Contracts

- Must support responsive rendering for inventory categories (e.g. items, berries, key items).

- [`InventoryKeyItemsGrid.vue`](./InventoryKeyItemsGrid.vue): Module implementation.
- `InventoryActionMenu.vue`: Module implementation.
- `InventoryControls.vue`: Module implementation.
- `InventoryItemCard.vue`: Module implementation.
- `InventoryQuantityModal.vue`: Module implementation.

## Work Guidance

- Adhere to domain-type-first contracts without loose any/unknown or naked strings.
- Maintain high cohesion, low complexity, and test coverage across all module modifications.

## Verification

- Run fast lint suite: `npm run lint`
- Run automated tests: `npm run test`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
