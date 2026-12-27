import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

import sharp from 'sharp';

import {
  ADVENTURE_NODE_TO_MAP_ROUTE,
  isAdventureNodeId
} from '../../src/data/world/adventureNodeMap.ts';
import type {
  AdventureBuildingHotspot,
  AdventureBuildingKind,
  AdventureNodeId,
  BakedKantoEdge,
  BakedKantoNode,
  BakedKantoWorld
} from '../../src/types/world/adventure.ts';
import { PLAYER_SKIN_IDS } from '../../test_aventura/data/adventure/playerSkins.ts';
import { OFFICIAL_KANTO_METADATA } from '../../test_aventura/data/map/officialKantoMetadata.ts';

const ROOT_DIR = process.cwd();
const OUT_JSON_PATH = path.join(ROOT_DIR, 'src', 'data', 'world', 'kantoWorldBaked.json');
const OUT_ASSETS_DIR = path.join(ROOT_DIR, 'public', 'assets', 'world', 'kanto');

const CITY_IMAGE_MAP: ReadonlyArray<{ readonly src: string; readonly outName: string }> = [
  { src: 'Pallet_Town_FRLG.png', outName: 'pallet_town' },
  { src: 'Viridian_City_FRLG.png', outName: 'viridian_city' },
  { src: 'Pewter_City_FRLG.png', outName: 'pewter_city' },
  { src: 'Cerulean_City_FRLG.png', outName: 'cerulean_city' },
  { src: 'Vermilion_City_FRLG.png', outName: 'vermilion_city' },
  { src: 'Lavender_Town_FRLG.png', outName: 'lavender_town' },
  { src: 'Celadon_City_FRLG.png', outName: 'celadon_city' },
  { src: 'Saffron_City_FRLG.png', outName: 'saffron_city' },
  { src: 'Fuchsia_City_FRLG.png', outName: 'fuchsia_city' },
  { src: '150px-Cinnabar_Island_FRLG.png', outName: 'cinnabar_island' }
];

const TRAINER_MOTIONS = ['walk', 'bike', 'surf'] as const;

function mapBuildingKind(rawType: string): AdventureBuildingKind {
  const lower = rawType.toLowerCase();
  if (lower.includes('center')) return 'pokecenter';
  if (lower.includes('mart') || lower.includes('shop') || lower.includes('dept')) return 'pokemart';
  if (lower.includes('gym')) return 'gym';
  if (lower.includes('daycare')) return 'daycare';
  if (lower.includes('fishing_house')) return 'fishing_house';
  if (lower.includes('league') || lower.includes('plateau')) return 'league';
  return 'landmark';
}

async function convertPngToWebp(srcPath: string, outPath: string): Promise<void> {
  await mkdir(path.dirname(outPath), { recursive: true });
  await sharp(srcPath).webp({ lossless: true, effort: 4 }).toFile(outPath);
}

function resolveEdgeNodeId(rawId: string): AdventureNodeId | null {
  if (isAdventureNodeId(rawId)) return rawId;
  const cleaned = rawId.replace(/_(entry|exit)$/i, '');
  if (isAdventureNodeId(cleaned)) return cleaned;
  const routeMatch = /^junction_r(\d+)/i.exec(rawId) ?? /^underground_r(\d+)/i.exec(rawId);
  if (routeMatch?.[1]) {
    const candidate = `route${routeMatch[1]}`;
    if (isAdventureNodeId(candidate)) return candidate;
  }
  const caveAliases: Record<string, AdventureNodeId> = {
    gate_viridian_south: 'viridian_forest',
    gate_viridian_north: 'viridian_forest',
    gate_league_reception: 'indigo_plateau',
    gate_saffron_north: 'saffron',
    gate_saffron_south: 'saffron',
    gate_saffron_west: 'saffron',
    gate_saffron_east: 'saffron',
    gate_cycling_north: 'route16',
    gate_r16_fly_north: 'route16',
    gate_cycling_south: 'route18',
    gate_r11_r12: 'route11',
    gate_r12_north: 'route12',
    gate_r15_fuchsia: 'fuchsia',
    gate_r2_east: 'route2',
    kanto_r3_pokecenter: 'route3',
    kanto_r5_daycare: 'route5',
    kanto_r10_pokecenter: 'route10',
    kanto_r16_fly_house: 'route16',
    kanto_r12_fishing_house: 'route12',
    vermilion_port: 'vermilion'
  };
  return caveAliases[rawId] ?? null;
}

async function bakeWorldJson(): Promise<BakedKantoWorld> {
  const gridPath = path.join(
    ROOT_DIR,
    'test_aventura',
    'data',
    'map',
    'official_kanto',
    'kanto_official_grid.bin'
  );
  const gridBuf = await readFile(gridPath);

  const nodes: BakedKantoNode[] = [];
  const buildings: AdventureBuildingHotspot[] = [];
  const seenNodeIds = new Set<AdventureNodeId>();

  for (const s of OFFICIAL_KANTO_METADATA.settlements) {
    if (!isAdventureNodeId(s.id) || seenNodeIds.has(s.id)) continue;
    seenNodeIds.add(s.id);
    const box = s.parcelBox;
    nodes.push({
      id: s.id,
      name: s.name,
      mapRouteId: ADVENTURE_NODE_TO_MAP_ROUTE[s.id],
      x: box.x,
      y: box.y,
      w: box.w,
      h: box.h,
      anchorX: box.x + Math.floor(box.w / 2),
      anchorY: box.y + Math.floor(box.h / 2),
      hasWildGrass: false,
      hasWater: false
    });

    for (const b of s.buildings ?? []) {
      buildings.push({
        id: String(b.id),
        nodeId: s.id,
        kind: mapBuildingKind(String(b.type)),
        label: String(b.type),
        x: b.x,
        y: b.y,
        w: b.width ?? 2,
        h: b.height ?? 2
      });
    }
  }

  for (const c of OFFICIAL_KANTO_METADATA.caves) {
    if (!isAdventureNodeId(c.id) || seenNodeIds.has(c.id)) continue;
    seenNodeIds.add(c.id);
    const pin = c.unifiedPin ?? { x: c.entry.doorwayX, y: c.entry.doorwayY };
    nodes.push({
      id: c.id,
      name: c.name,
      mapRouteId: ADVENTURE_NODE_TO_MAP_ROUTE[c.id],
      x: c.entry.doorwayX,
      y: c.entry.doorwayY,
      w: 2,
      h: 2,
      anchorX: pin.x,
      anchorY: pin.y,
      hasWildGrass: true,
      hasWater: false
    });
  }

  for (const r of OFFICIAL_KANTO_METADATA.routes) {
    const routeNodeId = `route${r.routeNumber}`;
    if (!isAdventureNodeId(routeNodeId) || seenNodeIds.has(routeNodeId)) continue;
    seenNodeIds.add(routeNodeId);
    const box = r.parcelBoxes[0] ?? { x: r.anchor.x, y: r.anchor.y, w: 1, h: 1 };
    nodes.push({
      id: routeNodeId,
      name: r.name,
      mapRouteId: ADVENTURE_NODE_TO_MAP_ROUTE[routeNodeId],
      x: box.x,
      y: box.y,
      w: box.w,
      h: box.h,
      anchorX: r.anchor.x,
      anchorY: r.anchor.y,
      hasWildGrass: r.routeType !== 'water_crossing',
      hasWater: r.routeType === 'water_crossing'
    });
  }

  for (const lm of OFFICIAL_KANTO_METADATA.roadsideLandmarks) {
    if (!lm.building) continue;
    const hostNodeId = resolveEdgeNodeId(String(lm.id));
    if (!hostNodeId) continue;
    buildings.push({
      id: String(lm.building.id),
      nodeId: hostNodeId,
      kind: mapBuildingKind(String(lm.building.type)),
      label: lm.name,
      x: lm.building.x,
      y: lm.building.y,
      w: lm.building.width ?? 2,
      h: lm.building.height ?? 2
    });
  }

  const edges: BakedKantoEdge[] = [];
  const seenEdgePairs = new Set<string>();
  const nodeById = new Map<AdventureNodeId, BakedKantoNode>(nodes.map((n) => [n.id, n]));

  const pushEdge = (
    id: string,
    from: AdventureNodeId,
    to: AdventureNodeId,
    label: string,
    isWater: boolean,
    waypoints: ReadonlyArray<{ readonly x: number; readonly y: number }>
  ): void => {
    if (from === to) return;
    const key = from < to ? `${from}__${to}` : `${to}__${from}`;
    if (seenEdgePairs.has(key)) return;
    seenEdgePairs.add(key);
    edges.push({ id, from, to, label, isWater, waypoints: [...waypoints] });
  };

  for (const r of OFFICIAL_KANTO_METADATA.routes) {
    const routeNodeId = `route${r.routeNumber}`;
    if (!isAdventureNodeId(routeNodeId)) continue;
    const fromNode = resolveEdgeNodeId(String(r.fromId));
    const toNode = resolveEdgeNodeId(String(r.toId));
    const wps = r.waypoints.map((w) => ({ x: w.x, y: w.y }));
    const isWater = Boolean(r.isSeaRoute || r.isWaterCrossing || r.routeType === 'water_crossing');
    const midIdx = Math.max(0, Math.floor(wps.length / 2));

    if (fromNode && fromNode !== routeNodeId) {
      pushEdge(`${r.id}_a`, fromNode, routeNodeId, r.name, isWater, wps.slice(0, midIdx + 1));
    }
    if (toNode && toNode !== routeNodeId) {
      pushEdge(`${r.id}_b`, routeNodeId, toNode, r.name, isWater, wps.slice(midIdx));
    }
    if (fromNode && toNode && fromNode !== toNode && !nodeById.has(routeNodeId)) {
      pushEdge(r.id, fromNode, toNode, r.name, isWater, wps);
    }
  }

  // Ensure canonical Kanto spine connectivity even where metadata splits gatehouses
  const spineFallback: ReadonlyArray<[AdventureNodeId, AdventureNodeId, boolean]> = [
    ['pallet', 'route1', false],
    ['route1', 'viridian', false],
    ['viridian', 'route2', false],
    ['route2', 'viridian_forest', false],
    ['viridian_forest', 'pewter', false],
    ['pewter', 'route3', false],
    ['route3', 'mt_moon', false],
    ['mt_moon', 'route4', false],
    ['route4', 'cerulean', false],
    ['cerulean', 'route24', false],
    ['route24', 'route25', false],
    ['route25', 'bills_house', false],
    ['cerulean', 'route5', false],
    ['route5', 'saffron', false],
    ['saffron', 'route6', false],
    ['route6', 'vermilion', false],
    ['vermilion', 'digletts_cave', false],
    ['digletts_cave', 'route2', false],
    ['vermilion', 'route11', false],
    ['route11', 'route12', false],
    ['cerulean', 'route9', false],
    ['route9', 'rock_tunnel', false],
    ['rock_tunnel', 'route10', false],
    ['route10', 'power_plant', true],
    ['route10', 'lavender', false],
    ['lavender', 'route8', false],
    ['route8', 'saffron', false],
    ['saffron', 'route7', false],
    ['route7', 'celadon', false],
    ['celadon', 'route16', false],
    ['route16', 'route17', false],
    ['route17', 'route18', false],
    ['route18', 'fuchsia', false],
    ['lavender', 'route12', false],
    ['route12', 'route13', false],
    ['route13', 'route14', false],
    ['route14', 'route15', false],
    ['route15', 'fuchsia', false],
    ['fuchsia', 'route19', true],
    ['route19', 'seafoam_islands', true],
    ['seafoam_islands', 'route20', true],
    ['route20', 'cinnabar', true],
    ['cinnabar', 'route21', true],
    ['route21', 'pallet', true],
    ['viridian', 'route22', false],
    ['route22', 'route23', false],
    ['route23', 'victory_road', false],
    ['victory_road', 'indigo_plateau', false],
    ['cerulean', 'cerulean_cave', true]
  ];

  for (const [from, to, isWater] of spineFallback) {
    const a = nodeById.get(from);
    const b = nodeById.get(to);
    if (!a || !b) continue;
    pushEdge(`spine_${from}_${to}`, from, to, b.name, isWater, [
      { x: a.anchorX, y: a.anchorY },
      { x: b.anchorX, y: b.anchorY }
    ]);
  }

  const world: BakedKantoWorld = {
    version: 1,
    width: OFFICIAL_KANTO_METADATA.width,
    height: OFFICIAL_KANTO_METADATA.height,
    tilePx: OFFICIAL_KANTO_METADATA.tilePx,
    defaultNodeId: 'pallet',
    nodes,
    edges,
    buildings,
    navGridBase64: gridBuf.toString('base64')
  };

  await mkdir(path.dirname(OUT_JSON_PATH), { recursive: true });
  await writeFile(OUT_JSON_PATH, `${JSON.stringify(world, null, 2)}\n`, 'utf8');
  return world;
}

async function bakeAssets(): Promise<number> {
  let count = 0;

  // 1. Official full Kanto raster map
  await convertPngToWebp(
    path.join(ROOT_DIR, 'test_aventura', 'assets', 'raw', 'kanto_full_official.png'),
    path.join(OUT_ASSETS_DIR, 'kanto_full_official.webp')
  );
  count++;

  // 2. 10 Kanto city images
  for (const city of CITY_IMAGE_MAP) {
    await convertPngToWebp(
      path.join(ROOT_DIR, 'test_aventura', 'imagenes', city.src),
      path.join(OUT_ASSETS_DIR, 'cities', `${city.outName}.webp`)
    );
    count++;
  }

  // 3. Playable trainer skin sheets (walk, bike, surf)
  for (const skin of PLAYER_SKIN_IDS) {
    for (const motion of TRAINER_MOTIONS) {
      await convertPngToWebp(
        path.join(
          ROOT_DIR,
          'test_aventura',
          'assets',
          'sprites',
          'trainers',
          skin,
          `${motion}.png`
        ),
        path.join(OUT_ASSETS_DIR, 'trainers', skin, `${motion}.webp`)
      );
      count++;
    }
  }

  return count;
}

async function main(): Promise<void> {
  const world = await bakeWorldJson();
  const assetCount = await bakeAssets();
  console.log(
    `[bake_official_kanto] Baked ${world.nodes.length} nodes, ${world.buildings.length} buildings, ${assetCount} webp assets -> src/data/world/kantoWorldBaked.json & public/assets/world/kanto/`
  );
}

main().catch((err) => {
  console.error('[bake_official_kanto] Failed:', err);
  process.exit(1);
});
