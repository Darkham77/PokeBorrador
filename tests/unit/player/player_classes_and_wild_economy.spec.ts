import { describe, expect, it } from 'vite-plus/test';

import { resolveClassSurcharge } from '@/components/modals/healModalHelper';
import { calculateMoneyGain } from '@/logic/battle/battleRewards';
import { calculateBreedingCost } from '@/logic/breeding/breedingEngine';
import { CAZABICHOS_STREAK_SHINY_STEP, INITIAL_MONEY } from '@/logic/constants/gameplay';
import {
  getCazabichosSpeciesShinyMultiplier,
  resolveFieldEncounterModifiers
} from '@/logic/rules/fieldRulesCoordinator';
import type { MapLocation } from '@/types/pokemon/encounters';
import type { Pokemon } from '@/types/pokemon/pokemon';

function makePoke(level = 20): Pokemon {
  return {
    id: 'pikachu',
    uid: 'p_econ_1',
    name: 'Pikachu',
    level,
    hp: 50,
    maxHp: 50,
    ivs: { hp: 10, atk: 10, def: 10, spa: 10, spd: 10, spe: 10 }
  } as unknown as Pokemon;
}

describe('Plan 06 — Wild Economy, Initial Money, Classes & Surcharge', () => {
  it('sets INITIAL_MONEY = 5000', () => {
    expect(INITIAL_MONEY).toBe(5000);
  });

  it('returns 0 money for wild battles even with multipliers, and > 0 for trainers/gyms', () => {
    const enemy = makePoke(30);
    expect(calculateMoneyGain(enemy, { isTrainer: false, isGym: false, totalMoneyMult: 2 })).toBe(
      0
    );
    expect(calculateMoneyGain(enemy, { isTrainer: true, isGym: false })).toBeGreaterThan(0);
    expect(calculateMoneyGain(enemy, { isTrainer: false, isGym: true })).toBeGreaterThan(0);
  });

  it('balances Cazabichos streak: +2% shiny (Bug-only) up to 1.20x and +1 IV floor up to 10 at streak 10', () => {
    expect(CAZABICHOS_STREAK_SHINY_STEP).toBe(0.02);
    const loc = {
      id: 'route1',
      name: 'Ruta 1',
      lv: [2, 5],
      wild: { day: ['pidgey'] }
    } as unknown as MapLocation;

    const mods = resolveFieldEncounterModifiers({
      team: [],
      mapId: 'route1',
      loc,
      weather: 'clear',
      playerClass: 'cazabichos',
      classData: { captureStreak: 15 },
      activeEvents: []
    });
    expect(mods.shinyMultiplier).toBeCloseTo(1.0, 5);
    expect(mods.ivFloor).toBe(10);
    expect(getCazabichosSpeciesShinyMultiplier('cazabichos', 15, 'caterpie')).toBeCloseTo(1.2, 5);
    expect(getCazabichosSpeciesShinyMultiplier('cazabichos', 15, 'pidgey')).toBeCloseTo(1.0, 5);
  });

  it('applies daycareCostMult = 0.75 for criador and normal 1.0x cost for all other classes (no surcharge)', () => {
    const a = makePoke(20);
    const b = makePoke(20);
    const base = calculateBreedingCost(a, b, null);
    expect(calculateBreedingCost(a, b, 'cazabichos')).toBe(base);
    expect(calculateBreedingCost(a, b, 'entrenador')).toBe(base);
    expect(calculateBreedingCost(a, b, 'rocket')).toBe(base);
    expect(calculateBreedingCost(a, b, 'criador')).toBe(Math.round(base * 0.75));
  });

  it('only shows Pokémon Center surcharge notice for Team Rocket', () => {
    expect(resolveClassSurcharge('rocket')).toContain('Rocket');
    expect(resolveClassSurcharge('criador')).toBeNull();
    expect(resolveClassSurcharge('entrenador')).toBeNull();
    expect(resolveClassSurcharge('cazabichos')).toBeNull();
  });
});
