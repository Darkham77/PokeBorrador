import { describe, expect, it } from 'vite-plus/test';

import { KANTO_GAUNTLETS } from '@/data/world/kantoGauntlets';
import { KANTO_QUESTS } from '@/data/world/kantoQuests';
import { STATIC_OVERWORLD_ENCOUNTERS } from '@/data/world/staticEncounters';
import {
  QUEST_IDS_BY_GAUNTLET_ID,
  QUEST_IDS_BY_STATIC_ENCOUNTER_ID,
  applyKantoQuestCompletion,
  evaluateAutomaticKantoMilestones,
  resolveBuildingQuestCandidates,
  resolveGateObstacleQuestMatch
} from '@/logic/adventure/kantoQuestEngine';
import { evaluateRouteGate } from '@/logic/adventure/routeGateEvaluator';
import {
  EMPTY_KANTO_PROGRESS,
  KANTO_QUEST_IDS,
  type AdventureHmId,
  type GauntletId,
  type KantoKeyItemId,
  type KantoProgressState,
  type KantoStoryFlagId,
  type StaticEncounterId
} from '@/types/world/adventure';
import type {
  AdventureGateContext,
  RouteGateKeyItemId,
  RouteGateRule,
  RouteGateStoryFlagId
} from '@/types/world/routeGateTypes';

import { OFFICIAL_KANTO_METADATA } from '../../../test_aventura/data/map/officialKantoMetadata.ts';

function collectAllKantoBuildings() {
  const result: Array<{
    id: string;
    type: string;
    nodeId: string;
    gates: RouteGateRule[];
  }> = [];
  for (const s of OFFICIAL_KANTO_METADATA.settlements) {
    for (const b of s.buildings) {
      const gates: RouteGateRule[] = [];
      if (b.gate) gates.push(b.gate);
      const typeGate = s.buildingGates?.[b.type];
      if (typeGate) gates.push(typeGate);
      result.push({ id: b.id, type: b.type, nodeId: s.id, gates });
    }
  }
  for (const l of OFFICIAL_KANTO_METADATA.roadsideLandmarks) {
    if (l.building) {
      const gates: RouteGateRule[] = [];
      if (l.building.gate) gates.push(l.building.gate);
      if (l.gate) gates.push(l.gate);
      result.push({
        id: l.building.id,
        type: l.building.type,
        nodeId: l.connectedNodeId,
        gates
      });
    }
  }
  return result;
}

function buildGateContext(
  progress: KantoProgressState,
  badgeCount: number,
  hasChampionTitle: boolean
): AdventureGateContext {
  const hms = new Set(progress.hms);
  const keys = new Set(progress.keyItems);
  const flags = new Set(progress.storyFlags);
  const clearedStatic = new Set(progress.clearedStaticEncounters ?? []);

  const mappedKeys = new Set<RouteGateKeyItemId>();
  if (keys.has('fishing_rod')) mappedKeys.add('cana_pescar');
  if (keys.has('pokeflute')) mappedKeys.add('pokeflauta');
  if (keys.has('ss_anne_ticket')) mappedKeys.add('ticket_ss_anne');
  if (keys.has('silph_scope')) mappedKeys.add('silph_scope');
  if (keys.has('safari_pass')) mappedKeys.add('pase_safari');
  if (keys.has('secret_key')) mappedKeys.add('llave_secreta');
  if (keys.has('card_key')) mappedKeys.add('tarjeta_magnetica');

  const mappedFlags = new Set<RouteGateStoryFlagId>();
  if (flags.has('silph_co_cleared')) mappedFlags.add('silph_co_liberada');
  if (flags.has('pokemon_tower_cleared')) mappedFlags.add('torre_pokemon_libre');
  if (flags.has('saffron_guard_drink')) mappedFlags.add('guardia_azafran_agua');
  if (flags.has('league_unlocked')) mappedFlags.add('liga_desbloqueada');
  if (hasChampionTitle) mappedFlags.add('campeon_kanto');
  for (const id of clearedStatic) {
    mappedFlags.add(STATIC_OVERWORLD_ENCOUNTERS[id].routeGateStoryFlag);
  }

  return {
    inventory: {
      Corte: hms.has('cut'),
      Surf: hms.has('surf'),
      Fuerza: hms.has('strength'),
      Torbellino: false,
      Cascada: false,
      Flauta: keys.has('pokeflute'),
      Medallas: badgeCount >= 8,
      Vuelo: false,
      Bicicleta: hms.has('bicycle')
    },
    badgeCount,
    keyItems: mappedKeys,
    storyFlags: mappedFlags,
    dayPhase: 'day'
  };
}

describe('Kanto Quest Contract Validator', () => {
  const allBuildings = collectAllKantoBuildings();

  it('every building quest trigger matches at least one real Kanto building', () => {
    for (const qid of KANTO_QUEST_IDS) {
      const quest = KANTO_QUESTS[qid];
      if (quest.trigger.kind !== 'building') continue;
      const matches = allBuildings.filter((b) =>
        resolveBuildingQuestCandidates(b.id).includes(qid)
      );
      expect(matches.length, `Quest ${qid} has no matching building`).toBeGreaterThan(0);
    }
  });

  it('no building gate blocks the key item or story flag that the same building grants', () => {
    const keyMap: Partial<Record<KantoKeyItemId, RouteGateKeyItemId>> = {
      fishing_rod: 'cana_pescar',
      pokeflute: 'pokeflauta',
      ss_anne_ticket: 'ticket_ss_anne',
      silph_scope: 'silph_scope',
      safari_pass: 'pase_safari',
      secret_key: 'llave_secreta',
      card_key: 'tarjeta_magnetica'
    };
    const flagMap: Partial<Record<KantoStoryFlagId, RouteGateStoryFlagId>> = {
      saffron_guard_drink: 'guardia_azafran_agua',
      pokemon_tower_cleared: 'torre_pokemon_libre',
      silph_co_cleared: 'silph_co_liberada',
      league_unlocked: 'liga_desbloqueada'
    };

    for (const qid of KANTO_QUEST_IDS) {
      const quest = KANTO_QUESTS[qid];
      if (quest.trigger.kind !== 'building') continue;
      const grantedKeys = new Set(
        (quest.reward.keyItems ?? []).map((k) => keyMap[k]).filter(Boolean)
      );
      const grantedFlags = new Set(
        (quest.reward.storyFlags ?? []).map((f) => flagMap[f]).filter(Boolean)
      );
      const matchingBuildings = allBuildings.filter((b) =>
        resolveBuildingQuestCandidates(b.id).includes(qid)
      );
      for (const b of matchingBuildings) {
        for (const gate of b.gates) {
          for (const cond of gate.conditions) {
            if (cond.kind === 'item') {
              expect(
                grantedKeys.has(cond.itemId),
                `Circular gate on ${b.id}: requires ${cond.itemId} which quest ${qid} grants`
              ).toBe(false);
            }
            if (cond.kind === 'story_flag') {
              expect(
                grantedFlags.has(cond.flagId),
                `Circular gate on ${b.id}: requires ${cond.flagId} which quest ${qid} grants`
              ).toBe(false);
            }
          }
        }
      }
    }
  });

  it('every gate_obstacle quest trigger matches real routes in official Kanto metadata', () => {
    for (const qid of KANTO_QUEST_IDS) {
      const quest = KANTO_QUESTS[qid];
      if (quest.trigger.kind !== 'gate_obstacle') continue;
      const rawMatchers = quest.trigger.edgeIdMatches.filter((m) => !m.startsWith('stitched_'));
      const matched = OFFICIAL_KANTO_METADATA.routes.filter(
        (r) => resolveGateObstacleQuestMatch(r.id)?.questId === qid
      );
      expect(matched, `Quest ${qid} has no matching route edge`).toHaveLength(rawMatchers.length);
    }
  });
});

describe('Kanto Full Progression BFS Simulator (Pallet -> Indigo Plateau & Cerulean Cave)', () => {
  it('reaches all 8 badges, all HMs, all key items, Indigo Plateau, and Cerulean Cave without cheats', () => {
    const allBuildings = collectAllKantoBuildings();
    const gymsEarned = new Set<string>();
    const hasShops = { value: false };
    let progress: KantoProgressState = { ...EMPTY_KANTO_PROGRESS };

    const adjacency = new Map<string, Array<{ to: string; id: string; gate?: RouteGateRule }>>();
    const addEdge = (from: string, to: string, id: string, gate?: RouteGateRule) => {
      const list = adjacency.get(from) ?? [];
      list.push({ to, id, gate });
      adjacency.set(from, list);
      const rev = adjacency.get(to) ?? [];
      rev.push({ to: from, id, gate });
      adjacency.set(to, rev);
    };

    for (const l of OFFICIAL_KANTO_METADATA.roadsideLandmarks) {
      addEdge(l.id, l.connectedNodeId, `landmark_${l.id}`);
    }
    for (const r of OFFICIAL_KANTO_METADATA.routes) {
      addEdge(r.fromId, r.toId, r.id, r.gate);
    }
    for (const u of OFFICIAL_KANTO_METADATA.undergroundPairs) {
      addEdge(u.fromPortalId, u.toPortalId, u.pairId);
    }
    for (const p of OFFICIAL_KANTO_METADATA.undergroundPortals) {
      addEdge(p.id, p.hostJunctionId, `portal_${p.id}`);
    }
    for (const c of OFFICIAL_KANTO_METADATA.caves) {
      if (c.exit) {
        addEdge(c.entry.id, c.exit.id, c.id, c.gate);
      }
    }

    const canEnterGauntlet = (gid: GauntletId, hasChampionTitle = false): boolean => {
      const def = KANTO_GAUNTLETS[gid];
      if ((progress.completedGauntlets ?? []).includes(gid)) return false;
      if (def.requirements.requiredChampionTitle && !hasChampionTitle) return false;
      for (const hm of def.requirements.hms ?? []) {
        if (!progress.hms.includes(hm)) return false;
      }
      for (const ki of def.requirements.keyItems ?? []) {
        if (!progress.keyItems.includes(ki)) return false;
      }
      for (const fl of def.requirements.storyFlags ?? []) {
        if (!progress.storyFlags.includes(fl)) return false;
      }
      return true;
    };

    const completeGauntlet = (gid: GauntletId) => {
      const r = KANTO_GAUNTLETS[gid].reward;
      const linked = QUEST_IDS_BY_GAUNTLET_ID[gid];
      progress = {
        ...progress,
        hms: [...new Set([...progress.hms, ...(r.hms ?? [])])],
        keyItems: [...new Set([...progress.keyItems, ...(r.keyItems ?? [])])],
        storyFlags: [...new Set([...progress.storyFlags, ...(r.storyFlags ?? [])])],
        completedQuests: [...new Set([...progress.completedQuests, ...linked])],
        completedGauntlets: [...new Set([...(progress.completedGauntlets ?? []), gid])]
      };
    };

    let changed = true;
    let reachable = new Set<string>();
    let iterations = 0;

    while (changed && iterations < 50) {
      iterations += 1;
      changed = false;
      const hasChampionTitle = reachable.has('indigo_plateau') && gymsEarned.size >= 8;
      const gateCtx = buildGateContext(progress, gymsEarned.size, hasChampionTitle);

      // BFS from pallet
      reachable = new Set<string>(['pallet']);
      const queue = ['pallet'];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        for (const edge of adjacency.get(cur) ?? []) {
          if (reachable.has(edge.to)) continue;
          if (!evaluateRouteGate(edge.gate, gateCtx).allowed) continue;
          reachable.add(edge.to);
          queue.push(edge.to);
        }
      }

      // Check shops for drinks
      for (const b of allBuildings) {
        if (reachable.has(b.nodeId) && (b.type === 'pokemart' || b.type === 'dept_store')) {
          hasShops.value = true;
        }
      }

      const evalCtx = () => ({
        progress,
        badgeCount: gymsEarned.size,
        pokedexCount: reachable.size >= 5 ? 10 : 1,
        money: 0,
        defeatedGyms: [...gymsEarned].map((bid) => bid.replace(/_gym$/, '')),
        hasChampionTitle: reachable.has('indigo_plateau') && gymsEarned.size >= 8,
        drinkCounts: hasShops.value ? { freshwater: 1 } : {}
      });

      // Automatic milestones
      const milestone = evaluateAutomaticKantoMilestones(evalCtx());
      if (milestone) {
        progress = milestone.nextProgress;
        changed = true;
      }

      // Building interactions (to fixed point)
      for (const b of allBuildings) {
        if (!reachable.has(b.nodeId)) continue;
        const gateAllowed = b.gates.every((g) => evaluateRouteGate(g, gateCtx).allowed);
        if (!gateAllowed) continue;

        if (b.type === 'gym' && !gymsEarned.has(b.id)) {
          gymsEarned.add(b.id);
          changed = true;
        }

        const candidates = resolveBuildingQuestCandidates(b.id);
        for (const qid of candidates) {
          const out = applyKantoQuestCompletion(qid, evalCtx());
          if (out) {
            progress = out.nextProgress;
            changed = true;
          }
        }
      }

      // Gate obstacle quests (e.g., Saffron guard drink)
      for (const r of OFFICIAL_KANTO_METADATA.routes) {
        const match = resolveGateObstacleQuestMatch(r.id);
        if (!match) continue;
        const near = reachable.has(r.fromId) || reachable.has(r.toId);
        if (!near) continue;
        const out = applyKantoQuestCompletion(match.questId, evalCtx());
        if (out) {
          progress = out.nextProgress;
          changed = true;
        }
      }

      // Gauntlets reachable from towns/landmarks
      const gauntletNodes: ReadonlyArray<{ gid: GauntletId; nodeId: string }> = [
        { gid: 'ss_anne', nodeId: 'vermilion' },
        { gid: 'celadon_game_corner', nodeId: 'celadon' },
        { gid: 'pokemon_tower', nodeId: 'lavender' },
        { gid: 'silph_co', nodeId: 'saffron' },
        { gid: 'cinnabar_mansion', nodeId: 'cinnabar' },
        { gid: 'cerulean_cave_boss', nodeId: 'cerulean' }
      ];
      for (const { gid, nodeId } of gauntletNodes) {
        if (reachable.has(nodeId) && canEnterGauntlet(gid, hasChampionTitle)) {
          completeGauntlet(gid);
          changed = true;
        }
      }

      // Static encounters (Snorlax R12 / R16)
      const staticNodes: ReadonlyArray<{ id: StaticEncounterId; nodeId: string }> = [
        { id: 'snorlax_r12', nodeId: 'junction_r11_r12' },
        { id: 'snorlax_r16', nodeId: 'junction_r16_east' }
      ];
      for (const { id, nodeId } of staticNodes) {
        if (
          reachable.has(nodeId) &&
          !(progress.clearedStaticEncounters ?? []).includes(id) &&
          progress.keyItems.includes(STATIC_OVERWORLD_ENCOUNTERS[id].requiredKeyItem)
        ) {
          const linked = QUEST_IDS_BY_STATIC_ENCOUNTER_ID[id];
          progress = {
            ...progress,
            clearedStaticEncounters: [...(progress.clearedStaticEncounters ?? []), id],
            completedQuests: [...new Set([...progress.completedQuests, ...linked])]
          };
          changed = true;
        }
      }
    }

    expect(
      gymsEarned.size,
      `reachable=${[...reachable].join(',')} gyms=${[...gymsEarned].join(',')} hms=${progress.hms.join(',')} keys=${progress.keyItems.join(',')} flags=${progress.storyFlags.join(',')} quests=${progress.completedQuests.join(',')}`
    ).toBe(8);
    expect(reachable.has('indigo_plateau')).toBe(true);
    expect(reachable.has('cerulean_cave')).toBe(true);
    const expectedHms: AdventureHmId[] = ['cut', 'surf', 'strength', 'flash', 'fly', 'bicycle'];
    for (const hm of expectedHms) {
      expect(progress.hms, `Missing HM ${hm}`).toContain(hm);
    }
    const expectedKeys: KantoKeyItemId[] = [
      'fishing_rod',
      'pokeflute',
      'ss_anne_ticket',
      'silph_scope',
      'safari_pass',
      'secret_key',
      'card_key'
    ];
    for (const ki of expectedKeys) {
      expect(progress.keyItems, `Missing key item ${ki}`).toContain(ki);
    }
    expect(progress.completedQuests).toHaveLength(KANTO_QUEST_IDS.length);
  });
});
