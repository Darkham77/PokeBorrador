# Phase 0 Mapping: Emojis to `UiIconId` & Dedicated GBA Assets

This document locks the Phase 0 inventory and canonical emoji-to-`UiIconId` mapping for [pokemon_iconography_migration_plan.md](./pokemon_iconography_migration_plan.md).

- **Detection regex**: `/(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)/gu`
- **Exclusions**: `src/data/**` (except `src/data/ui/uiIcons.ts`), `src/logic/db/migrations_data.ts`, SQL migrations, comments, and `console.*` diagnostics.

---

## 1. Categorized Baseline Summary

| Bucket                                                                     |      Files       | Occurrences | Unique Emojis | Action                                  |
| :------------------------------------------------------------------------- | :--------------: | :---------: | :-----------: | :-------------------------------------- |
| `.vue` `<template>` text nodes                                             | 284 total `.vue` |     730     |      160      | Replace with `<PVIcon />`               |
| `.vue` plain-text attributes (`title`, `aria-label`, `placeholder`, `alt`) | (included above) |      8      |       3       | Strip emoji, keep clean text            |
| `.vue` `<script>` UI strings                                               | (included above) |     397     |      134      | `iconId?: UiIconId` or strip            |
| `src/stores/`, `src/composables/`, `src/logic/` non-comment strings        |       120        |     739     |      176      | Transient `iconId?: UiIconId` (Phase 4) |
| Comments & `console.*`                                                     |        —         |      8      |       —       | Leave untouched                         |
| **Total unique UI emojis**                                                 |        —         |  **1,874**  |    **253**    |                                         |

### Current `uiIcons.ts` / `PVIcon.vue` Consumer Audit

Only **3 files** reference `uiIcons` / `PVIcon`:

1. [`src/data/ui/uiIcons.ts`](../../src/data/ui/uiIcons.ts)
2. [`src/components/common/PVIcon.vue`](../../src/components/common/PVIcon.vue)
3. [`tests/node/assets/ui_icons_integrity.test.ts`](../../tests/node/assets/ui_icons_integrity.test.ts)

### Verified Non-Item Reuse Eligibility

Checked against [`src/data/inventory/items.ts`](../../src/data/inventory/items.ts) — **0 references** found to `factions/`, `egg.webp`, `union.webp`, `poder.webp`, `ranked_medals`, or `badges/`.

- **Safe to reuse directly in `uiIcons.ts`**: `assets/factions/union.webp`, `assets/factions/poder.webp`, `assets/sprites/egg.webp`.
- **Delegated to `assetService.ts` (no duplicate `UI_ICON_IDS` entry)**: `ASSET_TYPES.RANK` (`ranked_medals/`) and `ASSET_TYPES.BADGE` (`badges/`).
- **Must decouple in Phase 1 (currently colliding with `crafting/tier*/`)**: `pokedex`, `pokeball`, `money`, `fossil`, `potion`, `tm_case`.

---

## 2. Canonical Mapping Table (Batch 1 — Core & High-Frequency UI)

Every `new` entry requires a `16×16` RGBA pixel-art master in `assets-src/ui-icons/<id>.png` (planned) exported as lossless `.webp` to `public/assets/ui/icons/<id>.webp` (planned), verified collision-free against all item sprites.

### 2.1 Existing IDs (Decouple / Keep in Phase 1)

| `UiIconId`      | Emojis Replaced            | Target Asset Path               |  Res   | Source                                                    |
| :-------------- | :------------------------- | :------------------------------ | :----: | :-------------------------------------------------------- |
| `pokedex`       | `📖`, `🗺️` (when Pokédex)  | `assets/ui/icons/pokedex.webp`  |   16   | **new** (decouple from `crafting/tier3/pokedex.webp`)     |
| `pokeball`      | `🔴`, `🎯` (capture)       | `assets/ui/icons/pokeball.webp` |   16   | **new** (decouple from `crafting/tier3/pokeball.webp`)    |
| `egg`           | `🥚`                       | `assets/sprites/egg.webp`       | native | **reuse** (verified non-item)                             |
| `money`         | `💰`, `💸`                 | `assets/ui/icons/money.webp`    |   16   | **new** (decouple from `crafting/tier3/amuletcoin.webp`)  |
| `fossil`        | `⛏️`, `🪨` (fossil mining) | `assets/ui/icons/fossil.webp`   |   16   | **new** (decouple from `crafting/tier0/helixfossil.webp`) |
| `potion`        | `💊`, `🏥`                 | `assets/ui/icons/potion.webp`   |   16   | **new** (decouple from `crafting/tier3/superpotion.webp`) |
| `tm_case`       | `📜` (TM/HM)               | `assets/ui/icons/tm_case.webp`  |   16   | **new** (decouple from `crafting/tier3/tm24.webp`)        |
| `faction_union` | faction union badge        | `assets/factions/union.webp`    | native | **reuse** (verified non-item)                             |
| `faction_poder` | faction poder badge        | `assets/factions/poder.webp`    | native | **reuse** (verified non-item)                             |

### 2.2 Pure UI Feedback & Controls (`16×16` GBA Glyph Set)

| `UiIconId`  | Emojis (total / tpl) | Target Asset Path                | Res | Source  |
| :---------- | :------------------- | :------------------------------- | :-: | :------ |
| `warning`   | `⚠️` (135 / 30)      | `assets/ui/icons/warning.webp`   | 16  | **new** |
| `error`     | `❌` (57 / 12)       | `assets/ui/icons/error.webp`     | 16  | **new** |
| `check`     | `✅` (29 / 16)       | `assets/ui/icons/check.webp`     | 16  | **new** |
| `blocked`   | `🚫` (19 / 7)        | `assets/ui/icons/blocked.webp`   | 16  | **new** |
| `info`      | `ℹ️` (13 / 6)        | `assets/ui/icons/info.webp`      | 16  | **new** |
| `question`  | `❓` (7 / 4)         | `assets/ui/icons/question.webp`  | 16  | **new** |
| `search`    | `🔍` (32 / 22)       | `assets/ui/icons/search.webp`    | 16  | **new** |
| `refresh`   | `🔄` (31 / 11)       | `assets/ui/icons/refresh.webp`   | 16  | **new** |
| `lock`      | `🔒` (29 / 12)       | `assets/ui/icons/lock.webp`      | 16  | **new** |
| `hourglass` | `⏳`, `⏱️` (32 / 17) | `assets/ui/icons/hourglass.webp` | 16  | **new** |
| `clipboard` | `📋` (16 / 11)       | `assets/ui/icons/clipboard.webp` | 16  | **new** |
| `trash`     | `🗑️`, `🧹` (19 / 10) | `assets/ui/icons/trash.webp`     | 16  | **new** |
| `play`      | `▶` (8 / 8)          | `assets/ui/icons/play.webp`      | 16  | **new** |
| `settings`  | `⚙️`, `🛠️` (16 / 5)  | `assets/ui/icons/settings.webp`  | 16  | **new** |
| `bell`      | `🔔` (7 / 3)         | `assets/ui/icons/bell.webp`      | 16  | **new** |
| `calendar`  | `📅` (7 / 3)         | `assets/ui/icons/calendar.webp`  | 16  | **new** |
| `save`      | `💾` (6 / 3)         | `assets/ui/icons/save.webp`      | 16  | **new** |
| `tip`       | `💡` (6 / 2)         | `assets/ui/icons/tip.webp`       | 16  | **new** |
| `stats_up`  | `📈` (9 / 1)         | `assets/ui/icons/stats_up.webp`  | 16  | **new** |
| `signal`    | `📶` (7 / 1)         | `assets/ui/icons/signal.webp`    | 16  | **new** |

### 2.3 Pokémon Gameplay & Navigation

| `UiIconId`      | Emojis (total / tpl) | Target Asset Path                    | Res | Source                         |
| :-------------- | :------------------- | :----------------------------------- | :-: | :----------------------------- |
| `shiny`         | `✨`, `🌟` (82 / 36) | `assets/ui/icons/shiny.webp`         | 16  | **new** (≠ `shinycharm.webp`)  |
| `bolt`          | `⚡` (72 / 38)       | `assets/ui/icons/bolt.webp`          | 16  | **new** (≠ `electricgem.webp`) |
| `trophy`        | `🏆` (72 / 35)       | `assets/ui/icons/trophy.webp`        | 16  | **new**                        |
| `battle`        | `⚔️` (53 / 33)       | `assets/ui/icons/battle.webp`        | 16  | **new** (≠ `muscleband.webp`)  |
| `defense`       | `🛡️` (27 / 11)       | `assets/ui/icons/defense.webp`       | 16  | **new** (≠ `assaultvest.webp`) |
| `bag`           | `🎒` (51 / 19)       | `assets/ui/icons/bag.webp`           | 16  | **new**                        |
| `gift`          | `🎁`, `🎉` (54 / 24) | `assets/ui/icons/gift.webp`          | 16  | **new**                        |
| `dice`          | `🎲` (33 / 30)       | `assets/ui/icons/dice.webp`          | 16  | **new**                        |
| `coin`          | `🪙` (17 / 3)        | `assets/ui/icons/coin.webp`          | 16  | **new** (≠ `amuletcoin.webp`)  |
| `fishing`       | `🎣` (24 / 9)        | `assets/ui/icons/fishing.webp`       | 16  | **new** (≠ `superrod.webp`)    |
| `genetics`      | `🧬` (22 / 6)        | `assets/ui/icons/genetics.webp`      | 16  | **new** (≠ `destinyknot.webp`) |
| `box`           | `📦` (21 / 5)        | `assets/ui/icons/box.webp`           | 16  | **new**                        |
| `star`          | `⭐` (20 / 4)        | `assets/ui/icons/star.webp`          | 16  | **new** (≠ `starpiece.webp`)   |
| `location`      | `📍` (19 / 7)        | `assets/ui/icons/location.webp`      | 16  | **new**                        |
| `map`           | `🗺️`, `🧭` (18 / 9)  | `assets/ui/icons/map.webp`           | 16  | **new**                        |
| `rocket`        | `🚀` (19 / 5)        | `assets/ui/icons/rocket.webp`        | 16  | **new**                        |
| `crown`         | `👑` (13 / 8)        | `assets/ui/icons/crown.webp`         | 16  | **new** (≠ `kingsrock.webp`)   |
| `hatch`         | `🐣` (13 / 6)        | `assets/ui/icons/hatch.webp`         | 16  | **new**                        |
| `gem`           | `💎` (12 / 2)        | `assets/ui/icons/gem.webp`           | 16  | **new**                        |
| `faint`         | `💀` (10 / 3)        | `assets/ui/icons/faint.webp`         | 16  | **new**                        |
| `status_poison` | poison badge         | `assets/ui/icons/status_poison.webp` | 16  | **new** (≠ `toxicorb.webp`)    |
| `type_fire`     | `🔥` (17 / 6)        | `assets/ui/icons/type_fire.webp`     | 16  | **new** (≠ `firegem.webp`)     |
| `type_water`    | `🌊` (7 / 1)         | `assets/ui/icons/type_water.webp`    | 16  | **new** (≠ `watergem.webp`)    |
| `type_grass`    | `🌿` (10 / 0)        | `assets/ui/icons/type_grass.webp`    | 16  | **new** (≠ `grassgem.webp`)    |
| `type_ice`      | `❄️` (9 / 2)         | `assets/ui/icons/type_ice.webp`      | 16  | **new** (≠ `icegem.webp`)      |
| `type_psychic`  | `🔮` (9 / 5)         | `assets/ui/icons/type_psychic.webp`  | 16  | **new** (≠ `psychicgem.webp`)  |
| `weather_sun`   | `☀️` (10 / 2)        | `assets/ui/icons/weather_sun.webp`   | 16  | **new**                        |
| `walk`          | `🚶` (10 / 6)        | `assets/ui/icons/walk.webp`          | 16  | **new**                        |
| `heart`         | `💖` (10 / 1)        | `assets/ui/icons/heart.webp`         | 16  | **new**                        |
| `shop`          | `🏪` (8 / 6)         | `assets/ui/icons/shop.webp`          | 16  | **new**                        |
| `social`        | `👥`, `🤝` (16 / 7)  | `assets/ui/icons/social.webp`        | 16  | **new**                        |
| `balance`       | `⚖️` (7 / 2)         | `assets/ui/icons/balance.webp`       | 16  | **new**                        |
| `flag`          | `🚩`, `🏴‍☠️` (12 / 4)  | `assets/ui/icons/flag.webp`          | 16  | **new**                        |

### 2.4 Delegated Domain Entities (Existing Registries — NOT Added to `UI_ICON_IDS`)

| Emojis           | Registry                                | Rendering Path                          |
| :--------------- | :-------------------------------------- | :-------------------------------------- |
| `🥇`, `🥈`, `🥉` | `ASSET_TYPES.RANK` (`assetService.ts`)  | `ranked_medals/{oro,plata,bronce}.webp` |
| `🎖️`             | `ASSET_TYPES.BADGE` (`assetService.ts`) | `badges/*.webp`                         |

### 2.5 Long-Tail Emojis (<6 occurrences)

The remaining ~180 low-frequency emojis are either consolidated onto the closest canonical `UiIconId` above or stripped from redundant decorative labels during their respective Phase 2/3 domain PR.

---

## 3. Rollout Backlog by Directory Impact

Ordered from highest rendered template volume:

| Order | Directory                        | Files | `tpl` | `attr` | `scr` | `nonVue` | Phase |
| :---: | :------------------------------- | :---: | :---: | :----: | :---: | :------: | :---: |
|   1   | `src/components/modals/`         |  96   |  216  |   6    |  136  |    0     | 2B/2C |
|   2   | `src/components/admin/`          |  19   |  89   |   0    |   4   |    0     |  3D   |
|   3   | `src/components/battle/`         |  27   |  56   |   0    |  39   |    0     |  3A   |
|   4   | `src/components/adventure/`      |  12   |  52   |   0    |  52   |    0     |  3B   |
|   5   | `src/components/social/`         |  17   |  46   |   0    |   5   |    0     |  3C   |
|   6   | `src/components/home/`           |  13   |  40   |   1    |  15   |    0     |  2A   |
|   7   | `src/components/breeding/`       |   9   |  28   |   0    |  10   |    0     |  2C   |
|   8   | `src/components/ui/`             |   6   |  22   |   0    |   0   |    0     |  2A   |
|   9   | `src/views/game/`                |   4   |  20   |   0    |   4   |    0     |  2A   |
|  10   | `src/components/box/`            |   8   |  20   |   0    |  28   |    0     |  2B   |
|  11   | `src/components/events/`         |   8   |  15   |   0    |  14   |    0     |  3C   |
|  12   | `src/components/profile/`        |   8   |  13   |   0    |   8   |    0     |  2C   |
|  13   | `src/components/pokemon-detail/` |   8   |  13   |   0    |   7   |    0     |  2B   |
|  14   | `src/components/market/`         |   8   |  12   |   0    |  24   |    0     |  2B   |
|  15   | `src/components/common/`         |   7   |   7   |   0    |  16   |    0     |  2A   |
|  16   | `src/logic/battle/`              |  19   |   0   |   0    |   0   |    75    |   4   |
|  17   | `src/composables/adventure/`     |  10   |   0   |   0    |   0   |    69    |   4   |
|  18   | `src/stores/debug/`              |   6   |   0   |   0    |   0   |    62    |   4   |
|  19   | `src/composables/battle/`        |   4   |   0   |   0    |   0   |    29    |   4   |
|  20   | `src/composables/events/`        |   3   |   0   |   0    |   0   |    27    |   4   |
|  21   | `src/logic/constants/`           |   2   |   0   |   0    |   0   |    27    |   4   |
|  22   | `src/stores/events/`             |   4   |   0   |   0    |   0   |    26    |   4   |
|  23   | `src/stores/inventory/`          |   2   |   0   |   0    |   0   |    25    |   4   |
|  24   | `src/stores/battle/`             |   3   |   0   |   0    |   0   |    24    |   4   |
