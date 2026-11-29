# Purpose

This directory stores visual assets, tilesets, sprites, and catalog manifests dedicated exclusively to the adventure sandbox and studio editors.

## Ownership

Game Prototyping / Adventure Suite.

## Local Contracts

- Assets in this directory are hermetically scoped to `test_aventura/` and MUST NOT be moved to `public/` or `_raw-assets/`.
- **SHA-256 Deduplication, Raw-Source Completeness & 1:1 Verification Mandate**: Every new building or prop added to `canon/` MUST be SHA-256 deduplicated against existing canonical assets (preventing aliases such as `mansion_school === lab_oak`) and visually inspected at native 1:1 scale over FireRed grass before registration. When pre-cropped `essentials/` sprites are clipped or torn (e.g. bottom-cropped `power_plant.png` or split `poke_mailbox_post_white.png`), extract the complete pixel-perfect sprite directly from `raw/firered_leafgreen/` maps (`firered_route_10.png` for `11x7` `power_plant.png`) and blacklist broken variants.
- **Canonical 4-Direction Overworld NPC Sprites (`canon/npcs/`)**: Overworld NPC sprites follow `npc_<archetype>_<south|east|north|west>.png` (`32x48` or `40x48` for wide side poses, feet bottom-aligned at `y=48`), sliced at exact `20x23` stride from `raw/props/npc.png` whose true column order is `[south, east, north, west]`.
- **Transparent GBA Overworld Pokémon Sprites (`canon/pokemon/`)**: Option 3 (`PokemonSanFran/merrp`) overworld Pokémon sprites follow `poke_mon_<species>_<south|north|west|east>.png` (`32x32` RGBA PNGs with chroma-keyed transparent `alpha=0` backgrounds across 25 iconic Kanto/Johto/Hoenn species, registered in `test_aventura/data/map/assetFilesIndex.json`).
- **Prohibition on User-Screenshot Cropping for Tiles (`canon/props/`)**: AI agents MUST NEVER crop, slice, or trace user-provided chat screenshots to synthesize map tiles. Missing fence, hedge, or steel railing orientations (`poke_fence_wood_*`, `poke_hedge_wall_*`, `poke_steel_rail_*`) MUST be sourced strictly from verified raw FireRed tilesets (`raw/`) or produced via clean geometric mirroring and FireRed top-lit shading transforms of existing canonical tiles in this repository.
- **Asset Mirror Synchronization & Index Resolution**: Because `test_aventura/data/map/assetFilesIndex.json` resolves shared infrastructure and terrain sprites from `canon/infrastructure/`, `canon/roads/`, `prefabs/`, `studio/kanto/prefabs/`, or `tiles/terrain/` rather than `tiles/` alone, editing any mirrored PNG (e.g., `poke_bridge_h_bot.png`, `poke_bridge_silence_deck_*.png`) MUST keep every mirror copy byte-identical, and every newly created sprite (`poke_hedge_wall_{v,h}_single.png`, `poke_path_dirt_halo_*.png`) MUST be registered in `test_aventura/data/map/assetFilesIndex.json`.
- **Transparent Conditional Overlay Separation (`poke_path_dirt_halo_*.png`)**: Grass-edge shading halos (`#b8e0a0` on transparent `alpha=0` backgrounds) MUST remain decoupled from universal ground tiles (`poke_path_dirt_*`) so paths render cleanly over non-green ground (mountain rock plateaus, volcanic gravel) without baked-in green fringes.

## Key Files

- [`tiles_registry.json`](./tiles_registry.json): Master canonical registry of tiles and coordinates.

## Work Guidance

- Organize tiles into subfolders by domain (tiles, sprites, prefabs, canon).

## Verification

- `npm run auditor:dox-integrity`

## Child DOX Index

- [studio/AGENTS.md](./studio/AGENTS.md): Studio texture catalogs and regional tile assets.
