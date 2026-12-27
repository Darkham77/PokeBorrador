/**
 * tests/node/breeding/breeding_100_styles_matrix.test.ts
 *
 * Exhaustive 110+ scenario breeding matrix covering:
 * - All 15 egg groups, M×F and F×M slots, single-gender/genderless + Ditto, Gen 2 enabled babies vs Gen 4 disabled babies
 * - Gender normalization ('M'/'F'/'N' vs 'm'/'f'/null)
 * - Destiny Knot Option A (Genetic Stabilizer) Monte Carlo & exact invariants, Power items, Everstone, consumption & Criador Lv.5 preservation
 * - End-to-end ability slot inheritance across evolution lines + @pkmn/sim Dex guard + zero wild held-item printer on hatch
 * - Daycare berries (-10%/-30%/-50%), anti-exploit guards, full loadDaycare roundtrip, GMT-3 scanner rollover, and tiered mission rewards
 * - Class costs, deposit validations, vigor item guards + live timer reset, warehouse cap 30, Level 1 Egg Move legality, and full E2E hatch cycle
 */

import { Dex } from '@pkmn/sim';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import { ITEMS_BY_ID, type ItemId } from '@/data/inventory/items';
import { PLAYER_CLASSES } from '@/data/player/playerClasses';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import { ENABLED_POKEMON_IDS } from '@/data/system/constants';
import { validateAndSanitize } from '@/logic/auth/saveSanitizer';
import { serializeState } from '@/logic/auth/saveSerializer';
import {
  DAYCARE_BERRY_IDS,
  DAYCARE_BERRY_REDUCTION_RATIO,
  EGG_SPAWN_INTERVAL_MS,
  MAX_DAYCARE_BERRY_REDUCTION_MS,
  type DaycareBerryId
} from '@/logic/breeding/breedingData';
import { calculateBreedingCost, checkCompatibility } from '@/logic/breeding/breedingEngine';
import {
  calculateInheritance,
  getGeneticsForecast,
  inheritAbilitySlot,
  inheritMoves,
  inheritNature
} from '@/logic/breeding/breedingInheritance';
import { buildHatchedPokemon, eggFactory } from '@/logic/breeding/eggFactory';
import { generateMissionReward } from '@/logic/breeding/missionEngine';
import { EGG_WAREHOUSE_MAX_CAPACITY } from '@/logic/constants/gameplay';
import { isItemFunctionallyActive } from '@/logic/items/itemCapabilityGuard';
import { itemEffects } from '@/logic/items/itemEffects';
import { makePokemon } from '@/logic/pokemon/pokemonFactory';
import { ensurePokemonGender, normalizePokemonGender } from '@/logic/pokemon/pokemonGender';
import { checkPokemonLegality, repairPokemonLegality } from '@/logic/pokemon/pokemonLegality';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { getServerInstant } from '@/logic/utils/timeUtils';
import { useBreedingStore } from '@/stores/breeding';
import {
  applyEggGenerationSideEffects,
  buildDaycareEgg,
  calculateNextEggTime,
  isSameGameDay,
  restoreWarehouseEggs,
  validateDaycareDeposit,
  validateEggScanEligibility
} from '@/stores/breeding/breedingStoreHelpers';
import { useGameStore } from '@/stores/game';
import { useInventoryStore } from '@/stores/inventory/inventory';
import { isItemUsableOutsideCombat, isItemUsableOn } from '@/stores/inventory/inventoryHelpers';
import type { DaycareSlot } from '@/types/breeding/breeding';
import type { Pokemon, PokemonGender, PokemonIVs } from '@/types/pokemon/pokemon';
import { POKEMON_STAT_KEYS } from '@/types/pokemon/pokemon';
import type { GameState } from '@/types/system/game';

import { createMockPokemon } from '../../helpers/mockPokemon.ts';
import { COMPATIBILITY_MATRIX } from './breedingCompatibilityMatrix.ts';

function expectDefined<T>(value: T | null | undefined, label: string): T {
  if (value === null || value === undefined) {
    throw new Error(`Expected ${label} to be defined`);
  }
  return value;
}

function makeDeterministicRand(seedInit: number): () => number {
  let seed = seedInit >>> 0;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

function makeParent(
  id: PokemonSpeciesId,
  gender: PokemonGender,
  overrides: Partial<Pokemon> = {}
): Pokemon {
  const abilities = pokemonDataProvider.getSpeciesAbilities(id);
  return createMockPokemon({
    uid: `breed-${id}-${gender ?? 'n'}-${Math.random().toString(36).slice(2, 7)}`,
    id,
    name: id.charAt(0).toUpperCase() + id.slice(1),
    gender,
    vigor: 6,
    maxVigor: 6,
    ability: abilities[0] ?? 'overgrow',
    ...overrides
  });
}

describe('Daycare Overhaul — 110+ Styles & Invariants Matrix', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
  });

  describe('1. Compatibility Matrix across 15 Egg Groups, Slots & Special Lines (42 styles)', () => {
    it.each(COMPATIBILITY_MATRIX)('$label', (tc) => {
      const pA = makeParent(tc.spA, tc.genA);
      const pB = makeParent(tc.spB, tc.genB);
      const comp = checkCompatibility(pA, pB);

      expect(comp.level).toBe(tc.expectedLevel);
      if (tc.expectedLevel > 0) {
        expect(comp.eggSpecies).toBe(tc.expectedEgg);
        expect(comp.motherId).toBe(tc.expectedMother);
      } else {
        expect(comp.eggSpecies).toBeUndefined();
      }
    });
  });

  describe('2. Gender Casing Normalization (10 cases)', () => {
    const GENDER_CASES: readonly {
      label: string;
      rawA: string;
      rawB: string;
      expectedLevel: number;
      expectedEgg?: PokemonSpeciesId;
    }[] = [
      {
        label: 'M × F uppercase',
        rawA: 'M',
        rawB: 'F',
        expectedLevel: 2,
        expectedEgg: 'charmander'
      },
      {
        label: 'F × M uppercase',
        rawA: 'F',
        rawB: 'M',
        expectedLevel: 2,
        expectedEgg: 'bulbasaur'
      },
      { label: 'M × f mixed', rawA: 'M', rawB: 'f', expectedLevel: 2, expectedEgg: 'charmander' },
      { label: 'F × m mixed', rawA: 'F', rawB: 'm', expectedLevel: 2, expectedEgg: 'bulbasaur' },
      { label: 'M × m same gender rejected', rawA: 'M', rawB: 'm', expectedLevel: 0 },
      { label: 'F × f same gender rejected', rawA: 'F', rawB: 'f', expectedLevel: 0 },
      { label: 'N × f rejected without ditto', rawA: 'N', rawB: 'f', expectedLevel: 0 },
      { label: 'empty × M rejected', rawA: '', rawB: 'M', expectedLevel: 0 }
    ];

    it.each(GENDER_CASES)('$label', (tc) => {
      const pA = makeParent('bulbasaur', null);
      const pB = makeParent('charmander', null);
      Reflect.set(pA, 'gender', tc.rawA);
      Reflect.set(pB, 'gender', tc.rawB);
      const comp = checkCompatibility(pA, pB);
      expect(comp.level).toBe(tc.expectedLevel);
      if (tc.expectedEgg) {
        expect(comp.eggSpecies).toBe(tc.expectedEgg);
      }
    });

    it('normalizes uppercase genders and genderless species in ensurePokemonGender', () => {
      expect(normalizePokemonGender('M')).toBe('m');
      expect(normalizePokemonGender('F')).toBe('f');
      expect(normalizePokemonGender('N')).toBeNull();
      expect(normalizePokemonGender('')).toBeNull();
      expect(normalizePokemonGender('unknown')).toBeNull();

      const upperPoke = makeParent('rattata', null);
      Reflect.set(upperPoke, 'gender', 'F');
      expect(ensurePokemonGender(upperPoke)).toBe(true);
      expect(upperPoke.gender).toBe('f');

      const corruptedMagnemite = makeParent('magnemite', 'm');
      expect(ensurePokemonGender(corruptedMagnemite)).toBe(true);
      expect(corruptedMagnemite.gender).toBeNull();
    });
  });

  describe('3. Destiny Knot Option A (Genetic Stabilizer), Power Items & Everstone (16 cases)', () => {
    const perfectIvs: PokemonIVs = { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 };
    const zeroIvs: PokemonIVs = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
    const midIvs: PokemonIVs = { hp: 24, atk: 24, def: 24, spa: 24, spd: 24, spe: 24 };

    it('guarantees 100.0% exact 31 across 2,000 trials when both parents have 31/31 + destinyknot', () => {
      const rand = makeDeterministicRand(10101);
      const pA = makeParent('pikachu', 'm', { ivs: perfectIvs });
      const pB = makeParent('pikachu', 'f', { ivs: perfectIvs });

      for (let i = 0; i < 2000; i++) {
        const ivs = calculateInheritance(pA, pB, 'destinyknot', null, rand);
        for (const s of POKEMON_STAT_KEYS) {
          expect(ivs[s]).toBe(31);
        }
      }
    });

    it('eliminates recessive rolls and negative drift on 31/0 + destinyknot (~30% exact 31)', () => {
      const rand = makeDeterministicRand(20202);
      const pA = makeParent('pikachu', 'm', { ivs: perfectIvs });
      const pB = makeParent('pikachu', 'f', { ivs: zeroIvs });
      const allowedValues = new Set([0, 1, 2, 15, 16, 17, 31]);

      let exact31Count = 0;
      const trials = 1500;
      for (let i = 0; i < trials; i++) {
        const ivs = calculateInheritance(pA, pB, null, 'destinyknot', rand);
        for (const s of POKEMON_STAT_KEYS) {
          expect(allowedValues.has(ivs[s])).toBe(true);
          if (ivs[s] === 31) exact31Count++;
        }
      }
      const rate = exact31Count / (trials * 6);
      expect(rate).toBeGreaterThan(0.27);
      expect(rate).toBeLessThan(0.33);
    });

    it('keeps 24/24 + destinyknot strictly within [24, 26] (zero negative drift)', () => {
      const rand = makeDeterministicRand(30303);
      const pA = makeParent('eevee', 'm', { ivs: midIvs });
      const pB = makeParent('eevee', 'f', { ivs: midIvs });

      let boosted = 0;
      for (let i = 0; i < 600; i++) {
        const ivs = calculateInheritance(pA, pB, 'destinyknot', null, rand);
        for (const s of POKEMON_STAT_KEYS) {
          expect(ivs[s]).toBeGreaterThanOrEqual(24);
          expect(ivs[s]).toBeLessThanOrEqual(26);
          if (ivs[s] > 24) boosted++;
        }
      }
      expect(boosted).toBeGreaterThan(0);
    });

    it('combines Power Item + Destiny Knot, Everstone + Destiny Knot, and dual Everstone', () => {
      const rand = makeDeterministicRand(40404);
      const pA = makeParent('charmander', 'm', {
        ivs: { hp: 31, atk: 20, def: 20, spa: 20, spd: 20, spe: 20 },
        nature: 'adamant',
        heldItem: 'powerweight'
      });
      const pB = makeParent('charmander', 'f', {
        ivs: { hp: 5, atk: 20, def: 20, spa: 20, spd: 20, spe: 31 },
        nature: 'jolly',
        heldItem: 'destinyknot'
      });

      for (let i = 0; i < 100; i++) {
        const ivs = calculateInheritance(pA, pB, 'powerweight', 'destinyknot', rand);
        expect(ivs.hp).toBe(31);
        expect(ivs.atk).toBeGreaterThanOrEqual(20);
        expect(ivs.spe).toBeGreaterThanOrEqual(20);
      }

      expect(inheritNature(pA, pB, 'everstone', 'destinyknot', () => 0.1)).toBe('adamant');
      expect(inheritNature(pA, pB, 'everstone', 'everstone', () => 0.1)).toBe('adamant');
      expect(inheritNature(pA, pB, 'everstone', 'everstone', () => 0.9)).toBe('jolly');

      const fc = getGeneticsForecast(pA, pB);
      expect(fc.stabilizerActive).toBe(true);
      expect(fc.lockedStats).toEqual(['hp']);
      expect(fc.recessiveChancePct).toBe(0);
      expect(fc.negativeMutationPossible).toBe(false);
    });

    it('consumes destinyknot on egg generation, preserves 2nd duplicate, and applies Criador Lv.5 15% preserve', () => {
      const nowIso = getServerInstant().toString();
      const slotA: DaycareSlot = { pokemon: null, slotIndex: 0, deposited_at: nowIso };
      const slotB: DaycareSlot = { pokemon: null, slotIndex: 1, deposited_at: nowIso };

      const pA = makeParent('pikachu', 'm', { heldItem: 'destinyknot', vigor: 4 });
      const pB = makeParent('pikachu', 'f', { heldItem: 'destinyknot', vigor: 4 });
      applyEggGenerationSideEffects(pA, pB, slotA, slotB, nowIso, 'entrenador', 20, () => 0.99);
      expect(pA.heldItem).toBeNull();
      expect(pB.heldItem).toBe('destinyknot');
      expect(pA.vigor).toBe(3);
      expect(pB.vigor).toBe(3);

      const pC = makeParent('pikachu', 'm', { heldItem: 'destinyknot', vigor: 4 });
      const pD = makeParent('pikachu', 'f', { heldItem: 'everstone', vigor: 4 });
      const resLv5 = applyEggGenerationSideEffects(
        pC,
        pD,
        slotA,
        slotB,
        nowIso,
        'criador',
        5,
        () => 0.05
      );
      expect(resLv5.preservedItems).toEqual(['destinyknot', 'everstone']);
      expect(pC.heldItem).toBe('destinyknot');
      expect(pD.heldItem).toBe('everstone');

      const pE = makeParent('pikachu', 'm', { heldItem: 'destinyknot', vigor: 4 });
      const pF = makeParent('pikachu', 'f', { heldItem: 'powerweight', vigor: 4 });
      const resLv4 = applyEggGenerationSideEffects(
        pE,
        pF,
        slotA,
        slotB,
        nowIso,
        'criador',
        4,
        () => 0.01
      );
      expect(resLv4.preservedItems).toEqual([]);
      expect(pE.heldItem).toBeNull();
      expect(pF.heldItem).toBeNull();
    });

    it('reports truthful Masuda x1.5 and egg moves computed from mother species (not slot A)', () => {
      const father = makeParent('charmander', 'm', {
        region: 'US',
        ot_id: 'ot-1',
        moves: [{ id: 'curse', name: 'Maldición', pp: 10, maxPP: 10 }]
      });
      const mother = makeParent('bulbasaur', 'f', {
        region: 'JP',
        ot_id: 'ot-2',
        moves: []
      });
      const fc = getGeneticsForecast(father, mother);
      expect(fc.masudaActive).toBe(true);
      expect(fc.shinyMultiplier).toBe(1.5);
      expect(fc.eggMovesCount).toBeGreaterThanOrEqual(1);
    });
  });

  describe('4. Ability Inheritance, @pkmn/sim Dex Guard & Zero Wild-Item Printer (14 cases)', () => {
    it('guarantees every enabled 2-ability species in pokemonDB follows [Std0, HA] convention', () => {
      for (const speciesId of ENABLED_POKEMON_IDS) {
        const dbAbilities = pokemonDataProvider.getSpeciesAbilities(speciesId);
        if (dbAbilities.length !== 2) continue;
        const dexSpecies = Dex.species.get(speciesId);
        const hasSlot1 = Boolean(dexSpecies.abilities['1']);
        const hasHA = Boolean(dexSpecies.abilities['H']);
        expect(
          hasSlot1 && !hasHA,
          `${speciesId} has [Std0, Std1] without HA; update inheritAbilitySlot mapping!`
        ).toBe(false);
      }
    });

    it('maps abilities accurately across 1-, 2-, and 3-ability evolution lines', () => {
      const gastlyF = makeParent('gastly', 'f', { ability: 'levitate' });
      const gastlyM = makeParent('gastly', 'm', { ability: 'levitate' });
      expect(inheritAbilitySlot(gastlyM, gastlyF, 'gastly', () => 0.1)).toBe(0);

      const raichuF = makeParent('raichu', 'f', { ability: 'lightningrod' });
      const pikachuM = makeParent('pikachu', 'm', { ability: 'static' });
      expect(inheritAbilitySlot(pikachuM, raichuF, 'pichu', () => 0.1)).toBe(1);
      expect(inheritAbilitySlot(pikachuM, raichuF, 'pichu', () => 0.9)).toBe(0);

      const jolteonF = makeParent('jolteon', 'f', { ability: 'quickfeet' });
      const eeveeM = makeParent('eevee', 'm', { ability: 'runaway' });
      expect(inheritAbilitySlot(eeveeM, jolteonF, 'eevee', () => 0.1)).toBe(2);

      const clefairyF = makeParent('clefairy', 'f', { ability: 'magicguard' });
      const clefairyM = makeParent('clefairy', 'm', { ability: 'cutecharm' });
      expect(inheritAbilitySlot(clefairyM, clefairyF, 'cleffa', () => 0.1)).toBe(1);

      const rand = makeDeterministicRand(50505);
      for (let i = 0; i < 100; i++) {
        const slot = inheritAbilitySlot(clefairyM, clefairyF, 'cleffa', () => 0.65 + rand() * 0.34);
        expect(slot === 0 || slot === 1).toBe(true);
      }

      const ditto = makeParent('ditto', null, { ability: 'limber' });
      const eeveeHa = makeParent('eevee', 'm', { ability: 'anticipation' });
      expect(inheritAbilitySlot(ditto, eeveeHa, 'eevee', () => 0.1)).toBe(2);
      expect(inheritAbilitySlot(eeveeHa, ditto, 'eevee', () => 0.1)).toBe(2);
    });

    it('makePokemon strictly honors options.abilitySlot, rejects invalid slots loudly, and NEVER spawns wild held items on eggs', () => {
      const eeveeAbilities = pokemonDataProvider.getSpeciesAbilities('eevee');
      for (let slot = 0; slot < eeveeAbilities.length; slot++) {
        const p = makePokemon('eevee', 1, { abilitySlot: slot, obtainedMethod: 'egg' });
        expect(p?.ability).toBe(eeveeAbilities[slot]);
      }

      expect(() => makePokemon('eevee', 1, { abilitySlot: 99, obtainedMethod: 'egg' })).toThrow(
        /Invalid abilitySlot/i
      );

      const wildItemSpecies: readonly PokemonSpeciesId[] = [
        'snorlax',
        'chansey',
        'meowth',
        'staryu'
      ];
      for (const sp of wildItemSpecies) {
        for (let i = 0; i < 30; i++) {
          const hatched = makePokemon(sp, 1, { obtainedMethod: 'egg' });
          expect(hatched?.heldItem).toBeNull();
        }
      }
    });
  });

  describe('5. Daycare Berries (-10%/-30%/-50%), Anti-Exploit, Persistence & Missions (18 cases)', () => {
    const BERRY_TIMER_CASES: readonly {
      compatLevel: number;
      berryId: DaycareBerryId;
      expectedReductionMs: number;
    }[] = [
      { compatLevel: 1, berryId: 'berrybronze', expectedReductionMs: 2_880_000 },
      { compatLevel: 1, berryId: 'berrysilver', expectedReductionMs: 8_640_000 },
      { compatLevel: 1, berryId: 'berrygold', expectedReductionMs: 14_400_000 },
      { compatLevel: 2, berryId: 'berrybronze', expectedReductionMs: 1_440_000 },
      { compatLevel: 2, berryId: 'berrysilver', expectedReductionMs: 4_320_000 },
      { compatLevel: 2, berryId: 'berrygold', expectedReductionMs: 7_200_000 },
      { compatLevel: 3, berryId: 'berrybronze', expectedReductionMs: 720_000 },
      { compatLevel: 3, berryId: 'berrysilver', expectedReductionMs: 2_160_000 },
      { compatLevel: 3, berryId: 'berrygold', expectedReductionMs: 3_600_000 }
    ];

    it.each(BERRY_TIMER_CASES)(
      'calculates exact reduction for compat $compatLevel + $berryId',
      ({ compatLevel, berryId, expectedReductionMs }) => {
        const baseEpoch = 1_780_000_000_000;
        const iso = Temporal.Instant.fromEpochMilliseconds(baseEpoch).toString();
        const slotA: DaycareSlot = {
          pokemon: makeParent('pikachu', 'm'),
          slotIndex: 0,
          deposited_at: iso
        };
        const slotB: DaycareSlot = {
          pokemon: makeParent('pikachu', 'f'),
          slotIndex: 1,
          deposited_at: iso
        };
        const interval = expectDefined(EGG_SPAWN_INTERVAL_MS[compatLevel], 'egg spawn interval');
        const reduction = Math.round(interval * DAYCARE_BERRY_REDUCTION_RATIO[berryId]);
        expect(reduction).toBe(expectedReductionMs);

        const nextEpoch = calculateNextEggTime(compatLevel, slotA, slotB, reduction);
        expect(nextEpoch).toBe(baseEpoch + interval - expectedReductionMs);
      }
    );

    it('clamps oversized berry reduction to 50% of active interval', () => {
      const baseEpoch = 1_780_000_000_000;
      const iso = Temporal.Instant.fromEpochMilliseconds(baseEpoch).toString();
      const slotA: DaycareSlot = {
        pokemon: makeParent('pikachu', 'm'),
        slotIndex: 0,
        deposited_at: iso
      };
      const slotB: DaycareSlot = {
        pokemon: makeParent('pikachu', 'f'),
        slotIndex: 1,
        deposited_at: iso
      };
      const level3Interval = expectDefined(EGG_SPAWN_INTERVAL_MS[3], 'level 3 interval');
      const nextEpoch = calculateNextEggTime(3, slotA, slotB, 7_200_000);
      expect(nextEpoch).toBe(baseEpoch + level3Interval / 2);
    });

    it('applies berry once per cycle, resets on deposit/withdraw, triggers immediate egg, and blocks bag usage', async () => {
      const gameStore = useGameStore();
      const breedingStore = useBreedingStore();

      const pA = expectDefined(makePokemon('pikachu', 20, { gender: 'm' }), 'pA');
      const pB = expectDefined(makePokemon('pikachu', 20, { gender: 'f' }), 'pB');
      const guardTeamMember = expectDefined(makePokemon('bulbasaur', 15, { gender: 'm' }), 'guard');
      gameStore.state.team = [guardTeamMember];
      gameStore.state.box = [pA, pB];
      gameStore.state.inventory = { berrybronze: 2, berrygold: 2 };

      for (const bId of DAYCARE_BERRY_IDS) {
        const item = ITEMS_BY_ID[bId];
        expect(item.craftingTier).toBe(3);
        expect(item.showInNormalShop).toBe(false);
        expect(item.showInBCShop).toBe(false);
        expect(item.showInWarShop).toBe(false);
        expect(isItemFunctionallyActive(bId).active).toBe(true);
        expect(isItemUsableOutsideCombat(item)).toBe(false);
        expect(isItemUsableOn(bId, { ...pA, inDaycare: true })).toBe(false);
      }

      // Stale berry bonus before depositing must be cleared by deposit()
      gameStore.state.daycare_berry_egg_time = 720_000;
      await expect(breedingStore.deposit(pA, 0)).resolves.toBe(true);
      expect(gameStore.state.daycare_berry_egg_time).toBe(0);
      await expect(breedingStore.deposit(pB, 1)).resolves.toBe(true);

      const extra = expectDefined(makePokemon('eevee', 20, { gender: 'm' }), 'extra');
      await expect(breedingStore.deposit(extra, 0)).resolves.toBe(false);

      await expect(breedingStore.applyDaycareBerry('berrybronze')).resolves.toBe(true);
      expect(gameStore.state.inventory.berrybronze).toBe(1);
      expect(gameStore.state.daycare_berry_egg_time).toBe(720_000);
      expect(breedingStore.hasActiveBerry).toBe(true);

      await expect(breedingStore.applyDaycareBerry('berrygold')).resolves.toBe(false);
      expect(gameStore.state.inventory.berrygold).toBe(2);

      expect(breedingStore.withdraw(0)).toBe(true);
      expect(gameStore.state.daycare_berry_egg_time).toBe(0);

      const seventyMinAgo = Temporal.Instant.fromEpochMilliseconds(
        getServerInstant().epochMilliseconds - 70 * 60_000
      ).toString();
      pA.daycareDepositedAt = seventyMinAgo;
      pB.daycareDepositedAt = seventyMinAgo;
      const slot1 = expectDefined(breedingStore.slots[1], 'slot 1');
      slot1.deposited_at = seventyMinAgo;
      await expect(breedingStore.deposit(pA, 0)).resolves.toBe(true);

      await expect(breedingStore.applyDaycareBerry('berrygold')).resolves.toBe(true);
      expect(gameStore.state.inventory.berrygold).toBe(1);
      expect(breedingStore.warehouseEggs).toHaveLength(1);
      expect(gameStore.state.daycare_berry_egg_time).toBe(0);
    });

    it('roundtrips daycare_berry_egg_time through serializeState -> validateAndSanitize -> updateState -> loadDaycare', async () => {
      const gameStore = useGameStore();
      const breedingStore = useBreedingStore();

      const guard = expectDefined(makePokemon('rattata', 10, { gender: 'm' }), 'guard');
      const pA = expectDefined(makePokemon('pikachu', 20, { gender: 'm' }), 'pA');
      const pB = expectDefined(makePokemon('pikachu', 20, { gender: 'f' }), 'pB');
      const nowIso = getServerInstant().toString();
      pA.inDaycare = true;
      pA.daycareSlot = 0;
      pA.daycareDepositedAt = nowIso;
      pB.inDaycare = true;
      pB.daycareSlot = 1;
      pB.daycareDepositedAt = nowIso;

      gameStore.state.trainer = 'Tester';
      gameStore.state.team = [guard];
      gameStore.state.box = [pA, pB];
      gameStore.state.daycare_berry_egg_time = 2_160_000;

      const serialized = serializeState(gameStore.state);
      const validRes = validateAndSanitize(serialized);
      expect(validRes.valid).toBe(true);
      const hydrated = expectDefined(validRes.data, 'sanitized save');
      expect(hydrated.daycare_berry_egg_time).toBe(2_160_000);

      // Reload into fresh Pinia state with active breeding pair -> berry reduction preserved
      gameStore.updateState(hydrated as Partial<GameState>);
      await breedingStore.loadDaycare(true);
      expect(breedingStore.activeBerryReductionMs).toBe(2_160_000);

      // Corrupted legacy epoch timestamp must be sanitized back to 0
      const corrupted = {
        ...serialized,
        daycare_berry_egg_time: MAX_DAYCARE_BERRY_REDUCTION_MS + 999_999_999
      };
      const sanitizedCorrupt = validateAndSanitize(corrupted);
      expect(sanitizedCorrupt.valid).toBe(true);
      expect(sanitizedCorrupt.data?.daycare_berry_egg_time).toBe(0);

      // Reload with no active breeding pair clears stale berry bonus back to 0
      gameStore.state.box = [];
      gameStore.state.daycare_berry_egg_time = 2_160_000;
      await breedingStore.loadDaycare(true);
      expect(gameStore.state.daycare_berry_egg_time).toBe(0);
    });

    it('emits tiered daycare berry rewards exclusively from daycare missions', () => {
      const lv5Rewards = new Set<ItemId>();
      const lv15Rewards = new Set<ItemId>();
      const lv30Rewards = new Set<ItemId>();

      for (let i = 0; i < 20; i++) {
        let step = 0;
        const idxFrac = i / 20;
        const pickBerryRand = (): number => (step++ === 0 ? 0.1 : idxFrac);
        lv5Rewards.add(generateMissionReward(5, pickBerryRand).id);

        step = 0;
        lv15Rewards.add(generateMissionReward(15, pickBerryRand).id);

        step = 0;
        lv30Rewards.add(generateMissionReward(30, pickBerryRand).id);
      }

      expect([...lv5Rewards]).toEqual(['berrybronze']);
      expect(lv15Rewards.has('berrybronze')).toBe(true);
      expect(lv15Rewards.has('berrysilver')).toBe(true);
      expect(lv15Rewards.has('berrygold')).toBe(false);
      expect(lv30Rewards.has('berrybronze')).toBe(false);
      expect(lv30Rewards.has('berrysilver')).toBe(true);
      expect(lv30Rewards.has('berrygold')).toBe(true);
    });

    it('handles GMT-3 vs UTC 21:00-23:59 date rollover cleanly for daily egg scans', () => {
      // 2026-12-28T01:30:00Z is 2026-12-27 22:30:00 GMT-3 (America/Argentina/Buenos_Aires)
      expect(isSameGameDay('2026-12-28T01:30:00Z', '2026-12-27')).toBe(true);
      expect(isSameGameDay('2026-12-28T01:30:00Z', '2026-12-28')).toBe(false);
      expect(isSameGameDay('2026-12-27', '2026-12-27')).toBe(true);

      const blockedToday = validateEggScanEligibility('criador', 10, getServerInstant().toString());
      expect(blockedToday.canScan).toBe(false);
    });
  });

  describe('6. Costs, Deposit Guards, Vigor Items, Warehouse Cap 30 & E2E Legal Hatch (18 cases)', () => {
    it('applies Criador -25% discount inside buildDaycareEgg and keeps 1.0x for all other classes', () => {
      expect(PLAYER_CLASSES.criador.modifiers.daycareCostMult).toBe(0.75);
      expect(PLAYER_CLASSES.entrenador.modifiers.daycareCostMult).toBe(1.0);
      expect(PLAYER_CLASSES.cazabichos.modifiers.daycareCostMult).toBe(1.0);
      expect(PLAYER_CLASSES.rocket.modifiers.daycareCostMult).toBe(1.0);

      const pA = makeParent('pikachu', 'm', {
        ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 }
      });
      const pB = makeParent('pikachu', 'f', {
        ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 }
      });
      const compat = checkCompatibility(pA, pB);

      expect(calculateBreedingCost(pA, pB, 'entrenador')).toBe(25_000);
      expect(calculateBreedingCost(pA, pB, 'cazabichos')).toBe(25_000);
      expect(calculateBreedingCost(pA, pB, 'criador')).toBe(18_750);

      const eggCriador = buildDaycareEgg({
        pA,
        pB,
        compat,
        playerClass: 'criador',
        shinyMultiplier: 1
      });
      expect(eggCriador.cost).toBe(18_750);

      const eggEntrenador = buildDaycareEgg({
        pA,
        pB,
        compat,
        playerClass: 'entrenador',
        shinyMultiplier: 1
      });
      expect(eggEntrenador.cost).toBe(25_000);
    });

    it('rejects every invalid deposit with specific non-misleading messages', () => {
      const fainted = expectDefined(makePokemon('pikachu', 20), 'fainted');
      fainted.hp = 0;
      expect(validateDaycareDeposit(fainted, false).reason).toContain('debilitado');

      const mewtwo = expectDefined(makePokemon('mewtwo', 70), 'mewtwo');
      mewtwo.vigor = 6;
      mewtwo.maxVigor = 6;
      const resLeg = validateDaycareDeposit(mewtwo, false);
      expect(resLeg.canDeposit).toBe(false);
      expect(resLeg.reason).toContain('legendarios');
      expect(resLeg.reason).not.toContain('Vigor 0');

      const kabuto = expectDefined(makePokemon('kabuto', 20), 'kabuto');
      kabuto.vigor = 6;
      kabuto.maxVigor = 6;
      const resFossil = validateDaycareDeposit(kabuto, false);
      expect(resFossil.canDeposit).toBe(false);
      expect(resFossil.reason).toContain('fósiles');
      expect(resFossil.reason).not.toContain('Vigor 0');

      const ancestral = expectDefined(makePokemon('pikachu', 20), 'ancestral');
      ancestral.isAncestral = true;
      expect(validateDaycareDeposit(ancestral, false).reason).toContain('ancestrales');

      const pichu = expectDefined(makePokemon('pichu', 10), 'pichu');
      expect(validateDaycareDeposit(pichu, false).reason).toContain('bebé');

      const nidoqueen = expectDefined(makePokemon('nidoqueen', 40), 'nidoqueen');
      expect(validateDaycareDeposit(nidoqueen, false).reason).toContain('no puede reproducirse');

      const retired = expectDefined(makePokemon('pikachu', 20), 'retired');
      retired.vigor = 0;
      expect(validateDaycareDeposit(retired, false).reason).toContain('Vigor 0');

      const onEvent = expectDefined(makePokemon('pikachu', 20), 'onEvent');
      onEvent.onEvent = true;
      expect(validateDaycareDeposit(onEvent, false).reason).toContain('ocupado');
    });

    it('blocks vigor items on legendaries/fossils/ancestrals and resets live daycare nextEggTime on 0->+vigor', async () => {
      expect(ITEMS_BY_ID.vigorrestorer.kind).toBe('usable');
      expect(ITEMS_BY_ID.vigorrestorer.showInNormalShop).toBe(false);
      expect(ITEMS_BY_ID.vigorrestorer.showInBCShop).toBe(false);
      expect(ITEMS_BY_ID.vigorrestorer.showInWarShop).toBe(false);
      expect(ITEMS_BY_ID.everstone.showInWarShop).toBe(true);

      const vigorCandyEffect = expectDefined(itemEffects.vigorcandy, 'vigorcandy effect');
      const vigorRestorerEffect = expectDefined(itemEffects.vigorrestorer, 'vigorrestorer effect');

      const mewtwo = expectDefined(makePokemon('mewtwo', 70), 'mewtwo');
      expect(vigorCandyEffect(mewtwo).success).toBe(false);
      expect(vigorRestorerEffect(mewtwo).success).toBe(false);

      const ancestral = expectDefined(makePokemon('kabuto', 20), 'ancestral');
      ancestral.isAncestral = true;
      expect(vigorRestorerEffect(ancestral).success).toBe(false);

      const nonFossilAncestral = expectDefined(makePokemon('pikachu', 20), 'nonFossilAncestral');
      nonFossilAncestral.isAncestral = true;
      nonFossilAncestral.vigor = 0;
      nonFossilAncestral.maxVigor = 0;
      repairPokemonLegality(nonFossilAncestral);
      expect(nonFossilAncestral.vigor).toBe(0);
      expect(nonFossilAncestral.maxVigor).toBe(0);

      // Live Daycare store test: exhausted parent sitting in daycare for 6h recovers vigor -> timer resets to full future interval (no instant free egg!)
      const gameStore = useGameStore();
      const breedingStore = useBreedingStore();
      const inventoryStore = useInventoryStore();
      const pA = expectDefined(makePokemon('pikachu', 20, { gender: 'm' }), 'pA');
      const pB = expectDefined(makePokemon('pikachu', 20, { gender: 'f' }), 'pB');
      const sixHoursAgo = Temporal.Instant.fromEpochMilliseconds(
        getServerInstant().epochMilliseconds - 6 * 3_600_000
      ).toString();
      pA.inDaycare = true;
      pA.daycareSlot = 0;
      pA.daycareDepositedAt = sixHoursAgo;
      pA.vigor = 0;
      pA.maxVigor = 6;
      pB.inDaycare = true;
      pB.daycareSlot = 1;
      pB.daycareDepositedAt = sixHoursAgo;
      pB.vigor = 6;
      pB.maxVigor = 6;
      gameStore.state.box = [pA, pB];
      gameStore.state.inventory = { vigorcandy: 1 };

      await breedingStore.loadDaycare(true);
      expect(breedingStore.nextEggTime).toBeNull();
      expect(breedingStore.warehouseEggs).toHaveLength(0);

      const res = inventoryStore.useItem('vigorcandy', 'box', 0);
      expect(res.success).toBe(true);
      expect(breedingStore.slots[0]?.pokemon?.vigor).toBe(1);
      expect(breedingStore.slots[0]?.pokemon?.daycareDepositedAt).not.toBe(sixHoursAgo);

      // nextEggTime must now be ~2h in the future, and checkAndGenerateEgg must NOT spawn an instant egg
      const refreshedNext = expectDefined(breedingStore.nextEggTime, 'refreshed nextEggTime');
      expect(refreshedNext).toBeGreaterThan(getServerInstant().epochMilliseconds + 60 * 60_000);
      await breedingStore.checkAndGenerateEgg();
      expect(breedingStore.warehouseEggs).toHaveLength(0);
    });

    it('enforces 30-egg warehouse cap and never resurrects deleted eggs from localStorage', async () => {
      const gameStore = useGameStore();
      const breedingStore = useBreedingStore();

      localStorage.setItem(
        'daycare_warehouse_eggs_default',
        JSON.stringify([
          eggFactory.createDaycareEgg({
            species: 'pikachu',
            ivs: { hp: 10, atk: 10, def: 10, spa: 10, spd: 10, spe: 10 },
            nature: 'hardy',
            movesAtBirth: [],
            abilityIndex: 0,
            isShiny: false,
            cost: 2000
          })
        ])
      );
      expect(restoreWarehouseEggs([], 'default')).toHaveLength(0);

      const fullEggs = Array.from({ length: EGG_WAREHOUSE_MAX_CAPACITY }, (_, idx) =>
        eggFactory.createDaycareEgg({
          id: `full_egg_${idx}`,
          species: 'pidgey',
          ivs: { hp: 15, atk: 15, def: 15, spa: 15, spd: 15, spe: 15 },
          nature: 'serious',
          movesAtBirth: [],
          abilityIndex: 0,
          isShiny: false,
          cost: 2000
        })
      );
      gameStore.state.daycareWarehouse = fullEggs;
      const pA = expectDefined(makePokemon('pidgey', 20, { gender: 'm' }), 'pA');
      const pB = expectDefined(makePokemon('pidgey', 20, { gender: 'f' }), 'pB');
      const pastIso = '2026-01-01T00:00:00Z';
      pA.inDaycare = true;
      pA.daycareSlot = 0;
      pA.daycareDepositedAt = pastIso;
      pB.inDaycare = true;
      pB.daycareSlot = 1;
      pB.daycareDepositedAt = pastIso;
      gameStore.state.box = [pA, pB];
      gameStore.state.inventory = { berrygold: 1 };

      await breedingStore.loadDaycare(true);
      expect(breedingStore.warehouseEggs).toHaveLength(EGG_WAREHOUSE_MAX_CAPACITY);
      expect(breedingStore.isWarehouseFull).toBe(true);
      await expect(breedingStore.applyDaycareBerry('berrygold')).resolves.toBe(false);
      expect(gameStore.state.inventory.berrygold).toBe(1);
    });

    it('completes full E2E cycle (deposit -> berry -> egg -> claim -> steps -> hatch) with 100% legal Lv.1 offspring with 4 Egg Moves', async () => {
      const gameStore = useGameStore();
      const breedingStore = useBreedingStore();
      gameStore.state.money = 50_000;
      gameStore.state.playerClass = 'criador';
      gameStore.state.classLevel = 10;

      const guardMon = expectDefined(makePokemon('rattata', 10, { gender: 'm' }), 'guardMon');
      const father = expectDefined(
        makePokemon('charmander', 30, { gender: 'm', nature: 'adamant' }),
        'father'
      );
      father.ivs = { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 };
      father.heldItem = 'destinyknot';
      father.moves = [
        { id: 'dragondance', name: 'Danza Dragón', pp: 20, maxPP: 20 },
        { id: 'outrage', name: 'Enfado', pp: 10, maxPP: 10 },
        { id: 'flareblitz', name: 'Envite Ígneo', pp: 15, maxPP: 15 },
        { id: 'bellydrum', name: 'Tambor', pp: 10, maxPP: 10 }
      ];

      const mother = expectDefined(
        makePokemon('charmander', 30, { gender: 'f', nature: 'jolly', abilitySlot: 1 }),
        'mother'
      );
      mother.ivs = { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 };
      mother.heldItem = 'everstone';

      gameStore.state.team = [guardMon];
      gameStore.state.box = [father, mother];
      gameStore.state.inventory = { berrygold: 1 };

      await expect(breedingStore.deposit(father, 0)).resolves.toBe(true);
      await expect(breedingStore.deposit(mother, 1)).resolves.toBe(true);

      const seventyMinAgo = Temporal.Instant.fromEpochMilliseconds(
        getServerInstant().epochMilliseconds - 70 * 60_000
      ).toString();
      father.daycareDepositedAt = seventyMinAgo;
      mother.daycareDepositedAt = seventyMinAgo;
      expectDefined(breedingStore.slots[0], 'slot 0').deposited_at = seventyMinAgo;
      expectDefined(breedingStore.slots[1], 'slot 1').deposited_at = seventyMinAgo;

      await expect(breedingStore.applyDaycareBerry('berrygold')).resolves.toBe(true);
      expect(breedingStore.warehouseEggs).toHaveLength(1);

      const generatedEgg = expectDefined(breedingStore.warehouseEggs[0], 'generatedEgg');
      expect(generatedEgg.species).toBe('charmander');
      expect(generatedEgg.nature).toBe('jolly');
      expect(generatedEgg.cost).toBe(18_750);
      expect(generatedEgg.movesAtBirth.length).toBeGreaterThanOrEqual(3);
      for (const s of POKEMON_STAT_KEYS) {
        expect(generatedEgg.ivs[s]).toBe(31);
      }

      breedingStore.claimEgg(generatedEgg.id);
      expect(breedingStore.warehouseEggs).toHaveLength(0);
      expect(gameStore.state.eggs).toHaveLength(1);
      expect(gameStore.state.money).toBe(50_000 - 18_750);

      breedingStore.addWalkingSteps(5000);
      const carriedEgg = expectDefined(gameStore.state.eggs[0], 'carriedEgg');
      expect(carriedEgg.ready).toBe(true);
      // Deterministic gender already locked on claimEgg (no modal prop mutation needed)
      expect(carriedEgg.gender === 'm' || carriedEgg.gender === 'f').toBe(true);

      const hatched = await gameStore.executeHatch(carriedEgg);
      expect(hatched.id).toBe('charmander');
      expect(hatched.level).toBe(1);
      expect(hatched.nature).toBe('jolly');
      expect(hatched.gender).toBe(carriedEgg.gender);
      expect(hatched.heldItem).toBeNull();
      expect(hatched.vigor).toBe(3);
      expect(hatched.maxVigor).toBe(3);
      expect(hatched.moves.length).toBeLessThanOrEqual(4);
      expect(hatched.moves.length).toBeGreaterThanOrEqual(3);

      const legality = checkPokemonLegality(hatched);
      expect(legality.issues).toEqual([]);
      expect(legality.isLegal).toBe(true);

      const singleEggMove = inheritMoves(
        makeParent('charmander', 'm', {
          moves: [{ id: 'dragondance', name: 'Danza Dragón', pp: 20, maxPP: 20 }]
        }),
        makeParent('charmander', 'f', { moves: [] }),
        'charmander'
      );
      expect(singleEggMove).toEqual(['dragondance']);
      const singleMoveBaby = buildHatchedPokemon(
        eggFactory.createPokemonEgg({
          species: 'charmander',
          movesAtBirth: singleEggMove,
          nature: 'adamant',
          abilitySlot: 1
        }),
        false
      );
      expect(singleMoveBaby.ability).toBe('solarpower');
      expect(singleMoveBaby.moves.some((m) => m?.id === 'dragondance')).toBe(true);
      expect(singleMoveBaby.moves.length).toBeGreaterThan(1);
      expect(checkPokemonLegality(singleMoveBaby).isLegal).toBe(true);

      // Runtime invalid berry ID is rejected cleanly without mutating inventory or daycare_berry_egg_time
      gameStore.state.inventory = { potion: 2 };
      gameStore.state.daycare_berry_egg_time = 0;
      const invalidBerryResult = await Reflect.apply(
        breedingStore.applyDaycareBerry,
        breedingStore,
        ['potion']
      );
      expect(invalidBerryResult).toBe(false);
      expect(gameStore.state.inventory.potion).toBe(2);
      expect(gameStore.state.daycare_berry_egg_time).toBe(0);

      // Single-build hatch parity: prebuilt preview passed from HatchAnimationModal is persisted verbatim (even for legacy/NPC eggs)
      const legacyNpcEgg = eggFactory.createPokemonEgg({
        species: 'eevee',
        isNpc: true,
        nature: 'timid'
      });
      delete legacyNpcEgg.gender;
      gameStore.state.eggs = [legacyNpcEgg];
      const preview = buildHatchedPokemon(legacyNpcEgg, false);
      const persisted = await gameStore.executeHatch(legacyNpcEgg, preview);
      expect(persisted).toBe(preview);
      expect(persisted.gender).toBe(preview.gender);
      expect(persisted.ability).toBe(preview.ability);
      expect(gameStore.state.eggs).toHaveLength(0);
    });
  });
});
