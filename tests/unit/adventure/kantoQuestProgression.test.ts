import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import {
  ADVENTURE_NODE_TO_MAP_ROUTE,
  resolveCroquisNodeToMapRouteId
} from '@/data/world/adventureNodeMap';
import { GYM_IDS, resolveGymIdByBuildingId, resolveGymIdByNodeId } from '@/data/world/gyms';
import { KANTO_QUESTS } from '@/data/world/kantoQuests';
import { getMapLocationById, MAPS_BY_ROUTE_ID } from '@/data/world/maps';
import {
  applyKantoQuestCompletion,
  canCompleteKantoQuest,
  evaluateAutomaticKantoMilestones,
  resolveQuestGuidance,
  type QuestEvaluationContext
} from '@/logic/adventure/kantoQuestEngine';
import { computeTransitEncounterChance } from '@/logic/adventure/transitEncounterEngine';
import { serializeState } from '@/logic/auth/saveSerializer';
import { validateSaveData } from '@/logic/validation/schemas';
import { createInitialGameState } from '@/stores/gameInitialState';
import {
  EMPTY_KANTO_PROGRESS,
  KANTO_QUEST_IDS,
  type KantoProgressState,
  type KantoQuestId
} from '@/types/world/adventure';

import { OFFICIAL_KANTO_METADATA } from '../../../test_aventura/data/map/officialKantoMetadata.ts';
import {
  buildAdventureWorldGraph,
  findAdventureRoutes,
  resolveAdventureMapKey
} from '../../../test_aventura/logic/adventure/continentAdventureGraph.ts';
import { compileOfficialKantoWorld } from '../../../test_aventura/logic/map/officialRasterWorldCompiler.ts';
import type { AdventureInventoryState } from '../../../test_aventura/types/adventure/continentAdventureTypes.ts';
import type {
  AdventureGateContext,
  RouteGateKeyItemId,
  RouteGateStoryFlagId
} from '../../../test_aventura/types/adventure/routeGateTypes.ts';

const EMPTY_INVENTORY: AdventureInventoryState = {
  Corte: false,
  Surf: false,
  Fuerza: false,
  Torbellino: false,
  Cascada: false,
  Flauta: false,
  Medallas: false,
  Vuelo: false,
  Bicicleta: false
};

const MAX_ZERO_BADGE_WILD_LEVEL = 10;

function makeEvalCtx(overrides: Partial<QuestEvaluationContext> = {}): QuestEvaluationContext {
  return {
    progress: overrides.progress ?? EMPTY_KANTO_PROGRESS,
    badgeCount: overrides.badgeCount ?? 0,
    pokedexCount: overrides.pokedexCount ?? 0,
    money: overrides.money ?? 0,
    defeatedGyms: overrides.defeatedGyms ?? [],
    hasChampionTitle: overrides.hasChampionTitle ?? false,
    drinkCounts: overrides.drinkCounts
  };
}

function makeGateContextFromProgress(
  progress: KantoProgressState,
  badgeCount: number
): AdventureGateContext {
  const hmSet = new Set(progress.hms);
  const keySet = new Set(progress.keyItems);
  const flagSet = new Set(progress.storyFlags);
  const clearedSet = new Set(progress.clearedStaticEncounters ?? []);

  const inventory: AdventureInventoryState = {
    ...EMPTY_INVENTORY,
    Corte: hmSet.has('cut'),
    Surf: hmSet.has('surf'),
    Fuerza: hmSet.has('strength'),
    Flauta: keySet.has('pokeflute'),
    Vuelo: hmSet.has('fly'),
    Bicicleta: hmSet.has('bicycle')
  };

  const keyItems = new Set<RouteGateKeyItemId>();
  if (keySet.has('pokeflute')) keyItems.add('pokeflauta');
  if (keySet.has('ss_anne_ticket')) keyItems.add('ticket_ss_anne');
  if (keySet.has('silph_scope')) keyItems.add('silph_scope');
  if (keySet.has('safari_pass')) keyItems.add('pase_safari');
  if (keySet.has('secret_key')) keyItems.add('llave_secreta');
  if (keySet.has('card_key')) keyItems.add('tarjeta_magnetica');

  const storyFlags = new Set<RouteGateStoryFlagId>();
  if (flagSet.has('silph_co_cleared')) storyFlags.add('silph_co_liberada');
  if (flagSet.has('pokemon_tower_cleared')) storyFlags.add('torre_pokemon_libre');
  if (flagSet.has('saffron_guard_drink')) storyFlags.add('guardia_azafran_agua');
  if (flagSet.has('league_unlocked')) storyFlags.add('liga_desbloqueada');
  if (clearedSet.has('snorlax_r12')) storyFlags.add('snorlax_r12_cleared');
  if (clearedSet.has('snorlax_r16')) storyFlags.add('snorlax_r16_cleared');

  return {
    inventory,
    keyItems,
    storyFlags,
    badgeCount,
    dayPhase: 'day'
  };
}

function collectAllMetadataBuildingIds(): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const s of OFFICIAL_KANTO_METADATA.settlements) {
    for (const b of s.buildings) ids.add(b.id);
  }
  for (const lm of OFFICIAL_KANTO_METADATA.roadsideLandmarks) {
    if (lm.building) ids.add(lm.building.id);
  }
  return ids;
}

describe('Kanto quest guidance, DAG integrity & 0->League progression sanity', () => {
  const officialDir = resolve(process.cwd(), 'test_aventura/data/map/official_kanto');
  const tileIdBytes = readFileSync(resolve(officialDir, 'kanto_official_tile_ids.bin'));
  const compiled = compileOfficialKantoWorld({
    gridBytes: new Uint8Array(readFileSync(resolve(officialDir, 'kanto_official_grid.bin'))),
    materialBytes: new Uint8Array(
      readFileSync(resolve(officialDir, 'kanto_official_material.bin'))
    ),
    tileIds: new Uint16Array(
      tileIdBytes.buffer,
      tileIdBytes.byteOffset,
      tileIdBytes.length / Uint16Array.BYTES_PER_ELEMENT
    )
  });
  const world = compiled.result;
  const graph = buildAdventureWorldGraph({
    mapKey: resolveAdventureMapKey({
      canonicalPresetId: 'kanto_official',
      seed: world.continent.seed,
      dimension: world.continent.width,
      projectName: 'Kanto Oficial FireRed'
    }),
    continent: world.continent,
    pois: world.pois,
    routes: world.routeNetwork.edges,
    bridgeGrid: world.routeNetwork.bridgeGrid,
    pathGrid: world.routeNetwork.pathGrid,
    maritimeRockObstacles: world.routeNetwork.maritimeRockObstacles,
    wilderness: world.wilderness,
    ledges: world.ledges,
    progressionObstacles: world.progressionObstacles,
    microVignettes: world.microVignettes,
    npcs: world.npcs
  });
  const allNodeIds = new Set(graph.nodes.map((n) => n.id));
  const metadataBuildingIds = collectAllMetadataBuildingIds();

  it('guides a fresh 0-badge player directly to Brock (Pewter Gym) with a single yellow beacon', () => {
    const guidance = resolveQuestGuidance(makeEvalCtx());
    expect(guidance.primaryQuest?.id).toBe('kanto_gym_pewter');
    expect(guidance.primaryQuest?.title).toBe('Tu Primera Medalla: Brock');
    expect(guidance.visibleSideQuests).toHaveLength(0);
    expect(guidance.visibleEventQuests).toHaveLength(0);
    expect(guidance.mapBeacons).toHaveLength(1);
    expect(guidance.mapBeacons[0]).toMatchObject({
      id: 'kanto_gym_pewter',
      category: 'main_story',
      nodeId: 'pewter',
      buildingId: 'pewter_gym'
    });
  });

  it('deduplicates co-located side quests, suppresses cash-bought voucher pins, and allows out-of-order completion', () => {
    // Out-of-order: fresh player can still claim Old Rod immediately when physically visiting Vermilion
    const earlyRod = applyKantoQuestCompletion('vermilion_old_rod', makeEvalCtx());
    expect(earlyRod).not.toBeNull();
    expect(earlyRod?.grantedKeyItems).toContain('fishing_rod');

    // After defeating Brock & Misty, Vermilion unlocks separate blue pins for Old Rod & Bike Voucher
    const afterMisty: KantoProgressState = {
      ...EMPTY_KANTO_PROGRESS,
      completedQuests: ['kanto_gym_pewter', 'kanto_gym_cerulean']
    };
    const mistyGuidance = resolveQuestGuidance(
      makeEvalCtx({ progress: afterMisty, badgeCount: 2, defeatedGyms: ['pewter', 'cerulean'] })
    );
    expect(mistyGuidance.primaryQuest?.id).toBe('cape_ss_anne_ticket');
    const fishingHouseBeacons = mistyGuidance.mapBeacons.filter(
      (b) => b.buildingId === 'vermilion_fishing_house'
    );
    expect(fishingHouseBeacons).toHaveLength(1);
    expect(fishingHouseBeacons[0]?.category).toBe('side');
    expect(fishingHouseBeacons[0]?.quests.map((q) => q.id)).toEqual(['vermilion_old_rod']);
    const fanClubBeacons = mistyGuidance.mapBeacons.filter(
      (b) => b.buildingId === 'vermilion_fan_club'
    );
    expect(fanClubBeacons).toHaveLength(1);
    expect(fanClubBeacons[0]?.category).toBe('side');
    expect(fanClubBeacons[0]?.quests.map((q) => q.id)).toEqual(['vermilion_bike_voucher']);

    // Buying the bicycle for cash suppresses the obsolete vermilion_bike_voucher pin
    const afterCashBike: KantoProgressState = {
      ...afterMisty,
      completedQuests: [...afterMisty.completedQuests, 'cerulean_bicycle'],
      hms: ['bicycle']
    };
    const bikeGuidance = resolveQuestGuidance(
      makeEvalCtx({
        progress: afterCashBike,
        badgeCount: 2,
        defeatedGyms: ['pewter', 'cerulean']
      })
    );
    expect(
      bikeGuidance.mapBeacons.find((b) => b.buildingId === 'vermilion_fan_club')
    ).toBeUndefined();
    expect(
      bikeGuidance.mapBeacons
        .find((b) => b.buildingId === 'vermilion_fishing_house')
        ?.quests.map((q) => q.id)
    ).toEqual(['vermilion_old_rod']);
    expect(bikeGuidance.visibleSideQuests.some((q) => q.id === 'vermilion_bike_voucher')).toBe(
      false
    );

    // Background auto-rewards never emit map beacons
    expect(KANTO_QUESTS.indigo_league_unlocked.showMapBeacon).toBe(false);
    expect(KANTO_QUESTS.saffron_silph_card_key.showMapBeacon).toBe(false);
  });

  it('backfills defeated gym milestones cleanly without duplicating already completed quests', () => {
    const outcome = evaluateAutomaticKantoMilestones(
      makeEvalCtx({
        badgeCount: 4,
        defeatedGyms: ['pewter', 'cerulean', 'vermilion', 'celadon']
      })
    );
    expect(outcome?.completedQuestIds).toEqual([
      'kanto_gym_pewter',
      'kanto_gym_cerulean',
      'kanto_gym_vermilion',
      'kanto_gym_celadon'
    ]);
    const rerun = evaluateAutomaticKantoMilestones(
      makeEvalCtx({
        progress: outcome!.nextProgress,
        badgeCount: 4,
        defeatedGyms: ['pewter', 'cerulean', 'vermilion', 'celadon']
      })
    );
    expect(rerun).toBeNull();
  });

  it('enforces a cycle-free DAG and valid Official Kanto building & travelApproach targets', () => {
    const visiting = new Set<KantoQuestId>();
    const visited = new Set<KantoQuestId>();

    const checkCycle = (id: KantoQuestId): void => {
      if (visited.has(id)) return;
      expect(visiting.has(id), `Cycle detected at quest "${id}"`).toBe(false);
      visiting.add(id);
      for (const prereq of KANTO_QUESTS[id].prerequisites ?? []) {
        checkCycle(prereq);
      }
      visiting.delete(id);
      visited.add(id);
    };

    for (const id of KANTO_QUEST_IDS) {
      checkCycle(id);
      const def = KANTO_QUESTS[id];
      if (def.mapBuildingId) {
        expect(
          metadataBuildingIds.has(def.mapBuildingId),
          `Quest "${id}" references unknown mapBuildingId "${def.mapBuildingId}"`
        ).toBe(true);
      }
      for (const nodeId of def.travelApproachNodeIds ?? []) {
        expect(
          graph.nodesById.has(nodeId),
          `Quest "${id}" references unknown travelApproachNodeId "${nodeId}"`
        ).toBe(true);
      }
    }
  });

  it('keeps 0-badge wild routes safe (no Route 23 Lv 40+ leak) and dry corridors encounter-free', () => {
    const gateCtx = makeGateContextFromProgress(EMPTY_KANTO_PROGRESS, 0);
    for (const node of graph.nodes) {
      if (node.isPrimary) continue;
      const routeId = resolveCroquisNodeToMapRouteId(node.id);
      if (!routeId) continue;
      const mapData = MAPS_BY_ROUTE_ID[routeId];
      if (!mapData || !mapData.lv || !mapData.wild) continue;
      const routes = findAdventureRoutes(
        graph,
        'pallet',
        node.id,
        gateCtx.inventory,
        allNodeIds,
        gateCtx
      ).routes;
      if (routes.length === 0) continue;
      expect(
        mapData.lv[1],
        `Route "${node.id}" (${routeId}) Lv max ${mapData.lv[1]} is reachable at 0 badges!`
      ).toBeLessThanOrEqual(MAX_ZERO_BADGE_WILD_LEVEL);
    }

    // Explicit Route 23 dry-corridor & zero-badge block check
    expect(graph.nodesById.get('route_kanto_r23_south')?.hasTallGrass).toBe(false);
    expect(
      computeTransitEncounterChance({
        mode: 'walk',
        isSettlementNode: false,
        hasWildHabitat: false,
        repelActive: false,
        incenseActive: false
      })
    ).toBe(0);
    expect(
      findAdventureRoutes(
        graph,
        'pallet',
        'route_kanto_r23_south',
        gateCtx.inventory,
        allNodeIds,
        gateCtx
      ).routes
    ).toHaveLength(0);
  });

  it('completes the full 0 -> 8 badges -> League walkthrough with zero softlocks', () => {
    let progress: KantoProgressState = EMPTY_KANTO_PROGRESS;
    const defeatedGyms: string[] = [];
    let hasChampionTitle = false;

    const assertReachable = (targetCandidates: readonly string[], label: string): void => {
      const gateCtx = makeGateContextFromProgress(progress, defeatedGyms.length);
      const reachable = targetCandidates.some(
        (targetId) =>
          findAdventureRoutes(graph, 'pallet', targetId, gateCtx.inventory, allNodeIds, gateCtx)
            .routes.length > 0
      );
      expect(
        reachable,
        `Softlock at step "${label}" (targets: ${targetCandidates.join(', ')})`
      ).toBe(true);
    };

    const claimOrThrow = (
      questId: KantoQuestId,
      extras?: Partial<QuestEvaluationContext>
    ): void => {
      const res = applyKantoQuestCompletion(
        questId,
        makeEvalCtx({
          progress,
          badgeCount: defeatedGyms.length,
          defeatedGyms,
          hasChampionTitle,
          ...extras
        })
      );
      expect(res, `Failed to complete quest "${questId}"`).not.toBeNull();
      progress = res!.nextProgress;
    };

    // 1. Brock (Pewter) & Misty (Cerulean)
    assertReachable(['pewter'], 'Brock');
    defeatedGyms.push('pewter');
    claimOrThrow('kanto_gym_pewter');

    assertReachable(['cerulean'], 'Misty');
    defeatedGyms.push('cerulean');
    claimOrThrow('kanto_gym_cerulean');

    // 2. Bill -> S.S. Anne (vermilion_port) -> Lt. Surge
    assertReachable(['bills_house'], 'Bill');
    claimOrThrow('cape_ss_anne_ticket');
    assertReachable(['vermilion_port'], 'S.S. Anne');
    claimOrThrow('vermilion_hm_cut');
    assertReachable(['vermilion'], 'Lt. Surge');
    defeatedGyms.push('vermilion');
    claimOrThrow('kanto_gym_vermilion');

    // 3. Erika -> Game Corner -> Pokemon Tower -> Snorlax R12 -> Koga
    assertReachable(['celadon'], 'Erika');
    defeatedGyms.push('celadon');
    claimOrThrow('kanto_gym_celadon');
    assertReachable(['celadon'], 'Game Corner');
    claimOrThrow('celadon_silph_scope');
    assertReachable(['pokemon_tower'], 'Pokemon Tower');
    claimOrThrow('lavender_pokemon_tower');

    assertReachable(['route_kanto_r12_north', 'route_kanto_r11'], 'Snorlax R12');
    progress = {
      ...progress,
      clearedStaticEncounters: [...(progress.clearedStaticEncounters ?? []), 'snorlax_r12']
    };
    claimOrThrow('route12_snorlax');

    assertReachable(['fuchsia'], 'Koga');
    defeatedGyms.push('fuchsia');
    claimOrThrow('kanto_gym_fuchsia');

    // 4. Safari Zone (Pass -> Surf -> Strength)
    claimOrThrow('fuchsia_safari_pass');
    claimOrThrow('fuchsia_hm_surf');
    claimOrThrow('fuchsia_hm_strength');

    // 5. Saffron Guard -> Silph Co -> Sabrina
    assertReachable(
      ['route_kanto_r7', 'route_kanto_r5', 'route_kanto_r6', 'route_kanto_r8'],
      'Saffron Guard'
    );
    claimOrThrow('saffron_guard_drink', { drinkCounts: { freshwater: 1 } });
    assertReachable(['saffron'], 'Silph Co');
    claimOrThrow('saffron_silph_co_cleared');
    assertReachable(['saffron'], 'Sabrina');
    defeatedGyms.push('saffron');
    claimOrThrow('kanto_gym_saffron');

    // 6. Cinnabar Mansion -> Blaine -> Giovanni -> Indigo Plateau Champion
    assertReachable(['cinnabar'], 'Cinnabar Mansion');
    claimOrThrow('cinnabar_secret_key');
    assertReachable(['cinnabar'], 'Blaine');
    defeatedGyms.push('cinnabar');
    claimOrThrow('kanto_gym_cinnabar');

    assertReachable(['viridian'], 'Giovanni');
    defeatedGyms.push('viridian');
    claimOrThrow('kanto_gym_viridian');

    const auto = evaluateAutomaticKantoMilestones(
      makeEvalCtx({ progress, badgeCount: defeatedGyms.length, defeatedGyms })
    );
    expect(auto?.completedQuestIds).toContain('indigo_league_unlocked');
    progress = auto!.nextProgress;

    assertReachable(['indigo_plateau'], 'Pokemon League');
    hasChampionTitle = true;
    claimOrThrow('kanto_pokemon_league_champion');

    const finalGuidance = resolveQuestGuidance(
      makeEvalCtx({ progress, badgeCount: 8, defeatedGyms, hasChampionTitle })
    );
    expect(finalGuidance.primaryQuest?.category).not.toBe('main_story');
    expect(
      canCompleteKantoQuest(
        'kanto_pokemon_league_champion',
        makeEvalCtx({ progress, badgeCount: 8, defeatedGyms, hasChampionTitle })
      ).eligible
    ).toBe(false);
  });

  it('persists hasChampionTitle and unlockedCosmetics through serializeState + validateSaveData', () => {
    const state = createInitialGameState();
    state.hasChampionTitle = true;
    state.unlockedCosmetics = ['league_champion', 'av-league-champion'];

    const serialized = serializeState(state);
    expect(serialized.hasChampionTitle).toBe(true);
    expect(serialized.unlockedCosmetics).toEqual(['league_champion', 'av-league-champion']);

    const parsed = validateSaveData(serialized);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.output.hasChampionTitle).toBe(true);
      expect(parsed.output.unlockedCosmetics).toEqual(['league_champion', 'av-league-champion']);
    }
  });

  it('resolves every non-null AdventureNode map route ID through getMapLocationById', () => {
    for (const [nodeId, routeId] of Object.entries(ADVENTURE_NODE_TO_MAP_ROUTE)) {
      if (routeId === null) continue;
      const loc = getMapLocationById(routeId);
      expect(loc.id, `Node "${nodeId}" mapped to "${routeId}"`).toBe(routeId);
    }

    for (const dryCityId of ['pewter_city', 'lavender_town', 'saffron_city'] as const) {
      const city = getMapLocationById(dryCityId);
      expect(city.isUrban).toBe(true);
      expect(city.visibleInWorldMap).toBe(false);
    }
  });

  it('maps every canonical gym building to its individual GymId and never maps saffron_dojo', () => {
    for (const gymId of GYM_IDS) {
      expect(resolveGymIdByBuildingId(`${gymId}_gym`)).toBe(gymId);
      expect(resolveGymIdByNodeId(gymId)).toBe(gymId);
    }
    expect(resolveGymIdByBuildingId('saffron_dojo')).toBeNull();
    expect(resolveGymIdByBuildingId('pewter_pokemart')).toBeNull();
    expect(resolveGymIdByNodeId('pallet')).toBeNull();
  });

  it('shields the entire world-space overlay from global GSAP hover transform clobbering', () => {
    const hoverSource = readFileSync(
      resolve(process.cwd(), 'src/logic/hover/globalHover.ts'),
      'utf8'
    );
    expect(hoverSource).toContain('closest(\'[data-gsap-custom-hover="true"]\')');

    const hoverEnterSource = readFileSync(
      resolve(process.cwd(), 'src/logic/hover/hoverEnter.ts'),
      'utf8'
    );
    expect(hoverEnterSource).toContain('closest(\'[data-gsap-custom-hover="true"]\')');

    const canvasSource = readFileSync(
      resolve(process.cwd(), 'test_aventura/components/adventure/AdventureWorldCanvas.vue'),
      'utf8'
    );
    const worldStart = canvasSource.indexOf('id="world-container"');
    const worldEnd = canvasSource.indexOf('<!-- Shared GSAP Fishing Rod');
    expect(worldStart).toBeGreaterThan(-1);
    expect(worldEnd).toBeGreaterThan(worldStart);

    const worldContainerBlock = canvasSource.slice(worldStart, worldEnd);
    expect(canvasSource.slice(worldStart, worldStart + 200)).toContain(
      'data-gsap-custom-hover="true"'
    );
    expect(worldContainerBlock).not.toContain('v-gsap-hover');

    for (const selector of [
      '.adventure-quest-beacon-bob',
      '.adventure-quest-beacon-badge',
      '.adventure-quest-beacon-glyph',
      '.adventure-gate-obstacle-img',
      '.adventure-world-flag-sprite'
    ]) {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = new RegExp(`^${escaped} \\{`, 'm').exec(canvasSource);
      expect(match, `Missing CSS rule for ${selector}`).not.toBeNull();
      const idx = match!.index;
      const block = canvasSource.slice(idx, canvasSource.indexOf('}', idx));
      expect(block, `${selector} must set pointer-events: none`).toContain('pointer-events: none');
    }
  });
});
