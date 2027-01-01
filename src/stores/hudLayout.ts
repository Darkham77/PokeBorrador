import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { CSSProperties } from 'vue';

import { safeStorage } from '@/logic/utils/storage';
import {
  DEFAULT_KEYBINDS,
  HUD_WIDGET_IDS,
  KEYBIND_ACTION_CONTEXT,
  KEYBIND_ACTION_IDS,
  MENU_COLUMN_OPTIONS,
  createDefaultHudWidgets,
  type HudLayoutPresetId,
  type HudLayoutSnapshot,
  type HudWidgetConfig,
  type HudWidgetId,
  type KeybindActionId,
  type KeybindContext,
  type MenuColumnCount
} from '@/types/ui/hudLayout';

function isMenuColumnCount(val: unknown): val is MenuColumnCount {
  return typeof val === 'number' && (MENU_COLUMN_OPTIONS as readonly number[]).includes(val);
}

const STORAGE_KEY = 'poke_vicio_hud_layout_v2';
const MIN_SCALE = 0.7;
const MAX_SCALE = 1.5;
const MIN_OPACITY = 0.4;
const MAX_OPACITY = 1;
const MAX_POS_PCT = 100;
const WIDGET_EDGE_PADDING_PX = 8;
export const HUD_CENTER_SNAP_THRESHOLD_PX = 16;

const CENTER_ANCHORED_HUD_WIDGETS: ReadonlySet<HudWidgetId> = new Set<HudWidgetId>([
  'location_hud'
]);

export interface CenterAnchoredDragParams {
  readonly xLeft: number;
  readonly yTop: number;
  readonly width: number;
  readonly height: number;
  readonly rootWidth: number;
  readonly rootHeight: number;
}

export interface CenterAnchoredDragPosition {
  readonly xPct: number;
  readonly yPct: number;
  readonly snappedCenterX: boolean;
}

/**
 * Computes center-anchored horizontal percentage (with magnetic center snap and
 * edge clamping) and quadrant-aware vertical percentage for wide dynamic-width HUD docks.
 */
export function resolveCenterAnchoredDragPct(
  params: CenterAnchoredDragParams
): CenterAnchoredDragPosition {
  const halfWidth = params.width / 2;
  const minCenterX = Math.min(params.rootWidth / 2, halfWidth + WIDGET_EDGE_PADDING_PX);
  const maxCenterX = Math.max(
    params.rootWidth / 2,
    params.rootWidth - halfWidth - WIDGET_EDGE_PADDING_PX
  );
  const rawCenterX = params.xLeft + halfWidth;
  const centerX = clamp(rawCenterX, minCenterX, maxCenterX);
  const centerY = params.yTop + params.height / 2;
  const snappedCenterX =
    Math.abs(rawCenterX - params.rootWidth / 2) <= HUD_CENTER_SNAP_THRESHOLD_PX;
  const xPct = snappedCenterX ? 50 : (centerX / params.rootWidth) * MAX_POS_PCT;
  const yPct =
    centerY >= params.rootHeight / 2
      ? ((params.yTop + params.height) / params.rootHeight) * MAX_POS_PCT
      : (params.yTop / params.rootHeight) * MAX_POS_PCT;
  return { xPct, yPct, snappedCenterX };
}

const WIDGET_SAFE_FOOTPRINT: Readonly<
  Record<HudWidgetId, { readonly minWidthPx: number; readonly minHeightPx: number }>
> = {
  mission: { minWidthPx: 220, minHeightPx: 84 },
  route_chip: { minWidthPx: 220, minHeightPx: 48 },
  map_tools: { minWidthPx: 44, minHeightPx: 92 },
  quick_gear: { minWidthPx: 140, minHeightPx: 44 },
  team_rail: { minWidthPx: 56, minHeightPx: 340 },
  menu_cluster: { minWidthPx: 64, minHeightPx: 112 },
  eggs_pill: { minWidthPx: 120, minHeightPx: 40 },
  notifications: { minWidthPx: 46, minHeightPx: 46 },
  location_hud: { minWidthPx: 280, minHeightPx: 68 }
};

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function loadInitialSnapshot(): HudLayoutSnapshot {
  const fallback: HudLayoutSnapshot = {
    globalScale: 1,
    menuColumns: 1,
    widgets: createDefaultHudWidgets(),
    keybinds: { ...DEFAULT_KEYBINDS },
    favoriteMenuIds: []
  };

  try {
    const raw = safeStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<HudLayoutSnapshot>;
    const widgets = createDefaultHudWidgets();

    if (parsed.widgets && typeof parsed.widgets === 'object') {
      for (const id of HUD_WIDGET_IDS) {
        const entry = parsed.widgets[id];
        if (!entry) continue;
        widgets[id] = {
          xPct: typeof entry.xPct === 'number' ? clamp(entry.xPct, 0, MAX_POS_PCT) : null,
          yPct: typeof entry.yPct === 'number' ? clamp(entry.yPct, 0, MAX_POS_PCT) : null,
          scale: typeof entry.scale === 'number' ? clamp(entry.scale, MIN_SCALE, MAX_SCALE) : 1,
          opacity:
            typeof entry.opacity === 'number' ? clamp(entry.opacity, MIN_OPACITY, MAX_OPACITY) : 1,
          visible: typeof entry.visible === 'boolean' ? entry.visible : true
        };
      }
    }

    const keybinds: Record<KeybindActionId, string> = { ...DEFAULT_KEYBINDS };
    if (parsed.keybinds && typeof parsed.keybinds === 'object') {
      for (const action of KEYBIND_ACTION_IDS) {
        const rawKey = parsed.keybinds[action];
        if (typeof rawKey === 'string' && rawKey.trim().length > 0) {
          keybinds[action] = rawKey.trim().toLowerCase();
        }
      }
    }

    const favoriteMenuIds = Array.isArray(parsed.favoriteMenuIds)
      ? parsed.favoriteMenuIds.filter((id): id is string => typeof id === 'string').slice(0, 6)
      : [];

    return {
      globalScale:
        typeof parsed.globalScale === 'number'
          ? clamp(parsed.globalScale, MIN_SCALE, MAX_SCALE)
          : 1,
      menuColumns: isMenuColumnCount(parsed.menuColumns) ? parsed.menuColumns : 1,
      widgets,
      keybinds,
      favoriteMenuIds
    };
  } catch {
    return fallback;
  }
}

export const useHudLayoutStore = defineStore('hudLayout', () => {
  const initial = loadInitialSnapshot();
  const globalScale = ref<number>(initial.globalScale);
  const menuColumns = ref<MenuColumnCount>(initial.menuColumns);
  const widgets = ref<Record<HudWidgetId, HudWidgetConfig>>(initial.widgets);
  const keybinds = ref<Record<KeybindActionId, string>>(initial.keybinds);
  const favoriteMenuIds = ref<string[]>(initial.favoriteMenuIds);
  const isEditMode = ref<boolean>(false);
  const viewportWidth = ref<number>(
    typeof globalThis.window !== 'undefined' ? globalThis.window.innerWidth : 1280
  );

  if (typeof globalThis.window !== 'undefined') {
    globalThis.window.addEventListener(
      'resize',
      () => {
        viewportWidth.value = globalThis.window.innerWidth;
      },
      { passive: true }
    );
  }

  function persist(): void {
    const payload: HudLayoutSnapshot = {
      globalScale: globalScale.value,
      menuColumns: menuColumns.value,
      widgets: widgets.value,
      keybinds: keybinds.value,
      favoriteMenuIds: favoriteMenuIds.value
    };
    try {
      safeStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }

  function setGlobalScale(val: number): void {
    globalScale.value = clamp(val, MIN_SCALE, MAX_SCALE);
    persist();
  }

  function setMenuColumns(cols: MenuColumnCount): void {
    menuColumns.value = cols;
    persist();
  }

  function setWidgetPosition(id: HudWidgetId, xPct: number, yPct: number): void {
    widgets.value[id].xPct = clamp(Math.round(xPct * 10) / 10, 0, MAX_POS_PCT);
    widgets.value[id].yPct = clamp(Math.round(yPct * 10) / 10, 0, MAX_POS_PCT);
    persist();
  }

  function resetWidgetPosition(id: HudWidgetId): void {
    widgets.value[id].xPct = null;
    widgets.value[id].yPct = null;
    persist();
  }

  function setWidgetScale(id: HudWidgetId, val: number): void {
    widgets.value[id].scale = clamp(val, MIN_SCALE, MAX_SCALE);
    persist();
  }

  function setWidgetOpacity(id: HudWidgetId, val: number): void {
    widgets.value[id].opacity = clamp(val, MIN_OPACITY, MAX_OPACITY);
    persist();
  }

  function setWidgetVisible(id: HudWidgetId, visible: boolean): void {
    widgets.value[id].visible = visible;
    persist();
  }

  function setEditMode(enabled: boolean): void {
    isEditMode.value = enabled;
  }

  function applyPreset(preset: HudLayoutPresetId): void {
    const nextWidgets = createDefaultHudWidgets();
    if (preset === 'classic') {
      globalScale.value = 1;
    } else if (preset === 'compact') {
      globalScale.value = 0.85;
      nextWidgets.team_rail.scale = 0.9;
      nextWidgets.mission.scale = 0.9;
    } else if (preset === 'minimal') {
      globalScale.value = 0.9;
      nextWidgets.mission.visible = false;
      nextWidgets.eggs_pill.opacity = 0.85;
      nextWidgets.team_rail.scale = 0.85;
      nextWidgets.team_rail.opacity = 0.88;
    }
    widgets.value = nextWidgets;
    persist();
  }

  function resetLayout(): void {
    globalScale.value = 1;
    widgets.value = createDefaultHudWidgets();
    persist();
  }

  function setKeybind(action: KeybindActionId, key: string): void {
    const normalized = key.trim().toLowerCase();
    if (!normalized) return;
    keybinds.value[action] = normalized;
    persist();
  }

  function resetKeybinds(): void {
    keybinds.value = { ...DEFAULT_KEYBINDS };
    persist();
  }

  function toggleFavoriteMenuItem(id: string): void {
    const idx = favoriteMenuIds.value.indexOf(id);
    if (idx !== -1) {
      favoriteMenuIds.value.splice(idx, 1);
      persist();
      return;
    }
    if (favoriteMenuIds.value.length >= 6) return;
    favoriteMenuIds.value.push(id);
    persist();
  }

  function isFavoriteMenuItem(id: string): boolean {
    return favoriteMenuIds.value.includes(id);
  }

  function resolveKeybindAction(
    key: string,
    context: KeybindContext = 'overworld'
  ): KeybindActionId | null {
    const lower = key.toLowerCase();
    for (const action of KEYBIND_ACTION_IDS) {
      const actionContext = KEYBIND_ACTION_CONTEXT[action];
      if (actionContext !== context && actionContext !== 'global') continue;
      if (keybinds.value[action] === lower) {
        return action;
      }
    }
    return null;
  }

  function getWidgetStyle(id: HudWidgetId): CSSProperties {
    const cfg = widgets.value[id];
    const combinedScale = clamp(globalScale.value * cfg.scale, 0.5, 2);
    const style: CSSProperties = {
      opacity: cfg.visible ? cfg.opacity : isEditMode.value ? 0.35 : 0,
      zoom: combinedScale
    };

    if (cfg.xPct !== null && cfg.yPct !== null) {
      const footprint = WIDGET_SAFE_FOOTPRINT[id];
      const maxXOffset = footprint.minWidthPx + WIDGET_EDGE_PADDING_PX;
      const maxYOffset = footprint.minHeightPx + WIDGET_EDGE_PADDING_PX;

      if (CENTER_ANCHORED_HUD_WIDGETS.has(id)) {
        const minHalfWidthOffset = Math.round(footprint.minWidthPx / 2) + WIDGET_EDGE_PADDING_PX;
        style.left = `clamp(${minHalfWidthOffset}px, ${cfg.xPct}%, max(${minHalfWidthOffset}px, calc(100% - ${minHalfWidthOffset}px)))`;
        style.right = 'auto';
        style.translate = '-50% 0';
      } else if (cfg.xPct >= 50) {
        const rightPct = Math.max(0, Math.round((MAX_POS_PCT - cfg.xPct) * 10) / 10);
        style.right = `clamp(${WIDGET_EDGE_PADDING_PX}px, ${rightPct}%, max(${WIDGET_EDGE_PADDING_PX}px, calc(100% - ${maxXOffset}px)))`;
        style.left = 'auto';
      } else {
        style.left = `clamp(${WIDGET_EDGE_PADDING_PX}px, ${cfg.xPct}%, max(${WIDGET_EDGE_PADDING_PX}px, calc(100% - ${maxXOffset}px)))`;
        style.right = 'auto';
      }

      if (cfg.yPct >= 50) {
        const bottomPct = Math.max(0, Math.round((MAX_POS_PCT - cfg.yPct) * 10) / 10);
        style.bottom = `clamp(${WIDGET_EDGE_PADDING_PX}px, ${bottomPct}%, max(${WIDGET_EDGE_PADDING_PX}px, calc(100% - ${maxYOffset}px)))`;
        style.top = 'auto';
      } else {
        style.top = `clamp(${WIDGET_EDGE_PADDING_PX}px, ${cfg.yPct}%, max(${WIDGET_EDGE_PADDING_PX}px, calc(100% - ${maxYOffset}px)))`;
        style.bottom = 'auto';
      }
    }

    return style;
  }

  return {
    globalScale,
    menuColumns,
    widgets,
    keybinds,
    favoriteMenuIds,
    isEditMode,
    setGlobalScale,
    setMenuColumns,
    setWidgetPosition,
    resetWidgetPosition,
    setWidgetScale,
    setWidgetOpacity,
    setWidgetVisible,
    setEditMode,
    applyPreset,
    resetLayout,
    setKeybind,
    resetKeybinds,
    toggleFavoriteMenuItem,
    isFavoriteMenuItem,
    resolveKeybindAction,
    getWidgetStyle
  };
});
