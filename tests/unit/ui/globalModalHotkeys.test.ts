import { describe, expect, it } from 'vite-plus/test';

import { QUICK_SWITCHER_MODALS, resolveQuickSwitcherModal } from '@/logic/modals/metadata';

describe('Expansion Plan 03 — Global Modal Quick-Switcher Hotkeys', () => {
  it('maps [1]–[6] to Map, Box, Inventory, Shop, Daycare, and Pokedex', () => {
    expect(QUICK_SWITCHER_MODALS).toHaveLength(6);
    expect(resolveQuickSwitcherModal('1')).toBe('Map');
    expect(resolveQuickSwitcherModal('2')).toBe('Box');
    expect(resolveQuickSwitcherModal('3')).toBe('Inventory');
    expect(resolveQuickSwitcherModal('4')).toBe('Shop');
    expect(resolveQuickSwitcherModal('5')).toBe('Daycare');
    expect(resolveQuickSwitcherModal('6')).toBe('Pokedex');
    expect(resolveQuickSwitcherModal('9')).toBeNull();
  });
});
