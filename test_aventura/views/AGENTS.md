# Purpose

This directory houses the top-level route views for in-browser creative studio tooling.

## Ownership

Poké Vicio Development Team.

## Local Contracts

### Directory Scope & Responsibilities

- **`MapStudioView.vue`**: Master page layout for `/studio/map`. Dynamically orchestrates the Macro Regional World Editor (`StudioToolbar`, `StudioAdventureGraphViewport`, `StudioAdventureGraphInspector`) and the Micro Local Cell/Tile Editor (`StudioToolbar`, `StudioLayersPanel`, `StudioTileCatalogDrawer`, `StudioCanvasViewport`, `StudioInspector`).

### Key Architectural Rules

1. **Decoupled View Orchestration**: The view switches layout reactively based on `adventureGraphStore.activeMode`. In regional modes ('graph', 'terrain', 'structures'), it renders the macro regional graph; in 'tile' mode, it renders the 3-panel micro cell editor (left: layers + catalog, center: canvas, right: inspector).
2. **Deterministic Control IDs**: All form inputs, modal dialog controls, navigation buttons, and export triggers must specify unique `id` attributes.
3. **Seamless State Roundtrip**: Changes in local cell editing mode are saved back into the active node of `useMapAdventureStudioStore` upon clicking return, ensuring 0 state desynchronization.
4. **Graceful Asset Ingestion**: Preloads tile catalog registry from static public assets upon mount, falling back to procedural generation gracefully.
5. **Viewport-Centered Anchored Zoom & Anti-Black-Screen Clamping (`RegionalContinentStudioView.vue`)**: Any zoom mutation (`+/-` floating buttons, mouse wheel, or two-finger touch pinch) on a `transformOrigin: '0 0'` stage MUST compute updated `panX`/`panY` around the active screen focal point (viewport center for buttons, pinch midpoint for touch, cursor for wheel) via `computeAnchoredViewportZoom` and clamp pan via `clampViewportPan` (`svgCoordinateUtils.ts`), auto-centering maps smaller than the viewport and cancelling active GSAP camera tweens so zooming out can never fling the map off-screen into black void.

## Key Files

- [`AdventureGraphStudioView.vue`](./AdventureGraphStudioView.vue): Module implementation.
- [`AssetAtlasInspectorView.vue`](./AssetAtlasInspectorView.vue): Module implementation.
- [`AutotileStudioView.vue`](./AutotileStudioView.vue): Module implementation.
- [`KantoAdventureView.vue`](./KantoAdventureView.vue): Module implementation.
- [`LocalTileStudioView.vue`](./LocalTileStudioView.vue): Module implementation.
- [`MapStudioView.vue`](./MapStudioView.vue): Module implementation.
- [`RegionalContinentStudioView.vue`](./RegionalContinentStudioView.vue): Top-level Continent Studio workspace orchestrating controls sidebar, viewport-centered anchored pan/zoom/pinch (`computeAnchoredViewportZoom` + `clampViewportPan`) rAF dirty-rect viewport, creative/heal pointer interactions, brush reticle, and `RegionalBrushDock`.

## Work Guidance

- Adhere to domain-type-first contracts without loose any/unknown or naked strings.
- Maintain high cohesion, low complexity, and test coverage across all module modifications.

## Verification

- Run fast lint suite: `npm run lint`
- Run automated tests: `npm run test`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
