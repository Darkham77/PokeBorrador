import type { DisplayText } from '@francogp/auditor';
import type { ComputedRef, Ref } from 'vue';

import type { PlayerSkinId } from '@/data/world/playerSkins';
import type {
  AdventureCompanionId,
  AdventureInventoryState,
  AdventureMapProgressSnapshot,
  AdventureWorldGraph,
  AdventureWorldNode,
  BuildingInteractionEvent,
  ContinentAdventureHmId,
  WildHuntEncounterEvent
} from '@/types/world/continentAdventureTypes';
import type { RouteGateKeyItemId, RouteGateStoryFlagId } from '@/types/world/routeGateTypes';

const ADVENTURE_LAND_MOUNT_IDS = ['walk', 'bike'] as const;
export type AdventureLandMountId = (typeof ADVENTURE_LAND_MOUNT_IDS)[number];
const ADVENTURE_FISHING_ROD_TIERS = ['old', 'good', 'super'] as const;
export type AdventureFishingRodTier = (typeof ADVENTURE_FISHING_ROD_TIERS)[number];

export interface AdventurePlayerAdapter {
  readonly inventory: Readonly<Ref<AdventureInventoryState>>;
  readonly activeCompanion: Readonly<Ref<AdventureCompanionId>>;
  readonly activeSkin: Readonly<Ref<PlayerSkinId>>;
  readonly hasHealthyTeam: Readonly<Ref<boolean>> | ComputedRef<boolean>;
  readonly badgeCount: Readonly<Ref<number>> | ComputedRef<number>;
  readonly keyItems: Readonly<Ref<ReadonlySet<RouteGateKeyItemId>>>;
  readonly storyFlags: Readonly<Ref<ReadonlySet<RouteGateStoryFlagId>>>;
  readonly isDebugFlyEnabled?: Readonly<Ref<boolean>> | ComputedRef<boolean>;
  readonly preferredLandMount?:
    | Readonly<Ref<AdventureLandMountId>>
    | ComputedRef<AdventureLandMountId>;
  readonly activeFishingRod?:
    | Readonly<Ref<AdventureFishingRodTier | null>>
    | ComputedRef<AdventureFishingRodTier | null>;

  setInventoryFlag(hm: ContinentAdventureHmId, enabled: boolean): void;
  setAllInventoryFlags(next: AdventureInventoryState): void;
  setCompanion(companion: AdventureCompanionId): void;
  setSkin(skin: PlayerSkinId): void;
  setBadgeCount(count: number): void;
  setPreferredLandMount?(mount: AdventureLandMountId): void;
  toggleKeyItem(itemId: RouteGateKeyItemId): void;
  toggleStoryFlag(flagId: RouteGateStoryFlagId): void;
  loadMapProgress(graph: AdventureWorldGraph): AdventureMapProgressSnapshot;
  saveMapProgress(mapKey: DisplayText, snapshot: AdventureMapProgressSnapshot): void;

  onExploreZone(node: AdventureWorldNode): void | Promise<void>;
  onWildHuntEncounter(event: WildHuntEncounterEvent): void | Promise<void>;
  onBuildingInteract(event: BuildingInteractionEvent): void | Promise<void>;
  onGateObstacleClick?(
    obstacle: {
      readonly baseEdgeId: DisplayText;
      readonly reason: DisplayText;
    },
    context: {
      readonly currentNodeId: DisplayText;
      readonly isMoving: boolean;
    }
  ): boolean | string;
  getNodeEntryBlockReason?(nodeId: DisplayText): string | null;
  beforeEnterNode?(nodeId: DisplayText): boolean;
  onArrivedAtNode?(nodeId: DisplayText): void;
}
