export const HUD_WIDGET_IDS = [
  'mission',
  'route_chip',
  'map_tools',
  'quick_gear',
  'team_rail',
  'menu_cluster',
  'eggs_pill',
  'notifications',
  'location_hud'
] as const;

export type HudWidgetId = (typeof HUD_WIDGET_IDS)[number];

export const HUD_LAYOUT_PRESET_IDS = ['classic', 'compact', 'minimal'] as const;
export type HudLayoutPresetId = (typeof HUD_LAYOUT_PRESET_IDS)[number];

export const MENU_COLUMN_OPTIONS = [1, 2, 3] as const;
export type MenuColumnCount = (typeof MENU_COLUMN_OPTIONS)[number];

export const KEYBIND_ACTION_IDS = [
  'map',
  'box',
  'bag',
  'shop',
  'daycare',
  'pokedex',
  'team',
  'chat',
  'menu'
] as const;

export type KeybindActionId = (typeof KEYBIND_ACTION_IDS)[number];

export interface HudWidgetConfig {
  xPct: number | null;
  yPct: number | null;
  scale: number;
  opacity: number;
  visible: boolean;
}

export interface HudLayoutSnapshot {
  globalScale: number;
  menuColumns: MenuColumnCount;
  widgets: Record<HudWidgetId, HudWidgetConfig>;
  keybinds: Record<KeybindActionId, string>;
  favoriteMenuIds: string[];
}

export const HUD_WIDGET_LABELS: Readonly<Record<HudWidgetId, string>> = {
  mission: 'Misión actual',
  route_chip: 'Ruta / Clima / Buffs',
  map_tools: 'Mapa y Radar',
  quick_gear: 'Monturas y Caña',
  team_rail: 'Lista de equipo',
  menu_cluster: 'Botón Menú y Chat',
  eggs_pill: 'Píldora de huevos',
  notifications: 'Notificaciones',
  location_hud: 'Barra de ubicación'
};

export const KEYBIND_ACTION_LABELS: Readonly<Record<KeybindActionId, string>> = {
  map: 'Mapa',
  box: 'Caja PC',
  bag: 'Mochila',
  shop: 'Tienda',
  daycare: 'Guardería',
  pokedex: 'Pokédex',
  team: 'Equipo',
  chat: 'Chat global',
  menu: 'Menú principal'
};

export const DEFAULT_KEYBINDS: Readonly<Record<KeybindActionId, string>> = {
  map: '1',
  box: '2',
  bag: '3',
  shop: '4',
  daycare: '5',
  pokedex: '6',
  team: 'e',
  chat: 'c',
  menu: 'm'
};

function createDefaultWidgetConfig(): HudWidgetConfig {
  return {
    xPct: null,
    yPct: null,
    scale: 1,
    opacity: 1,
    visible: true
  };
}

export function createDefaultHudWidgets(): Record<HudWidgetId, HudWidgetConfig> {
  return {
    mission: createDefaultWidgetConfig(),
    route_chip: createDefaultWidgetConfig(),
    map_tools: createDefaultWidgetConfig(),
    quick_gear: createDefaultWidgetConfig(),
    team_rail: createDefaultWidgetConfig(),
    menu_cluster: createDefaultWidgetConfig(),
    eggs_pill: createDefaultWidgetConfig(),
    notifications: createDefaultWidgetConfig(),
    location_hud: createDefaultWidgetConfig()
  };
}

export const HUD_LAYOUT_PRESET_LABELS: Readonly<Record<HudLayoutPresetId, string>> = {
  classic: 'Clásico MMO',
  compact: 'Compacto',
  minimal: 'Minimalista'
};
