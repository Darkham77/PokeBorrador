# Purpose

Unit and component test suites for developer studios and asset mapping tools.

## Ownership

Frontend QA / Tooling Developers.

## Local Contracts

- `assetAtlasGrid.spec.ts`: Component test verifying grid rendering, asset selection, and canvas coordinate translations.
- `continentStudioRegionAuthoring.spec.ts`: Node-native suite verifying blank project creation, JSON round-trip persistence, and POI/route/waypoint/parcel-box/territory-flag/inter-region-link CRUD with Undo/Redo.
- `continentViewportZoom.spec.ts`: Unit and component tests verifying center-anchored `+/-` zoom, two-finger touch pinch anchoring, small-map auto-centering, and anti-black-screen pan clamping in `RegionalContinentStudioView.vue`.
- `regionalNetworkSvgOverlay.spec.ts`: Component tests verifying autotile defect-marker brush passthrough (`is-brush-passthrough`) and interactive route waypoint handles/midpoint insertion in `RegionalNetworkSvgOverlay.vue`.
- `regionPackageExport.spec.ts`: Node-native suite compiling and validating `RegionPackage` exports across canonical Johto (3 inter-region links + `worldPlacement`), Official Kanto (hydrated territory flags), and fail-loud validation guards.
- `reproduce_croquis_and_autoheal.spec.ts`: Component test verifying Croquis POI pin hover stability, `#btn-regional-heal-all` visibility in `StudioTopBar.vue`, and omission of the retired duplicate `#btn-opt-heal-all-map` in `StudioToolOptionsBar.vue`.
- `studioNavigation.spec.ts`: Component test verifying the 4-tab `App.vue` shell (omitting retired legacy tabs including `#tab-boxes`) and cross-studio `navigate` emits across `StudioTopBar.vue`, `AutotileStudioView.vue`, and `AssetAtlasInspectorView.vue`.
- `studioToolOptionsBar.spec.ts`: Component test validating tool-contextual controls, paint category tabs, eyedropper sync, mountain healing policy, and Defect Inspector domain navigation in `StudioToolOptionsBar.vue`.

## Work Guidance

- Use Vitest and Vue Test Utils exclusively.
- Zero timers in test assertions.

## Verification

- `npm run test`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
