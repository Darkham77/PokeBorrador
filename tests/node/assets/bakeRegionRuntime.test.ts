/**
 * tests/node/assets/bakeRegionRuntime.test.ts
 *
 * Pure-Node verification suite for `scripts/assets/bake_region_runtime.ts`.
 * Outputs strictly to ephemeral `os.tmpdir()` directories and verifies all
 * production artifacts (`*_package.json`, `*_visual.json`, `*_ground.webp`, `canon/*.webp`)
 * without mutating `public/`.
 */

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vite-plus/test';

import { hydrateRegionPackage, parseRegionPackage } from '@/logic/adventure/regionPackage';

import {
  bakeRegionRuntime,
  type RegionVisualExportPayload
} from '../../../scripts/assets/bake_region_runtime.ts';

const tempDirs: string[] = [];

async function createTempBakeDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

describe('bake_region_runtime CLI & programmatic baker', () => {
  afterEach(async () => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('bakes canonical Johto runtime artifacts into an isolated temp directory', async () => {
    const outDir = await createTempBakeDir('pokevicio-bake-johto-');
    const result = await bakeRegionRuntime({ region: 'johto', outDir });

    expect(result.regionId).toBe('johto');

    const [rawPkg, rawVisual, groundStat, canonEntries] = await Promise.all([
      fs.readFile(result.packagePath, 'utf8'),
      fs.readFile(result.visualPath, 'utf8'),
      fs.stat(result.groundPath),
      fs.readdir(path.join(outDir, 'canon'))
    ]);

    const pkg = parseRegionPackage(JSON.parse(rawPkg));
    const hydrated = hydrateRegionPackage(pkg);
    expect(pkg.regionId).toBe('johto');
    expect(pkg.worldPlacement).toEqual({ offsetX: -400, offsetY: 0 });
    expect(pkg.interRegionLinks).toHaveLength(3);
    expect(pkg.mapImage).toEqual({
      mapAssetId: 'johto_ground',
      rasterWidthPx: 6400,
      rasterHeightPx: 6400
    });
    expect(hydrated.zoneGrid).not.toBeNull();
    expect(hydrated.navGrid).not.toBeNull();

    const visual = JSON.parse(rawVisual) as RegionVisualExportPayload;
    expect(visual.groundImageAssetId).toBe('johto_ground');
    expect(visual.widthTiles).toBe(400);
    expect(visual.heightTiles).toBe(400);
    expect(groundStat.size).toBeGreaterThan(10_000);
    expect(canonEntries.some((f) => f.endsWith('.webp'))).toBe(true);
  });

  it('bakes an exported blank project JSON with custom routes, boxes, and territory flags', async () => {
    const outDir = await createTempBakeDir('pokevicio-bake-project-');
    const projectPath = path.join(outDir, 'custom_johto_project.json');
    const payload = {
      id: 'proj_test_blank',
      name: 'Custom Johto',
      updatedAt: 1,
      isBlankProject: true,
      seed: 1,
      mapDimension: 256,
      oceanWaterPercentage: 0.35,
      mountainPercentage: 0.22,
      lakeCount: 2,
      poiTargetCount: 10,
      allowBridges: true,
      pois: [
        {
          id: 'start_town',
          name: 'Pueblo Inicial',
          type: 'town',
          gridX: 60,
          gridY: 60,
          elevation: 0,
          terrainPreference: 'flat_grass',
          footprint: { width: 12, height: 10 },
          parcelBox: { x: 60, y: 60, w: 12, h: 10 }
        },
        {
          id: 'violet',
          name: 'Ciudad Malva',
          type: 'city',
          gridX: 90,
          gridY: 60,
          elevation: 0,
          terrainPreference: 'flat_grass',
          footprint: { width: 12, height: 10 },
          parcelBox: { x: 90, y: 60, w: 12, h: 10 }
        }
      ],
      routes: [
        {
          id: 'route_29',
          name: 'Ruta 29',
          fromNodeId: 'start_town',
          toNodeId: 'violet',
          routeType: 'road',
          distance: 15,
          routeNumber: 29,
          waypoints: [
            { x: 72, y: 64 },
            { x: 80, y: 64 },
            { x: 89, y: 64 }
          ],
          parcelBoxes: [{ x: 73, y: 60, w: 16, h: 10 }]
        }
      ],
      regionMetadata: {
        regionId: 'johto',
        displayName: 'Custom Johto',
        startNodeId: 'start_town',
        worldPlacement: { offsetX: -256, offsetY: 0 },
        interRegionLinks: [],
        territoryFlags: [{ targetKind: 'route', targetId: 'route_29', tile: { x: 80.5, y: 64.25 } }]
      }
    };
    await fs.writeFile(projectPath, JSON.stringify(payload), 'utf8');

    const result = await bakeRegionRuntime({ project: projectPath, outDir });
    const rawPkg = await fs.readFile(result.packagePath, 'utf8');
    const pkg = parseRegionPackage(JSON.parse(rawPkg));

    expect(pkg.regionId).toBe('johto');
    expect(pkg.dimensions).toEqual({ widthTiles: 256, heightTiles: 256 });
    expect(pkg.worldPlacement).toEqual({ offsetX: -256, offsetY: 0 });
    const routeNode = pkg.nodes.find((n) => n.id === 'route_route_29');
    expect(routeNode?.territoryFlagTile).toEqual({ x: 80.5, y: 64.25 });
  });

  it('rejects ambiguous or missing CLI target flags loudly', async () => {
    const outDir = await createTempBakeDir('pokevicio-bake-err-');
    await expect(bakeRegionRuntime({ outDir })).rejects.toThrow(/Specify exactly one input/);
    await expect(
      bakeRegionRuntime({ region: 'johto', project: 'dummy.json', outDir })
    ).rejects.toThrow(/Specify exactly one input/);
    await expect(bakeRegionRuntime({ region: 'hoenn', outDir })).rejects.toThrow(
      /Unsupported region/
    );
  });
});
