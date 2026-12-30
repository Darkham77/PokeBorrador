import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';

import type { DisplayText } from '@francogp/auditor';
import { describe, expect, it } from 'vite-plus/test';

import {
  extractCityBuildingHotspots,
  findAdventureRoutes
} from '@/logic/adventure/continentAdventureGraph';
import { hydrateOfficialKantoRuntime } from '@/logic/adventure/kantoOfficialWorldLoader';
import { getZoneCodeAtPixel, ZONE_CODE_SAFE } from '@/logic/adventure/zoneGrid';
import { CANVAS_TILE_SIZE } from '@/logic/constants/worldMap';
import { resolveTileUrl } from '@/logic/map/canvasImageLoader';
import type { AdventureInventoryState } from '@/types/world/continentAdventureTypes';

const ALL_HM_INVENTORY: AdventureInventoryState = {
  Corte: true,
  Surf: true,
  Fuerza: true,
  Torbellino: true,
  Cascada: true,
  Flauta: true,
  Medallas: true,
  Vuelo: true,
  Bicicleta: true
};

describe('kantoOfficialWorldLoader', () => {
  it('hydrates baked Official Kanto package + visual manifest and routes across Kanto', () => {
    const kantoDir = resolve(process.cwd(), 'public/assets/world/kanto');
    const rawPkg = JSON.parse(
      readFileSync(resolve(kantoDir, 'kanto_official_package.json'), 'utf8')
    );
    const rawVisual = JSON.parse(
      readFileSync(resolve(kantoDir, 'kanto_official_visual.json'), 'utf8')
    );

    const world = hydrateOfficialKantoRuntime(rawPkg, rawVisual);

    expect(world.graph.nodes).toHaveLength(68);
    expect(world.graph.edges).toHaveLength(81);
    expect(world.npcs.length).toBeGreaterThan(100);
    expect(world.visual.fillerTrees.length).toBeGreaterThan(1000);
    expect(world.officialRasterImageUrl).toBe('/assets/world/kanto/kanto_official_ground.webp');

    expect(resolveTileUrl('poke_tree_cuttable.png')).toBe(
      '/assets/world/kanto/canon/poke_tree_cuttable.webp'
    );

    const pallet = world.graph.nodesById.get(world.graph.startNodeId);
    expect(pallet).toBeDefined();
    expect(
      getZoneCodeAtPixel(world.zoneGrid, pallet!.pixelX, pallet!.pixelY, CANVAS_TILE_SIZE)
    ).toBe(ZONE_CODE_SAFE);

    const routes = findAdventureRoutes(
      world.graph,
      world.graph.startNodeId,
      'cerulean',
      ALL_HM_INVENTORY,
      new Set<DisplayText>([world.graph.startNodeId])
    );
    expect(routes.routes.length).toBeGreaterThan(0);
  });

  it('ships exact Kanto canon WebP sprites matching kanto_official_visual.json with zero extras', () => {
    const kantoDir = resolve(process.cwd(), 'public/assets/world/kanto');
    const rawPkg = JSON.parse(
      readFileSync(resolve(kantoDir, 'kanto_official_package.json'), 'utf8')
    );
    const rawVisual = JSON.parse(
      readFileSync(resolve(kantoDir, 'kanto_official_visual.json'), 'utf8')
    );
    const world = hydrateOfficialKantoRuntime(rawPkg, rawVisual);

    const expectedPhysicalIds = new Set(
      Object.values(world.visual.canonAssets).map((entry) => `${entry.physicalId}.webp`)
    );
    const actualFiles = readdirSync(resolve(kantoDir, 'canon'), { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .sort();

    expect(actualFiles).toEqual([...expectedPhysicalIds].sort());
    expect(actualFiles).not.toContain('poke_water_rock_foam.webp');
    expect(actualFiles).not.toContain('poke_waterfall_stream.webp');
  });

  it('hydrates node territoryFlagTile into AdventureWorldNode', () => {
    const kantoDir = resolve(process.cwd(), 'public/assets/world/kanto');
    const rawPkg = JSON.parse(
      readFileSync(resolve(kantoDir, 'kanto_official_package.json'), 'utf8')
    ) as { nodes: { id: string; territoryFlagTile?: { x: number; y: number } }[] };
    const rawVisual = JSON.parse(
      readFileSync(resolve(kantoDir, 'kanto_official_visual.json'), 'utf8')
    );

    const route1Node = rawPkg.nodes.find((n) => n.id.includes('r1'));
    expect(route1Node).toBeDefined();
    route1Node!.territoryFlagTile = { x: 63.33, y: 242.18 };

    const world = hydrateOfficialKantoRuntime(rawPkg, rawVisual);
    const hydratedNode = world.graph.nodesById.get(route1Node!.id);
    expect(hydratedNode?.territoryFlagTile).toEqual({ x: 63.33, y: 242.18 });
  });

  it('never duplicates building hotspots between urbanLayout and routeHotspots across Kanto', () => {
    const kantoDir = resolve(process.cwd(), 'public/assets/world/kanto');
    const rawPkg = JSON.parse(
      readFileSync(resolve(kantoDir, 'kanto_official_package.json'), 'utf8')
    );
    const rawVisual = JSON.parse(
      readFileSync(resolve(kantoDir, 'kanto_official_visual.json'), 'utf8')
    );
    const world = hydrateOfficialKantoRuntime(rawPkg, rawVisual);

    const duplicates: string[] = [];
    for (const node of world.graph.nodes) {
      const hotspots = extractCityBuildingHotspots(node);
      const seen = new Set<string>();
      for (const hotspot of hotspots) {
        if (seen.has(hotspot.id)) {
          duplicates.push(`${node.id}:${hotspot.id}`);
        }
        seen.add(hotspot.id);
      }
    }
    expect(duplicates).toEqual([]);

    const viridian = world.graph.nodesById.get('viridian');
    expect(viridian).toBeDefined();
    expect(extractCityBuildingHotspots(viridian!).map((h) => h.id)).toEqual([
      'viridian_pokecenter',
      'viridian_pokemart',
      'viridian_gym'
    ]);
  });

  it('enforces zero src/ -> test_aventura/ imports and zero AdventureTestView references', () => {
    const srcRoot = resolve(process.cwd(), 'src');
    const sourceExtensions = new Set(['.ts', '.vue', '.scss', '.css']);
    const importLeakPattern = /(?:from\s+['"]|import\s*\(\s*['"]|@use\s+['"])[^'"]*test_aventura/;
    const retiredViewPattern = /AdventureTestView|\/test-aventura/;

    const violations: string[] = [];
    const entries = readdirSync(srcRoot, { recursive: true, withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !sourceExtensions.has(extname(entry.name))) continue;
      const fullPath = join(entry.parentPath, entry.name);
      const relPath = relative(process.cwd(), fullPath);
      const content = readFileSync(fullPath, 'utf8');
      if (importLeakPattern.test(content)) {
        violations.push(`import-leak:${relPath}`);
      }
      if (retiredViewPattern.test(content)) {
        violations.push(`retired-view:${relPath}`);
      }
    }

    expect(violations).toEqual([]);
  });
});
