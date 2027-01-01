import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import { useHudLayoutStore } from '@/stores/hudLayout';
import {
  DEFAULT_KEYBINDS,
  KEYBIND_ACTION_CONTEXT,
  KEYBIND_ACTION_IDS,
  KEYBIND_ACTION_LABELS
} from '@/types/ui/hudLayout';

describe('hudLayout keybinds', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('provides defaults, labels, and contexts for every KEYBIND_ACTION_ID', () => {
    const store = useHudLayoutStore();
    for (const actionId of KEYBIND_ACTION_IDS) {
      expect(store.keybinds[actionId]).toBe(DEFAULT_KEYBINDS[actionId]);
      expect(KEYBIND_ACTION_LABELS[actionId]).toBeTruthy();
      expect(['global', 'overworld', 'battle']).toContain(KEYBIND_ACTION_CONTEXT[actionId]);
    }
  });

  it('resolves keybinds scoped by context without cross-context collisions', () => {
    const store = useHudLayoutStore();
    expect(store.resolveKeybindAction('e', 'overworld')).toBe('team');
    expect(store.resolveKeybindAction('e', 'battle')).toBe('battle_ball');
    expect(store.resolveKeybindAction('1', 'overworld')).toBe('map');
    expect(store.resolveKeybindAction('1', 'battle')).toBe('battle_move_1');
    expect(store.resolveKeybindAction('r', 'overworld')).toBe('quick_radar');
    expect(store.resolveKeybindAction('r', 'battle')).toBeNull();
  });

  it('normalizes uppercase inputs and ignores empty keybinds', () => {
    const store = useHudLayoutStore();
    store.setKeybind('quick_radar', '  F ');
    expect(store.keybinds.quick_radar).toBe('f');
    expect(store.resolveKeybindAction('F', 'overworld')).toBe('quick_radar');
    expect(store.resolveKeybindAction('r', 'overworld')).toBeNull();

    store.setKeybind('quick_radar', '   ');
    expect(store.keybinds.quick_radar).toBe('f');
  });

  it('resets all keybinds back to DEFAULT_KEYBINDS', () => {
    const store = useHudLayoutStore();
    store.setKeybind('battle_flee', 'z');
    store.setKeybind('quick_radar', 't');
    expect(store.resolveKeybindAction('z', 'battle')).toBe('battle_flee');

    store.resetKeybinds();
    expect(store.resolveKeybindAction('x', 'battle')).toBe('battle_flee');
    expect(store.resolveKeybindAction('r', 'overworld')).toBe('quick_radar');
    expect(store.resolveKeybindAction('z', 'battle')).toBeNull();
  });

  it('has unique action IDs and non-empty default keybinds', () => {
    const unique = new Set(KEYBIND_ACTION_IDS);
    expect(unique.size).toBe(KEYBIND_ACTION_IDS.length);
    for (const actionId of KEYBIND_ACTION_IDS) {
      expect(DEFAULT_KEYBINDS[actionId].length).toBeGreaterThan(0);
    }
  });
});
