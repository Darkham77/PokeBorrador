export const UI_ICON_IDS = [
  'pokedex',
  'pokeball',
  'egg',
  'money',
  'fossil',
  'potion',
  'tm_case',
  'faction_union',
  'faction_poder'
] as const;

export type UiIconId = (typeof UI_ICON_IDS)[number];

const UI_ICON_IDS_SET: ReadonlySet<string> = new Set(UI_ICON_IDS);

export function isUiIconId(value: string): value is UiIconId {
  return UI_ICON_IDS_SET.has(value);
}

/**
 * Verified aliases to existing physical GBA pixel-art assets under public/assets/.
 * Every path is guarded by tests/node/assets/ui_icons_integrity.test.ts.
 */
export const UI_ICON_PATHS: Readonly<Record<UiIconId, string>> = {
  pokedex: 'assets/sprites/crafting/tier3/pokedex.webp',
  pokeball: 'assets/sprites/crafting/tier3/pokeball.webp',
  egg: 'assets/sprites/egg.webp',
  money: 'assets/sprites/crafting/tier3/amuletcoin.webp',
  fossil: 'assets/sprites/crafting/tier0/helixfossil.webp',
  potion: 'assets/sprites/crafting/tier3/superpotion.webp',
  tm_case: 'assets/sprites/crafting/tier3/tm24.webp',
  faction_union: 'assets/factions/union.webp',
  faction_poder: 'assets/factions/poder.webp'
};

export function resolveUiIconSrc(id: UiIconId): string {
  const baseUrl = import.meta.env?.BASE_URL ?? '/';
  const cleanBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${cleanBase}${UI_ICON_PATHS[id]}`;
}
