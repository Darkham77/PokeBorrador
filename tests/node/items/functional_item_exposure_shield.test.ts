/**
 * @file functional_item_exposure_shield.test.ts
 * @description Permanent automated shield ensuring zero dead, deferred-craft,
 * or disabled-species items are exposed in shops or archaeology drops.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { describe, it } from 'vite-plus/test';

import { SHOP_ITEMS, type ItemId } from '@/data/inventory/items';
import { isItemFunctionallyActive } from '@/logic/items/itemCapabilityGuard';

describe('Functional Item Exposure Shield (Plan 03)', () => {
  it('ensures every item exposed in Normal, BC, or War shop is functionally active', () => {
    const violations: string[] = [];

    for (const item of SHOP_ITEMS) {
      const isExposed =
        item.showInNormalShop === true || item.showInBCShop === true || item.showInWarShop === true;
      if (!isExposed) continue;

      const status = isItemFunctionallyActive(item.id);
      if (!status.active) {
        violations.push(`${item.id} (${item.name}): ${status.reason || 'inactive'}`);
      }
    }

    assert.equal(
      violations.length,
      0,
      `Found ${violations.length} inactive/deferred items exposed in shops:\n${violations.join('\n')}`
    );
  });

  it('ensures archaeology reward tables only drop functionally active items or sellable treasures', () => {
    const helperPath = path.resolve(process.cwd(), 'src/logic/utils/archaeologyHelpers.ts');
    const source = fs.readFileSync(helperPath, 'utf-8');

    const idMatches = new Set<string>();
    for (const match of source.matchAll(/id:\s*'([a-z0-9]+)'/g)) {
      idMatches.add(match[1]!);
    }
    const stoneBlockMatch = source.match(/ARCHAEOLOGY_STONE_REWARDS\s*=\s*\[([\s\S]*?)\]/);
    if (stoneBlockMatch) {
      for (const match of stoneBlockMatch[1]!.matchAll(/'([a-z0-9]+)'/g)) {
        idMatches.add(match[1]!);
      }
    }

    const violations: string[] = [];
    for (const id of idMatches) {
      const status = isItemFunctionallyActive(id as ItemId);
      if (!status.active) {
        violations.push(`${id}: ${status.reason || 'inactive'}`);
      }
    }

    assert.equal(
      violations.length,
      0,
      `Found ${violations.length} inactive items in archaeologyHelpers.ts:\n${violations.join('\n')}`
    );
  });
});
