/**
 * test_aventura/logic/map/parcelOccupancyBoard.ts
 *
 * SINGLE MASTER OCCUPANCY BOARD FOR PARCEL-FIRST ("CAJAS") WORLD GENERATION
 *
 * Every tile (x, y) in the world has strictly ONE canonical owner.
 * All structures, doorsteps, props (including vertical overhang spans),
 * fences, ledges (including jump entry/landing rows), tall grass, paths,
 * bridges, and trees (including canopy overhangs) MUST claim their tiles
 * through this board — making entity overlaps physically impossible.
 */

const OCCUPANCY_OWNERS = [
  'ocean',
  'beach',
  'mountain_cliff',
  'mountain_floor',
  'mountain_stair',
  'forest_tree',
  'road',
  'plaza',
  'bridge',
  'building',
  'doorstep',
  'tall_grass',
  'ledge',
  'fence',
  'flower',
  'prop',
  'grass_open'
] as const;

export type OccupancyOwner = (typeof OCCUPANCY_OWNERS)[number];

const PARCEL_ZONE_KINDS = ['none', 'city_box', 'route_box', 'port_box'] as const;
export type ParcelZoneKind = (typeof PARCEL_ZONE_KINDS)[number];

export interface RectBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface BuildingVisualOverhang {
  readonly top: number;
  readonly left: number;
  readonly right: number;
}

const OVERHANG_BUILDING_FILES = [
  'power_plant.png',
  'poke_corp_tower.png',
  'pokemon_league.png'
] as const;
type OverhangBuildingFile = (typeof OVERHANG_BUILDING_FILES)[number];

/**
 * Canonical visual overhang padding for tall or wide industrial/monumental prefabs
 * whose chimneys, catwalks, or roof spires extend beyond their solid collision footprint.
 */
const BUILDING_VISUAL_OVERHANG: Readonly<Record<OverhangBuildingFile, BuildingVisualOverhang>> = {
  'power_plant.png': { top: 2, left: 1, right: 1 },
  'poke_corp_tower.png': { top: 1, left: 0, right: 0 },
  'pokemon_league.png': { top: 1, left: 0, right: 0 }
};

export function getBuildingVisualOverhang(prefabFile: string): BuildingVisualOverhang | undefined {
  if (
    prefabFile === 'power_plant.png' ||
    prefabFile === 'poke_corp_tower.png' ||
    prefabFile === 'pokemon_league.png'
  ) {
    return BUILDING_VISUAL_OVERHANG[prefabFile];
  }
  return undefined;
}

const TREE_OVERHANG_BLOCKED_OWNERS: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'ocean',
  'beach',
  'mountain_cliff',
  'mountain_floor',
  'mountain_stair',
  'road',
  'plaza',
  'bridge',
  'building',
  'doorstep',
  'tall_grass',
  'ledge',
  'fence',
  'flower',
  'prop'
]);

const OPEN_GRASS_ONLY: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>(['grass_open']);
const OPEN_GROUND_OR_PLATEAU: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'grass_open',
  'mountain_floor'
]);
const WALKABLE_BUILDING_SURFACE: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'grass_open',
  'mountain_floor',
  'plaza'
]);

export class WorldOccupancyBoard {
  public readonly width: number;
  public readonly height: number;
  private readonly owners: OccupancyOwner[][];
  private readonly zones: ParcelZoneKind[][];
  private readonly treeTrunks: boolean[][];
  private readonly propOverhang: boolean[][];

  public constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.owners = Array.from({ length: height }, () =>
      Array.from({ length: width }, (): OccupancyOwner => 'grass_open')
    );
    this.zones = Array.from({ length: height }, () =>
      Array.from({ length: width }, (): ParcelZoneKind => 'none')
    );
    this.treeTrunks = Array.from({ length: height }, () =>
      Array.from({ length: width }, () => false)
    );
    this.propOverhang = Array.from({ length: height }, () =>
      Array.from({ length: width }, () => false)
    );
  }

  public inBounds(x: number, y: number): boolean {
    return x >= 0 && x < this.width && y >= 0 && y < this.height;
  }

  public getOwner(x: number, y: number): OccupancyOwner {
    if (!this.inBounds(x, y)) return 'ocean';
    return this.owners[y]![x]!;
  }

  public setOwner(x: number, y: number, owner: OccupancyOwner): void {
    if (!this.inBounds(x, y)) return;
    this.owners[y]![x] = owner;
  }

  public getZone(x: number, y: number): ParcelZoneKind {
    if (!this.inBounds(x, y)) return 'none';
    return this.zones[y]![x]!;
  }

  public markZone(box: RectBox, kind: ParcelZoneKind): void {
    for (let y = box.y; y < box.y + box.h; y++) {
      for (let x = box.x; x < box.x + box.w; x++) {
        if (this.inBounds(x, y)) {
          this.zones[y]![x] = kind;
        }
      }
    }
  }

  public canClaim(
    x: number,
    y: number,
    w: number,
    h: number,
    allowed: ReadonlySet<OccupancyOwner>
  ): boolean {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const cx = x + dx;
        const cy = y + dy;
        if (!this.inBounds(cx, cy)) return false;
        if (!allowed.has(this.owners[cy]![cx]!)) return false;
      }
    }
    return true;
  }

  public claim(
    x: number,
    y: number,
    w: number,
    h: number,
    owner: OccupancyOwner,
    allowed?: ReadonlySet<OccupancyOwner>
  ): boolean {
    if (allowed && !this.canClaim(x, y, w, h, allowed)) {
      return false;
    }
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        if (this.inBounds(x + dx, y + dy)) {
          this.owners[y + dy]![x + dx] = owner;
        }
      }
    }
    return true;
  }

  /**
   * Claims a building footprint plus verifies 1-tile non-building clearance laterally,
   * unobstructed doorstep cells in front of the door, and optional visual overhang padding
   * (e.g., `power_plant.png` smokestacks and side steel catwalks).
   */
  public tryClaimBuilding(
    x: number,
    y: number,
    w: number,
    h: number,
    doorX: number,
    doorY: number,
    overhang?: BuildingVisualOverhang
  ): boolean {
    if (!this.canClaim(x, y, w, h, WALKABLE_BUILDING_SURFACE)) {
      return false;
    }
    // Parcel-First Invariant: every urban building footprint must remain strictly inside its City Box!
    for (let cy = y; cy < y + h; cy++) {
      for (let cx = x; cx < x + w; cx++) {
        if (this.zones[cy]?.[cx] !== 'city_box') return false;
        if (this.propOverhang[cy]?.[cx]) return false;
      }
    }
    const padTop = overhang?.top ?? 0;
    const padLeft = overhang?.left ?? 0;
    const padRight = overhang?.right ?? 0;
    const haloMinX = x - Math.max(1, padLeft);
    const haloMaxX = x + w - 1 + Math.max(1, padRight);
    const haloMinY = y - Math.max(1, padTop);
    const haloMaxY = y + h;
    // Keep 1-tile clear halo + visual overhang clear of buildings, fences, props, or cliffs
    for (let cy = haloMinY; cy <= haloMaxY; cy++) {
      for (let cx = haloMinX; cx <= haloMaxX; cx++) {
        if (cx >= x && cx < x + w && cy >= y && cy < y + h) continue;
        if (!this.inBounds(cx, cy)) return false;
        const neighbor = this.owners[cy]![cx]!;
        if (neighbor === 'building' || neighbor === 'fence' || neighbor === 'prop') {
          return false;
        }
        const inVisualOverhang =
          cy >= y - padTop && cy < y + h && cx >= x - padLeft && cx < x + w + padRight;
        if (
          inVisualOverhang &&
          (this.propOverhang[cy]![cx] ||
            neighbor === 'flower' ||
            neighbor === 'forest_tree' ||
            neighbor === 'mountain_cliff')
        ) {
          return false;
        }
      }
    }
    // Verify 2 tiles directly south of the door are open or road/plaza
    for (let dy = 1; dy <= 2; dy++) {
      const checkY = doorY + dy;
      if (!this.inBounds(doorX, checkY)) return false;
      const cell = this.owners[checkY]![doorX]!;
      if (
        cell !== 'grass_open' &&
        cell !== 'mountain_floor' &&
        cell !== 'plaza' &&
        cell !== 'road' &&
        cell !== 'doorstep'
      ) {
        return false;
      }
    }

    this.claim(x, y, w, h, 'building');
    if (padTop > 0 || padLeft > 0 || padRight > 0) {
      for (let cy = y - padTop; cy < y + h; cy++) {
        for (let cx = x - padLeft; cx < x + w + padRight; cx++) {
          if (cx >= x && cx < x + w && cy >= y && cy < y + h) continue;
          if (this.inBounds(cx, cy)) {
            this.propOverhang[cy]![cx] = true;
          }
        }
      }
    }
    if (this.getOwner(doorX, doorY + 1) !== 'road') {
      this.setOwner(doorX, doorY + 1, 'doorstep');
    }
    return true;
  }

  public hasPropOverhang(x: number, y: number): boolean {
    if (!this.inBounds(x, y)) return false;
    return this.propOverhang[y]![x]!;
  }

  /**
   * Checks whether a standing urban or roadside prop + upward overhang fits without overlapping.
   */
  public canClaimProp(
    x: number,
    y: number,
    w: number,
    h: number,
    upwardOverhang: number,
    allowedBase: ReadonlySet<OccupancyOwner> = WALKABLE_BUILDING_SURFACE
  ): boolean {
    if (!this.canClaim(x, y, w, h, allowedBase)) return false;
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        if (this.propOverhang[y + dy]?.[x + dx]) return false;
      }
    }
    for (let oy = 1; oy <= upwardOverhang; oy++) {
      for (let dx = 0; dx < w; dx++) {
        const cx = x + dx;
        const cy = y - oy;
        if (!this.inBounds(cx, cy)) return false;
        if (this.propOverhang[cy]![cx]) return false;
        const above = this.owners[cy]![cx]!;
        if (
          above === 'building' ||
          above === 'prop' ||
          above === 'fence' ||
          above === 'forest_tree' ||
          above === 'mountain_cliff'
        ) {
          return false;
        }
      }
    }
    return true;
  }

  /**
   * Claims a standing urban or roadside prop along with its upward visual overhang rows
   * (e.g., street lamps span 3 tiles tall: y-2, y-1, y; statues/mailboxes span y-1, y).
   * Prevents lamps, signs, statues, benches, or fountains from ever clipping buildings or fences.
   */
  public tryClaimProp(
    x: number,
    y: number,
    w: number,
    h: number,
    upwardOverhang: number,
    owner: OccupancyOwner = 'prop',
    allowedBase: ReadonlySet<OccupancyOwner> = WALKABLE_BUILDING_SURFACE
  ): boolean {
    if (!this.canClaimProp(x, y, w, h, upwardOverhang, allowedBase)) return false;
    this.claim(x, y, w, h, owner);
    for (let oy = 1; oy <= upwardOverhang; oy++) {
      for (let dx = 0; dx < w; dx++) {
        this.propOverhang[y - oy]![x + dx] = true;
      }
    }
    return true;
  }

  private canClaimTreeFootprint(
    tx: number,
    ty: number,
    treeW: number,
    treeH: number,
    requireOutsideZones: boolean
  ): boolean {
    const canopyOverhang = treeH - 2;
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = 0; dx < treeW; dx++) {
        const cx = tx + dx;
        const cy = ty + dy;
        if (!this.inBounds(cx, cy)) return false;
        if (requireOutsideZones && this.zones[cy]![cx] !== 'none') return false;
        if (this.treeTrunks[cy]![cx]) return false;
        if (this.owners[cy]![cx] !== 'grass_open') return false;
      }
    }
    for (let dy = -canopyOverhang; dy < 0; dy++) {
      for (let dx = 0; dx < treeW; dx++) {
        const cx = tx + dx;
        const cy = ty + dy;
        if (!this.inBounds(cx, cy)) return false;
        if (this.propOverhang[cy]![cx]) return false;
        const cell = this.owners[cy]![cx]!;
        if (TREE_OVERHANG_BLOCKED_OWNERS.has(cell)) return false;
      }
    }
    return true;
  }

  private markTreeTrunk(tx: number, ty: number, treeW: number): void {
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = 0; dx < treeW; dx++) {
        this.treeTrunks[ty + dy]![tx + dx] = true;
        this.owners[ty + dy]![tx + dx] = 'forest_tree';
      }
    }
  }

  private markTreeCanopyOverhang(tx: number, ty: number, treeW: number, treeH: number): void {
    const canopyOverhang = treeH - 2;
    for (let dy = -canopyOverhang; dy < 0; dy++) {
      for (let dx = 0; dx < treeW; dx++) {
        this.propOverhang[ty + dy]![tx + dx] = true;
      }
    }
  }

  /**
   * Checks whether a tree with trunk at (tx..tx+w-1, ty..ty+1) and canopy overhang
   * at (tx..tx+w-1, ty-overhang..ty-1) fits strictly outside playable parcel zones
   * and matches canvasDepthEntityCollector's canPlaceTreeFootprint invariant 1:1.
   */
  public canClaimTree(tx: number, ty: number, treeW: number, treeH: number): boolean {
    return this.canClaimTreeFootprint(tx, ty, treeW, treeH, true);
  }

  public tryClaimTree(tx: number, ty: number, treeW: number, treeH: number): boolean {
    if (!this.canClaimTree(tx, ty, treeW, treeH)) return false;
    this.markTreeTrunk(tx, ty, treeW);
    this.markTreeCanopyOverhang(tx, ty, treeW, treeH);
    return true;
  }

  /**
   * Claims an intentional scenic tree inside a wide route box (e.g. Forest Fork island)
   * or city park, enforcing identical overhang and non-overlap guarantees.
   */
  public tryClaimInternalTree(tx: number, ty: number, treeW: number, treeH: number): boolean {
    if (!this.canClaimTreeFootprint(tx, ty, treeW, treeH, false)) return false;
    this.markTreeTrunk(tx, ty, treeW);
    this.markTreeCanopyOverhang(tx, ty, treeW, treeH);
    return true;
  }

  public hasTreeTrunk(x: number, y: number): boolean {
    if (!this.inBounds(x, y)) return false;
    return this.treeTrunks[y]![x]!;
  }

  public canClaimOpenGrass(x: number, y: number, w: number, h: number): boolean {
    if (!this.canClaim(x, y, w, h, OPEN_GRASS_ONLY)) return false;
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        if (this.propOverhang[y + dy]?.[x + dx]) return false;
      }
    }
    return true;
  }

  public canClaimOpenSurface(x: number, y: number, w: number, h: number): boolean {
    return this.canClaim(x, y, w, h, OPEN_GROUND_OR_PLATEAU);
  }
}
