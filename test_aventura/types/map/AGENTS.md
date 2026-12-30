# Purpose

TypeScript type definitions and domain contracts for the Poké Vicio map engine, world exploration, and map lenses.

## Ownership

Frontend Engineers / Map Systems Architects.

## Local Contracts

- Strict adherence to Domain-Type-First governance.
- Union types derived from canonical arrays (`as const`).
- Provide type guards (`isMapLens`) and fail-loud assertions (`requireMapLens`).
- Zero-any, zero-unknown casts, and zero runtime fallbacks.

### Reference Manuals

- [src/types/AGENTS.md](../AGENTS.md): TypeScript contracts, domain governance, and zero-any mandates.

## Key Files

- [`adventureWorldTypes.ts`](./adventureWorldTypes.ts): Module implementation.
- [`autotileHealingTypes.ts`](./autotileHealingTypes.ts): Strict domain contracts and data models for autotile healing brush engine.
- [`autotileStudioTypes.ts`](./autotileStudioTypes.ts): Module implementation.
- [`canonicalAssetTypes.ts`](./canonicalAssetTypes.ts): Domain-Type-First SSoT contracts (`CANONICAL_ASSET_CATEGORIES`, `RAW_SHEET_GAME_GROUPS`, `ASSET_USAGE_STATUSES`, `CanonicalAssetOverride`, `CanonicalAssetEntry`, `RawSheetCatalogEntry`) shared by the asset compiler CLI, Continent Studio, and Atlas Inspector.
- [`canonicalPresetTypes.ts`](./canonicalPresetTypes.ts): Domain-Type-First contracts (`CANONICAL_PRESET_IDS`, `CANONICAL_PRESET_METADATA`, `OFFICIAL_KANTO_FILLER_MODES`, `OfficialKantoFillerMode`, `StudioInterRegionLinkDraft`, `CanonicalRegionSpec`, `CanonicalCityOverride`, `CanonicalSeaRouteSpec`, `CanonicalTerrainOverrides`) governing 400x400 Parcel-First Kanto/Johto presets, inter-region links/world placement, and the 410x400 `'kanto_official'` FireRed preset.
- [`continentBrushTypes.ts`](./continentBrushTypes.ts): Strict domain contracts for creative brush modes/targets, `DirtyRectHistoryDelta` snapshots, eyedropper samples, and sparse manual edit patches.
- [`continentTypes.ts`](./continentTypes.ts): Continental render modes (`tiles_only`, `hybrid`, `boxes_only`, `pokégear`), biome tuples, and regional dimension contracts.
- [`mapLenses.ts`](./mapLenses.ts): Module implementation.
- [`poiTypes.ts`](./poiTypes.ts): One-way re-export of `@/types/world/poiTypes` (POI nodes, gateways, multi-rect `parcelBoxes`, `MOSAIC_ROUTE_COLOR_SLOTS`, `PORT_LAYOUT_VARIANTS`, urban layout contracts, and composable `UrbanGenome` domain unions).
- [`pokemonGraphTypes.ts`](./pokemonGraphTypes.ts): Module implementation.
- [`proceduralMapTypes.ts`](./proceduralMapTypes.ts): Canonical type contracts for procedural map generation, tiles, layers, collision matrices, spawns, and warps.
- [`routeDesignTypes.ts`](./routeDesignTypes.ts): Domain-Type-First contracts for Block 4B/4C/10D route genomes (`RouteGenome`, `RouteCorridorShape`, `RouteTopoRole`), `CAVE_MASSIF_ARCHETYPES` (`CaveMassifArchetype`), `OCEANIC_ISLET_ARCHETYPES` / `OCEANIC_ISLET_SIZES` / `OCEANIC_ISLET_SUBVARIANTS` (`OceanicIsletSpec`), internal mountain reliefs, Surf route plans, and ground item placements.
- [`studioEditorTypes.ts`](./studioEditorTypes.ts): Domain-Type-First contracts (`STUDIO_TOOL_IDS`, `MAP_LAYER_IDS`, `RIGHT_PANEL_TABS` including `'region'`, `EDITABLE_ENTITY_KINDS` including `'territory_flag'`, `TerritoryFlagEntry`, `StudioRegionMetadata`, `SelectedMapEntity`, `StampAssetSpec`, `UnifiedStudioHistoryEntry`, `SerializedEntityOverrides`) governing the Photoshop-style Continent Studio editor.
- [`studioNavigationTypes.ts`](./studioNavigationTypes.ts): Canonical 4-tool `ADVENTURE_SUITE_TOOLS` tuple and `AdventureSuiteToolId` union governing cross-studio tab navigation.

## Work Guidance

- Define domain contracts for map layers, perspective lenses (`adventure`, `war`, `pokedex`), waypoint nodes, and routing states.

## Verification

- `npm run auditor:type-check` must pass with 0 errors.

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
