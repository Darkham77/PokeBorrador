# Purpose

Permanent automated Economy Shield tests guarding Poké Vicio's 3-currency balance, shop exclusivity, anti-6x31 breeding integrity, and dual PostgreSQL/SQLite catalog parity.

## Ownership

Core Economy & Game Balance Team.

## Local Contracts

- **Mandatory Economy Shield Gate**: Any change introducing new items, modifying shop flags/prices (`items.json`, `war_shop_catalog`, `daily_chest_pool`, `DAY7_CHOICE_ITEM_IDS`), or altering currency earn rates (`₽`, `BC`, `War Coins`) MUST pass `tests/node/economy/economy_balance_shield.test.ts`.
- **Dual Database Parity**: `war_shop_catalog` and `daily_chest_pool` invariants are verified across both in-memory SQLite and ephemeral PostgreSQL via `describeWithDatabase`.

## Key Files

- [`economy_balance_shield.test.ts`](./economy_balance_shield.test.ts): Automated invariant suite enforcing the 3-currency law, no-shop exclusives, wild `0 ₽` rule, BC NPC-vs-PvP ratio, War Coin caps, Hyper Training non-inheritability, Day 7 choice balance, and dual DB parity.
- [`ui_text_truth_shield.test.ts`](./ui_text_truth_shield.test.ts): Anti-drift guard verifying that the in-game Library, item descriptions, player class copy, and key modals reflect live SSoT constants with zero stale mechanics.

## Work Guidance

- Update invariants only after explicit game-design approval from the team.

## Verification

- Run dual economy shield suite: `npm run test:node -- tests/node/economy/economy_balance_shield.test.ts`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
