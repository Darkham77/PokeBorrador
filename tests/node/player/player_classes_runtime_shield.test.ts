/**
 * tests/node/player/player_classes_runtime_shield.test.ts
 *
 * Persistent runtime shield verifying EVERY core modifier, penalty, formula,
 * and idle-mission reward preview across all 4 player classes:
 * - rocket, cazabichos, entrenador, criador
 */

import { describe, expect, it } from 'vite-plus/test';

import { resolveClassSurcharge } from '@/components/modals/healModalHelper';
import { resolveClassRouteAction } from '@/components/modals/spawns/routeSpawnsTerrainHelper';
import { PLAYER_CLASSES } from '@/data/player/playerClasses';
import { GYM_IDS } from '@/data/world/gyms';
import { calculateMoneyGain } from '@/logic/battle/battleRewards';
import { ENTRENADOR_GYM_REPUTATION_REWARD } from '@/logic/battle/rewards/gymRewardsHandler';
import {
  CLASS_BONUS_MIN_LEVEL,
  CRIADOR_BREEDING_COST_MULT,
  CRIADOR_PRESERVE_ITEM_CHANCE
} from '@/logic/constants/gameplay';
import { evaluateMapNavigation } from '@/logic/map/mapNavigationGuard';
import {
  HATCH_STEP_REDUCTION_CRIADOR,
  calculateCazabichosStreak,
  getCazabichosStreakMultipliers,
  getInitialProjectedRewards,
  resolveDeploymentRewards
} from '@/logic/player/classDeploymentEngine';
import { getClassModifier } from '@/logic/player/classEngine';
import {
  calculateBugSymmetryBonus,
  calculateQuickStealChance,
  hasDoubleRivalChance
} from '@/logic/player/classMath';
import { calculateRocketSellPriceRaw } from '@/logic/pokemon/statsMath';
import { getCazabichosSpeciesShinyMultiplier } from '@/logic/rules/fieldRulesCoordinator';
import type { MapLocation } from '@/types/pokemon/encounters';

import { createMockPokemon } from '../../helpers/mockPokemon.ts';

describe('Player Classes Runtime Shield', () => {
  describe('Equipo Rocket', () => {
    it('computes PC direct sell price from level and IVs with 0.8x cut', () => {
      // floor((40 * 50 + (186/186) * 500) * 0.8) = floor(2500 * 0.8) = 2000
      expect(calculateRocketSellPriceRaw(40, 186)).toBe(2000);
    });

    it('scales Quick Steal from 15% (Lv 1) to 30% cap (Lv 16+)', () => {
      expect(calculateQuickStealChance(1)).toBeCloseTo(0.15, 5);
      expect(calculateQuickStealChance(15)).toBeCloseTo(0.29, 5);
      expect(calculateQuickStealChance(16)).toBeCloseTo(0.3, 5);
      expect(calculateQuickStealChance(25)).toBeCloseTo(0.3, 5);
    });

    it('applies -10% BC penalty without silently cutting prize money', () => {
      expect(getClassModifier('rocket', 'bcMult', {})).toBe(0.9);
      const foe = createMockPokemon({ level: 50 });
      const baseTrainerMoney = calculateMoneyGain(foe, { isTrainer: true, bcMult: 1 });
      expect(baseTrainerMoney).toBe(1000);
    });

    it('keeps Rocket card descriptions aligned with real mechanics', () => {
      const tech = PLAYER_CLASSES.rocket.technicalBonuses.join(' ');
      expect(tech).toContain('Mercado Negro');
      expect(tech).not.toContain('Tienda del Entrenador');
      expect(tech).not.toContain('₽500 + (Nivel Seleccionado x 10)');
    });
  });

  describe('Cazabichos', () => {
    it('applies -20% trainer EXP and -15% BC modifiers accurately', () => {
      expect(getClassModifier('cazabichos', 'expMult', { isTrainer: true })).toBe(0.8);
      expect(getClassModifier('cazabichos', 'expMult', { isTrainer: false })).toBe(1.0);
      expect(getClassModifier('cazabichos', 'bcMult', {})).toBe(0.85);
    });

    it('computes Bug Synergy catchRate multiplier (1.0 + 5% per Bug, max 1.30x)', () => {
      const bug = { type1: 'bug' };
      expect(calculateBugSymmetryBonus([])).toBeCloseTo(1.0, 5);
      expect(calculateBugSymmetryBonus([bug, bug])).toBeCloseTo(1.1, 5);
      expect(calculateBugSymmetryBonus([bug, bug, bug, bug, bug, bug, bug])).toBeCloseTo(1.3, 5);
    });

    it('awards 1 Poké Ball every 10 captures for Field Kit (Lv 10+)', () => {
      const lv9 = calculateCazabichosStreak(0, true, 9, 9);
      expect(lv9.awardedPokeballs).toBe(0);

      const lv10 = calculateCazabichosStreak(0, true, 9, 10);
      expect(lv10.awardedPokeballs).toBe(1);
      expect(lv10.kitCaptures).toBe(0);
    });

    it('previews real idle mission items instead of placeholder Poké Balls', () => {
      expect(getInitialProjectedRewards('cazabichos', 'mission_6h').rewards).toEqual({
        netball: 3
      });
      expect(getInitialProjectedRewards('cazabichos', 'mission_12h').rewards).toEqual({
        silverpowder: 1
      });
      expect(getInitialProjectedRewards('cazabichos', 'mission_24h').rewards).toEqual({
        focussash: 1
      });
    });

    it('unifies streak (cap 10, +1 IV floor max 10, +2% Shiny Bug-only max 1.20x)', () => {
      expect(calculateCazabichosStreak(10, true, 0, 1).streak).toBe(10);
      expect(getCazabichosStreakMultipliers(5, false)).toEqual({ ivFloor: 5, shinyMult: 1.0 });
      expect(getCazabichosStreakMultipliers(10, true).ivFloor).toBe(10);
      expect(getCazabichosStreakMultipliers(10, true).shinyMult).toBeCloseTo(1.2, 5);
      expect(getCazabichosStreakMultipliers(15, true).shinyMult).toBeCloseTo(1.2, 5);
      expect(getCazabichosSpeciesShinyMultiplier('cazabichos', 10, 'caterpie')).toBeCloseTo(1.2, 5);
      expect(getCazabichosSpeciesShinyMultiplier('cazabichos', 10, 'rattata')).toBeCloseTo(1.0, 5);
      expect(getCazabichosSpeciesShinyMultiplier('entrenador', 10, 'caterpie')).toBeCloseTo(1.0, 5);
      expect(PLAYER_CLASSES.cazabichos.technicalBonuses[0]).toContain('+2% Shiny');
      expect(PLAYER_CLASSES.cazabichos.technicalBonuses[0]).toContain('máx 10');
    });
  });

  describe('Entrenador', () => {
    it('applies +10% global EXP, +30% Gym BC, and +10 REP per Gym win', () => {
      expect(getClassModifier('entrenador', 'expMult', {})).toBe(1.1);
      expect(getClassModifier('entrenador', 'bcMult', { isGym: false })).toBe(1.0);
      expect(getClassModifier('entrenador', 'bcMult', { isGym: true })).toBe(1.3);
      expect(ENTRENADOR_GYM_REPUTATION_REWARD).toBe(10);
    });

    it('previews real idle mission Battle Coins and Rare Candies', () => {
      expect(getInitialProjectedRewards('entrenador', 'mission_6h').rewards).toEqual({
        battleCoins: 50
      });
      expect(getInitialProjectedRewards('entrenador', 'mission_12h').rewards).toEqual({
        battleCoins: 150,
        rarecandy: 1
      });
      expect(getInitialProjectedRewards('entrenador', 'mission_24h').rewards).toEqual({
        battleCoins: 400,
        rarecandy: 3
      });
    });
  });

  describe('Criador', () => {
    it('applies -25% daycare cost (1.0x for all others), -10% EXP, -25% hatch steps, and 15% item preserve', () => {
      expect(getClassModifier('criador', 'daycareCostMult', {})).toBe(CRIADOR_BREEDING_COST_MULT);
      expect(getClassModifier('rocket', 'daycareCostMult', {})).toBe(1.0);
      expect(getClassModifier('cazabichos', 'daycareCostMult', {})).toBe(1.0);
      expect(getClassModifier('entrenador', 'daycareCostMult', {})).toBe(1.0);
      expect(getClassModifier('criador', 'expMult', {})).toBe(0.9);
      expect(HATCH_STEP_REDUCTION_CRIADOR).toBe(0.25);
      expect(CRIADOR_PRESERVE_ITEM_CHANCE).toBe(0.15);
    });

    it('awards Option A daycare berries + rare candy with zero free IVs or restricted items', () => {
      expect(getInitialProjectedRewards('criador', 'mission_6h').rewards).toEqual({
        berrybronze: 1
      });
      expect(getInitialProjectedRewards('criador', 'mission_12h').rewards).toEqual({
        berrysilver: 1,
        rarecandy: 1
      });
      expect(getInitialProjectedRewards('criador', 'mission_24h').rewards).toEqual({
        berrygold: 1,
        rarecandy: 2
      });

      const target = createMockPokemon({ level: 30 });
      for (const missionId of ['mission_6h', 'mission_12h', 'mission_24h'] as const) {
        const res = resolveDeploymentRewards('criador', missionId, target);
        expect(res.ivIncrements).toEqual([]);
        const ids = res.items.map((i) => i.id);
        expect(ids).not.toContain('everstone');
        expect(ids).not.toContain('bottlecap');
        expect(ids).not.toContain('goldbottlecap');
        expect(ids).not.toContain('destinyknot');
        expect(ids).not.toContain('vigorcandy');
      }
    });
  });

  describe('Level Gates & Modals Parity (SSoT)', () => {
    it('keeps CLASS_BONUS_MIN_LEVEL synced 1:1 with PLAYER_CLASSES.bonusLevels', () => {
      expect(CLASS_BONUS_MIN_LEVEL.rocket.blackMarket).toBe(PLAYER_CLASSES.rocket.bonusLevels[2]);
      expect(CLASS_BONUS_MIN_LEVEL.rocket.extortion).toBe(PLAYER_CLASSES.rocket.bonusLevels[3]);
      expect(CLASS_BONUS_MIN_LEVEL.rocket.policeSteal).toBe(PLAYER_CLASSES.rocket.bonusLevels[4]);

      expect(CLASS_BONUS_MIN_LEVEL.cazabichos.fieldKit).toBe(
        PLAYER_CLASSES.cazabichos.bonusLevels[2]
      );
      expect(CLASS_BONUS_MIN_LEVEL.cazabichos.aroma).toBe(PLAYER_CLASSES.cazabichos.bonusLevels[3]);
      expect(CLASS_BONUS_MIN_LEVEL.cazabichos.masterNet).toBe(
        PLAYER_CLASSES.cazabichos.bonusLevels[4]
      );

      expect(CLASS_BONUS_MIN_LEVEL.entrenador.reputation).toBe(
        PLAYER_CLASSES.entrenador.bonusLevels[2]
      );
      expect(CLASS_BONUS_MIN_LEVEL.entrenador.officialRoute).toBe(
        PLAYER_CLASSES.entrenador.bonusLevels[3]
      );
      expect(CLASS_BONUS_MIN_LEVEL.entrenador.doubleRival).toBe(
        PLAYER_CLASSES.entrenador.bonusLevels[4]
      );

      expect(CLASS_BONUS_MIN_LEVEL.criador.vigorRecovery).toBe(
        PLAYER_CLASSES.criador.bonusLevels[2]
      );
      expect(CLASS_BONUS_MIN_LEVEL.criador.predictNature).toBe(
        PLAYER_CLASSES.criador.bonusLevels[3]
      );
      expect(CLASS_BONUS_MIN_LEVEL.criador.eggScanner).toBe(PLAYER_CLASSES.criador.bonusLevels[4]);
    });

    it('blocks Rocket Extorsión and Entrenador Ruta Oficial below Lv 15 in nav guard & route modal', () => {
      const targetMap = {
        id: 'route1',
        name: 'Ruta 1',
        type: 'route',
        lv: [2, 5],
        wild: { day: ['pidgey'] }
      } as unknown as MapLocation;

      // Navigation guard
      expect(
        evaluateMapNavigation({
          targetRouteId: 'route1',
          targetMap,
          playerClass: 'rocket',
          classLevel: 14,
          isConfirmModalOpen: false,
          nowMs: 1000
        }).kind
      ).toBe('navigate');
      expect(
        evaluateMapNavigation({
          targetRouteId: 'route1',
          targetMap,
          playerClass: 'rocket',
          classLevel: 15,
          isConfirmModalOpen: false,
          nowMs: 1000
        }).kind
      ).toBe('confirm_rocket_extortion');

      expect(
        evaluateMapNavigation({
          targetRouteId: 'route1',
          targetMap,
          playerClass: 'entrenador',
          classLevel: 14,
          isConfirmModalOpen: false,
          nowMs: 1000
        }).kind
      ).toBe('navigate');
      expect(
        evaluateMapNavigation({
          targetRouteId: 'route1',
          targetMap,
          playerClass: 'entrenador',
          classLevel: 15,
          isConfirmModalOpen: false,
          nowMs: 1000
        }).kind
      ).toBe('confirm_official_route');

      // Route spawns modal button
      expect(
        resolveClassRouteAction({
          playerClass: 'rocket',
          classLevel: 1,
          isOfficialActive: false,
          isOfficialCooldown: false,
          cooldownText: '',
          isExtortedActive: false,
          extortedOtherRoute: false
        })?.kind
      ).toBe('cooldown');
      expect(
        resolveClassRouteAction({
          playerClass: 'rocket',
          classLevel: 15,
          isOfficialActive: false,
          isOfficialCooldown: false,
          cooldownText: '',
          isExtortedActive: false,
          extortedOtherRoute: false
        })?.kind
      ).toBe('button-extort');
      expect(
        resolveClassRouteAction({
          playerClass: 'entrenador',
          classLevel: 1,
          isOfficialActive: false,
          isOfficialCooldown: false,
          cooldownText: '',
          isExtortedActive: false,
          extortedOtherRoute: false
        })?.kind
      ).toBe('cooldown');
      expect(
        resolveClassRouteAction({
          playerClass: 'entrenador',
          classLevel: 15,
          isOfficialActive: false,
          isOfficialCooldown: false,
          cooldownText: '',
          isExtortedActive: false,
          extortedOtherRoute: false
        })?.kind
      ).toBe('button-official');
    });

    it('requires ALL 8 gyms on hard AND Lv 20 for Entrenador hasDoubleRivalChance', () => {
      const partial = { pewter: { easy: true, normal: true, hard: true } };
      expect(hasDoubleRivalChance(['pewter'], partial, 20)).toBe(false);

      const allHard = Object.fromEntries(
        GYM_IDS.map((id) => [id, { easy: true, normal: true, hard: true }])
      );
      expect(hasDoubleRivalChance([...GYM_IDS], allHard, 19)).toBe(false);
      expect(hasDoubleRivalChance([...GYM_IDS], allHard, 20)).toBe(true);
    });

    it('reports honest level/tier scaling for Rocket PokéCenter surcharge notice', () => {
      const msg = resolveClassSurcharge('rocket');
      expect(msg).toContain('Equipo Rocket');
      expect(msg).not.toContain('(2x)');
    });
  });
});
