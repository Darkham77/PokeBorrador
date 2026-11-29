# Poké Vicio Overworld Map — 15 Golden Rules & Parcel-First Architecture

> Single compact constitution governing continental overworld generation (`test_aventura/`).
> Every rule in **Group A** is a hard physical invariant enforced in automated tests.
> Every rule in **Group B** is a visual/structural quality standard verified both by metrics and human visual inspection.

---

## Core Architectural Principle: Parcel-First ("Rooms & Corridors")

Instead of throwing random terrain/mountains/water first and trying to squeeze cities and bridges on top of collisions, continental overworlds follow the canonical Pokémon 4-layer pipeline:

1. **Layer 1 — Spatial Reservation & 1:1 Box-True Mosaic (City Parcels + Route Boxes + Port Sea Corridor)**:
   - Allocate every settlement parcel (Towns, Cities, Gyms, unified T-polygon Harbor City + Port Dock/Pier, League Plateau with integrated stairs, and 1–2 coastal Badge 5+ Surf islands re-anchored within `24–40` tiles of the mainland).
   - Compile flush `0`-gap, zero-overlap orthogonal **Route Boxes** (land corridors, cave massifs, and compact `14–18`-tile-wide Surf maritime channels) and normalize them **before** stamping terrain/props so every playable tile, tall-grass patch, ledge, and navigable shallow-water lane matches the mosaic 1:1.
   - Maintain a single **Ownership / Reservation Matrix** so no downstream stage can overwrite a reserved city lot, port lane, cliff footprint, or building doorstep.
2. **Layer 2 — Impassable Natural Fill**:
   - Everything outside playable mosaic boxes MUST remain strictly impassable (`buildTransitableGrid` enforces `0` transitable leaks outside boxes): dense organic forest canopies, multi-tier mountain massifs, and deep ocean sealed by Vermilion-style coastal rock cordons.
   - Apply Simplex-noise waviness organically along outer coastlines, sea-box rims (`0..4` tiles inward), and mountain rims so silhouettes never look boxy while keeping playable corridors 100% connected.
3. **Layer 3 — Independent Local Decoration**:
   - Populate each City Parcel safely inside its own bounds (streets, buildings, curbs, plazas, benches).
   - Populate each Route Box safely inside its own bounds (tall grass clearings, 1-way jumpable ledges, signposts, flowers, straight water-only bridges, and wall-to-wall sealed gatehouses).
4. **Layer 4 — Strict Judge Verification + Mandatory 1:1 Player-Zoom Visual Sign-Off**:
   - Run the Strict Map Judge test suite (`test_aventura/tests/map/mapGoldenRulesJudge.test.ts`) across `128x128`, `256x256`, `400x400`, `Kanto`, and `Johto`.
   - **Mandatory 1:1 Player-Zoom Visual Inspection**: NEVER approve a map solely from zoomed-out satellite overviews (where 1 tile is ~5 px and overlapping props, 1-tile fences, or truck collisions are invisible). Every visual audit MUST include **1:1 native-scale crops** of: (1) Port + pickup truck + cargo, (2) a City perimeter & fences, (3) a Route with jumpable ledges + tall grass, and (4) a Mountain/Forest/Fountain boundary, inspected by eye before presenting results.

---

## Group A — 8 Hard Physical Invariants (Must NEVER Fail)

1. **Real Walkable & Surf Progression**:
   - From the starting town, every early/mid-game settlement (Badges 0–4) and the Port must be reachable on foot (without crossing water or cliffs).
   - **1 to 2 late-game island/coastal cities (Badge 5+, e.g. Cinnabar / Cianwood)** may be reachable strictly via **Surf maritime routes** framed by continuous sea-rock barriers.
   - The **Pokémon League** may use varied grand entrance settings across procedural seeds (elevated mountain plateau with connected stairs, ground-level ceremonial meadow/valley citadel, or coastal sanctuary), while canonical Kanto keeps its classic elevated Indigo Plateau; in **all** variants the League doorway must be 100% reachable (never walled off without stairs or paths).
2. **Water-Only, Homogeneous, Crossing-Only Bridges & Unobstructed Port Exit**:
   - Wooden bridges may exist **exclusively on water cells** (zero bridge tiles on sand, grass, or dirt) with 100% homogeneous style per connected component (`stone_pier > silence_wood > golden_wood > default_boardwalk`).
   - Route 12 Silence Bridges keep 2-tile corridors intact past side-attached `>= 3x3` framed resting decks, L-bends, and T-junctions with zero dead-end stubs; inland river/lake bridges must cross opposing shores (or form perpendicular fishing piers) and never hug a single riverbank broadside; Surf resting-islet wooden bridges (`findOppositeShoreBridgeSpan`) are strictly shore-to-shore crossings connecting opposing dry land (zero dead-end stubs sticking into open ocean).
   - No bridge, island, or barrier may cross in front of the Vermilion Port ship's open-ocean departure corridor.
3. **Zero Buildings on Cliffs, Water, or Beach Sand**:
   - No building footprint cell may overlap a mountain cliff, water cell, or loose beach sand. Every building doorway (`doorX, doorY + 1`) must remain unobstructed and connected to the local street/path.
4. **Zero Ghost Stone Plazas**:
   - Urban cobblestone/paved plaza tiles (`pavedPlazaCells`) may only exist inside a settlement footprint adjacent to real buildings (`<= 6` tiles on open plazas, or up to the enclosed outer wall within parcel bounds `<= 12` tiles on `full_stone_metropolis` + `walled_perimeter` cities)—never as empty slabs stranded in forests or wilderness.
5. **Zero Beach Fences or Blocked Exits**:
   - Fences and decorative bush rows may never be stamped on beach sand cells or blocking route entrances, doorways, or stair landings.
6. **Hermetic Route Gatehouses**:
   - Every route gatehouse must have a clean walkable corridor through its archway and impassable lateral seals anchored flush to surrounding trees or cliffs (zero walk-around bypasses).
7. **Functional Mountain Stairs & Single-Palette Cordilleras**:
   - Every elevated plateau hosting a landmark (such as the League) must include walkable stairs connected to the approach road. Each connected mountain massif uses a single coherent rocky palette (`brown` or `gray`).
8. **Single Ownership / Reservation Invariant**:
   - Reserved cells (Port sea corridor, building footprints, doorsteps, cliff walls, stair landings) are immutable to later decoration, path, or bridge passes.

---

## Group B — 7 Pokémon Aesthetic Mandates

1. **Organic Silhouettes (No Boxy Frames or Lego Rows)**:
   - Continents and presets must have natural peninsulas, bays, and varied coastlines—never a full-frame square box, never 3 boxy island-cities lined up like Lego bricks, and never giant naked sand blobs stranded mid-continent.
2. **Organic Mountain Ranges (No Giant Rectangles)**:
   - Mountain chains must form natural sinuous ridges and terraces (Mt. Moon / Victory Road style)—never massive solid rectangular blocks or closed rings trapping a town inside.
3. **Organic Dense Forest Canopies (No Orchard Columns)**:
   - Forests must form dense overlapping foliage walls with irregular clearings (Viridian Forest style). Planting trees in rigid identical vertical/horizontal columns (`| | | |`) is strictly forbidden.
4. **Vermilion City (Ciudad Carmín) Coastal Rock Cordon**:
   - All oceanic continent coastlines and Surf corridor flanks (`oceanMask === true`; strictly zero sea rocks inside inland lakes or rivers) must be framed by clean diagonal/2-tile stepping-stone `poke_water_rocks_calm.png` cordons (`lineOceanFrontierWithVermilionCordon`) with a rounded `'water_deep'` tile directly beneath each boulder and zero 4-connected orthogonal rock clumps, complemented inside sea route boxes by curved 5-rock reef formations, richly dressed resting islets, and stratified Swimmer trainer bands.
5. **Living GBA Routes**:
   - Every route corridor is framed by natural barriers and populated with clean tall-grass patches, useful 1-way jumpable ledges, signposts, wildflowers, and signature accents (bridges over rivers, cuttable shortcuts, berry groves).
6. **Distinct Urban Identities (FireRed Option A + Option 1)**:
   - Flat towns and routes use uniform classic green grass (`temperate_meadow` -> `poke_grass_plain.png`) with continuous autotiled dirt streets (`poke_dirt_path`) so city exits flow seamlessly into routes without stone-to-dirt scissor cuts or green-halo `poke_curb` overlays.
   - Crisp autotiled cobblestone (`CANONICAL_STONE_PLAZA_BRUSH`) is reserved strictly for civic focal plazas (Metropolis Fountain Plazas with vertical/horizontal benches and lamps) and the Pokémon League ceremonial plaza set cleanly on uniform classic `temperate_meadow` grass (zero `volcanic_plateau` gravel clash).
   - Subtle light-meadow clearings (`viridian_forest` -> `poke_grass_meadow_*`) appear only outside City Boxes and >= 2 tiles away from cliffs.
7. **Recognizable Kanto & Johto Presets**:
   - Canonical Kanto and Johto presets preserve their iconic geography (clean Cinnabar Island free of cliff-overlapping houses, unobstructed Vermilion Port, reachable Indigo Plateau, authentic non-square Johto silhouette).

---

## Parcel-First ("Cajas") Roadmap Status

- **Completed — Block 1 (`v1`–`v10`, `40/40` tests passing, `✨ Auto-Sanar (0)`)**:
  - Unified `128x128` & `256x256` Parcel-First engine wired to Studio sliders and 6 regional climate archetypes (`parcelClimateProfiles.ts`).
  - Continuous quantile-field mountain fill (1–3 tier canyons, gray granite & brown Mt. Moon clay), multi-axis rivers & organic lakes.
  - Authentic FireRed Option A ground discipline + Option 1 seamless dirt roads & civic cobblestone plazas.
  - Contact-sheet verified Block 1 assets: HM Cuttable Trees, HM Strength Boulders, Berry Seedling Gardens, Explorer Rest Camps, Gym Signs, symmetric League pedestals, Pewter Museum (`16x8`), and Pokémon Tower (`7x15`), with all broken/mislabeled sprites blacklisted.
- **Completed — Block 2 (Asymmetric Geography, Coastal Silence Bridges, Multi-Coast Surf Islands & Dual-Mouth Mountain Tunnels)**:
  1. Broke rigid `4x4` macro-sector lattice symmetry in `parcelFreeLayout256.ts` + `parcelFreeLayoutFeatures.ts` via irregular band widths, diagonal brick-stagger, AABB-guarded wide city jitter, and 5 asymmetric macro-silhouettes (`organic_arc`, `twin_valleys`, `diagonal_sweep`, `coastal_peninsula`, `grand_ring`).
  2. Added long coastal bay bridges (`silence_wood` Silence Bridge boardwalk style with unbroken 2-tile corridors and framed `>= 3x3` resting decks, zero 1-tile protrusions) strictly over open ocean bays/straits (`silenceBridgeKeys` wired through `canvasTerrainPathBlitter.ts` -> `resolveCanonicalBridges`), honoring `allowBridges: false`.
  3. Enabled multi-coast Badge 5+ Surf Islands across all 4 ocean flanks (`north`, `south`, `east`, `west`) with adaptive continent-facing gateways and continuous BFS-traced shallow-water Surf channels (`traceOceanSurfWaypoints`).
  4. Added dual-mouth mountain tunnel caves piercing shared massifs with a central rock divider spur between distinct valleys, emitting paired `cave_entrance` POIs (`transitPairId`, `isTransitCaveEntry`/`Exit`, `transitTargetId`) and `isTransitCaveWarp` edges.
  5. Hardened `WorldOccupancyBoard.tryClaimBuilding` (strict City Box containment), `parcelCityComposer.ts` (2-tile doorstep alignment, pine-after-streets ordering, Oak's Lab priority, east-flank League routing), and `2x2` diagonal coastal sand pinch cleanup for 0 raw autotile defects.
  6. Closed 5 user-reported 1:1 visual QA fixes (`41/41` tests in `parcelBoxWorldEngine.test.ts`): canonical `7x6` port dock with 3-tile-wide stone pier, zero orphan `1x1` grass capes & smooth coastal `grass | sand | water` rounding, real wall-to-wall HM01 Cut & MO04 Strength roadblocks on `pathGrid` (pine-first flanks, zero empty fenced pens), and authentic Route-1 anchored jumpable ledges with 3-row tall-grass bypass strips.
- **Completed — Block 3 (3A + 3B, `v0.8.0`, `124/124` test files / `915/915` tests passing, `✨ Auto-Sanar (0)`)**:
  1. **Block 3A**: Promoted Parcel-First ("Cajas") as the primary Continent Studio generator across `128²`, `256²`, and `400²` (`parcelFreeLayoutScale.ts`, `6×6` lattice @ 400) with regional climate selector (`climateArchetype`), canonical `Kanto`/`Johto` presets, and full `mapGoldenRulesJudge.test.ts` coverage (`136/136`).
  2. **Block 3B**: Added both-flank maritime Surf channel rock framing (`maritimeBarrierEngine.ts`), iconic route sub-zones (`parcelRouteSubzones.ts`: Viridian forest labyrinth ribs, Silence-Bridge approach signs, alpine lookouts), 13 context-aware 4-direction FireRed NPC archetypes (`parcelNpcComposer.ts` + 52 sprites in `canon/npcs/`), and SHA-256/1:1 deduplicated 2nd-batch Kanto prefabs (`house_pewter_slate` 5x5, complete `11x7` `power_plant` from `firered_route_10.png`, `poke_pot_clay_urn.png`, `poke_signpost_wood_small.png`, and docked `poke_ship_seagallop_east/west.png`).
- **Completed — Block 4A (4A–4A.6: Composable GBA Cities, Beaches, Coherent Perimeters & Living Overworld Pokémon)**:
  - Compact 10-typology GBA/Johto/Hoenn districts (`parcelCityGridTypologies.ts`, `parcelCityOrganicTypologies.ts`), 4-axis composable urban genome (`parcelCityPalettes.ts`, banning `highland_gravel` and rustic wood rails in stone cities), geographically varied beaches (`ensureCoastalSand2x2Backing`), merged `CANONICAL_SAND_BEACH_BRUSH` coastal cities, complete 4-corner flush `urban_hedge` / `urban_railing` stone perimeters, anti-repetition caps (`<= 2` urns, unique city Pokémon), and Option 3 `merrp` overworld Pokémon (`parcelPokemonComposer.ts`).
- **Completed — Block 4B & 4C (Geography-Driven Route Variety, Marine Archetypes, Tactical Trainers & Exploration Rewards)**:
  1. **Block 4B (Route Variety & Geography Alignment)**: Geography & topological-role `RouteGenome` selection (`parcelRoutePlanning.ts`), morphable multi-segment envelopes (`short_transition`, `pinch_and_meadow`, `clearing_plaza`, `dual_lane_fork` with `branchWaypoints`), pre-autotile internal mountain cliff reliefs (`RouteInternalReliefSpec`), BFS-verified Viridian pine labyrinths + cornered/gated meadow fences with beach/city clearance + table-driven tall-grass belts (`parcelRouteLandArchetypes.ts`), single-signpost lock, and 4 distinct rotating Surf maritime archetypes (`rock_channel_slalom`, `stepping_stone_islets`, `sandbar_shoals`, `mixed_coast_bridge`) in `parcelRouteMarineEngine.ts`.
  2. **Block 4C (Route Life & Exploration Rewards)**: Tactical route trainer placement (`parcelRouteEncounters.ts` via `parcelNpcComposer.ts`) with unobstructed cardinal line-of-sight onto roads/bridges/tall-grass exits and global `>= 8` spacing, plus BFS-verified `GroundItemPlacement[]` exploration caches (`behind_ledge`, `behind_cut_tree`, `behind_strength_boulder`, `forest_dead_end`, `mountain_alcove`, `surf_islet_cache`) on `RegionalGenerationPipelineResult.groundItems` (visual Poké Ball sprite asset deferred to a later asset pass).
- **Completed — Blocks 6–8 (Visual Polish, Route 12 Bridges, Solid-Wall Caves & Conditional Path Halos)**:
  - Organic `>= 2`-wide freshwater lakes, continuous `poke_bridge_h_bot.png` planks, full-bleed `32x32` Silence Bridge deck borders, 100% homogeneous bridge components, Route 12 intact 2-tile corridors with zero dead-end stubs, zero shore-grazing inland bridge shelves, solid-wall south-cliff cave anchoring, clean `temperate_meadow` + `open_natural` Pokémon League, 1-tile rounded gate hedge caps, seamless dirt↔coastal-sand merging, and 12 transparent conditional `#b8e0a0` dirt-path grass halo overlays (strictly on flat green grass).
- **Completed — Block 9 (Continuous Orthogonal Box Mosaic, 1:1 Box-True World, Vermilion Coast & Anchored Studio Camera)**:
  - Seamless closed orthogonal box mosaic (`parcelBoxMosaicEngine.ts`) with `Solo Cajas` (`boxes_only`) view, zero tiny glue boxes (`route_gate`/`port_dock`), `0`-gap flush boundaries, zero overlaps, Welsh-Powell `mosaicColorSlot` coloring, centered interior box labels, and strictly orthogonal `fromNode -> toNode` route polylines (`9.1`–`9.7`).
  - Strict 1:1 Box-True World coupling (`preNormalizeBlueprintLandRoutes`, `stampSeaRouteBoxesProtection`, `buildTransitableGrid` with `0` transitable/tall-grass/ledge leaks outside boxes), coastal Surf island re-anchoring (`reanchorSurfIslandsNearMainland`), compact `14–18`-tile sea boxes with Simplex-noise organic rims, Vermilion City stepping-stone coastal rock cordons (`lineOceanFrontierWithVermilionCordon` on `'water_deep'`, zero lake/river rocks), shore-to-shore-only islet bridges (`findOppositeShoreBridgeSpan`), multi-prop resting islets (`dressIsletSecondaryAccents`), and stratified Swimmer density (`placeSeaRouteSwimmers`) (`9.8`–`9.12`).
  - Viewport-centered anchored zoom (`+/-`, mouse wheel, two-finger touch pinch) with anti-black-screen pan clamping (`computeAnchoredViewportZoom` + `clampViewportPan` in `svgCoordinateUtils.ts` / `RegionalContinentStudioView.vue`, verified in `continentViewportZoom.spec.ts`).
- **Completed — Block 10 (Phases 10A–10E: Game Freak 10/10 Overworld Polish, 20-Seed Visual Audit & Permanent Judge Lock)**:
  1. **Phase 10A (Assets, Compact Surf & Mountain Relief)**: Eradicated missing canonical sprite references (`poke_flowers_blue.png` → verified canonical flowers, `poke_tree_oak_yellow.png`), anchored every Surf Island strictly to its actual route origin city (zero 150–330-tile 90° Surf laser pipes; compact sea spans `<= 68`), enforced strict single-palette mountain proximity (`gray` vs `brown` collision elimination), and guaranteed a `>= 4%` dry-land mountain relief floor on `400×400` worlds.
  2. **Phase 10B (FireRed Classic Gateways, Silence Bridges, Caves & 3-Variant Vermilion Harbor)**: Enforced clean FireRed classic separated dirt↔cobblestone city gateways with closed stone curbs and zero boardwalk leaks (`canvasTerrainPathBlitter.ts`), guaranteed 100% Silence Bridge shore-to-road connections and zero `1×1` deep-water pixels or sand flowers, eliminated tunnel-bypass stairs & cliff-wall rock overlaps (`cavePlacementEngine.ts` + `parcelBoxWorldEngine.ts`), and redesigned the Vermilion Harbor with a strict sea-rock/Swimmer exclusion zone, flush Seagallop Ferry mooring, clean sandy pier shoulders, and 3 rotating coastal layouts (`classic_promenade`, `lighthouse_harbor`, `cargo_quay_east` via `PortLayoutVariant`).
  3. **Phase 10C (Urban Architecture, Option B Fences, Overhangs & Surf Islands)**: Synthesized 10 canonical `poke_fence_wood_rail_*.png` horizontal-rail sprites (Option B: `wood_rail` for residential yards/Starter Town/Surf Islands; `wood_post` preserved for wild routes & rustic perimeter walls), capped enclosed urban yards at `<= 2` with guaranteed open 2-tile exits, eliminated orphan fence stubs & benches touching fences, enforced full cobblestone fountain plazas, clean `power_plant` overhangs (`top:2/left:1/right:1`), zero wild grass flowers on paved plazas, zero adjacent visual-triplet clone houses (`house_gray_small`/`house_wood_brown`/`house_cerulean_orange`), clean Pokémon League courtyards, varied organic urban ponds, zero inland `coastal_sand_plaza` cities, zero pines on sand, and Cinnabar-style Surf Island towns.
  4. **Phase 10D (Organic Macro-Topography, 6 Scenic Oceanic Island Archetypes, BFS NPCs & HM Seals)**: Replaced symmetric inverted-T cave massifs with 5 asymmetric organic mountain archetypes (`parcelCaveMassifShapes.ts`) and eliminated all enclosed `height = 0` mountain courtyards; balanced `400×400` vertical continent placement and broke `>= 4`-city straight horizontal trains; replaced 62 cloned ocean donut lakes and mirrored "ears" with `OceanicIsletGenome` (`parcelOceanicIslets.ts`) spanning 6 scenic archetypes (`surf_treasure_isle`, `lighthouse_atoll`, `volcanic_crag`, `lagoon_cay`, `emerald_sanctuary`, `reef_arch`) × 3 sizes × 3 sub-variants × 6 organic silhouettes with Surf-reachable explorer treasure caches; broke military `| | | |` League/route pine borders with mixed oak/pine stagger; synchronized NPC placement with exact final `transitableGrid` (zero canopy/ledge/signpost/alley/stranded NPCs); and added post-forest verification (`parcelRouteHygiene.ts`) locking both-end anchored ledges and BFS-sealed HM Cut/Strength roadblocks.
  5. **Phase 10E (Permanent Invariant Lock & 20-Seed Verification)**: Locked all 10 Block 10 invariants permanently across all 20 audit seeds in `block10GameFreakPolish.test.ts` and Rules 24–26 in `mapGoldenRulesJudge.test.ts` (100% pass rate, 0 autotile defects, 0 Chromium runtime errors).
  6. **Phases 10F–10H (User QA Polish — Bridges, Metroidvania Progression, Viridian Tall-Grass Glades & Living Oceanic Islands)**: Aligned every bridge abutment flush with dry land and preserved continuous dirt junctions at `route_junction` POIs (`10F.1`); connected fence gate caps (`gate_post_l`/`r`, `10G.1`); enforced real Metroidvania HM gating with zero boulder walls (`10G.2`); guaranteed distinct tall-grass glades inside every Viridian Forest labyrinth and capped fenced route gardens at `<= 1` (`10H.1`, `10H.2`); and transformed oceanic islands into living destinations with habitable cottages, lighthouses, 2×2 footpaths, wild tall grass, island NPCs, and compact 2.5D volcanic crags (`10G.3`, `10H.3`).
  7. **Phase 10I (Closed Coastal City Corners, Dense Large Routes, 100% Natural Tree/Mountain HM Gates & Zero Pencil Islands)**: Closed coastal `walled_perimeter` city corners (`10I.1`); scaled large routes (`>= 480` tiles) to `4–7` trainers plus multi-tree divider copses, anchored ledges, and mossy boulder outcrops (`10I.2`); replaced all HM gate/alcove fence wings with 100% natural interlocking pine/oak walls and pure-pine Z/S woodland chicanes (`10I.3`); and eradicated skinny pencil islands, orphan coastal specks, and narrow elongated coastal spits across `256×256` and `400×400` (`10I.4`), verified across `131/131` `test_aventura` test files (`1,034/1,034` tests).
