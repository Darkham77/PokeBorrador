# Plan: Pokémon & GBA Pixel-Art Iconography Migration (`PVIcon`)

## 1. Purpose & Decision Summary

Replace UI emojis across the game with cohesive Generation 3 GBA pixel-art iconography rendered through [`PVIcon.vue`](../../src/components/common/PVIcon.vue) and the canonical [`uiIcons.ts`](../../src/data/ui/uiIcons.ts) registry.

### Core Decisions

1. **Hybrid GBA Iconography Strategy**:
   - **Pokémon domain concepts** (combat, status conditions, types, breeding, eggs, fishing, currency, bag, shiny, TMs, fossils, quests): **dedicated** custom GBA pixel-art `.webp` icons styled after Pokémon UI/menu glyphs (never reusing inventory item sprites).
   - **Pure UI actions & states** (`warning`, `check`, `close`, `lock`, `hourglass`, `refresh`, `info`, `trash`, `clipboard`, `play`, `search`, `box`, `settings`): **dedicated** `16×16` GBA pixel-art UI icons with crisp dark outlines for contrast across light and dark themes (WCAG 1.4.11).
   - **Domain entities with existing non-item registries**: reuse `ASSET_TYPES.RANK` and `ASSET_TYPES.BADGE` via `assetService.ts` rather than duplicating `ranked_medals/` or `badges/` inside `UI_ICON_IDS`.
2. **Strict Zero-Collision Mandate**:
   - **No `UiIconId` may share a file path or pixel content with any inventory item sprite** (under `public/assets/sprites/crafting/`, `public/assets/sprites/items/`, or any sprite path referenced by `src/data/inventory/items.ts`), nor with any other `UiIconId`.
   - Concrete example: the **poisoned status** icon MUST NOT reuse `toxicorb.webp`, the **shiny** icon MUST NOT reuse `shinycharm.webp`, and **money** MUST NOT reuse `amuletcoin.webp`.
   - **Decoupling existing aliases**: [`uiIcons.ts`](../../src/data/ui/uiIcons.ts) currently points `pokedex`, `pokeball`, `money`, `fossil`, `potion`, and `tm_case` to `public/assets/sprites/crafting/tier*/...webp`. Phase 1 MUST decouple those 6 entries into dedicated `public/assets/ui/icons/` assets (preserving `factions/union.webp`, `factions/poder.webp`, and `sprites/egg.webp` only after confirming zero reference from `src/data/inventory/items.ts`).
3. **Scope & Explicit Exclusions**:
   - **In scope**: `src/components/`, `src/views/`, transient UI payloads in `src/stores/`, `src/composables/`, `src/logic/`, and **`src/data/ui/uiIcons.ts`** (the **single allowed exception** under `src/data/`).
   - **Out of scope (must have 0 diff lines)**:
     - `src/data/**` **except** `src/data/ui/uiIcons.ts`. Runtime strings originating dynamically from `src/data/` are intentionally left unchanged and excluded from template/QA emoji-zero assertions.
     - `src/logic/db/migrations_data.ts` and immutable SQL migrations under `database/migrations/` and Supabase migrations.
     - Persisted/serialized DTOs (`saveSerializer.ts`, Supabase/SQLite records, RPC payloads).
     - Developer-only comments and `console.log`/`console.warn`/`console.error` diagnostics.

---

## 2. Measured Baseline Inventory

Measured with Unicode regex `/(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)/gu` (excluding `src/logic/db/migrations_data.ts`):

| Directory                                     | Files with Emojis | Total Occurrences | Status                       |
| :-------------------------------------------- | :---------------: | :---------------: | :--------------------------- |
| `src/components/`                             |        292        |       1,267       | In scope                     |
| `src/views/`                                  |        14         |        89         | In scope                     |
| `src/stores/`                                 |        41         |        293        | Transient UI strings only    |
| `src/composables/`                            |        30         |        197        | Transient UI strings only    |
| `src/logic/`                                  |        51         |        252        | Transient UI strings only    |
| **In-scope subtotal**                         |      **428**      |     **2,098**     |                              |
| `src/data/` (except `src/data/ui/uiIcons.ts`) |         8         |        239        | **Excluded** (user decision) |

---

## 3. Target Architecture & Asset Contract

### 3.1 Asset Authoring Pipeline & Integer Scaling

- **Authoring source (locked — Option B)**: generated via `image-generator` in authentic Pokémon FireRed/LeafGreen GBA pixel-art style on a flat slate background, sliced and flood-fill cleaned into transparent RGBA masters at `assets-src/ui-icons/<icon-id>.png` (`32×32`, centered with 2px breathing margin, crisp dark outline).
- **Export format**: lossless `.webp` written to `public/assets/ui/icons/<icon-id>.webp` (`quality=100`, `exact=True`).
- **Display scaling**: `size?: 16 | 32 | 48` (default `16`) with `image-rendering: pixelated` so icons scale cleanly as crisp GBA glyphs across HUD buttons, tabs, and headers.
- **Performance note**: if Phase 2/3 profiling shows noticeable HTTP waterfall from 40+ tiny `.webp` files on cold load, pack `public/assets/ui/icons/` into a single sprite atlas in a follow-up optimization slice (YAGNI until measured).

### 3.2 Canonical Registry (`src/data/ui/uiIcons.ts`)

Preserve the existing helpers in [`uiIcons.ts`](../../src/data/ui/uiIcons.ts) (`UI_ICON_IDS`, `UiIconId`, `isUiIconId`, `UI_ICON_PATHS`, `resolveUiIconSrc`):

- **Lockstep growth rule**: a `UiIconId` MUST be added to `UI_ICON_IDS` **only in the same PR** that ships its physical `.webp` asset. Never add unbacked IDs ahead of their assets.
- **YAGNI pruning**: Phase 0 determines the exact final ID list strictly from emojis actually rendered in UI templates and transient messages — no speculative IDs.
- **No duplicate registries**: domain medals and gym badges continue using `ASSET_TYPES.RANK` and `ASSET_TYPES.BADGE` in `assetService.ts` instead of duplicating entries in `UI_ICON_IDS`.
- Keep `resolveUiIconSrc` standalone inside `uiIcons.ts` so `src/data/ui/uiIcons.ts` remains a pure data module importable by Node unit tests without pulling browser/service modules.

### 3.3 `PVIcon.vue` Accessibility & Typing Deltas

Update [`PVIcon.vue`](../../src/components/common/PVIcon.vue) with two focused improvements:

1. **Strict discriminated-union props** (eliminating `:decorative="false"` with empty `alt`):

   ```ts
   type PVIconProps = {
     name: UiIconId;
     size?: 16 | 32 | 48;
   } & ({ decorative?: true; alt?: '' } | { decorative: false; alt: string });
   ```

2. **Alignment & integer default**: switch default `size` from `20` to `16` and use `display: inline-flex` alignment if needed so icons center cleanly alongside the pixel font.
3. **Standalone icon rule**: status/type/action icons without an adjacent visible text label MUST pass `:decorative="false"` with a clear `alt` (or `aria-label` on the parent `<button>`).

### 3.4 Plain-Text Channels & Transient Payloads

- **Attributes & non-DOM channels** (`title`, `aria-label`, `placeholder`, `<option>`, browser `Notification`, `<title>`, clipboard text): **strip the emoji and keep clean text** (or upgrade critical `title` tooltips to custom Vue tooltips where icon parity is required).
- **Transient store/composable/logic payloads** (toasts, notifications, ephemeral battle logs):
  - Prefer `iconId?: UiIconId` for single-icon entries.
  - For multi-icon messages, split into clean text + explicit token/segment metadata (no raw HTML injection).
  - Validate any `iconId` crossing a Web Worker or deserialization boundary with `isUiIconId()` (never trust raw strings at runtime).
  - Never mutate persisted save formats (`saveSerializer.ts`) or database schemas in this migration.

### 3.5 Zero-Collision Automated Guard

Extend [`tests/node/assets/ui_icons_integrity.test.ts`](../../tests/node/assets/ui_icons_integrity.test.ts) (updating its suite description from `'Expansion Plan 06...'` to reflect the canonical guard) using pure Node stdlib (`node:fs`, `node:crypto`, `node:path`) and existing [`png_pixel_hasher.ts`](../../scripts/assets/helpers/png_pixel_hasher.ts):

1. **Existence & non-empty**: every `UiIconId` maps to an existing non-empty `.webp` under `public/`.
2. **Intra-registry uniqueness**: no two `UiIconId` entries share a relative path or file SHA-256.
3. **Zero path collision with items**: no `UI_ICON_PATHS` entry starts with `assets/sprites/crafting/` or `assets/sprites/items/`, or matches any sprite path extracted programmatically from `src/data/inventory/items.ts`.
4. **Zero pixel/content collision**:
   - In CI (`ui_icons_integrity.test.ts`): assert SHA-256 of each `UI_ICON_PATHS` `.webp` does not match any `.webp` found recursively under `public/assets/sprites/crafting/` or `public/assets/sprites/items/`.
   - In the source-export pipeline: verify decoded RGBA pixel hashes of `assets-src/ui-icons/*.png` via `computePngPixelHashes()` from [`png_pixel_hasher.ts`](../../scripts/assets/helpers/png_pixel_hasher.ts) before converting to lossless `.webp` (catching re-encoded duplicates that raw WebP bytes could miss).

---

## 4. Phased Implementation Plan

| Phase | Scope & PR Slices                            | Concrete Deliverables                                                                                                                                                                                                                                                                                                                                                                             | Exit Gate                                                                                                                                                                                              |
| :---: | :------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **0** | Inventory & Mapping Lock                     | Produce `docs/plans/pokemon_iconography_mapping.md` (planned) using the canonical Unicode regex, separating: (a) `<template>` UI emojis, (b) plain-text attributes, (c) transient `stores`/`composables`/`logic` strings, (d) excluded comments/logs/`src/data/`. Audit current consumers of `uiIcons.ts` and confirm `factions/` + `egg.webp` are unreferenced by `src/data/inventory/items.ts`. | Final pruned `UiIconId -> path -> 16px source (new vs reuse)` table locked with 0 ambiguities.                                                                                                         |
| **1** | Foundation & Decoupling                      | Update `PVIcon.vue` (discriminated union + `size: 16 \| 32 \| 48`), create `assets-src/ui-icons/*.png` + `public/assets/ui/icons/*.webp`, decouple the 6 existing crafting-item aliases in `src/data/ui/uiIcons.ts`, and upgrade `ui_icons_integrity.test.ts` with all 4 zero-collision invariants.                                                                                               | `npm run test:node` + `npm run lint` green; 0 path/hash collisions.                                                                                                                                    |
| **2** | App Shell & Core Modals (thin PR slices)     | Slice 2A: Shell, HUD, Header, Sidebar, Navigation. Slice 2B: Bag, Shop, PC/Box. Slice 2C: Breeding, League, Ranking, Profile. Every new `UiIconId` ships with its `.webp` in the same PR.                                                                                                                                                                                                         | `npm run lint` + `npm run test:unit` green; manual visual QA via `project-browser-testing` on `https://localhost:5173` covering header, bag, shop, breeding, and ranking modals (dark + light themes). |
| **3** | Gameplay Feature Components (thin PR slices) | Slice 3A: Battle HUD & Arena. Slice 3B: Adventure Map & Quests. Slice 3C: Events, Social, Chat, Friends. Slice 3D: Remaining `src/components/` & `src/views/`.                                                                                                                                                                                                                                    | `npm run lint` + `npm run test:unit` green; 0 literal emojis in `<template>` blocks (excluding dynamic `src/data/` values).                                                                            |
| **4** | Transient Non-Template Layers                | Refactor **transient** notification, toast, and battle-log payloads in `src/stores/`, `src/composables/`, and `src/logic/` to use `iconId?: UiIconId` (plus `isUiIconId()` validation across Worker boundaries). Explicitly leave persisted DB/`saveSerializer.ts` strings untouched.                                                                                                             | `npm run test` green; 0 literal emojis in transient UI message builders.                                                                                                                               |
| **5** | Regression Guard & Audit Closure             | Add `tests/node/assets/no_template_emojis.test.ts` (planned) failing on any new emoji literal inside `<template>` blocks of `src/components/**/*.vue` and `src/views/**/*.vue` (using the canonical Unicode regex). Verify `src/data/**` (except `src/data/ui/uiIcons.ts`) and `migrations_data.ts` have 0 diff lines.                                                                            | `npm run test`, `npm run auditor` (`0` errors, `0` new warnings), and `npm run build` all green.                                                                                                       |

---

## 5. Governance & Standards Compliance

- **`@/architecture`**: Reuses `PVIcon.vue`, `uiIcons.ts`, `assetService.ts`, `png_pixel_hasher.ts`, and Node stdlib (`node:fs`, `node:crypto`, `node:path`) with zero new runtime dependencies.
- **`@/project-standards`**: Centralizes asset resolution, preserves `BASE_URL` safety, ships lossless pixel-art `.webp` with integer scaling, protects `migrations_data.ts` and `src/data/**` immutability (carving out only `src/data/ui/uiIcons.ts`), and avoids CSS/GSAP interference.
- **`@/domain-type-first`**: Strict `UiIconId` union, `isUiIconId` boundary guard, `Readonly<Record<UiIconId, string>>`, and discriminated-union `PVIconProps` (`alt` required whenever `decorative: false`).
- **`npm run auditor`**: `npm run lint` after every slice; full `npm run auditor`, `npm run test`, and `npm run build` at Phase 5. Zero rule suppressions.

---

## 6. Verification Checklist

- [ ] `src/data/**` (excluding `src/data/ui/uiIcons.ts`) and `src/logic/db/migrations_data.ts` have **0** diff lines.
- [ ] `saveSerializer.ts`, SQLite/PostgreSQL schemas, and persisted RPC strings are untouched.
- [ ] Every `UiIconId` maps to an existing non-empty `.webp` shipped in the same PR (lockstep rule).
- [ ] **0** path collisions and **0** SHA-256 collisions against `public/assets/sprites/{crafting,items}/**` and `src/data/inventory/items.ts`.
- [ ] **0** intra-registry path or hash collisions across `UI_ICON_IDS`.
- [ ] `PVIcon.vue` enforces `size: 16 | 32 | 48` and required `alt` when `decorative: false`.
- [ ] `tests/node/assets/no_template_emojis.test.ts` (Phase 5) passes with 0 literal emojis in `.vue` `<template>` blocks (dynamic `src/data/` strings excluded).
- [ ] `npm run test:node`, `npm run test:unit`, `npm run auditor`, and `npm run build` pass with 0 errors.
