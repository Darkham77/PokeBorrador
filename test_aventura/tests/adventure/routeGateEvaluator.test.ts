/**
 * test_aventura/tests/adventure/routeGateEvaluator.test.ts
 *
 * Hermetic unit & graph-integration tests for composable Route Gates (`evaluateRouteGate`,
 * `findAdventureRoutes`, `getAdjacentAdventureButtons`).
 */

import { createPinia, setActivePinia } from 'pinia';
import { describe, expect, it } from 'vite-plus/test';

import {
  buildAdventureWorldGraph,
  compileWildHuntEntryPlan,
  findAdventureRoutes,
  getAdjacentAdventureButtons
} from '../../logic/adventure/continentAdventureGraph.ts';
import {
  buildDefaultGateContext,
  evaluateRouteGate,
  formatRouteGateConditionLabel
} from '../../logic/adventure/routeGateEvaluator.ts';
import {
  resolveActiveRouteGateObstacles,
  resolveStudioRouteGateObstacles
} from '../../logic/adventure/routeGateObstacleResolver.ts';
import { buildCanonicalRegionMap } from '../../logic/map/continent/canonicalRegionPresets.ts';
import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import { DEFAULT_SANDBOX_INVENTORY } from '../../types/adventure/adventurePlayerAdapter.ts';
import type { AdventureGateContext, RouteGateRule } from '../../types/adventure/routeGateTypes.ts';
import { isPrimaryNode, type ParcelBoxRect, type POINode } from '../../types/map/poiTypes.ts';

function makeContext(overrides: Partial<AdventureGateContext> = {}): AdventureGateContext {
  return {
    ...buildDefaultGateContext({ ...DEFAULT_SANDBOX_INVENTORY }),
    ...overrides
  };
}

describe('routeGateEvaluator — pure composable conditions', () => {
  it('allows passage when gate is missing or has zero conditions', () => {
    const ctx = makeContext();
    expect(evaluateRouteGate(undefined, ctx).allowed).toBe(true);
    expect(evaluateRouteGate({ mode: 'all', conditions: [] }, ctx).allowed).toBe(true);
  });

  it('evaluates min_badges thresholds accurately from 1..8', () => {
    const gate: RouteGateRule = {
      mode: 'all',
      conditions: [{ kind: 'min_badges', count: 4 }]
    };

    const blocked = evaluateRouteGate(gate, makeContext({ badgeCount: 3 }));
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toContain('4 medallas');

    const passed = evaluateRouteGate(gate, makeContext({ badgeCount: 4 }));
    expect(passed.allowed).toBe(true);
    expect(passed.reason).toBeNull();
  });

  it('evaluates key items (including Pokéflauta parity with inventory.Flauta) and story flags', () => {
    const snorlaxGate: RouteGateRule = {
      mode: 'any',
      conditions: [
        { kind: 'item', itemId: 'pokeflauta' },
        { kind: 'story_flag', flagId: 'snorlax_despierto' }
      ],
      blockMessage: 'Un Snorlax bloquea el puente. Necesitas la Pokéflauta.'
    };

    const blocked = evaluateRouteGate(snorlaxGate, makeContext());
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toBe('Un Snorlax bloquea el puente. Necesitas la Pokéflauta.');

    expect(
      evaluateRouteGate(snorlaxGate, makeContext({ keyItems: new Set(['pokeflauta']) })).allowed
    ).toBe(true);

    expect(
      evaluateRouteGate(
        snorlaxGate,
        makeContext({ inventory: { ...DEFAULT_SANDBOX_INVENTORY, Flauta: true } })
      ).allowed
    ).toBe(true);

    expect(
      evaluateRouteGate(snorlaxGate, makeContext({ storyFlags: new Set(['snorlax_despierto']) }))
        .allowed
    ).toBe(true);
  });

  it('evaluates AND (all) vs OR (any) combinations including HMs and time_of_day', () => {
    const nightCutGate: RouteGateRule = {
      mode: 'all',
      conditions: [
        { kind: 'hm', hmId: 'Corte' },
        { kind: 'time_of_day', allowed: ['night'] }
      ]
    };

    expect(
      evaluateRouteGate(
        nightCutGate,
        makeContext({
          inventory: { ...DEFAULT_SANDBOX_INVENTORY, Corte: true },
          dayPhase: 'day'
        })
      ).allowed
    ).toBe(false);

    expect(
      evaluateRouteGate(
        nightCutGate,
        makeContext({
          inventory: { ...DEFAULT_SANDBOX_INVENTORY, Corte: true },
          dayPhase: 'night'
        })
      ).allowed
    ).toBe(true);

    expect(formatRouteGateConditionLabel({ kind: 'hm', hmId: 'Surf' })).toContain('Surf');
  });

  it('evaluates new Johto HMs (Fuerza, Torbellino, Cascada), key items, and story flags', () => {
    const whirlGate: RouteGateRule = {
      mode: 'all',
      conditions: [
        { kind: 'hm', hmId: 'Surf' },
        { kind: 'hm', hmId: 'Torbellino' },
        { kind: 'hm', hmId: 'Fuerza' },
        { kind: 'hm', hmId: 'Cascada' }
      ]
    };

    expect(evaluateRouteGate(whirlGate, makeContext()).allowed).toBe(false);
    expect(
      evaluateRouteGate(
        whirlGate,
        makeContext({
          inventory: {
            ...DEFAULT_SANDBOX_INVENTORY,
            Surf: true,
            Torbellino: true,
            Fuerza: true,
            Cascada: true
          }
        })
      ).allowed
    ).toBe(true);

    const johtoStoryGate: RouteGateRule = {
      mode: 'any',
      conditions: [
        { kind: 'item', itemId: 'regadera' },
        { kind: 'story_flag', flagId: 'sudowoodo_despejado' }
      ]
    };
    expect(evaluateRouteGate(johtoStoryGate, makeContext()).allowed).toBe(false);
    expect(
      evaluateRouteGate(johtoStoryGate, makeContext({ keyItems: new Set(['regadera']) })).allowed
    ).toBe(true);
    expect(
      evaluateRouteGate(
        johtoStoryGate,
        makeContext({ storyFlags: new Set(['sudowoodo_despejado']) })
      ).allowed
    ).toBe(true);

    expect(formatRouteGateConditionLabel({ kind: 'item', itemId: 'pocion_secreta' })).toContain(
      'Poción Secreta'
    );
    expect(formatRouteGateConditionLabel({ kind: 'item', itemId: 'ticket_ss_aqua' })).toContain(
      'S.S. Aqua'
    );
    expect(formatRouteGateConditionLabel({ kind: 'item', itemId: 'tarjeta_radio' })).toContain(
      'Tarjeta Radio'
    );
    expect(
      formatRouteGateConditionLabel({ kind: 'story_flag', flagId: 'torre_radio_liberada' })
    ).toContain('Torre Radio');
    expect(
      formatRouteGateConditionLabel({ kind: 'story_flag', flagId: 'campeon_johto' })
    ).toContain('Campeón de Johto');
  });
});

describe('routeGateEvaluator — Kanto graph integration', () => {
  it('locks and unlocks a gated Kanto route live via findAdventureRoutes and getAdjacentAdventureButtons', () => {
    const kanto = buildCanonicalRegionMap('kanto');
    const firstLandEdge = kanto.routeNetwork.edges.find(
      (r) => !r.isSeaRoute && (r.fromNodeId === 'pallet' || r.toNodeId === 'pallet')
    );
    expect(firstLandEdge).toBeDefined();

    const gatedRoutes = kanto.routeNetwork.edges.map((r) =>
      r.id === firstLandEdge!.id
        ? {
            ...r,
            gate: {
              mode: 'all' as const,
              conditions: [
                { kind: 'min_badges' as const, count: 3 },
                { kind: 'item' as const, itemId: 'pokeflauta' as const }
              ],
              blockMessage: 'Snorlax duerme en Ruta 1 (pide 3 medallas y Pokéflauta).'
            }
          }
        : r
    );

    const graph = buildAdventureWorldGraph({
      mapKey: 'kanto_gate_test',
      continent: kanto.continent,
      pois: kanto.pois,
      routes: gatedRoutes,
      bridgeGrid: kanto.routeNetwork.bridgeGrid,
      pathGrid: kanto.routeNetwork.pathGrid,
      wilderness: kanto.wilderness
    });

    const lockedCtx = makeContext({ badgeCount: 2 });
    const buttonsLocked = getAdjacentAdventureButtons(
      graph,
      'pallet',
      new Set(['pallet']),
      lockedCtx.inventory,
      lockedCtx
    );
    const northBtnLocked = buttonsLocked.find((b) => !b.isSeaRoute);
    expect(northBtnLocked).toBeDefined();
    expect(northBtnLocked!.isLocked).toBe(true);

    const searchLocked = findAdventureRoutes(
      graph,
      'pallet',
      northBtnLocked!.id,
      lockedCtx.inventory,
      new Set(['pallet']),
      lockedCtx
    );
    expect(searchLocked.routes).toHaveLength(0);
    expect(searchLocked.blockReason).toBe(
      'Snorlax duerme en Ruta 1 (pide 3 medallas y Pokéflauta).'
    );

    const unlockedCtx = makeContext({
      badgeCount: 3,
      keyItems: new Set(['pokeflauta'])
    });
    const buttonsUnlocked = getAdjacentAdventureButtons(
      graph,
      'pallet',
      new Set(['pallet']),
      unlockedCtx.inventory,
      unlockedCtx
    );
    const northBtnUnlocked = buttonsUnlocked.find((b) => b.id === northBtnLocked!.id);
    expect(northBtnUnlocked!.isLocked).toBe(false);

    const searchUnlocked = findAdventureRoutes(
      graph,
      'pallet',
      northBtnLocked!.id,
      unlockedCtx.inventory,
      new Set(['pallet']),
      unlockedCtx
    );
    expect(searchUnlocked.routes.length).toBeGreaterThan(0);
  });

  it('persists route gates across Continent Studio export/import & canonical preset reload', () => {
    setActivePinia(createPinia());
    const store = useRegionalContinentStudioStore();
    store.loadCanonicalPreset('kanto');

    const landRoute = store.routes.find(
      (r) => !r.isSeaRoute && (r.fromNodeId === 'pallet' || r.toNodeId === 'pallet')
    );
    expect(landRoute).toBeDefined();

    store.updateRouteGate(landRoute!.id, {
      mode: 'all',
      conditions: [{ kind: 'hm', hmId: 'Corte' }],
      blockMessage: 'Necesitas Corte en Ruta 1'
    });

    const exportedJson = store.exportProjectJson();
    expect(store.importProjectJson(exportedJson)).toBe(true);

    const restoredRoute = store.routes.find((r) => r.id === landRoute!.id);
    expect(restoredRoute?.gate?.conditions).toEqual([{ kind: 'hm', hmId: 'Corte' }]);
    expect(restoredRoute?.gate?.blockMessage).toBe('Necesitas Corte en Ruta 1');
  });

  it('blocks ONLY the selected segment when scope is from_to_route (leaving route_stop <-> destination unlocked)', () => {
    const kanto = buildCanonicalRegionMap('kanto');
    const palletToViridian = kanto.routeNetwork.edges.find(
      (r) => !r.isSeaRoute && r.fromNodeId === 'pallet'
    );
    expect(palletToViridian).toBeDefined();

    const gatedRoutes = kanto.routeNetwork.edges.map((r) =>
      r.id === palletToViridian!.id
        ? {
            ...r,
            gate: {
              mode: 'all' as const,
              scope: 'from_to_route' as const,
              conditions: [{ kind: 'hm' as const, hmId: 'Corte' as const }]
            }
          }
        : r
    );

    const graph = buildAdventureWorldGraph({
      mapKey: 'kanto_segment_scope_test',
      continent: kanto.continent,
      pois: kanto.pois,
      routes: gatedRoutes,
      bridgeGrid: kanto.routeNetwork.bridgeGrid,
      pathGrid: kanto.routeNetwork.pathGrid,
      wilderness: kanto.wilderness
    });

    const noCutCtx = makeContext();
    const palletButtons = getAdjacentAdventureButtons(
      graph,
      'pallet',
      new Set(['pallet']),
      noCutCtx.inventory,
      noCutCtx
    );
    const route1StopBtn = palletButtons.find((b) => !b.isSeaRoute);
    expect(route1StopBtn).toBeDefined();
    // 1. Pallet <-> Route 1 is LOCKED without Corte
    expect(route1StopBtn!.isLocked).toBe(true);

    // 2. Route 1 <-> Viridian is UNLOCKED even without Corte!
    const route1Buttons = getAdjacentAdventureButtons(
      graph,
      route1StopBtn!.id,
      new Set(['pallet', route1StopBtn!.id]),
      noCutCtx.inventory,
      noCutCtx
    );
    const backToPalletBtn = route1Buttons.find((b) => b.id === 'pallet');
    const forwardToViridianBtn = route1Buttons.find((b) => b.id !== 'pallet');
    expect(backToPalletBtn?.isLocked).toBe(true);
    expect(forwardToViridianBtn?.isLocked).toBe(false);
  });

  it('compiles a shoreline fishing entry plan without requiring Surf and faces the adjacent water tile', () => {
    const kanto = buildCanonicalRegionMap('kanto');
    const graph = buildAdventureWorldGraph({
      mapKey: 'kanto_fishing_test',
      continent: kanto.continent,
      pois: kanto.pois,
      routes: kanto.routeNetwork.edges,
      bridgeGrid: kanto.routeNetwork.bridgeGrid,
      pathGrid: kanto.routeNetwork.pathGrid,
      wilderness: kanto.wilderness
    });

    const pallet = graph.nodesById.get('pallet');
    expect(pallet).toBeDefined();
    expect(pallet!.hasWaterHunt).toBe(true);

    const fishingPlan = compileWildHuntEntryPlan(graph, pallet!, 'fishing', {
      allowSurf: false,
      hasBike: true
    });
    expect(fishingPlan).not.toBeNull();
    expect(fishingPlan!.surface).toBe('fishing');
    expect(fishingPlan!.waterTile).toBeDefined();
    expect(fishingPlan!.facing).toBeDefined();

    // Stand tile and water tile must be orthogonally adjacent (Manhattan distance = 1)
    const manhattan =
      Math.abs(fishingPlan!.targetTile.x - fishingPlan!.waterTile!.x) +
      Math.abs(fishingPlan!.targetTile.y - fishingPlan!.waterTile!.y);
    expect(manhattan).toBe(1);
  });

  it('honors POI fishingOverride allow/deny and persists it across Studio export/import', () => {
    const kanto = buildCanonicalRegionMap('kanto');
    const overriddenPois = kanto.pois.map((poi) => {
      if (poi.id === 'pewter') return { ...poi, fishingOverride: 'allow' as const };
      if (poi.id === 'pallet') return { ...poi, fishingOverride: 'deny' as const };
      return poi;
    });

    const graph = buildAdventureWorldGraph({
      mapKey: 'kanto_fishing_override_test',
      continent: kanto.continent,
      pois: overriddenPois,
      routes: kanto.routeNetwork.edges,
      bridgeGrid: kanto.routeNetwork.bridgeGrid,
      pathGrid: kanto.routeNetwork.pathGrid,
      wilderness: kanto.wilderness
    });

    const pewter = graph.nodesById.get('pewter')!;
    expect(pewter.hasWaterHunt).toBe(true);
    const pewterPlan = compileWildHuntEntryPlan(graph, pewter, 'fishing', {
      allowSurf: false,
      hasBike: true
    });
    expect(pewterPlan).not.toBeNull();
    expect(pewterPlan!.waterTile).toBeDefined();

    const pallet = graph.nodesById.get('pallet')!;
    expect(pallet.hasWaterHunt).toBe(false);
    expect(
      compileWildHuntEntryPlan(graph, pallet, 'fishing', {
        allowSurf: false,
        hasBike: true
      })
    ).toBeNull();

    setActivePinia(createPinia());
    const store = useRegionalContinentStudioStore();
    store.loadCanonicalPreset('kanto');
    store.updatePoiFishingOverride('pewter', 'allow');
    store.updatePoiFishingOverride('pallet', 'deny');

    const exportedJson = store.exportProjectJson();
    expect(store.importProjectJson(exportedJson)).toBe(true);

    expect(store.pois.find((p) => p.id === 'pewter')?.fishingOverride).toBe('allow');
    expect(store.pois.find((p) => p.id === 'pallet')?.fishingOverride).toBe('deny');
  });
});

function collectPrimarySettlementBoxes(pois: readonly POINode[]): readonly ParcelBoxRect[] {
  const boxes: ParcelBoxRect[] = [];
  for (const poi of pois) {
    if (!isPrimaryNode(poi)) continue;
    if (poi.parcelBox) {
      boxes.push(poi.parcelBox);
    } else if (poi.parcelBoxes && poi.parcelBoxes.length > 0) {
      boxes.push(poi.parcelBoxes[0]!);
    }
  }
  return boxes;
}

function isInsideAnyBox(x: number, y: number, boxes: readonly ParcelBoxRect[]): boolean {
  return boxes.some((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
}

describe('routeGateObstacleResolver — dynamic visual gate obstacles', () => {
  it('emits clean single obstacles outside all Kanto city boxes (R9 east of Cerulean, Cerulean Cave at cave mouth, dynamic R12/R16 Snorlax)', () => {
    const kanto = buildCanonicalRegionMap('kanto');
    const graph = buildAdventureWorldGraph({
      mapKey: 'kanto_obs_test',
      continent: kanto.continent,
      pois: kanto.pois,
      routes: kanto.routeNetwork.edges,
      bridgeGrid: kanto.routeNetwork.bridgeGrid,
      pathGrid: kanto.routeNetwork.pathGrid,
      wilderness: kanto.wilderness
    });

    const lockedObs = resolveActiveRouteGateObstacles(graph, makeContext(), kanto.pois);
    const kantoCityBoxes = collectPrimarySettlementBoxes(kanto.pois);

    // ZERO Kanto ROUTE obstacles may land inside ANY city parcel box (city buildingGates live at building doors)
    for (const obs of lockedObs) {
      expect('flanks' in obs).toBe(false);
      if (obs.baseEdgeId.includes('::')) continue;
      expect(
        isInsideAnyBox(obs.gridX, obs.gridY, kantoCityBoxes),
        `Kanto obstacle ${obs.baseEdgeId} at (${obs.gridX},${obs.gridY}) must be outside all city boxes`
      ).toBe(false);
    }

    // Kanto Route 9 MUST emit strictly 1 cuttable bush strictly EAST of Cerulean's parcelBox
    const r9Obstacles = lockedObs.filter(
      (o) => o.baseEdgeId === 'kanto_r9' || o.reason.includes('Ruta 9')
    );
    expect(r9Obstacles).toHaveLength(1);
    const r9Obs = r9Obstacles[0]!;
    expect(r9Obs.baseEdgeId).toBe('kanto_r9');
    expect(r9Obs.prefabFile).toBe('poke_tree_cuttable.png');
    const ceruleanBox = kanto.pois.find((p) => p.id === 'cerulean')!.parcelBox!;
    expect(r9Obs.gridX).toBeGreaterThan(ceruleanBox.x + ceruleanBox.w - 1);
    expect(
      graph.navGrid.isStreet(r9Obs.gridX, r9Obs.gridY) ||
        graph.navGrid.isBridge(r9Obs.gridX, r9Obs.gridY)
    ).toBe(true);

    // Cerulean Cave obstacle must anchor near cerulean_cave (NOT on Cerulean's north exit to R24)
    const caveObs = lockedObs.find((o) => o.baseEdgeId === 'kanto_cerulean_cave_canal');
    expect(caveObs).toBeDefined();
    const ceruleanCaveNode = graph.nodesById.get('cerulean_cave')!;
    const ceruleanNode = graph.nodesById.get('cerulean')!;
    expect(
      Math.hypot(caveObs!.gridX - ceruleanCaveNode.gridX, caveObs!.gridY - ceruleanCaveNode.gridY)
    ).toBeLessThan(
      Math.hypot(caveObs!.gridX - ceruleanNode.gridX, caveObs!.gridY - ceruleanNode.gridY)
    );

    // Pure Surf-only sea routes must NOT emit redundant visual obstacles
    expect(lockedObs.find((o) => o.baseEdgeId === 'kanto_r19_sea')).toBeUndefined();
    expect(lockedObs.find((o) => o.baseEdgeId === 'kanto_r21_sea')).toBeUndefined();

    // Dynamic R12 & R16 Snorlax obstacles exist when locked (zero static Snorlax NPCs baked in map)
    expect((kanto.npcs ?? []).some((n) => n.prefabFile === 'poke_mon_snorlax_sleeping.png')).toBe(
      false
    );
    const snorlaxObstacles = lockedObs.filter(
      (o) => o.prefabFile === 'poke_mon_snorlax_sleeping.png'
    );
    expect(snorlaxObstacles.length).toBeGreaterThanOrEqual(2);
    expect(snorlaxObstacles.some((o) => o.baseEdgeId === 'kanto_r16')).toBe(true);

    // Unlocking Corte removes R9; unlocking Pokéflauta removes all Snorlax obstacles
    const unlockedObs = resolveActiveRouteGateObstacles(
      graph,
      makeContext({
        inventory: { ...DEFAULT_SANDBOX_INVENTORY, Corte: true },
        keyItems: new Set(['pokeflauta'])
      }),
      kanto.pois
    );
    expect(unlockedObs.find((o) => o.baseEdgeId === 'kanto_r9')).toBeUndefined();
    expect(
      unlockedObs.filter((o) => o.prefabFile === 'poke_mon_snorlax_sleeping.png')
    ).toHaveLength(0);
  });

  it('emits clean single Johto obstacles outside all city boxes (Whirl Islands whirlpool & Sudowoodo sapling)', () => {
    const johto = buildCanonicalRegionMap('johto');
    const graph = buildAdventureWorldGraph({
      mapKey: 'johto_obs_test',
      continent: johto.continent,
      pois: johto.pois,
      routes: johto.routeNetwork.edges,
      bridgeGrid: johto.routeNetwork.bridgeGrid,
      pathGrid: johto.routeNetwork.pathGrid,
      wilderness: johto.wilderness
    });

    const lockedObs = resolveActiveRouteGateObstacles(graph, makeContext(), johto.pois);
    const johtoCityBoxes = collectPrimarySettlementBoxes(johto.pois);

    // ZERO Johto ROUTE obstacles may land inside ANY city parcel box (city buildingGates live at building doors)
    for (const obs of lockedObs) {
      if (obs.baseEdgeId.includes('::')) continue;
      expect(
        isInsideAnyBox(obs.gridX, obs.gridY, johtoCityBoxes),
        `Johto obstacle ${obs.baseEdgeId} at (${obs.gridX},${obs.gridY}) must be outside all city boxes`
      ).toBe(false);
    }

    const whirlObs = lockedObs.find((o) => o.baseEdgeId === 'johto_whirl_islands_sea');
    expect(whirlObs).toBeDefined();
    expect(whirlObs!.prefabFile).toBe('poke_water_rock_foam.png');

    const sudoObs = lockedObs.find(
      (o) => o.baseEdgeId === 'johto_r36_west' || o.baseEdgeId === 'johto_r37'
    );
    expect(sudoObs).toBeDefined();
    expect(sudoObs!.prefabFile).toBe('poke_tree_sapling.png');

    // Pure Surf-only Johto sea routes must NOT emit redundant obstacles
    expect(lockedObs.find((o) => o.baseEdgeId === 'johto_r40_sea')).toBeUndefined();

    // Unlocking Torbellino + Surf removes Whirl Islands obstacle; regadera removes Sudowoodo
    const unlockedObs = resolveActiveRouteGateObstacles(
      graph,
      makeContext({
        inventory: { ...DEFAULT_SANDBOX_INVENTORY, Surf: true, Torbellino: true },
        keyItems: new Set(['regadera'])
      }),
      johto.pois
    );
    expect(unlockedObs.find((o) => o.baseEdgeId === 'johto_whirl_islands_sea')).toBeUndefined();
    expect(unlockedObs.find((o) => o.baseEdgeId === 'johto_r36_west')).toBeUndefined();
    expect(unlockedObs.find((o) => o.baseEdgeId === 'johto_r37')).toBeUndefined();
  });

  it('honors manual gate.obstaclePosition verbatim and persists it via Studio updateRouteGate + Valibot export/import', () => {
    const kanto = buildCanonicalRegionMap('kanto');
    const manualPos = { x: 242, y: 74 } as const;
    const customRoutes = kanto.routeNetwork.edges.map((r) =>
      r.id === 'kanto_r9' && r.gate ? { ...r, gate: { ...r.gate, obstaclePosition: manualPos } } : r
    );

    const graph = buildAdventureWorldGraph({
      mapKey: 'kanto_manual_obs_pos_test',
      continent: kanto.continent,
      pois: kanto.pois,
      routes: customRoutes,
      bridgeGrid: kanto.routeNetwork.bridgeGrid,
      pathGrid: kanto.routeNetwork.pathGrid,
      wilderness: kanto.wilderness
    });

    const activeObs = resolveActiveRouteGateObstacles(graph, makeContext(), kanto.pois);
    const r9Obs = activeObs.find((o) => o.baseEdgeId === 'kanto_r9');
    expect(r9Obs).toBeDefined();
    expect(r9Obs!.gridX).toBe(manualPos.x);
    expect(r9Obs!.gridY).toBe(manualPos.y);

    const studioObs = resolveStudioRouteGateObstacles(customRoutes, kanto.pois);
    const studioR9 = studioObs.find((o) => o.routeId === 'kanto_r9');
    expect(studioR9).toBeDefined();
    expect(studioR9!.gridX).toBe(manualPos.x);
    expect(studioR9!.gridY).toBe(manualPos.y);
    expect(studioR9!.isManual).toBe(true);

    setActivePinia(createPinia());
    const store = useRegionalContinentStudioStore();
    store.loadCanonicalPreset('kanto');
    const r9Edge = store.routes.find((r) => r.id === 'kanto_r9');
    expect(r9Edge?.gate).toBeDefined();

    store.updateRouteGate('kanto_r9', {
      ...r9Edge!.gate!,
      obstaclePosition: { x: 245, y: 76 }
    });

    const exportedJson = store.exportProjectJson();
    expect(store.importProjectJson(exportedJson)).toBe(true);

    const restoredR9 = store.routes.find((r) => r.id === 'kanto_r9');
    expect(restoredR9?.gate?.obstaclePosition).toEqual({ x: 245, y: 76 });
  });

  it('sizes Snorlax at 2x2 tiles (64px), emits dynamic building/gym & R16 Fly House obstacles, and persists buildingGates via Studio/Valibot', () => {
    const kanto = buildCanonicalRegionMap('kanto');
    const vermilionGymGate: RouteGateRule = {
      mode: 'all',
      conditions: [{ kind: 'hm', hmId: 'Corte' }],
      blockMessage: 'Un arbusto bloquea la entrada al Gimnasio de Ciudad Carmín.'
    };
    const gatedPois = kanto.pois.map((poi) => {
      if (poi.id !== 'vermilion' || !poi.urbanLayout) return poi;
      return {
        ...poi,
        urbanLayout: {
          ...poi.urbanLayout,
          buildings: poi.urbanLayout.buildings.map((b) =>
            b.type === 'gym' ? { ...b, gate: vermilionGymGate } : b
          )
        }
      };
    });

    const graph = buildAdventureWorldGraph({
      mapKey: 'kanto_snorlax_size_and_building_gates_test',
      continent: kanto.continent,
      pois: gatedPois,
      routes: kanto.routeNetwork.edges,
      bridgeGrid: kanto.routeNetwork.bridgeGrid,
      pathGrid: kanto.routeNetwork.pathGrid,
      wilderness: kanto.wilderness
    });

    const lockedObs = resolveActiveRouteGateObstacles(graph, makeContext(), gatedPois);

    // 1. Snorlax is 2x2 tiles (64px) while 1x1 Cut bush is 32px
    const snorlax = lockedObs.find((o) => o.prefabFile === 'poke_mon_snorlax_sleeping.png');
    expect(snorlax).toBeDefined();
    expect(snorlax!.sizeTiles).toBe(2);
    expect(snorlax!.sizePx).toBe(64);

    const r9Cut = lockedObs.find((o) => o.baseEdgeId === 'kanto_r9');
    expect(r9Cut).toBeDefined();
    expect(r9Cut!.sizeTiles).toBe(1);
    expect(r9Cut!.sizePx).toBe(32);

    // 1b. Guard & Team Rocket NPC obstacles match 32x48 overworld NPC size (1.5 tiles = 48px)
    const r3Guard = lockedObs.find((o) => o.baseEdgeId === 'kanto_r3');
    expect(r3Guard).toBeDefined();
    expect(r3Guard!.prefabFile).toBe('npc_sailor_south.png');
    expect(r3Guard!.sizeTiles).toBe(1.5);
    expect(r3Guard!.sizePx).toBe(48);

    const saffronRocket = lockedObs.find(
      (o) => o.edgeId.startsWith('saffron::') && o.trainerSkinId === 'rocket_h'
    );
    expect(saffronRocket).toBeDefined();
    expect(saffronRocket!.sizeTiles).toBe(1.5);
    expect(saffronRocket!.sizePx).toBe(48);

    // 2. Vermilion Gym building gate emits Cut obstacle at gym door and disappears with Corte
    const vermilionGymObs = lockedObs.find((o) => o.edgeId.startsWith('vermilion::'));
    expect(vermilionGymObs).toBeDefined();
    expect(vermilionGymObs!.prefabFile).toBe('poke_tree_cuttable.png');

    // 3. Route 16 Fly House hotspot emits Cut obstacle at (144, 152) and disappears with Corte
    const r16FlyObs = lockedObs.find((o) => o.baseEdgeId === 'kanto_r16_fly_house_bld');
    expect(r16FlyObs).toBeDefined();
    expect(r16FlyObs!.gridX).toBe(144);
    expect(r16FlyObs!.gridY).toBe(152);
    expect(r16FlyObs!.prefabFile).toBe('poke_tree_cuttable.png');

    const unlockedWithCut = resolveActiveRouteGateObstacles(
      graph,
      makeContext({ inventory: { ...DEFAULT_SANDBOX_INVENTORY, Corte: true } }),
      gatedPois
    );
    expect(unlockedWithCut.find((o) => o.edgeId.startsWith('vermilion::'))).toBeUndefined();
    expect(unlockedWithCut.find((o) => o.baseEdgeId === 'kanto_r16_fly_house_bld')).toBeUndefined();

    // 4. Studio updateBuildingGate + Valibot export/import round-trip
    setActivePinia(createPinia());
    const store = useRegionalContinentStudioStore();
    store.loadCanonicalPreset('kanto');
    const vermilionPoi = store.pois.find((p) => p.id === 'vermilion');
    const vermilionGym = vermilionPoi?.urbanLayout?.buildings.find((b) => b.type === 'gym');
    expect(vermilionGym).toBeDefined();

    store.updateBuildingGate('vermilion', vermilionGym!.id, {
      ...vermilionGymGate,
      obstaclePosition: { x: 230, y: 215 }
    });

    const studioObs = resolveStudioRouteGateObstacles(store.routes, store.pois);
    const studioGymObs = studioObs.find(
      (o) =>
        o.targetKind === 'building' && o.poiId === 'vermilion' && o.buildingId === vermilionGym!.id
    );
    expect(studioGymObs).toBeDefined();
    expect(studioGymObs!.gridX).toBe(230);
    expect(studioGymObs!.gridY).toBe(215);

    const exportedJson = store.exportProjectJson();
    expect(store.importProjectJson(exportedJson)).toBe(true);
    const restoredGym = store.pois
      .find((p) => p.id === 'vermilion')
      ?.urbanLayout?.buildings.find((b) => b.id === vermilionGym!.id);
    expect(restoredGym?.gate?.obstaclePosition).toEqual({ x: 230, y: 215 });
  });

  it('flags building, gatehouse, and cave obstacles with isInsideStructure=true and open-road obstacles with false', () => {
    const kanto = buildCanonicalRegionMap('kanto');
    const graph = buildAdventureWorldGraph({
      mapKey: 'kanto_indoor_badge_test',
      continent: kanto.continent,
      pois: kanto.pois,
      routes: kanto.routeNetwork.edges,
      bridgeGrid: kanto.routeNetwork.bridgeGrid,
      pathGrid: kanto.routeNetwork.pathGrid,
      wilderness: kanto.wilderness
    });

    const activeObs = resolveActiveRouteGateObstacles(graph, makeContext(), kanto.pois);
    const studioObs = resolveStudioRouteGateObstacles(kanto.routeNetwork.edges, kanto.pois);

    // Saffron's 4 gatehouse guards (stitched in graph, direct routeId in studio) -> indoor === true
    const saffronGateCoords = [
      { routeId: 'kanto_r5_gate_link', x: 230, y: 134 },
      { routeId: 'kanto_r6_gate_link', x: 230, y: 182 },
      { routeId: 'kanto_r7_gate_link', x: 199, y: 158 },
      { routeId: 'kanto_r8_gate_link', x: 259, y: 158 }
    ] as const;
    for (const { routeId, x, y } of saffronGateCoords) {
      const studio = studioObs.find((o) => o.routeId === routeId);
      expect(studio, `studio obstacle ${routeId} should exist`).toBeDefined();
      expect(studio!.isInsideStructure, `studio ${routeId} (${x},${y}) should be indoor`).toBe(
        true
      );

      const active = activeObs.find((o) => o.gridX === x && o.gridY === y);
      expect(active, `active Saffron gate obstacle at (${x},${y}) should exist`).toBeDefined();
      expect(active!.isInsideStructure, `active ${routeId} (${x},${y}) should be indoor`).toBe(
        true
      );
    }

    // Cave entrance obstacles (Victory Road & Cerulean Cave) -> indoor === true
    const indoorCaveRouteIds = ['kanto_r23n', 'kanto_cerulean_cave_canal'] as const;
    for (const edgeId of indoorCaveRouteIds) {
      const active = activeObs.find((o) => o.baseEdgeId === edgeId);
      expect(active, `active obstacle ${edgeId} should exist`).toBeDefined();
      expect(active!.isInsideStructure, `active ${edgeId} should be indoor`).toBe(true);

      const studio = studioObs.find((o) => o.routeId === edgeId);
      expect(studio, `studio obstacle ${edgeId} should exist`).toBeDefined();
      expect(studio!.isInsideStructure, `studio ${edgeId} should be indoor`).toBe(true);
    }

    // Indoor building obstacles (Lavender Tower, Saffron Silph Co & Gym, Viridian Gym) -> true
    const indoorBuildings = [
      { poiId: 'lavender', type: 'tower' },
      { poiId: 'saffron', type: 'corp_tower' },
      { poiId: 'saffron', type: 'gym' },
      { poiId: 'viridian', type: 'gym' }
    ] as const;
    for (const { poiId, type } of indoorBuildings) {
      const bld = kanto.pois
        .find((p) => p.id === poiId)
        ?.urbanLayout?.buildings.find((b) => b.type === type);
      expect(bld, `building ${poiId}::${type} should exist`).toBeDefined();
      const bKey = `${poiId}::${bld!.id}`;
      const active = activeObs.find((o) => o.edgeId === bKey);
      expect(active, `active building obstacle ${bKey} should exist`).toBeDefined();
      expect(active!.isInsideStructure, `active ${bKey} should be indoor`).toBe(true);

      const studio = studioObs.find((o) => o.routeId === bKey);
      expect(studio, `studio building obstacle ${bKey} should exist`).toBeDefined();
      expect(studio!.isInsideStructure, `studio ${bKey} should be indoor`).toBe(true);
    }

    // Open-road & outdoor obstacles -> isInsideStructure === false
    const outdoorIds = ['kanto_r9', 'kanto_r16', 'kanto_r16_fly_house_bld'] as const;
    for (const id of outdoorIds) {
      const active = activeObs.find((o) => o.baseEdgeId === id);
      expect(active, `active outdoor obstacle ${id} should exist`).toBeDefined();
      expect(active!.isInsideStructure, `active ${id} should be outdoor`).toBe(false);
    }
    const r12Snorlax = activeObs.find(
      (o) => o.prefabFile === 'poke_mon_snorlax_sleeping.png' && o.gridX === 328 && o.gridY === 230
    );
    expect(r12Snorlax).toBeDefined();
    expect(r12Snorlax!.isInsideStructure).toBe(false);
  });
});
