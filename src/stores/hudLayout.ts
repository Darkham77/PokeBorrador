import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { CSSProperties } from 'vue';

import { safeStorage } from '@/logic/utils/storage';
import {
  DEFAULT_KEYBINDS,
  HUD_WIDGET_IDS,
  KEYBIND_ACTION_IDS,
  createDefaultHudWidgets,
  type HudLayoutPresetId,
  type HudLayoutSnapshot,
  type HudWidgetConfig,
  type HudWidgetId,
  type KeybindActionId
} from '@/types/ui/hudLayout';

const STORAGE_KEY = 'poke_vicio_hud_layout_v1';
const MIN_SCALE = 0.7;
const MAX_SCALE = 1.5;
const MIN_OPACITY = 0.4;
const MAX_OPACITY = 1;
const MAX_POS_PCT = 95;

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function loadInitialSnapshot(): HudLayoutSnapshot {
  const fallback: HudLayoutSnapshot = {
    globalScale: 1,
    widgets: createDefaultHudWidgets(),
    keybinds: { ...DEFAULT_KEYBINDS }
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
          scale:
            typeof entry.scale === 'number' ? clamp(entry.scale, MIN_SCALE, MAX_SCALE) : 1,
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

    return {
      globalScale:
        typeof parsed.globalScale === 'number'
          ? clamp(parsed.globalScale, MIN_SCALE, MAX_SCALE)
          : 1,
      widgets,
      keybinds
    };
  } catch {
    return fallback;
  }
}

export const useHudLayoutStore = defineStore('hudLayout', () => {
  const initial = loadInitialSnapshot();
  const globalScale = ref<number>(initial.globalScale);
  const widgets = ref<Record<HudWidgetId, HudWidgetConfig>>(initial.widgets);
  const keybinds = ref<Record<KeybindActionId, string>>(initial.keybinds);
  const isEditMode = ref<boolean>(false);

  function persist(): void {
    const payload: HudLayoutSnapshot = {
      globalScale: globalScale.value,
      widgets: widgets.value,
      keybinds: keybinds.value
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

  function setWidgetPosition(id: HudWidgetId, xPct: number, yPct: number): void {
    widgets.value[id].xPct = clamp(Math.round(xPct * 10) / 10, 0, MAX_POS_PCT);
    widgets.value[id].yPct = clamp(Math.round(yPct * 10) / 10, 0, MAX_POS_PCT);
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

  function resolveKeybindAction(key: string): KeybindActionId | null {
    const lower = key.toLowerCase();
    for (const action of KEYBIND_ACTION_IDS) {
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
      style.left = `${cfg.xPct}%`;
      style.top = `${cfg.yPct}%`;
      style.right = 'auto';
      style.bottom = 'auto';
    }

    return style;
  }

  return {
    globalScale,
    widgets,
    keybinds,
    isEditMode,
    setGlobalScale,
    setWidgetPosition,
    setWidgetScale,
    setWidgetOpacity,
    setWidgetVisible,
    setEditMode,
    applyPreset,
    resetLayout,
    setKeybind,
    resetKeybinds,
    resolveKeybindAction,
    getWidgetStyle
  };
});
