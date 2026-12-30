# Purpose

Manage visual asset gallery and master spritesheet grid inspector components for GBA tile mapping.

## Ownership

Frontend Engineers / Tooling Developers.

## Local Contracts

- `AssetGalleryPanel.vue`: Paginated catalog panel displaying pre-cropped canonical tiles and prefabs.
- `MasterSheetCanvas.vue`: Interactive canvas renderer overlaying grid coordinates and asset bounds over raw tileset sheets.
- `RegionalNetworkSvgOverlay.vue`: Renders every settlement, island, cave massif, land route, and maritime route as a single closed orthogonal mosaic polygon (`compileOrthogonalPolygon`) with centered interior labels (`labelPos`) in both `hybrid` and `boxes_only` (`Solo Cajas`) display modes, distinct adjacent route colors (`mosaicColorSlot`), and strictly orthogonal `fromNode -> toNode` route polylines following real walkable paths (allowing straight cross-map lines exclusively for underground transit cave warps `isTransitCaveWarp`).
- `ContinentStudioControls.vue`: Hosts Continent Studio sliders and regional climate/terrain generator controls.

## Key Files

- [`AssetGalleryPanel.vue`](./AssetGalleryPanel.vue): Module implementation.
- [`AutotilePatchCard.vue`](./AutotilePatchCard.vue): Module implementation.
- [`AutotileReportModal.vue`](./AutotileReportModal.vue): Module implementation.
- [`ContinentStudioControls.vue`](./ContinentStudioControls.vue): Reactive Continent Studio parameter sidebar for seed, world dimensions, ocean/mountain/lake/POI sliders, and organic filler controls.
- [`MasterSheetCanvas.vue`](./MasterSheetCanvas.vue): Module implementation.
- [`RegionalNetworkSvgOverlay.vue`](./RegionalNetworkSvgOverlay.vue): Interactive SVG overlay rendering seamless orthogonal mosaic polygons, centered box labels, orthogonal walkable route paths, and cave warp connectors.
- [`StudioAssetCatalogTab.vue`](./StudioAssetCatalogTab.vue): Searchable canonical asset gallery backed by `CANONICAL_ASSETS_MANIFEST` for freeform sprite stamping (`S`).
- [`StudioEntitySelectionOverlay.vue`](./StudioEntitySelectionOverlay.vue): 60 FPS SVG selection marquee, drag ghost preview, and live stamp ghost overlay for any editable map entity.
- [`StudioInspectorTab.vue`](./StudioInspectorTab.vue): Universal entity and POI property inspector (exact X/Y, rotate, duplicate, delete, POI rename, route connection creation/removal with undo/redo, inline route gate editor).
- [`StudioLayersTab.vue`](./StudioLayersTab.vue): Photoshop-style map layers panel with per-layer visibility (eye), edit lock (padlock), and live entity counts.
- [`StudioRightPanel.vue`](./StudioRightPanel.vue): Collapsible 5-tab right dock (`Capas`, `Assets`, `Propiedades`, `Región`, `Generador`) maximizing canvas viewport area.
- [`StudioBoxesAndFlagsOverlay.vue`](./StudioBoxesAndFlagsOverlay.vue): Unified interactive overlay for moving/resizing POI/route `parcelBoxes` (4 corners) and dragging decimal `territoryFlags`.
- [`StudioRegionTab.vue`](./StudioRegionTab.vue): Regional metadata, `worldPlacement`, `interRegionLinks` CRUD, and live `RegionPackage` validator tab.
- [`StudioRouteGateEditor.vue`](./StudioRouteGateEditor.vue): Inline route gate condition editor for authoring HMs, min badges, key items, story flags, day phases, custom block messages, and exact obstacle coordinates on `RouteEdge` connections.
- [`StudioRouteGateObstaclesOverlay.vue`](./StudioRouteGateObstaclesOverlay.vue): Interactive drag-and-drop world overlay rendering gated route obstacle sprites in Continent Studio so users can position `RouteEdge.gate.obstaclePosition` to exact integer tiles.
- [`StudioStatusBar.vue`](./StudioStatusBar.vue): Thin bottom status bar displaying grid XY, terrain readout, worker status, entity counts, and zoom percentage.
- [`StudioToolOptionsBar.vue`](./StudioToolOptionsBar.vue): Photoshop-style contextual options bar dynamically adapting to the active studio tool.
- [`StudioToolRail.vue`](./StudioToolRail.vue): Vertical left tool rail (`V/H/B/L/G/I/S/E/J`) with keyboard shortcut badges and Spanish tooltips.
- [`StudioTopBar.vue`](./StudioTopBar.vue): Top workspace bar hosting presets (`Kanto`/`Johto`), Undo/Redo, display modes, zoom controls, and JSON/PNG export.

## Work Guidance

- Canvas rendering must support hardware acceleration and clean unmount cleanup.
- All emojis in labels must use approved `.icon` or `.emoji-inline` wrapper classes.

## Verification

- `npm run lint`
- `npm run sim:e2e`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
