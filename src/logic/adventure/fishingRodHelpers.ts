import type { ItemId } from '@/data/inventory/items';
import {
  FISHING_ROD_TIERS,
  type FishingRodTier,
  type KantoKeyItemId,
  type KantoProgressState,
  type LandMountId
} from '@/types/world/adventure';

export interface FishingRodMeta {
  readonly tier: FishingRodTier;
  readonly keyItemId: KantoKeyItemId;
  readonly itemId: ItemId;
  readonly label: string;
  readonly shortLabel: string;
  readonly bonusSummary: string;
  readonly obtainHint: string;
  readonly shinyMult: number;
  readonly rank: number;
}

export const FISHING_ROD_META: Readonly<Record<FishingRodTier, FishingRodMeta>> = Object.freeze({
  old: {
    tier: 'old',
    keyItemId: 'fishing_rod',
    itemId: 'fishingrod',
    label: 'Caña Vieja',
    shortLabel: 'Vieja',
    bonusSummary: 'Pokémon comunes de nivel bajo (sin clima).',
    obtainHint: 'Ciudad Carmín',
    shinyMult: 1.0,
    rank: 0
  },
  good: {
    tier: 'good',
    keyItemId: 'good_rod',
    itemId: 'fishingrodgood',
    label: 'Caña Buena',
    shortLabel: 'Buena',
    bonusSummary: 'Especies de nivel medio y visitantes por clima.',
    obtainHint: 'Ciudad Fucsia',
    shinyMult: 1.0,
    rank: 1
  },
  super: {
    tier: 'super',
    keyItemId: 'super_rod',
    itemId: 'fishingrodsuper',
    label: 'Supercaña',
    shortLabel: 'Super',
    bonusSummary: 'Especies raras, exclusivos por clima y Shiny ×1.5.',
    obtainHint: 'Ruta 12',
    shinyMult: 1.5,
    rank: 2
  }
});

export const FISHING_ROD_ITEM_IDS: ReadonlySet<string> = new Set(
  FISHING_ROD_TIERS.map((tier) => FISHING_ROD_META[tier].itemId)
);

/**
 * Returns owned permanent fishing rods in canonical ascending order (`old`, `good`, `super`).
 * Single source of truth: `kantoProgress.keyItems`.
 */
export function getOwnedFishingRods(
  kantoProgress?: Pick<KantoProgressState, 'keyItems'> | null
): FishingRodTier[] {
  const keyItems = kantoProgress?.keyItems ?? [];
  const ownedSet = new Set<KantoKeyItemId>(keyItems);
  return FISHING_ROD_TIERS.filter((tier) => ownedSet.has(FISHING_ROD_META[tier].keyItemId));
}

export function resolveActiveFishingRod(
  equipped: FishingRodTier | null | undefined,
  kantoProgress?: Pick<KantoProgressState, 'keyItems'> | null
): FishingRodTier | null {
  const owned = getOwnedFishingRods(kantoProgress);
  if (owned.length === 0) return null;
  if (equipped && owned.includes(equipped)) return equipped;
  return owned[owned.length - 1] ?? null;
}

export function getActiveFishingRodForState(state: {
  equippedFishingRod?: FishingRodTier | null;
  kantoProgress?: Pick<KantoProgressState, 'keyItems'> | null;
}): FishingRodTier | null {
  return resolveActiveFishingRod(state.equippedFishingRod, state.kantoProgress);
}

export function resolveRodAfterUnlock(
  current: FishingRodTier | null | undefined,
  unlocked: FishingRodTier
): FishingRodTier {
  if (!current) return unlocked;
  return FISHING_ROD_META[unlocked].rank > FISHING_ROD_META[current].rank ? unlocked : current;
}

export function getFishingRodTierForKeyItem(keyItem: KantoKeyItemId): FishingRodTier | null {
  for (const tier of FISHING_ROD_TIERS) {
    if (FISHING_ROD_META[tier].keyItemId === keyItem) return tier;
  }
  return null;
}

export function hasOwnedBicycleForState(state: {
  inventory?: { bicycle?: number } | null;
  kantoProgress?: Pick<KantoProgressState, 'hms'> | null;
}): boolean {
  return (
    Boolean(state.inventory && (state.inventory.bicycle ?? 0) > 0) ||
    Boolean(state.kantoProgress?.hms.includes('bicycle'))
  );
}

export function resolveLandMountForState(state: {
  equippedLandMount?: LandMountId;
  inventory?: { bicycle?: number } | null;
  kantoProgress?: Pick<KantoProgressState, 'hms'> | null;
}): LandMountId {
  return state.equippedLandMount === 'bike' && hasOwnedBicycleForState(state) ? 'bike' : 'walk';
}
