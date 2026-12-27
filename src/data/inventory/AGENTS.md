# Purpose

Static inventory item database, prices, shop configurations, crafting tiers, vitamins, mochis, and consumable items.

## Ownership

Poké Vicio Development Team.

## Local Contracts

- **Centralized Asset Resolution**: Item sprites MUST be resolved strictly via `getAssetUrl(ASSET_TYPES.ITEM, item.id)`. Direct manipulation or hardcoding of asset paths in application code is strictly forbidden.
- **Canonical Item Queries**: Access to items MUST always query by canonical Showdown `ItemId` through typed domain helpers (`getItemById`, `requireItemId`, `SHOP_ITEMS`) exported from `items.ts`. Querying items by localized name (e.g. `getItemByName` or `id || name`) is strictly prohibited.
- **Mandatory Spanish Localization**: All items in `items.json` must have their `name` and `desc` localized into Spanish. Raw English description strings imported from Pokémon Showdown or untranslated category suffixes (e.g. `Berry`, `Sweet`, `Orb`, `Plate`) are strictly forbidden.
- **Economy Shield & 3-Currency Shop Law**:
  - `₽` (Normal Shop): Survival/daily items only — NEVER `ppmax`, breeding held items, vigor items, or bottle caps.
  - `BC` (Battle Coins Shop): Combat progression (`ppup` `600`, `ppmax` `2000` with `ppmax.bcPrice > ppup.bcPrice`). NPC/Gym factor `BATTLE_COINS_PER_LEVEL_FACTOR <= 0.5`; PvP `PVP_WIN_BATTLE_COINS >= 50` and strictly `> PVP_LOSS_BATTLE_COINS`.
  - `War Coins` (War Shop — hardest capped currency): Exclusively owns breeding gear (`everstone`, 6 Power Items, `destinyknot` at `250`) and Incenses. Never raise `DAILY_COIN_CAP > 50` or `MAX_WEEKLY_DEFENSE_WAR_COINS > 100` without rebalancing War Shop prices.
  - **No-Shop Exclusive Items**: `vigorcandy`, `vigorrestorer`, `bottlecap`, `goldbottlecap`, and the 3 daycare berries (`berrybronze`, `berrysilver`, `berrygold`) MUST remain out of all shops (`showInNormalShop/BC/War: false`).
  - Whenever adding items, modifying shop flags/prices, or introducing currency sources, run and update `tests/node/economy/economy_balance_shield.test.ts`.

## Key Files

- `itemIds.ts`: Module implementation.
- [`items.ts`](./items.ts): Module implementation.

## Work Guidance

- Adhere to domain-type-first contracts without loose any/unknown or naked strings.
- Maintain high cohesion, low complexity, and test coverage across all module modifications.

## Verification

- Run fast lint suite: `npm run lint`
- Run automated tests: `npm run test`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
