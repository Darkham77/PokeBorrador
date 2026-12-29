/**
 * test_aventura/types/adventure/poiMarkerTypes.ts
 *
 * Generic world-map marker contracts passed from host apps (e.g. CroquisKantoEmbed)
 * into KantoAdventureView -> AdventureWorldCanvas without coupling test_aventura
 * to production Pinia stores.
 */

const ADVENTURE_POI_FACTION_WINNERS = ['union', 'poder'] as const;
export type AdventurePoiFactionWinner = (typeof ADVENTURE_POI_FACTION_WINNERS)[number];

export interface AdventurePoiGuardianMarker {
  readonly routeId?: string;
  readonly spriteUrl: string;
  readonly captured: boolean;
  readonly isCaught: boolean;
  readonly label: string;
  readonly remainingLabel?: string;
  readonly tooltipTitle: string;
  readonly tooltipDesc: string;
}

const TERRITORY_FLAG_STATES = ['neutral', 'union', 'poder'] as const;
export type TerritoryFlagState = (typeof TERRITORY_FLAG_STATES)[number];

export interface AdventurePoiDominanceMarker {
  readonly routeId: string;
  readonly state: TerritoryFlagState;
  readonly winner: AdventurePoiFactionWinner | null;
  readonly isPlayerWinner: boolean;
  readonly label: string;
}

const ADVENTURE_POI_CLASS_ROUTE_KINDS = ['rocket_extorted', 'official_route'] as const;
export type AdventurePoiClassRouteKind = (typeof ADVENTURE_POI_CLASS_ROUTE_KINDS)[number];

export interface AdventurePoiMarkerInfo {
  readonly guardian?: AdventurePoiGuardianMarker;
  readonly dominance?: AdventurePoiDominanceMarker;
  readonly classRoute?: AdventurePoiClassRouteKind;
}

const ADVENTURE_QUEST_BEACON_CATEGORIES = ['main_story', 'side', 'event'] as const;
export type AdventureQuestBeaconCategory = (typeof ADVENTURE_QUEST_BEACON_CATEGORIES)[number];

export interface AdventureQuestBeaconItem {
  readonly id: string;
  readonly category: AdventureQuestBeaconCategory;
  readonly title: string;
  readonly giverLabel: string;
  readonly description: string;
  readonly missingHint: string;
  readonly ready: boolean;
}

export interface AdventureQuestBeacon {
  readonly id: string;
  readonly category: AdventureQuestBeaconCategory;
  readonly title: string;
  readonly giverLabel: string;
  readonly description: string;
  readonly missingHint: string;
  readonly nodeId: string;
  readonly buildingId?: string;
  readonly gateEdgeMatchers?: readonly string[];
  readonly travelNodeIds?: readonly string[];
  readonly quests: readonly AdventureQuestBeaconItem[];
}

export interface AdventureVisionSnapshot {
  readonly screenX: number;
  readonly screenY: number;
  readonly screenRadiusPx: number;
  readonly cameraZoom: number;
  readonly isInsideCaveOrMountain: boolean;
}
