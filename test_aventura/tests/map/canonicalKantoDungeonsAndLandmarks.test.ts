import { describe, expect, it } from 'vitest';

import { buildCanonicalRegionMap } from '../../logic/map/continent/canonicalRegionPresets.ts';

describe('Canonical Kanto Dungeons and Landmarks Architecture (400x400 Parcel-First)', () => {
  it('splits Mt. Moon into western and eastern ground-level tunnel mouths with a transit warp and no road across summit', () => {
    const { pois, routeNetwork } = buildCanonicalRegionMap('kanto');

    const mtMoonWest = pois.find((p) => p.id === 'mt_moon_entry');
    const mtMoonEast = pois.find((p) => p.id === 'mt_moon_exit');
    const mtMoonTunnel = routeNetwork.edges.find(
      (e) =>
        e.isTransitCaveWarp && e.fromNodeId === 'mt_moon_entry' && e.toNodeId === 'mt_moon_exit'
    );

    expect(mtMoonWest, 'Mt. Moon must have a western entrance').toBeDefined();
    expect(mtMoonEast, 'Mt. Moon must have an eastern exit').toBeDefined();
    expect(mtMoonTunnel, 'Mt. Moon must have a subterranean transit warp edge').toBeDefined();
    expect(mtMoonWest!.elevation).toBe(0);
    expect(mtMoonEast!.elevation).toBe(0);

    // Midpoint summit of Mt. Moon massif must have no surface road
    const midX = Math.floor((mtMoonWest!.gridX + mtMoonEast!.gridX) / 2);
    const summitY = mtMoonWest!.gridY - 10;
    expect(routeNetwork.pathGrid[summitY]?.[midX]).toBe(false);
  });

  it('splits Rock Tunnel into northern and southern ground-level tunnel mouths linked by a transit warp', () => {
    const { pois, routeNetwork } = buildCanonicalRegionMap('kanto');

    const rtNorth = pois.find((p) => p.id === 'rock_tunnel_entry');
    const rtSouth = pois.find((p) => p.id === 'rock_tunnel_exit');
    const rtTunnel = routeNetwork.edges.find(
      (e) =>
        e.isTransitCaveWarp &&
        e.fromNodeId === 'rock_tunnel_entry' &&
        e.toNodeId === 'rock_tunnel_exit'
    );

    expect(rtNorth).toBeDefined();
    expect(rtSouth).toBeDefined();
    expect(rtTunnel).toBeDefined();
    expect(rtNorth!.elevation).toBe(0);
    expect(rtSouth!.elevation).toBe(0);
  });

  it("classifies Bill's House as a town landmark, NOT a route_gate", () => {
    const { pois } = buildCanonicalRegionMap('kanto');

    const bill = pois.find((p) => p.id === 'bills_house');
    expect(bill).toBeDefined();
    expect(bill!.type).not.toBe('route_gate');
  });

  it('embeds every Kanto cave entrance against a real elevated rock cliff wall', () => {
    const { pois, continent } = buildCanonicalRegionMap('kanto');
    const caves = pois.filter((p) => p.type === 'cave_entrance');
    expect(caves.length).toBeGreaterThanOrEqual(6);

    for (const cave of caves) {
      const topElev = continent.heightmap[cave.gridY]?.[cave.gridX] ?? 0;
      const doorElev = continent.heightmap[cave.gridY + 1]?.[cave.gridX] ?? 0;
      expect(topElev, `Cave ${cave.id} top must sit on elevated cliff`).toBeGreaterThanOrEqual(1);
      expect(doorElev, `Cave ${cave.id} doorway must open onto ground level`).toBe(0);
    }
  });
});
