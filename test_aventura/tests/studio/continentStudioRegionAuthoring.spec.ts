/**
 * test_aventura/tests/studio/continentStudioRegionAuthoring.spec.ts
 *
 * Node-native Vitest suite verifying Phase 4 regional authoring in `Continent Studio`:
 *   - Blank project creation, valid initialized terrain grid, and JSON export/import round-trip.
 *   - Full POI CRUD (`createPoiAt`, `updatePoiMetadata` ID rename cascades, `deletePoiById` guard & Undo/Redo).
 *   - Route waypoint/box/flag authoring and `interRegionLinks` management with Undo/Redo fidelity.
 */

import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import { PARCEL_SIZE_MEDIUM } from '../../logic/map/parcelFreeLayoutScale.ts';
import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';

describe('Continent Studio Regional Authoring (Phase 4)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('creates a valid blank project and round-trips JSON without losing manual POIs, routes, flags, or links', () => {
    const store = useRegionalContinentStudioStore();
    store.createBlankProject({
      name: 'Mi Johto Custom',
      width: PARCEL_SIZE_MEDIUM,
      regionId: 'johto'
    });

    expect(store.isBlankProject).toBe(true);
    expect(store.continentMap?.width).toBe(PARCEL_SIZE_MEDIUM);
    expect(store.pois).toHaveLength(1);
    expect(store.pois[0]?.id).toBe('start_town');
    expect(store.regionMetadata.regionId).toBe('johto');
    expect(store.regionMetadata.startNodeId).toBe('start_town');

    const secondPoi = store.createPoiAt(80, 90, {
      id: 'violet',
      name: 'Ciudad Malva',
      type: 'city'
    });
    expect(secondPoi?.id).toBe('violet');
    expect(store.pois).toHaveLength(2);

    const edge = store.addRouteConnection('start_town', 'violet', {
      name: 'Ruta 29',
      routeType: 'road'
    });
    expect(edge).not.toBeNull();

    store.updateRouteMetadata(edge!.id, { routeNumber: 29 });
    store.updateRouteWaypoints(edge!.id, [
      { x: 60, y: 60 },
      { x: 70, y: 75 },
      { x: 84, y: 94 }
    ]);
    store.updateRouteParcelBoxes(edge!.id, [{ x: 64, y: 68, w: 12, h: 12 }]);
    store.upsertTerritoryFlag('route', edge!.id, { x: 71.45, y: 76.82 });
    store.updateRegionSettings({
      worldPlacement: { offsetX: -128, offsetY: 16 }
    });
    store.upsertInterRegionLink({
      id: 'custom_kanto_link',
      label: 'Túnel Frontera',
      kind: 'route_border',
      fromNodeId: 'violet',
      toRegionId: 'kanto',
      toNodeId: 'viridian',
      bidirectional: true,
      distance: 1,
      arrivalFacing: 'left'
    });

    const json = store.exportProjectJson();

    setActivePinia(createPinia());
    const freshStore = useRegionalContinentStudioStore();
    expect(freshStore.importProjectJson(json)).toBe(true);
    expect(freshStore.isBlankProject).toBe(true);
    expect(freshStore.pois).toHaveLength(2);
    expect(freshStore.routes).toHaveLength(1);
    expect(freshStore.routes[0]?.waypoints).toHaveLength(3);
    expect(freshStore.routes[0]?.parcelBoxes).toEqual([{ x: 64, y: 68, w: 12, h: 12 }]);
    expect(freshStore.regionMetadata.worldPlacement).toEqual({ offsetX: -128, offsetY: 16 });
    expect(freshStore.regionMetadata.interRegionLinks).toHaveLength(1);
    expect(freshStore.regionMetadata.territoryFlags[0]?.tile).toEqual({ x: 71.45, y: 76.82 });
  });

  it('cascades POI rename across routes, startNodeId, flags, interRegionLinks and supports Undo/Redo', () => {
    const store = useRegionalContinentStudioStore();
    store.createBlankProject({
      name: 'Cascade Test',
      width: PARCEL_SIZE_MEDIUM,
      regionId: 'johto'
    });
    const outpost = store.createPoiAt(90, 90, { id: 'outpost', name: 'Puesto Sur' });
    expect(outpost).not.toBeNull();

    const route = store.addRouteConnection('start_town', 'outpost', { routeType: 'trail' });
    expect(route).not.toBeNull();
    store.upsertTerritoryFlag('poi', 'start_town', { x: 58.25, y: 59.75 });
    store.upsertInterRegionLink({
      id: 'ferry_link',
      label: 'Ferry',
      kind: 'ferry',
      fromNodeId: 'start_town',
      toRegionId: 'kanto',
      toNodeId: 'vermilion',
      bidirectional: true,
      distance: 1
    });

    const dupFail = store.updatePoiMetadata('start_town', { id: 'outpost' });
    expect(dupFail.status).toBe('error');

    const renameOk = store.updatePoiMetadata('start_town', {
      id: 'newbark',
      name: 'Pueblo Primavera',
      mapRouteIdOverride: 'pallet_town'
    });
    expect(renameOk.status).toBe('ok');
    expect(store.regionMetadata.startNodeId).toBe('newbark');
    expect(store.routes[0]?.fromNodeId).toBe('newbark');
    expect(store.regionMetadata.interRegionLinks[0]?.fromNodeId).toBe('newbark');
    expect(store.regionMetadata.territoryFlags[0]?.targetId).toBe('newbark');

    store.undo();
    expect(store.regionMetadata.startNodeId).toBe('start_town');
    expect(store.routes[0]?.fromNodeId).toBe('start_town');

    store.redo();
    expect(store.regionMetadata.startNodeId).toBe('newbark');

    expect(store.deletePoiById('outpost')).toBe(true);
    expect(store.pois).toHaveLength(1);
    expect(store.routes).toHaveLength(0);

    // Deleting the sole remaining POI is rejected cleanly
    expect(store.deletePoiById('newbark')).toBe(false);
    expect(store.pois).toHaveLength(1);
  });
});
