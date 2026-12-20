/**
 * test_aventura/tests/map/reproduce_preset_vs_procedural_seams.test.ts
 *
 * Diagnostic RED test comparing terrain/water/path seam integrity across:
 *   - Canonical Kanto preset (`executePresetWorkerJob('kanto')`)
 *   - Canonical Johto preset (`executePresetWorkerJob('johto')`)
 *   - Procedural Parcel-First map (`executeParcelBoxWorkerJob(42, undefined, 256)`)
 */

import { describe, expect, it } from 'vite-plus/test';

import {
  buildMapBlitInstructions,
  type RegionalGenerationPipelineResult
} from '../../logic/map/canvasTileRenderer.ts';
import {
  executeParcelBoxWorkerJob,
  executePresetWorkerJob
} from '../../logic/map/continentGenerator.worker.ts';

interface SeamAuditMetrics {
  readonly desyncedWaterCells: number;
  readonly dualBoundarySandCells: number;
  readonly grassWaterSlivers: number;
  readonly waterGrassDirectContacts: number;
  readonly sampleDesync: readonly string[];
  readonly sampleDualSand: readonly string[];
  readonly sampleGrassSlivers: readonly string[];
}

function measureTerrainSeams(result: RegionalGenerationPipelineResult): SeamAuditMetrics {
  const { continent, routeNetwork } = result;
  const matrix = continent.terrainMatrix;
  const bridgeGrid = routeNetwork.bridgeGrid;
  const details = continent.resolvedWater.cellDetails;
  const H = continent.height;
  const W = continent.width;

  let desyncedWaterCells = 0;
  let dualBoundarySandCells = 0;
  let grassWaterSlivers = 0;
  let waterGrassDirectContacts = 0;
  const sampleDesync: string[] = [];
  const sampleDualSand: string[] = [];
  const sampleGrassSlivers: string[] = [];

  const isUnbridgedWater = (x: number, y: number): boolean => {
    const t = matrix[y]?.[x];
    return (t === 'water' || t === 'water_deep') && !bridgeGrid[y]?.[x];
  };

  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const t = matrix[y]?.[x];
      const d = details[y]?.[x];
      if (d && d.terrain !== t) {
        desyncedWaterCells++;
        if (sampleDesync.length < 8) sampleDesync.push(`(${x},${y}:${t}!=${d.terrain})`);
      }

      if (t === 'sand') {
        const touchesWater =
          isUnbridgedWater(x, y - 1) ||
          isUnbridgedWater(x, y + 1) ||
          isUnbridgedWater(x - 1, y) ||
          isUnbridgedWater(x + 1, y);
        const isFlatGrass = (gx: number, gy: number): boolean =>
          matrix[gy]?.[gx] === 'grass' && (continent.heightmap[gy]?.[gx] ?? 0) === 0;
        const touchesGrass =
          isFlatGrass(x, y - 1) ||
          isFlatGrass(x, y + 1) ||
          isFlatGrass(x - 1, y) ||
          isFlatGrass(x + 1, y);
        if (touchesWater && touchesGrass) {
          dualBoundarySandCells++;
          if (sampleDualSand.length < 8) sampleDualSand.push(`(${x},${y})`);
        }
      }

      if (t === 'grass' && !bridgeGrid[y]?.[x] && (continent.heightmap[y]?.[x] ?? 0) === 0) {
        if (
          (isUnbridgedWater(x - 1, y) && isUnbridgedWater(x + 1, y)) ||
          (isUnbridgedWater(x, y - 1) && isUnbridgedWater(x, y + 1))
        ) {
          grassWaterSlivers++;
          if (sampleGrassSlivers.length < 8) sampleGrassSlivers.push(`(${x},${y})`);
        }
      }

      if (isUnbridgedWater(x, y)) {
        const touchesSand =
          matrix[y - 1]?.[x] === 'sand' ||
          matrix[y + 1]?.[x] === 'sand' ||
          matrix[y]?.[x - 1] === 'sand' ||
          matrix[y]?.[x + 1] === 'sand';
        const isFlatGrass = (gx: number, gy: number): boolean =>
          matrix[gy]?.[gx] === 'grass' && (continent.heightmap[gy]?.[gx] ?? 0) === 0;
        const touchesGrass =
          isFlatGrass(x, y - 1) ||
          isFlatGrass(x, y + 1) ||
          isFlatGrass(x - 1, y) ||
          isFlatGrass(x + 1, y);
        if (touchesSand && touchesGrass) {
          waterGrassDirectContacts++;
        }
      }
    }
  }

  return {
    desyncedWaterCells,
    dualBoundarySandCells,
    grassWaterSlivers,
    waterGrassDirectContacts,
    sampleDesync,
    sampleDualSand,
    sampleGrassSlivers
  };
}

describe('Preset vs Procedural terrain seam diagnostics', () => {
  it('compares desynced water cells, dual-boundary sand, and grass slivers across Kanto, Johto, and Procedural', () => {
    const kanto = executePresetWorkerJob('kanto');
    const johto = executePresetWorkerJob('johto');
    const proc = executeParcelBoxWorkerJob(42, undefined, 256);

    const kMetrics = measureTerrainSeams(kanto.result);
    const jMetrics = measureTerrainSeams(johto.result);
    const pMetrics = measureTerrainSeams(proc.result);

    expect(kMetrics.desyncedWaterCells).toBe(0);
    expect(jMetrics.desyncedWaterCells).toBe(0);
    expect(pMetrics.desyncedWaterCells).toBe(0);
    expect(kMetrics.sampleDualSand).toEqual([]);
    expect(kMetrics.dualBoundarySandCells).toBe(0);
    expect(kMetrics.waterGrassDirectContacts).toBe(0);
    expect(jMetrics.dualBoundarySandCells).toBe(0);
    expect(jMetrics.waterGrassDirectContacts).toBe(0);
    expect(jMetrics.grassWaterSlivers).toBe(0);
  });

  it('preserves interurban dirt paths inside bounded 16x16 chunks far from POIs (parity with full-map blit)', () => {
    const kanto = executePresetWorkerJob('kanto').result;
    const { continent, pois, routeNetwork, wilderness } = kanto;

    // Pick a 16x16 chunk containing a real route path far from any POI footprint
    const chunkBounds = { minX: 256, minY: 160, maxX: 271, maxY: 175 };

    // Verify there actually are path cells in this chunk
    let pathCellsInChunk = 0;
    for (let y = chunkBounds.minY; y <= chunkBounds.maxY; y++) {
      for (let x = chunkBounds.minX; x <= chunkBounds.maxX; x++) {
        if (routeNetwork.pathGrid[y]?.[x] && continent.terrainMatrix[y]?.[x] === 'grass') {
          pathCellsInChunk++;
        }
      }
    }

    const bounded = buildMapBlitInstructions(
      continent,
      pois,
      routeNetwork.pathGrid,
      routeNetwork.bridgeGrid,
      wilderness,
      { bounds: chunkBounds }
    );

    const boundedDirtBlits = bounded.instructions.filter((inst) =>
      inst.filename.startsWith('poke_path_dirt')
    );

    if (pathCellsInChunk > 0) {
      expect(boundedDirtBlits.length).toBeGreaterThan(0);
    }

    // Even stronger: check across a grid of chunks in Kanto & Johto that bounded chunks never drop dirt paths
    const full = buildMapBlitInstructions(
      continent,
      pois,
      routeNetwork.pathGrid,
      routeNetwork.bridgeGrid,
      wilderness
    );
    const fullDirtByChunk = new Map<string, number>();
    for (const inst of full.instructions) {
      if (!inst.filename.startsWith('poke_path_dirt')) continue;
      const cx = Math.floor(inst.px / (32 * 16));
      const cy = Math.floor(inst.py / (32 * 16));
      const key = `${cx}_${cy}`;
      fullDirtByChunk.set(key, (fullDirtByChunk.get(key) ?? 0) + 1);
    }

    // Check ALL chunks with dirt paths in Kanto AND Johto for bounded vs full-map parity
    for (const presetId of ['kanto', 'johto'] as const) {
      const preset = executePresetWorkerJob(presetId).result;
      const fullPreset = buildMapBlitInstructions(
        preset.continent,
        preset.pois,
        preset.routeNetwork.pathGrid,
        preset.routeNetwork.bridgeGrid,
        preset.wilderness
      );
      const fullByChunk = new Map<string, number>();
      for (const inst of fullPreset.instructions) {
        if (!inst.filename.startsWith('poke_path_dirt')) continue;
        const cx = Math.floor(inst.px / (32 * 16));
        const cy = Math.floor(inst.py / (32 * 16));
        const key = `${cx}_${cy}`;
        fullByChunk.set(key, (fullByChunk.get(key) ?? 0) + 1);
      }

      const droppedChunks: string[] = [];
      for (const [key, fullCount] of fullByChunk.entries()) {
        const [cxStr, cyStr] = key.split('_');
        const cx = Number(cxStr);
        const cy = Number(cyStr);
        const bounds = {
          minX: cx * 16,
          minY: cy * 16,
          maxX: Math.min(preset.continent.width - 1, cx * 16 + 15),
          maxY: Math.min(preset.continent.height - 1, cy * 16 + 15)
        };
        const chunkBlits = buildMapBlitInstructions(
          preset.continent,
          preset.pois,
          preset.routeNetwork.pathGrid,
          preset.routeNetwork.bridgeGrid,
          preset.wilderness,
          { bounds }
        );
        const boundedCount = chunkBlits.instructions.filter((inst) =>
          inst.filename.startsWith('poke_path_dirt')
        ).length;
        if (boundedCount < fullCount) {
          droppedChunks.push(`${presetId}:${key}(full=${fullCount},bounded=${boundedCount})`);
        }
      }

      expect(droppedChunks).toEqual([]);
    }
  });
});
