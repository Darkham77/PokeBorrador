import { describe, expect, it } from 'vite-plus/test';

import { evaluateKantoEdgeGate } from '@/logic/adventure/routeGateEvaluator';
import type { AdventureHmId, KantoKeyItemId, KantoStoryFlagId } from '@/types/world/adventure';

describe('Slice 4 - Kanto routeGateEvaluator & deferred-gate policy', () => {
  const emptyCtx = {
    badgeCount: 0,
    ownedHms: new Set<AdventureHmId>(),
    ownedKeyItems: new Set<KantoKeyItemId>(),
    storyFlags: new Set<KantoStoryFlagId>()
  };

  it('always enforces canonical badge gates regardless of deferred flag', () => {
    const res = evaluateKantoEdgeGate(
      { requiredMinBadges: 8 },
      { ...emptyCtx, enforceDeferredGates: false }
    );
    expect(res.allowed).toBe(false);
    expect(res.deferredBypass).toBe(false);
  });

  it('enforces HM, key item, and story flag gates by default now that all Kanto quests are live', () => {
    const res = evaluateKantoEdgeGate(
      { requiredHm: 'surf', requiredKeyItem: 'pokeflute', requiredStoryFlag: 'snorlax_awake' },
      { ...emptyCtx, enforceDeferredGates: false }
    );
    expect(res.allowed).toBe(false);
    expect(res.deferredBypass).toBe(false);
  });

  it('strictly blocks missing HM, key item, and story flag gates when enforceDeferredGates is true', () => {
    expect(
      evaluateKantoEdgeGate({ requiredHm: 'cut' }, { ...emptyCtx, enforceDeferredGates: true })
        .allowed
    ).toBe(false);

    expect(
      evaluateKantoEdgeGate(
        { requiredKeyItem: 'silph_scope' },
        { ...emptyCtx, enforceDeferredGates: true }
      ).allowed
    ).toBe(false);

    expect(
      evaluateKantoEdgeGate(
        { requiredStoryFlag: 'snorlax_awake' },
        { ...emptyCtx, enforceDeferredGates: true }
      ).allowed
    ).toBe(false);
  });

  it('passes strict evaluation when the player owns all required items and flags', () => {
    const res = evaluateKantoEdgeGate(
      {
        requiredMinBadges: 4,
        requiredHm: 'surf',
        requiredKeyItem: 'pokeflute',
        requiredStoryFlag: 'snorlax_awake'
      },
      {
        badgeCount: 5,
        ownedHms: new Set<AdventureHmId>(['surf']),
        ownedKeyItems: new Set<KantoKeyItemId>(['pokeflute']),
        storyFlags: new Set<KantoStoryFlagId>(['snorlax_awake']),
        enforceDeferredGates: true
      }
    );
    expect(res).toEqual({ allowed: true, deferredBypass: false, reason: null });
  });
});
