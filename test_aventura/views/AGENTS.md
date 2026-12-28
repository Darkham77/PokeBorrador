# Purpose

This directory houses the top-level views for the in-browser adventure sandbox and creative studio suite (`Croquis Kanto`, `Continent Studio`, `Autotile Studio`, and `Atlas Inspector`).

## Ownership

Poké Vicio Development Team.

## Local Contracts

### Key Architectural Rules

1. **Tab-Driven Cross-Studio Navigation**: Top-level views switch active tabs via typed `emit('navigate', tool: AdventureSuiteToolId)` events handled by `../App.vue` (never `router.push(...)` against the sandbox memory router).
2. **Deterministic Control IDs**: All form inputs, modal dialog controls, navigation buttons, and export triggers must specify unique `id` attributes.
3. **Graceful Asset Ingestion**: Preloads canonical tile and atlas assets from static sandbox paths cleanly.
4. **Viewport-Centered Anchored Zoom & Anti-Black-Screen Clamping (`RegionalContinentStudioView.vue`)**: Any zoom mutation (`+/-` floating buttons, mouse wheel, or two-finger touch pinch) on a `transformOrigin: '0 0'` stage MUST compute updated `panX`/`panY` around the active screen focal point (viewport center for buttons, pinch midpoint for touch, cursor for wheel) via `computeAnchoredViewportZoom` and clamp pan via `clampViewportPan` (`svgCoordinateUtils.ts`), auto-centering maps smaller than the viewport and cancelling active GSAP camera tweens so zooming out can never fling the map off-screen into black void.
5. **`<KeepAlive>` Active-View Gating & Cached Viewport Rects**: Views hosted inside `App.vue`'s `<KeepAlive>` sharing `useRegionalContinentStudioStore` MUST gate heavy derived computations (such as `worldGraph` Dijkstra compilation), `requestAnimationFrame` composites, and global keyboard listeners behind `onActivated` / `onDeactivated` lifecycle hooks. High-frequency `pointermove` and `wheel` handlers MUST read viewport geometry through `createViewportRectCache` (`logic/utils/svgCoordinateUtils.ts`) rather than calling `getBoundingClientRect()` per event.
6. **Zero-Tailwind Main-Game Library Parity & `AdventurePlayerAdapter` Boundary (`KantoAdventureView.vue`, `App.vue`)**: Standalone views in `test_aventura/` MUST NOT rely on external CSS CDNs (such as Tailwind CDN) or custom modal forks (`AdventureModal.vue`). All styling must use scoped SCSS backed by `@/styles/core/tools` tokens, all overlays/dialogs in Croquis Kanto must reuse `src/components/common/BaseModal.vue`, all Pokémon sprites must resolve via `getAssetUrl`, and `KantoAdventureView.vue` must isolate player state and gameplay hooks behind the optional `AdventurePlayerAdapter` prop (defaulting to `createSandboxAdventurePlayerAdapter()`) so main-game integration requires only injecting a Pinia-backed adapter.
7. **1:1 Touch-to-World Coordinate Projection & Mobile Overlay Drawer Discipline (`RegionalContinentStudioView.vue`)**: `resolveViewportTileCoords` MUST map `pointerType === 'touch'` 1:1 to `(clientX, clientY)` with zero artificial Y reticle offsets, refreshing `viewportRectCache.measure()` on `pointerdown` and cancelling `activeEntityDrag` on two-finger pinch. On viewports `<= STUDIO_MOBILE_BREAKPOINT_PX`, `StudioRightPanel` starts collapsed, renders as a fixed overlay drawer with backdrop (never crushing the canvas), auto-collapses when picking a stamp asset, and is never force-opened when selecting an entity.

## Key Files

- [`AssetAtlasInspectorView.vue`](./AssetAtlasInspectorView.vue): Side-by-side GBA master spritesheet inspector, canonical asset gallery, and JSON snippet generator.
- [`AutotileStudioView.vue`](./AutotileStudioView.vue): Real continent autotile patch inspector (3x3, 5x5, 7x7) and defect report bench synchronized with `useRegionalContinentStudioStore`.
- [`KantoAdventureView.vue`](./KantoAdventureView.vue): Generated continent adventure orchestrator rendering live Continent Studio worlds (canonical presets, saved profiles, procedural maps, and JSON imports) with real-road GSAP travel, clickable city building hotspots, and per-map progress persistence.
- [`KantoBoxesFlagsEditorView.vue`](./KantoBoxesFlagsEditorView.vue): Temporary visual parcel-box and war-territory-flag editor for `kanto_full_official.png` supporting drag/resize and JSON diff export.
- [`RegionalContinentStudioView.vue`](./RegionalContinentStudioView.vue): Top-level Continent Studio workspace orchestrating controls sidebar, viewport-centered anchored pan/zoom/pinch (`computeAnchoredViewportZoom` + `clampViewportPan`) rAF dirty-rect viewport, creative/heal pointer interactions, brush reticle, and `RegionalBrushDock`.

## Work Guidance

- Adhere to domain-type-first contracts without loose any/unknown or naked strings.
- Maintain high cohesion, low complexity, and test coverage across all module modifications.

## Verification

- Run fast lint suite: `npm run lint`
- Run automated tests: `npm run test`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
