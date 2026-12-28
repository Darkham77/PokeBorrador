# Purpose

Stores canonical regional node graphs, coordinates, point-of-interest metadata, and route connectivity matrices for regional overworlds (e.g. Johto, Kanto).

## Ownership

Poké Vicio Development Team.

## Local Contracts

### Architectural Mandates & Guidelines

- **Pure Declarations**: These datasets contain strictly frozen coordinate geometry and connection graphs; no business logic, reactive stores, or pathfinding algorithms belong here.
- **English ID Compliance**: All node and route keys must use canonical lowercase alphanumeric identifiers (
  ewbark,
  oute29, goldenrod).
- **O(1) Data Structures**: Graph lookup tables must be exposed as typed key-value maps (Record<string, AdventureProjectNode>) to support constant time indexing.
- **Canonical Manifest SSoT Mandate**: Whenever a canonical building prefab or structure is re-extracted, cropped, or resized to match authentic GBA geometry, update [`./assetOverrides.json`](./assetOverrides.json) (matching pixel dimensions, tile bounds, door offsets, or virtual `sourceAssetId` + `flipX`/`flipY` overrides) and re-run `npm run studio:index-assets` so [`./canonicalAssetsManifest.ts`](./canonicalAssetsManifest.ts) stays strictly synchronized. Legacy `canonical_assets_manifest.json` is permanently retired.

## Key Files

- [`assetOverrides.json`](./assetOverrides.json): Hand-curated sidecar metadata (`name`, `doorOffsets`, custom `collisionMask`, raw `sourceRect`, `blacklistedReason`) merged by `npm run studio:index-assets`.
- [`canonicalAssetsManifest.ts`](./canonicalAssetsManifest.ts): Auto-generated SSoT manifest of 100% of `test_aventura/assets/canon/` sprites with real dimensions and live generator usage metadata.
- [`canonicalJohtoBlueprint.ts`](./canonicalJohtoBlueprint.ts): Declarative 400x400 official Johto (GSC/HGSS) Parcel-First regional blueprint, iconic landmarks, sea routes, and hydrography data.
- [`canonicalKantoBlueprint.ts`](./canonicalKantoBlueprint.ts): Declarative 400x400 official Kanto (FireRed/LeafGreen) Parcel-First regional blueprint, iconic landmarks, sea routes, and hydrography data.
- [`officialKantoMetadata.ts`](./officialKantoMetadata.ts): Visually verified 410x400 Official FireRed Kanto metadata SSoT (`OFFICIAL_KANTO_METADATA`) covering all 13 settlements, clickable building footprints, 7 caves/tunnels, 4 Saffron Underground gatehouses, 13 route gatehouses, 5 roadside landmarks, all 25 routes (R1–R25), and canonical `RouteGateRule` progression chokepoints.
- [`officialKantoTileSemantics.ts`](./officialKantoTileSemantics.ts): Domain-Type-First tile semantic table (`OFFICIAL_TILE_SEMANTIC_KINDS`, `OFFICIAL_KANTO_TILE_SEMANTICS`) and binary grid decoding constants for the 410x400 FireRed Kanto map.
- [`rawSheetsCatalog.ts`](./rawSheetsCatalog.ts): Auto-generated index of all untouched raw master sheets (`firered_leafgreen`, `emerald`, `ruby_sapphire`) for Atlas Inspector.
- [`territoryFlagPositions.ts`](./territoryFlagPositions.ts): Single source of truth for Kanto territory flagpole absolute world tile coordinates (`TERRITORY_FLAG_WORLD_POS_BY_ROUTE`) shared by the game canvas and `KantoBoxesFlagsEditorView`.

## Work Guidance

- Adhere to domain-type-first contracts without loose any/unknown or naked strings.
- Maintain high cohesion, low complexity, and test coverage across all module modifications.

## Verification

- Run fast lint suite: `npm run lint`
- Run automated tests: `npm run test`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
