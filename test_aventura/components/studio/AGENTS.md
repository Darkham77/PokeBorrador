# Purpose

Manage visual asset gallery and master spritesheet grid inspector components for GBA tile mapping.

## Ownership

Frontend Engineers / Tooling Developers.

## Local Contracts

- `AssetGalleryPanel.vue`: Paginated catalog panel displaying pre-cropped canonical tiles and prefabs.
- `MasterSheetCanvas.vue`: Interactive canvas renderer overlaying grid coordinates and asset bounds over raw tileset sheets.
- `RegionalNetworkSvgOverlay.vue`: Renders every settlement, island, cave massif, land route, and maritime route as a single closed orthogonal mosaic polygon (`compileOrthogonalPolygon`) with centered interior labels (`labelPos`) in both `hybrid` and `boxes_only` (`Solo Cajas`) display modes, distinct adjacent route colors (`mosaicColorSlot`), and strictly orthogonal `fromNode -> toNode` route polylines following real walkable paths (allowing straight cross-map lines exclusively for underground transit cave warps `isTransitCaveWarp`).
- `ContinentStudioControls.vue`: Hosts Continent Studio sliders, regional climate presets, and display mode toggles (`tiles`, `hybrid`, `pokégear`, `boxes_only`).

## Key Files

- [`AssetGalleryPanel.vue`](./AssetGalleryPanel.vue): Module implementation.
- [`AutotilePatchCard.vue`](./AutotilePatchCard.vue): Module implementation.
- [`AutotileReportModal.vue`](./AutotileReportModal.vue): Module implementation.
- [`ContinentStudioControls.vue`](./ContinentStudioControls.vue): Reactive Continent Studio parameter sidebar, seed/size controls, and display mode selector (including `Solo Cajas` / `boxes_only`).
- [`MasterSheetCanvas.vue`](./MasterSheetCanvas.vue): Module implementation.
- [`POIDetailDrawer.vue`](./POIDetailDrawer.vue): Module implementation.
- [`ProceduralMapViewer.vue`](./ProceduralMapViewer.vue): Module implementation.
- [`RegionalBrushDock.vue`](./RegionalBrushDock.vue): Contextual floating dock and mobile bottom drawer hosting Continent Map heal/creative brush tools, parameter pills, and the Defect Inspector.
- [`RegionalLocalMapModal.vue`](./RegionalLocalMapModal.vue): Module implementation.
- [`RegionalNetworkSvgOverlay.vue`](./RegionalNetworkSvgOverlay.vue): Interactive SVG overlay rendering seamless orthogonal mosaic polygons, centered box labels, orthogonal walkable route paths, and cave warp connectors.
- [`RegionalStudioToolbar.vue`](./RegionalStudioToolbar.vue): Module implementation.
- [`RegionalUrbanSvgOverlay.vue`](./RegionalUrbanSvgOverlay.vue): Module implementation.
- [`StudioAdventureGraphInspector.styles.scss`](./StudioAdventureGraphInspector.styles.scss): Module implementation.
- [`StudioAdventureGraphInspector.vue`](./StudioAdventureGraphInspector.vue): Module implementation.
- [`StudioAdventureGraphViewport.styles.scss`](./StudioAdventureGraphViewport.styles.scss): Module implementation.
- [`StudioAdventureGraphViewport.vue`](./StudioAdventureGraphViewport.vue): Module implementation.
- [`StudioAssetImportModal.styles.scss`](./StudioAssetImportModal.styles.scss): Module implementation.
- [`StudioAssetImportModal.vue`](./StudioAssetImportModal.vue): Module implementation.
- [`StudioCanvasViewport.vue`](./StudioCanvasViewport.vue): Module implementation.
- [`StudioConfirmModal.vue`](./StudioConfirmModal.vue): Module implementation.
- [`StudioConnectionsViewport.vue`](./StudioConnectionsViewport.vue): Module implementation.
- [`StudioGeographicViewport.vue`](./StudioGeographicViewport.vue): Module implementation.
- [`StudioInspector.vue`](./StudioInspector.vue): Module implementation.
- [`StudioLayersPanel.vue`](./StudioLayersPanel.vue): Module implementation.
- [`StudioModalShell.vue`](./StudioModalShell.vue): Reusable modal container layout shell for studio dialogs.
- [`StudioProceduralConfigModal.vue`](./StudioProceduralConfigModal.vue): Module implementation.
- [`StudioSpritePipelineModal.vue`](./StudioSpritePipelineModal.vue): Module implementation.
- [`StudioTileCatalogDrawer.vue`](./StudioTileCatalogDrawer.vue): Module implementation.
- [`StudioToolbar.vue`](./StudioToolbar.vue): Module implementation.

## Work Guidance

- Canvas rendering must support hardware acceleration and clean unmount cleanup.
- All emojis in labels must use approved `.icon` or `.emoji-inline` wrapper classes.

## Verification

- `npm run lint`
- `npm run sim:e2e`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
