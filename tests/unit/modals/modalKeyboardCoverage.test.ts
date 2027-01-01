import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import { MODAL_KEYBOARD_COVERAGE } from '@/logic/modals/keyboardCoverage';
import { MODAL_REGISTRY, type ModalRegistryKey } from '@/logic/modals/registry';
import {
  DEFAULT_KEYBINDS,
  KEYBIND_ACTION_CONTEXT,
  KEYBIND_ACTION_IDS,
  KEYBIND_ACTION_LABELS
} from '@/types/ui/hudLayout';

describe('Modal & Keybind Keyboard Coverage Contract', () => {
  it('registers every MODAL_REGISTRY key in MODAL_KEYBOARD_COVERAGE', () => {
    const registryKeys = Object.keys(MODAL_REGISTRY).toSorted();
    const coverageKeys = Object.keys(MODAL_KEYBOARD_COVERAGE).toSorted();
    expect(coverageKeys).toEqual(registryKeys);
  });

  it('verifies every supported modal file wires useKeyboardRouter or useGridKeyboardNav', () => {
    const entries = Object.entries(MODAL_KEYBOARD_COVERAGE) as Array<
      [ModalRegistryKey, (typeof MODAL_KEYBOARD_COVERAGE)[ModalRegistryKey]]
    >;

    // BaseModal itself must mount universal spatial keyboard navigation
    const baseModalPath = path.resolve(process.cwd(), 'src/components/common/BaseModal.vue');
    expect(fs.readFileSync(baseModalPath, 'utf-8')).toContain('useModalSpatialNav');

    // KantoMmoViewModal must host its views inside BaseModal
    const hostedModalPath = path.resolve(
      process.cwd(),
      'src/views/adventure/KantoMmoViewModal.vue'
    );
    expect(fs.readFileSync(hostedModalPath, 'utf-8')).toContain('BaseModal');

    for (const [modalName, entry] of entries) {
      expect(entry.status, `${modalName} must be supported (no exempt modals allowed)`).toBe(
        'supported'
      );

      const absPath = path.resolve(process.cwd(), entry.file);
      expect(fs.existsSync(absPath), `Missing file for ${modalName}: ${entry.file}`).toBe(true);
      const source = fs.readFileSync(absPath, 'utf-8');
      if (entry.via === 'BaseModal') {
        expect(
          source,
          `${modalName} (${entry.file}) is marked via BaseModal but does not import/use BaseModal`
        ).toContain('BaseModal');
      } else {
        const hasKeyboardHook =
          source.includes('useKeyboardRouter') ||
          source.includes('useGridKeyboardNav') ||
          source.includes('useShopKeyboardNav') ||
          source.includes('useModalChromeKeyboard') ||
          source.includes('useModalSpatialNav');
        expect(
          hasKeyboardHook,
          `${modalName} (${entry.file}) is marked via custom but does not wire a keyboard composable`
        ).toBe(true);
      }
    }
  });

  it('ensures every KEYBIND_ACTION_ID has default key, label, and context', () => {
    for (const id of KEYBIND_ACTION_IDS) {
      expect(DEFAULT_KEYBINDS[id].length).toBeGreaterThan(0);
      expect(KEYBIND_ACTION_LABELS[id].length).toBeGreaterThan(0);
      expect(['global', 'overworld', 'battle']).toContain(KEYBIND_ACTION_CONTEXT[id]);
    }
  });

  it('guarantees all core battle, system, and shop modals are marked supported', () => {
    const requiredSupported: readonly ModalRegistryKey[] = [
      'BattleSwitch',
      'PokemonSelection',
      'Inventory',
      'MoveLearning',
      'Evolution',
      'HatchAnimation',
      'Confirm',
      'Prompt',
      'PokemonCenter',
      'HealOverlay',
      'Shop',
      'BCShop',
      'ReputationShop',
      'WarShop'
    ];
    for (const modalKey of requiredSupported) {
      expect(MODAL_KEYBOARD_COVERAGE[modalKey].status).toBe('supported');
    }
  });
});
