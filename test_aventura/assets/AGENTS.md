# Purpose

This directory stores visual assets, tilesets, sprites, and catalog manifests dedicated exclusively to the adventure sandbox and studio editors.

## Ownership

Game Prototyping / Adventure Suite.

## Local Contracts

- **Hermetic Sandbox Boundary**: Assets in this directory are scoped strictly to `test_aventura/` and MUST NOT be moved to `public/` or `_raw-assets/`.
- **Single Canonical Asset Directory (`canon/<category>/<id>.png`)**: All active Continent Studio sprites live exclusively under `canon/` in one of the 11 canonical categories (`buildings`, `terrain`, `water`, `elevation`, `roads`, `curbs`, `infrastructure`, `vegetation`, `props`, `npcs`, `pokemon`). Duplicate mirrors (`essentials/`, `prefabs/`, `studio/`, `tiles/`) are strictly prohibited.
- **Mandatory 3-Step Future Asset Ingestion Protocol (Developers & AI)**:
  1. Place the verified PNG sprite into its exact category folder `test_aventura/assets/canon/<category>/<id>.png` (zero duplicate IDs across categories; valid PNG IHDR header).
  2. If the asset requires curated metadata (`doorOffsets`, custom `collisionMask`, `sourceImage`/`sourceRect` on a raw master sheet, custom `name`, or `blacklistedReason`), add its entry to `test_aventura/data/map/assetOverrides.json`.
  3. Run `npm run studio:index-assets` to compile `canonicalAssetsManifest.ts` and `rawSheetsCatalog.ts`, then verify zero drift with `npm run studio:index-assets check` and `canonicalCatalogIntegrity.test.ts`. Both Continent Studio and Atlas Inspector automatically reflect the new asset.
- **RGBA Pixel Deduplication, Mirror Virtualization & 1:1 Verification Mandate**: Every sprite added to `canon/` is strictly checked by `npm run studio:index-assets` against raw file SHA-256, decoded RGBA pixel SHA-256, opaque pixel count (> 0), and exact `flipX`/`flipY`/`flipXY` mirror hashes. Duplicate PNGs are forbidden; exact mirror variants MUST NOT be stored as separate physical PNGs — declare them as virtual entries in `test_aventura/data/map/assetOverrides.json` using `{ "sourceAssetId": "<baseId>", "flipX": true }` (and/or `"flipY": true`). When a sprite needs clean extraction, source it directly from untouched master sheets in `raw/firered_leafgreen/`, `raw/emerald/`, or `raw/ruby_sapphire/` and inspect at native 1:1 scale over FireRed grass before registration.
- **Canonical 4-Direction Overworld NPC Sprites (`canon/npcs/`)**: Overworld NPC sprites follow `npc_<archetype>_<south|east|north|west>.png` (`32x48` or `40x48` for wide side poses, feet bottom-aligned at `y=48`), sliced at exact `20x23` stride from `raw/props/npc.png` whose true column order is `[south, east, north, west]`.
- **Transparent GBA Overworld Pokémon Sprites (`canon/pokemon/`)**: Option 3 (`PokemonSanFran/merrp`) overworld Pokémon sprites follow `poke_mon_<species>_<south|north|west|east>.png` (`32x32` RGBA PNGs with chroma-keyed transparent `alpha=0` backgrounds).
- **Prohibition on User-Screenshot Cropping for Tiles (`canon/props/`)**: AI agents MUST NEVER crop, slice, or trace user-provided chat screenshots to synthesize map tiles. Missing fence, hedge, or steel railing orientations (`poke_fence_wood_*`, `poke_hedge_wall_*`, `poke_steel_rail_*`) MUST be sourced strictly from verified raw FireRed tilesets (`raw/`) or produced via clean geometric mirroring and FireRed top-lit shading transforms of existing canonical tiles.
- **Transparent Conditional Overlay Separation (`canon/roads/poke_path_dirt_halo_*.png`)**: Grass-edge shading halos (`#b8e0a0` on transparent `alpha=0` backgrounds) MUST remain decoupled from universal ground tiles (`poke_path_dirt_*`) so paths render cleanly over non-green ground (mountain rock plateaus, volcanic gravel) without baked-in green fringes.
- **Isolated Legacy Micro-Map Tiles (`legacy_tiles/` + `tiles_registry.json`)**: Hashed `tile_*` files used exclusively by the secondary `ProceduralMapViewer` modal stay isolated inside `legacy_tiles/` and never mix into `canon/` or `canonicalAssetsManifest.ts`.

## Key Files

- [`tiles_registry.json`](./tiles_registry.json): Isolated legacy tile registry consumed exclusively by `ProceduralMapViewer`.

## Work Guidance

- Always follow the 3-step ingestion protocol (`canon/<category>/<id>.png` -> optional `assetOverrides.json` -> `npm run studio:index-assets`).
- Keep `raw/` master sheets intact as read-only reference sheets for Atlas Inspector and extraction workflows.
- Keep `sprites/trainers/` intact for `KantoAdventureView`.

## Verification

- `npm run studio:index-assets check`
- `npm run auditor:dox-integrity`

## Child DOX Index

- _This directory contains static image assets with no TypeScript subdirectories._
