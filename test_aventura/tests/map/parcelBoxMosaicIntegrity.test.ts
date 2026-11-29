import { describe, expect, it } from 'vitest';

import {
  compileOrthogonalPolygon,
  getPoiMosaicRects,
  measureRectSetBoundaryContact
} from '../../logic/map/parcelBoxMosaicEngine.ts';
import { generateParcelBoxWorld } from '../../logic/map/parcelBoxWorldEngine.ts';
import type { ParcelBoxRect, POINode, RouteEdge } from '../../types/map/poiTypes.ts';

function isPointInsideRects(x: number, y: number, rects: readonly ParcelBoxRect[]): boolean {
  return rects.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
}

describe('Block 9: Continuous Orthogonal Box Mosaic & Flush Adjacency', () => {
  const TEST_WORLDS = [
    { size: 128 as const, seed: 42 },
    { size: 128 as const, seed: 100 },
    { size: 128 as const, seed: 777 },
    { size: 256 as const, seed: 42 },
    { size: 256 as const, seed: 100 },
    { size: 256 as const, seed: 777 },
    { size: 256 as const, seed: 999 },
    { size: 400 as const, seed: 2026 }
  ] as const;

  it('9.1 eliminates tiny glue boxes (route_gate / port_dock) and enforces structural min dims across all scales', () => {
    for (const { size, seed } of TEST_WORLDS) {
      const world = generateParcelBoxWorld({ size, seed });

      for (const poi of world.pois) {
        if (poi.type === 'route_gate') {
          expect(
            poi.parcelBox,
            `size=${size} seed=${seed} route_gate ${poi.id} must NOT emit a tiny glue parcelBox`
          ).toBeUndefined();
          expect(
            poi.parcelBoxes,
            `size=${size} seed=${seed} route_gate ${poi.id} must NOT emit parcelBoxes`
          ).toBeUndefined();
        }
        if (poi.type === 'port_dock') {
          expect(
            poi.parcelBox,
            `size=${size} seed=${seed} port_dock ${poi.id} must be merged into harbor_city, not a detached tiny box`
          ).toBeUndefined();
        }
      }

      // Harbor city must expose a unified T/L multi-rect box including the port wing flush with the city
      const harborPoi = world.pois.find((p) => p.hasPort && p.type !== 'port_dock');
      expect(harborPoi, `size=${size} seed=${seed} must have harbor city POI`).toBeDefined();
      const harborRects = getPoiMosaicRects(harborPoi!);
      expect(
        harborRects.length,
        `size=${size} seed=${seed} harbor city must merge port dock into its orthogonal polygon`
      ).toBeGreaterThanOrEqual(2);
      const harborContact = measureRectSetBoundaryContact([harborRects[0]!], [harborRects[1]!]);
      expect(
        harborContact.minGap,
        `size=${size} seed=${seed} harbor city and port wing must be flush (gap=0)`
      ).toBe(0);

      // Zero tiny route segment rectangles
      const minRouteDim = size === 128 ? 8 : 10;
      for (const edge of world.routeNetwork.edges) {
        if (edge.isTransitCaveWarp) continue;
        const boxes = edge.parcelBoxes ?? [];
        expect(
          boxes.length,
          `size=${size} seed=${seed} ${edge.id} needs parcelBoxes`
        ).toBeGreaterThan(0);
        for (const b of boxes) {
          expect(
            Math.min(b.w, b.h),
            `size=${size} seed=${seed} ${edge.id} has tiny box ${b.w}x${b.h}`
          ).toBeGreaterThanOrEqual(minRouteDim);
        }
      }
    }
  });

  it('9.2 enforces 0-gap flush boundary adjacency on every route endpoint (city<->route, route<->route, port<->sea<->island, city<->cave)', () => {
    for (const { size, seed } of TEST_WORLDS) {
      const world = generateParcelBoxWorld({ size, seed });
      const poiById = new Map<string, POINode>(world.pois.map((p) => [p.id, p]));
      const edges = world.routeNetwork.edges.filter((e) => !e.isTransitCaveWarp);

      // Every non-warp route must connect distinct endpoints (no cave self-loop fromId === toId)
      for (const edge of edges) {
        expect(
          edge.fromNodeId !== edge.toNodeId,
          `size=${size} seed=${seed} ${edge.id} must not be a self-loop (${edge.fromNodeId} -> ${edge.toNodeId})`
        ).toBe(true);
      }

      // Check every route's boxes touch their endpoint POI boxes (or sibling route boxes across route_gate/route_junction)
      for (const edge of edges) {
        const routeRects = edge.parcelBoxes ?? [];
        for (const endId of [edge.fromNodeId, edge.toNodeId]) {
          const poi = poiById.get(endId);
          expect(poi, `size=${size} seed=${seed} missing POI ${endId}`).toBeDefined();
          if (poi!.type === 'route_gate' || poi!.type === 'route_junction') {
            const sibling = edges.find(
              (other) =>
                other.id !== edge.id && (other.fromNodeId === endId || other.toNodeId === endId)
            );
            expect(
              sibling,
              `size=${size} seed=${seed} ${edge.id} missing sibling across ${endId}`
            ).toBeDefined();
            const contact = measureRectSetBoundaryContact(routeRects, sibling!.parcelBoxes ?? []);
            expect(
              contact.minGap,
              `size=${size} seed=${seed} ${edge.id} <-> ${sibling!.id} across ${endId} must be flush (gap=0)`
            ).toBe(0);
            expect(
              contact.maxSharedEdge,
              `size=${size} seed=${seed} ${edge.id} <-> ${sibling!.id} across ${endId} must share >= 2 edge tiles`
            ).toBeGreaterThanOrEqual(2);
            expect(
              contact.interiorOverlapArea,
              `size=${size} seed=${seed} ${edge.id} <-> ${sibling!.id} across ${endId} must not overlap interiors`
            ).toBe(0);
            continue;
          }

          const targetPoi =
            poi!.type === 'port_dock'
              ? (world.pois.find((p) => p.hasPort && p.type !== 'port_dock') ?? poi!)
              : poi!;
          const targetRects = getPoiMosaicRects(targetPoi);
          expect(
            targetRects.length,
            `size=${size} seed=${seed} POI ${targetPoi.id} (${targetPoi.type}) must have parcel box(es)`
          ).toBeGreaterThan(0);

          const contact = measureRectSetBoundaryContact(routeRects, targetRects);
          expect(
            contact.minGap,
            `size=${size} seed=${seed} ${edge.id} (${edge.name}) -> ${targetPoi.id} must be flush (gap=0)`
          ).toBe(0);
          expect(
            contact.maxSharedEdge,
            `size=${size} seed=${seed} ${edge.id} (${edge.name}) -> ${targetPoi.id} must share >= 2 edge tiles`
          ).toBeGreaterThanOrEqual(2);
        }
      }
    }
  });

  it('9.3 assigns distinct mosaicColorSlot to every pair of adjacent routes so boundaries are unmistakable', () => {
    for (const { size, seed } of TEST_WORLDS) {
      const world = generateParcelBoxWorld({ size, seed });
      const edges = world.routeNetwork.edges.filter((e) => !e.isTransitCaveWarp);

      for (const edge of edges) {
        expect(
          edge.mosaicColorSlot,
          `size=${size} seed=${seed} ${edge.id} must have a defined mosaicColorSlot`
        ).toBeDefined();
      }

      for (let i = 0; i < edges.length; i++) {
        const a: RouteEdge = edges[i]!;
        for (let j = i + 1; j < edges.length; j++) {
          const b: RouteEdge = edges[j]!;
          const sharesEndpoint =
            a.fromNodeId === b.fromNodeId ||
            a.fromNodeId === b.toNodeId ||
            a.toNodeId === b.fromNodeId ||
            a.toNodeId === b.toNodeId;
          const contact = measureRectSetBoundaryContact(a.parcelBoxes ?? [], b.parcelBoxes ?? []);
          const touchesBoundary = contact.minGap === 0 && contact.maxSharedEdge > 0;
          if (sharesEndpoint || touchesBoundary) {
            expect(
              a.mosaicColorSlot !== b.mosaicColorSlot,
              `size=${size} seed=${seed} adjacent routes ${a.id} and ${b.id} must not share mosaicColorSlot=${a.mosaicColorSlot}`
            ).toBe(true);
          }
        }
      }
    }
  });

  it('9.4 compiles rectangle, L, T, and Z shapes into single seamless closed orthogonal SVG paths with interior labels', () => {
    // 1. Simple rectangle -> 4 vertices, 1 loop
    const rectPoly = compileOrthogonalPolygon([{ x: 10, y: 20, w: 30, h: 16 }], 32);
    expect(rectPoly.loopCount).toBe(1);
    expect(rectPoly.vertexCount).toBe(4);
    expect(rectPoly.areaTiles).toBe(480);
    expect(rectPoly.pathD.startsWith('M ')).toBe(true);
    expect(rectPoly.pathD.endsWith(' Z')).toBe(true);

    // 2. L-shaped route (2 flush touching arms) -> 6 vertices, 1 loop, zero interior divider seams
    const lRects: readonly ParcelBoxRect[] = [
      { x: 0, y: 0, w: 12, h: 30 },
      { x: 12, y: 18, w: 24, h: 12 }
    ];
    const lPoly = compileOrthogonalPolygon(lRects, 1);
    expect(lPoly.loopCount).toBe(1);
    expect(lPoly.vertexCount).toBe(6);
    expect(lPoly.areaTiles).toBe(12 * 30 + 24 * 12);
    expect(isPointInsideRects(lPoly.labelX, lPoly.labelY, lRects)).toBe(true);

    // 3. T-shaped harbor city (city + centered south port wing) -> 8 vertices, 1 loop
    const tRects: readonly ParcelBoxRect[] = [
      { x: 10, y: 10, w: 32, h: 20 },
      { x: 20, y: 30, w: 12, h: 10 }
    ];
    const tPoly = compileOrthogonalPolygon(tRects, 1);
    expect(tPoly.loopCount).toBe(1);
    expect(tPoly.vertexCount).toBe(8);
    expect(tPoly.areaTiles).toBe(32 * 20 + 12 * 10);
    expect(isPointInsideRects(tPoly.labelX, tPoly.labelY, tRects)).toBe(true);

    // 4. Z-shaped route (3 connected arms) -> 8 vertices, 1 loop
    const zRects: readonly ParcelBoxRect[] = [
      { x: 0, y: 0, w: 20, h: 10 },
      { x: 10, y: 10, w: 10, h: 12 },
      { x: 10, y: 22, w: 24, h: 10 }
    ];
    const zPoly = compileOrthogonalPolygon(zRects, 1);
    expect(zPoly.loopCount).toBe(1);
    expect(zPoly.vertexCount).toBe(8);
    expect(isPointInsideRects(zPoly.labelX, zPoly.labelY, zRects)).toBe(true);

    // 5. Real world check: every route polygon in 256x256 compiles into exactly 1 single connected outer loop
    const world = generateParcelBoxWorld({ size: 256, seed: 100 });
    for (const edge of world.routeNetwork.edges) {
      if (edge.isTransitCaveWarp) continue;
      const poly = compileOrthogonalPolygon(edge.parcelBoxes ?? [], 32);
      expect(poly.loopCount, `edge ${edge.id} must compile to 1 unified polygon loop`).toBe(1);
      expect(
        poly.vertexCount,
        `edge ${edge.id} must have >= 4 orthogonal vertices`
      ).toBeGreaterThanOrEqual(4);
    }
  });

  it('9.5 prevents maritime route boxes from overlapping land cities, land routes, or cave massifs', () => {
    for (const { size, seed } of TEST_WORLDS) {
      const world = generateParcelBoxWorld({ size, seed });
      const seaEdges = world.routeNetwork.edges.filter((e) => e.isSeaRoute);
      const landEdges = world.routeNetwork.edges.filter(
        (e) => !e.isSeaRoute && !e.isTransitCaveWarp
      );
      const landNodeRects = world.pois.flatMap((p) => getPoiMosaicRects(p));
      const landRouteRects = landEdges.flatMap((e) => e.parcelBoxes ?? []);
      const allLandObstacles = [...landNodeRects, ...landRouteRects];

      for (const sea of seaEdges) {
        const seaBoxes = sea.parcelBoxes ?? [];
        const contact = measureRectSetBoundaryContact(seaBoxes, allLandObstacles);
        expect(
          contact.interiorOverlapArea,
          `size=${size} seed=${seed} sea route ${sea.id} (${sea.name}) must have 0 interior overlap with land cities/routes/caves`
        ).toBe(0);
      }
    }
  });

  it('9.6 guarantees zero interior overlap between any two distinct route boxes (land<->land, sea<->sea) and between routes and settlements', () => {
    for (const { size, seed } of TEST_WORLDS) {
      const world = generateParcelBoxWorld({ size, seed });
      const activeEdges = world.routeNetwork.edges.filter((e) => !e.isTransitCaveWarp);
      const settlementRects = world.pois
        .filter(
          (p) => p.type !== 'route_gate' && p.type !== 'port_dock' && p.type !== 'route_junction'
        )
        .flatMap((p) => getPoiMosaicRects(p));

      for (let i = 0; i < activeEdges.length; i++) {
        const a = activeEdges[i]!;
        const aBoxes = a.parcelBoxes ?? [];
        // Must not overlap any settlement/cave interior
        const nodeContact = measureRectSetBoundaryContact(aBoxes, settlementRects);
        expect(
          nodeContact.interiorOverlapArea,
          `size=${size} seed=${seed} ${a.id} (${a.name}) must have 0 interior overlap with settlements/caves`
        ).toBe(0);

        for (let j = i + 1; j < activeEdges.length; j++) {
          const b = activeEdges[j]!;
          const bBoxes = b.parcelBoxes ?? [];
          const contact = measureRectSetBoundaryContact(aBoxes, bBoxes);
          expect(
            contact.interiorOverlapArea,
            `size=${size} seed=${seed} ${a.id} (${a.name}) and ${b.id} (${b.name}) must not overlap interiors (area=${contact.interiorOverlapArea})`
          ).toBe(0);
        }
      }
    }
  });

  it('9.7 keeps every non-warp land route polyline strictly orthogonal and oriented fromNode -> toNode without diagonal jumps', () => {
    for (const { size, seed } of TEST_WORLDS) {
      const world = generateParcelBoxWorld({ size, seed });
      const poiById = new Map<string, POINode>(world.pois.map((p) => [p.id, p]));
      const landEdges = world.routeNetwork.edges.filter(
        (e) => !e.isTransitCaveWarp && !e.isSeaRoute
      );

      for (const edge of landEdges) {
        expect(
          edge.waypoints.length,
          `size=${size} seed=${seed} ${edge.id} must have >= 2 real path waypoints`
        ).toBeGreaterThanOrEqual(2);

        // Every consecutive waypoint segment must be strictly orthogonal (walks along real path, zero diagonal cuts)
        for (let k = 0; k < edge.waypoints.length - 1; k++) {
          const p0 = edge.waypoints[k]!;
          const p1 = edge.waypoints[k + 1]!;
          const isOrthogonal = p0.x === p1.x || p0.y === p1.y;
          expect(
            isOrthogonal,
            `size=${size} seed=${seed} ${edge.id} segment ${k} (${p0.x},${p0.y})->(${p1.x},${p1.y}) must be strictly orthogonal`
          ).toBe(true);
        }

        // First waypoint must be closer to fromNode than to toNode (zero reversed cave Z-crossings)
        const fromPoi = poiById.get(edge.fromNodeId);
        const toPoi = poiById.get(edge.toNodeId);
        if (fromPoi && toPoi) {
          const first = edge.waypoints[0]!;
          const last = edge.waypoints[edge.waypoints.length - 1]!;
          const fromCx = fromPoi.gridX + fromPoi.footprint.width / 2;
          const fromCy = fromPoi.gridY + fromPoi.footprint.height / 2;
          const toCx = toPoi.gridX + toPoi.footprint.width / 2;
          const toCy = toPoi.gridY + toPoi.footprint.height / 2;
          const distCorrect =
            Math.hypot(first.x - fromCx, first.y - fromCy) +
            Math.hypot(last.x - toCx, last.y - toCy);
          const distReversed =
            Math.hypot(first.x - toCx, first.y - toCy) +
            Math.hypot(last.x - fromCx, last.y - fromCy);
          expect(
            distCorrect,
            `size=${size} seed=${seed} ${edge.id} (${edge.fromNodeId}->${edge.toNodeId}) waypoints are reversed`
          ).toBeLessThanOrEqual(distReversed + 1);
        }
      }
    }
  });

  it('9.8 ensures every maritime route box carves real navigable shallow water (zero deep-water dead routes) and keeps waypoints inside its boxes', () => {
    const seaWorlds = [
      ...TEST_WORLDS,
      { size: 400 as const, seed: 42 },
      { size: 400 as const, seed: 100 }
    ] as const;

    for (const { size, seed } of seaWorlds) {
      const world = generateParcelBoxWorld({ size, seed });
      const { terrainMatrix, width: W, height: H } = world.continent;
      const seaEdges = world.routeNetwork.edges.filter((e) => e.isSeaRoute);
      expect(seaEdges.length, `size=${size} seed=${seed} must have sea routes`).toBeGreaterThan(0);

      for (const edge of seaEdges) {
        const boxes = edge.parcelBoxes ?? [];
        expect(
          boxes.length,
          `size=${size} seed=${seed} ${edge.id} must have sea boxes`
        ).toBeGreaterThan(0);

        const inBoxes = (x: number, y: number, pad: number): boolean =>
          boxes.some(
            (b) => x >= b.x - pad && x < b.x + b.w + pad && y >= b.y - pad && y < b.y + b.h + pad
          );

        // 1. Every ocean waypoint of a sea route MUST sit on navigable shallow 'water' (NEVER impassable 'water_deep')
        //    and MUST lie inside (or within 2-tile coastal launch of) the sea route's own parcelBoxes.
        for (const wp of edge.waypoints) {
          const terr = terrainMatrix[wp.y]?.[wp.x];
          expect(
            terr,
            `size=${size} seed=${seed} ${edge.id} (${edge.name}) waypoint (${wp.x},${wp.y}) sits on impassable water_deep`
          ).not.toBe('water_deep');
          expect(
            inBoxes(wp.x, wp.y, 2),
            `size=${size} seed=${seed} ${edge.id} (${edge.name}) waypoint (${wp.x},${wp.y}) falls outside its own sea parcelBoxes`
          ).toBe(true);
        }

        // 2. Inside every sea route box (inset 2 tiles from box perimeter), navigable shallow 'water'
        //    MUST dominate ocean cells (zero dead dark-blue deep-water boxes like the 400x400 port bug).
        for (const box of boxes) {
          const minX = Math.max(0, box.x + 2);
          const maxX = Math.min(W - 1, box.x + box.w - 3);
          const minY = Math.max(0, box.y + 2);
          const maxY = Math.min(H - 1, box.y + box.h - 3);
          let shallowCount = 0;
          let deepCount = 0;
          for (let y = minY; y <= maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
              const t = terrainMatrix[y]?.[x];
              if (t === 'water') shallowCount++;
              else if (t === 'water_deep') deepCount++;
            }
          }
          const oceanTotal = shallowCount + deepCount;
          if (oceanTotal > 0) {
            expect(
              shallowCount / oceanTotal,
              `size=${size} seed=${seed} ${edge.id} (${edge.name}) box (${box.x},${box.y} ${box.w}x${box.h}) has ${deepCount}/${oceanTotal} impassable water_deep interior cells`
            ).toBeGreaterThanOrEqual(0.55);
          }
        }
      }
    }
  });

  it('9.10 keeps Surf islands close to mainland, sea boxes compact with organic undulating rock borders, and sea interiors richly populated', () => {
    const auditWorlds = [
      { size: 256 as const, seed: 42 },
      { size: 256 as const, seed: 100 },
      { size: 256 as const, seed: 777 },
      { size: 400 as const, seed: 42 },
      { size: 400 as const, seed: 100 },
      { size: 400 as const, seed: 2026 }
    ] as const;

    for (const { size, seed } of auditWorlds) {
      const world = generateParcelBoxWorld({ size, seed });
      const { terrainMatrix } = world.continent;
      const maxIslandGap = size >= 400 ? 78 : 64;
      const maxSeaShortDim = 22;

      const mainlandRects = world.pois
        .filter(
          (p) =>
            !p.id.startsWith('town_surf_isle') &&
            p.type !== 'route_gate' &&
            p.type !== 'route_junction' &&
            p.type !== 'port_dock' &&
            p.type !== 'cave_entrance'
        )
        .flatMap((p) => getPoiMosaicRects(p));

      const surfPois = world.pois.filter((p) => p.id.startsWith('town_surf_isle'));
      expect(surfPois.length).toBeGreaterThan(0);

      // 1. Every Surf island must sit within realistic strait distance of the mainland
      for (const surfPoi of surfPois) {
        const surfRects = getPoiMosaicRects(surfPoi);
        const contact = measureRectSetBoundaryContact(surfRects, mainlandRects);
        expect(
          contact.minGap,
          `size=${size} seed=${seed} ${surfPoi.id} is stranded ${contact.minGap} tiles away from mainland (max ${maxIslandGap})`
        ).toBeLessThanOrEqual(maxIslandGap);
      }

      const seaEdges = world.routeNetwork.edges.filter((e) => e.isSeaRoute);
      for (const edge of seaEdges) {
        const boxes = edge.parcelBoxes ?? [];
        let swimmerCount = 0;
        let interiorRockCount = 0;
        let longSpanSum = 0;

        for (const box of boxes) {
          // 2. Sea corridors must stay compact (never bloated 30-tile swimming pools)
          expect(
            Math.min(box.w, box.h),
            `size=${size} seed=${seed} ${edge.id} box ${box.w}x${box.h} exceeds compact width cap ${maxSeaShortDim}`
          ).toBeLessThanOrEqual(maxSeaShortDim);
          longSpanSum += Math.max(box.w, box.h);

          // 3. Long sea arms must have organic coastline/reef bite-in (not 100% laser-straight rectangles)
          if (Math.max(box.w, box.h) >= 28) {
            let rimDeepCount = 0;
            let rimShallowCount = 0;
            for (let y = box.y; y < box.y + box.h; y++) {
              for (let x = box.x; x < box.x + box.w; x++) {
                const distEdge = Math.min(
                  x - box.x,
                  box.x + box.w - 1 - x,
                  y - box.y,
                  box.y + box.h - 1 - y
                );
                if (distEdge > 2) continue;
                const t = terrainMatrix[y]?.[x];
                if (t === 'water_deep') rimDeepCount++;
                else if (t === 'water') rimShallowCount++;
              }
            }
            if (rimDeepCount + rimShallowCount > 40) {
              expect(
                rimDeepCount,
                `size=${size} seed=${seed} ${edge.id} box ${box.w}x${box.h} has 0 organic water_deep bite-in along its outer rim (razor-straight rectangle)`
              ).toBeGreaterThan(0);
            }
          }

          for (const npc of world.npcs ?? []) {
            if (
              npc.x >= box.x &&
              npc.x < box.x + box.w &&
              npc.y >= box.y &&
              npc.y < box.y + box.h
            ) {
              swimmerCount++;
            }
          }
          for (const rock of world.routeNetwork.maritimeRockObstacles ?? []) {
            if (
              rock.x >= box.x + 2 &&
              rock.x < box.x + box.w - 2 &&
              rock.y >= box.y + 2 &&
              rock.y < box.y + box.h - 2
            ) {
              interiorRockCount++;
            }
          }
        }

        // 4. Every sea route must be richly populated (swimmers + internal slalom reef formations)
        const minFeatures = longSpanSum >= 40 ? 6 : longSpanSum >= 28 ? 3 : 2;
        expect(
          swimmerCount + interiorRockCount,
          `size=${size} seed=${seed} ${edge.id} (${edge.name}) is too empty: swimmers=${swimmerCount}, interiorRocks=${interiorRockCount}, span=${longSpanSum}`
        ).toBeGreaterThanOrEqual(minFeatures);
      }
    }
  });

  it('9.9 guarantees 1:1 playable box truth: zero transitable cells or route tall-grass/ledges leak outside mosaic boxes', () => {
    for (const { size, seed } of TEST_WORLDS) {
      const world = generateParcelBoxWorld({ size, seed });
      const { width: W, height: H, transitableGrid } = world.continent;
      expect(transitableGrid, `size=${size} seed=${seed} must emit transitableGrid`).toBeDefined();

      const playableBoxes: ParcelBoxRect[] = [
        ...world.pois.flatMap((p) => getPoiMosaicRects(p)),
        ...world.routeNetwork.edges
          .filter((e) => !e.isTransitCaveWarp)
          .flatMap((e) => e.parcelBoxes ?? [])
      ];

      const insideAnyBox = new Uint8Array(W * H);
      for (const b of playableBoxes) {
        const x0 = Math.max(0, b.x);
        const y0 = Math.max(0, b.y);
        const x1 = Math.min(W, b.x + b.w);
        const y1 = Math.min(H, b.y + b.h);
        for (let y = y0; y < y1; y++) {
          const rowOff = y * W;
          for (let x = x0; x < x1; x++) {
            insideAnyBox[rowOff + x] = 1;
          }
        }
      }

      // 1. Every cell outside all mosaic boxes MUST be impassable (transitableGrid === false)
      let leakedTransitable = 0;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (transitableGrid![y]?.[x] && !insideAnyBox[y * W + x]) {
            leakedTransitable++;
          }
        }
      }
      expect(
        leakedTransitable,
        `size=${size} seed=${seed} has ${leakedTransitable} transitable cells leaking outside mosaic boxes`
      ).toBe(0);

      // 2. Every tall grass tile and jumpable ledge MUST live strictly inside mosaic boxes
      let leakedTallGrass = 0;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (world.wilderness.tallGrassGrid[y]?.[x] && !insideAnyBox[y * W + x]) {
            leakedTallGrass++;
          }
        }
      }
      expect(
        leakedTallGrass,
        `size=${size} seed=${seed} has ${leakedTallGrass} tall grass cells outside mosaic boxes`
      ).toBe(0);

      for (const run of world.ledges ?? []) {
        for (const cell of run.cells) {
          expect(
            insideAnyBox[cell.y * W + cell.x],
            `size=${size} seed=${seed} ledge (${cell.x},${cell.y}) lies outside mosaic boxes`
          ).toBe(1);
        }
      }
    }
  });

  it('9.11 enforces Vermilion City coastal rock aesthetic: clean poke_water_rocks_calm boulders on water_deep, zero 4-connected rock walls, and zero lake/river rocks', () => {
    const checkWorlds = [
      { size: 128 as const, seed: 42 },
      { size: 256 as const, seed: 42 },
      { size: 400 as const, seed: 2026 }
    ] as const;

    for (const { size, seed } of checkWorlds) {
      const world = generateParcelBoxWorld({ size, seed });
      const { terrainMatrix, width: W, height: H } = world.continent;
      const rocks = world.routeNetwork.maritimeRockObstacles ?? [];
      expect(
        rocks.length,
        `size=${size} seed=${seed} must emit coastal Vermilion rocks`
      ).toBeGreaterThan(0);

      const rockKeySet = new Set<string>(rocks.map((r) => `${r.x}_${r.y}`));
      let orthogonalPairs = 0;

      for (const r of rocks) {
        // 1. Clean Vermilion rounded boulder only (no noisy foam-outline tiles)
        expect(
          r.prefabFile,
          `size=${size} seed=${seed} rock (${r.x},${r.y}) must use clean poke_water_rocks_calm.png`
        ).toBe('poke_water_rocks_calm.png');

        // 2. Every rock sits on a water_deep tile (Vermilion dark-blue base under each rock)
        const terr = terrainMatrix[r.y]?.[r.x];
        if (r.x >= 3 && r.x < W - 3 && r.y >= 3 && r.y < H - 3) {
          expect(
            terr,
            `size=${size} seed=${seed} rock (${r.x},${r.y}) must sit on water_deep`
          ).toBe('water_deep');

          // 3. Zero 4-connected orthogonal rock clumps (Vermilion diagonal/2-tile stepping-stone spacing)
          if (rockKeySet.has(`${r.x + 1}_${r.y}`) || rockKeySet.has(`${r.x}_${r.y + 1}`)) {
            orthogonalPairs++;
          }
        }
      }

      expect(
        orthogonalPairs,
        `size=${size} seed=${seed} has ${orthogonalPairs} orthogonally-touching coastal rock pairs (must use Vermilion stepping-stone spacing)`
      ).toBe(0);
    }
  });

  it('9.12 eliminates dead-end islet bridge stubs into open water and populates long sea routes with rich Swimmer density', () => {
    const worlds = [
      { size: 256 as const, seed: 42 },
      { size: 256 as const, seed: 100 },
      { size: 400 as const, seed: 42 },
      { size: 400 as const, seed: 100 },
      { size: 400 as const, seed: 2026 }
    ] as const;

    for (const { size, seed } of worlds) {
      const world = generateParcelBoxWorld({ size, seed });
      const { terrainMatrix, width: W, height: H } = world.continent;
      const bridgeGrid = world.routeNetwork.bridgeGrid;
      const portKeys = world.routeNetwork.portDockBridgeKeys ?? new Set<string>();
      const silenceKeys = world.routeNetwork.silenceBridgeKeys ?? new Set<string>();

      // 1. Every non-port, non-Silence-Bridge water bridge component MUST connect 2 distinct shores
      //    (zero 2x4 dead-end islet jetties jutting into empty ocean!)
      const visited = new Uint8Array(W * H);
      for (let y = 1; y < H - 1; y++) {
        for (let x = 1; x < W - 1; x++) {
          const idx = y * W + x;
          if (visited[idx] || !bridgeGrid[y]?.[x]) continue;
          const k = `${x}_${y}`;
          if (portKeys.has(k) || silenceKeys.has(k)) continue;
          const t = terrainMatrix[y]?.[x];
          if (t !== 'water' && t !== 'water_deep') continue;

          // Flood-fill this bridge component
          const queue: number[] = [idx];
          visited[idx] = 1;
          const comp: [number, number][] = [];
          for (let h = 0; h < queue.length; h++) {
            const cur = queue[h]!;
            const cx = cur % W;
            const cy = Math.floor(cur / W);
            comp.push([cx, cy]);
            for (const [dx, dy] of [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1]
            ] as const) {
              const nx = cx + dx;
              const ny = cy + dy;
              if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
              const nIdx = ny * W + nx;
              if (visited[nIdx] || !bridgeGrid[ny]?.[nx]) continue;
              const nk = `${nx}_${ny}`;
              if (portKeys.has(nk) || silenceKeys.has(nk)) continue;
              visited[nIdx] = 1;
              queue.push(nIdx);
            }
          }

          // Count distinct cardinal sides of the component touching dry land (grass/sand)
          const shoreSides = new Set<string>();
          for (const [cx, cy] of comp) {
            if (terrainMatrix[cy - 1]?.[cx] === 'grass' || terrainMatrix[cy - 1]?.[cx] === 'sand') {
              shoreSides.add('north');
            }
            if (terrainMatrix[cy + 1]?.[cx] === 'grass' || terrainMatrix[cy + 1]?.[cx] === 'sand') {
              shoreSides.add('south');
            }
            if (terrainMatrix[cy]?.[cx - 1] === 'grass' || terrainMatrix[cy]?.[cx - 1] === 'sand') {
              shoreSides.add('west');
            }
            if (terrainMatrix[cy]?.[cx + 1] === 'grass' || terrainMatrix[cy]?.[cx + 1] === 'sand') {
              shoreSides.add('east');
            }
          }
          expect(
            shoreSides.size,
            `size=${size} seed=${seed} dead-end bridge component at (${x},${y}) len=${comp.length} only touches [${[...shoreSides].join(',')}]`
          ).toBeGreaterThanOrEqual(2);
        }
      }

      // 2. Long sea corridors (longSpan >= 35) must be actively populated with Swimmers / islet trainers
      const seaEdges = world.routeNetwork.edges.filter((e) => e.isSeaRoute);
      for (const edge of seaEdges) {
        for (const box of edge.parcelBoxes ?? []) {
          const longSpan = Math.max(box.w, box.h);
          if (longSpan < 35) continue;
          const trainersInBox = (world.npcs ?? []).filter(
            (n) => n.x >= box.x && n.x < box.x + box.w && n.y >= box.y && n.y < box.y + box.h
          ).length;
          const expectedMin = Math.floor(longSpan / 13);
          expect(
            trainersInBox,
            `size=${size} seed=${seed} ${edge.id} box ${box.w}x${box.h} only has ${trainersInBox} trainers (expected >= ${expectedMin})`
          ).toBeGreaterThanOrEqual(expectedMin);
        }
      }
    }
  });
});
