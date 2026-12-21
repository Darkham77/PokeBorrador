# Purpose

Store static game datasets, configuration structures, translations, formulas mapping, and sprite databases.

## Ownership

Game Designers / Data Maintainers.

## Local Contracts

- **Static Database Maintainability Exemption**: Massive static datasets (e.g. `pokemonFeetDatabase.ts`, `pokemonDB.ts`, `items.ts`) are pure declarative data dictionaries and are exempt from modularity decomposition to ensure dataset integrity and simple copy-paste updates.
- **Immersion Integrity**: All data attributes representing logical entity identifiers (moves, items, abilities) must be registered in English.
- **Trainer Archetype Single Source of Truth**: All trainer type definitions must live strictly in `src/data/player/trainerTypes.ts`. No duplicate mappings are allowed.
- **Dynamic Thematic Trainer Pools (trainerTypes.ts)**: Trainer archetypes define declarative thematic criteria (`types`, `matchMode`, `extraPool`). Pools are precomputed on module load (`computeTrainerTypes`) against `ENABLED_POKEMON_IDS`, providing an immutable $O(1)$ dictionary `TRAINER_TYPES`.
- **Map Spawns Whitelist Compliance**: All Pokémon species declared in `FIRE_RED_MAPS` (across `wild` ground pools, `fishing`, `surfing`, `rockSmash`, and `weather` visitor/exclusive tables) MUST belong strictly to `ENABLED_POKEMON_IDS` (`src/data/system/constants.ts`). Hardcoding unapproved or future generation species is strictly prohibited and validated via unit test suites.
- **Mandatory O(1) Static Catalog Indexing**: All static databases and entity catalogs (`items`, `maps`, `gyms`, `pokedex`, `npcSpriteCatalog`) MUST export frozen $O(1)$ dictionaries (`ITEMS_BY_ID: Record<ItemId, Item>`, `MAPS_BY_ROUTE_ID`, `GYMS_BY_ID`, `VALID_NPC_SPRITES_SET`) and typed boundary getters (`getItemById(id: string)`, `getMapLocationById(routeId: string)`) validating via `requireDomainId` to ensure zero runtime scan overhead and zero caller type casting.
- **Asset Path Storing Prohibition Mandate**: Static datasets and data dictionaries in `src/data/` MUST NEVER store hardcoded asset URL strings (such as `sprite: '/assets/sprites/...'`). They must store canonical domain identifiers (e.g. `ItemId`, `NpcSpriteId`, `GymId`, `RankedTierId`, `PokemonSpeciesId`). Visual path resolution is strictly deferred to `getAssetUrl` in `src/logic/services/assetService.ts` at consumption time.

## Work Guidance

- Avoid adding any logic or runtime calculations inside these datasets. All operations must be pure declarations.
- Large JSON-like files inside this folder should be mapped using TS type constraints (e.g., `satisfies` or typed constant assertions) to prevent schema drift.
- **Precomputed Database Mapping**: When designing dictionaries that map entities to multiple traits, pre-flatten and precompute these combined pools at module load time (storing them in a direct key-value hash map) instead of dynamic flattening on queries to ensure O(1) lookup speed.
- **Strict English ID Mandate**: Never create or use logical identifiers (`id`) in Spanish for items, Pokémon, abilities, natures, moves, or stats. All internal databases, files, and saves must use English Showdown IDs (processed with `toID`).
- **Static Database Duplication Exemption**: Massive static databases containing duplicate literal lists (like identical learnsets for evolutions) are exempt from refactoring. Do not unify them dynamically. Add them to `ignorePatterns` in `.fallowrc.json` to bypass clone detection.

## Verification

- Run fast lint suite: `npm run lint`
- Run automated tests: `npm run test`

## Child DOX Index

- [ai/](./ai/AGENTS.md): Domain module documentation for ai.
- [battle/](./battle/AGENTS.md): Domain module documentation for battle.
- [breeding/](./breeding/AGENTS.md): Domain module documentation for breeding.
- [inventory/](./inventory/AGENTS.md): Domain module documentation for inventory.
- [player/](./player/AGENTS.md): Domain module documentation for player.
- [pokemon/](./pokemon/AGENTS.md): Domain module documentation for pokemon.
- [quests/](./quests/AGENTS.md): Static daily login reward tables and quest pool definitions.
- [system/](./system/AGENTS.md): Domain module documentation for system.
- [ui/](./ui/AGENTS.md): Canonical GBA pixel-art UI icon catalog.
- [weather/](./weather/AGENTS.md): Domain module documentation for weather.
- [world/](./world/AGENTS.md): Domain module documentation for world.
