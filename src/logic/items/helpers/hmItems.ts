import type { PokemonMoveId } from '@/data/battle/moves';
import type { AdventureHmId } from '@/types/world/adventure';

export const HM_ITEM_IDS = ['hm01', 'hm02', 'hm03', 'hm04', 'hm05'] as const;
export type HmItemId = (typeof HM_ITEM_IDS)[number];

export interface HmItemDefinition {
  readonly itemId: HmItemId;
  readonly adventureHmId: Exclude<AdventureHmId, 'bicycle'>;
  readonly moveId: PokemonMoveId;
  readonly labelEs: string;
}

const HM_ITEM_DEFINITIONS: Readonly<Record<HmItemId, HmItemDefinition>> = Object.freeze({
  hm01: { itemId: 'hm01', adventureHmId: 'cut', moveId: 'cut', labelEs: 'MO01 Corte' },
  hm02: { itemId: 'hm02', adventureHmId: 'fly', moveId: 'fly', labelEs: 'MO02 Vuelo' },
  hm03: { itemId: 'hm03', adventureHmId: 'surf', moveId: 'surf', labelEs: 'MO03 Surf' },
  hm04: {
    itemId: 'hm04',
    adventureHmId: 'strength',
    moveId: 'strength',
    labelEs: 'MO04 Fuerza'
  },
  hm05: { itemId: 'hm05', adventureHmId: 'flash', moveId: 'flash', labelEs: 'MO05 Destello' }
});

export const ADVENTURE_HM_TO_ITEM_ID: Readonly<Partial<Record<AdventureHmId, HmItemId>>> =
  Object.freeze({
    cut: 'hm01',
    fly: 'hm02',
    surf: 'hm03',
    strength: 'hm04',
    flash: 'hm05'
  });

const HM_ITEM_ID_SET: ReadonlySet<string> = new Set<string>(HM_ITEM_IDS);

export function isHmItemId(value: string): value is HmItemId {
  return HM_ITEM_ID_SET.has(value);
}

export function getHmItemDefinition(value: string): HmItemDefinition | null {
  return isHmItemId(value) ? HM_ITEM_DEFINITIONS[value] : null;
}
