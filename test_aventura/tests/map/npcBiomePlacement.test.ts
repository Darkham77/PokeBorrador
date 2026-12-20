import { describe, expect, it } from 'vite-plus/test';

import { resolveCanonicalAssetUrl } from '../../logic/map/canonicalAssetsRegistry.ts';
import type { ContinentMapResult } from '../../logic/map/continentGenerator.ts';
import { MACRO_BIOMES, type MacroBiome } from '../../logic/map/macroBiomeSynthesizer.ts';
import {
  NPC_ARCHETYPE_REGISTRY,
  pickBiomeWeightedNpcArchetype,
  resolveBiomeQuotaMultiplier,
  WORLD_NPC_ARCHETYPES
} from '../../logic/map/npcBiomeRegistry.ts';
import { composeParcelWorldNpcs } from '../../logic/map/parcelNpcComposer.ts';
import { WorldOccupancyBoard } from '../../logic/map/parcelOccupancyBoard.ts';
import type { ParcelRegionBlueprint } from '../../logic/map/parcelRegionLayouts.ts';

function makeDeterministicRng(seed = 1337): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function makeMockContinent(
  width: number,
  height: number,
  biomeStats?: Readonly<Record<MacroBiome, number>>
): ContinentMapResult {
  const terrainMatrix = Array.from({ length: height }, () =>
    Array<'water' | 'grass'>(width).fill('water')
  );
  const heightmap = Array.from({ length: height }, () => Array<number>(width).fill(0));
  const biomeGrid = Array.from({ length: height }, () =>
    Array<MacroBiome>(width).fill('temperate_meadow')
  );
  return {
    width,
    height,
    seed: 42,
    terrainMatrix,
    heightmap,
    macroBiomes: {
      biomeGrid,
      stats: biomeStats ?? {
        temperate_meadow: width * height,
        mint_highland: 0,
        viridian_forest: 0,
        arid_desert: 0,
        volcanic_plateau: 0
      }
    }
  } as unknown as ContinentMapResult;
}

describe('npcBiomeRegistry & biome-aware NPC placement', () => {
  it('registers every WorldNpcArchetype exhaustively across all MacroBiomes', () => {
    for (const arch of WORLD_NPC_ARCHETYPES) {
      const profile = NPC_ARCHETYPE_REGISTRY[arch];
      expect(profile.archetype).toBe(arch);
      expect(profile.roles.length).toBeGreaterThan(0);
      for (const biome of MACRO_BIOMES) {
        expect(profile.biomeWeights[biome]).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('respects MacroBiome weights and never places water-only fishermen away from water', () => {
    const rngDry = makeDeterministicRng(101);
    const desertPicks = new Set<string>();
    for (let i = 0; i < 80; i++) {
      desertPicks.add(
        pickBiomeWeightedNpcArchetype(
          'route_tactical',
          {
            biome: 'arid_desert',
            personality: 'mountain_pass',
            nearMountain: true,
            hasWaterFacing: false
          },
          rngDry
        )
      );
    }
    expect(desertPicks.has('fisherman')).toBe(false);
    expect(desertPicks.has('bug_catcher')).toBe(false);
    expect(desertPicks.has('hiker')).toBe(true);

    const rngWater = makeDeterministicRng(202);
    let fishermanCount = 0;
    for (let i = 0; i < 80; i++) {
      const pick = pickBiomeWeightedNpcArchetype(
        'route_tactical',
        { biome: 'temperate_meadow', personality: 'river_crossing', hasWaterFacing: true },
        rngWater
      );
      if (pick === 'fisherman') fishermanCount++;
    }
    expect(fishermanCount).toBeGreaterThan(10);
  });

  it('scales quotas cleanly based on MacroBiome land share', () => {
    const forestHeavy = makeMockContinent(20, 20, {
      temperate_meadow: 50,
      mint_highland: 0,
      viridian_forest: 350,
      arid_desert: 0,
      volcanic_plateau: 0
    });
    const forestAbsent = makeMockContinent(20, 20);

    const highScale = resolveBiomeQuotaMultiplier(forestHeavy, ['viridian_forest']);
    const lowScale = resolveBiomeQuotaMultiplier(forestAbsent, ['viridian_forest']);

    expect(highScale).toBeGreaterThan(1.2);
    expect(highScale).toBeLessThanOrEqual(1.5);
    expect(lowScale).toBeGreaterThanOrEqual(0.75);
    expect(lowScale).toBeLessThan(1);
  });

  it('places bridge resting deck fishermen facing the seaward anchorSide over open water', () => {
    const W = 28;
    const H = 28;
    const continent = makeMockContinent(W, H);
    const board = new WorldOccupancyBoard(W, H);
    const pathGrid = Array.from({ length: H }, () => Array<boolean>(W).fill(false));
    const bridgeGrid = Array.from({ length: H }, () => Array<boolean>(W).fill(false));
    const tallGrassGrid = Array.from({ length: H }, () => Array<boolean>(W).fill(false));

    // Vertical 2-tile bridge at x = 14..15, y = 6..21 with a west-anchored 4x4 resting deck at x = 10..13, y = 11..14
    for (let y = 6; y <= 21; y++) {
      for (const x of [14, 15]) {
        bridgeGrid[y]![x] = true;
        board.setOwner(x, y, 'bridge');
      }
    }
    const deck = {
      x: 10,
      y: 11,
      w: 4,
      h: 4,
      kind: 'fishing_pier' as const,
      anchorSide: 'west' as const
    };
    for (let y = deck.y; y < deck.y + deck.h; y++) {
      for (let x = deck.x; x < deck.x + deck.w; x++) {
        bridgeGrid[y]![x] = true;
        board.setOwner(x, y, 'bridge');
      }
    }

    const blueprint = {
      cities: [],
      routes: [
        {
          id: 'test_silence_bridge',
          fromId: 'a',
          toId: 'b',
          routeNumber: 12,
          personality: 'coastal_breeze',
          segments: [],
          coastalBridge: {
            waterBox: { x: 6, y: 6, w: 16, h: 16 },
            oceanFlank: 'east',
            bridgeStyle: 'silence_wood',
            restingDecks: [deck]
          }
        }
      ],
      portDockOrigin: { x: 2, y: 2 }
    } as unknown as ParcelRegionBlueprint;

    const npcs = composeParcelWorldNpcs({
      board,
      continent,
      blueprint,
      pois: [],
      pathGrid,
      bridgeGrid,
      tallGrassGrid,
      microVignettes: [],
      progressionObstacles: [],
      rng: makeDeterministicRng(999)
    });

    const deckFishermen = npcs.filter((n) => n.contextTag === 'silence_bridge_deck');
    expect(deckFishermen).toHaveLength(1);
    expect(deckFishermen[0]!.archetype).toBe('fisherman');
    expect(deckFishermen[0]!.facing).toBe('west');
    expect(deckFishermen[0]!.x).toBe(deck.x);
  });

  it('resolves canonical fisherman overworld sprites in the asset manifest', () => {
    expect(resolveCanonicalAssetUrl('npc_fisherman_south.png')).toContain(
      'npc_fisherman_south.png'
    );
    expect(resolveCanonicalAssetUrl('npc_fisherman_east.png')).toContain('npc_fisherman_east.png');
    expect(resolveCanonicalAssetUrl('npc_fisherman_north.png')).toContain(
      'npc_fisherman_north.png'
    );
  });
});
