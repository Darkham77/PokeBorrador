/**
 * tests/node/economy/ui_text_truth_shield.test.ts
 *
 * Persistent anti-drift guard ensuring player-facing copy across the in-game Library,
 * item descriptions, player classes, modals, and tooltips NEVER regresses to stale mechanics
 * and ALWAYS reflects live SSoT constants.
 */

import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import { ITEMS_BY_ID } from '@/data/inventory/items';
import { PLAYER_CLASSES } from '@/data/player/playerClasses';
import { DAILY_CHEST_RARE_VIGORCANDY_CHANCE } from '@/data/quests/dailyLoginData';
import { libraryCategories, libraryContent } from '@/data/system/libraryData';
import { BATTLE_COINS_PER_LEVEL_FACTOR } from '@/logic/battle/rewards/classRewardsHandler';
import { DAYCARE_BERRY_REDUCTION_RATIO } from '@/logic/breeding/breedingData';
import { DESTINY_KNOT_MISSION_DROP_CHANCE } from '@/logic/breeding/missionEngine';
import { DOMINANCE_BONUS_EXP_MULT, DOMINANCE_BONUS_SHINY_MULT } from '@/logic/constants/gameplay';
import { FACTION_DEFENDER_ENCOUNTER_PCT } from '@/logic/encounters/npcEncounterChances';
import { BOTTLE_CAP_IV_BONUS, GOLD_BOTTLE_CAP_IV_BONUS } from '@/logic/pokemon/hyperTrainingMath';
import { PVP_LOSS_BATTLE_COINS, PVP_WIN_BATTLE_COINS } from '@/logic/pvp/pvpRewardConstants';
import { MAX_WEEKLY_DEFENSE_WAR_COINS } from '@/logic/war/warDefendersLogic';
import { DAILY_COIN_CAP, FACTION_VICTORY_BONUS_COINS } from '@/logic/war/warEngine';

const BANNED_STALE_LIBRARY_PHRASES: readonly string[] = [
  'No existe Lazo Destino',
  '+20% Dinero',
  '+30% Shiny',
  'piso de IV 15',
  'heredan 4 IVs',
  '105 BC',
  '210 BC',
  '315 BC',
  'Ciclo de 4 Horas',
  'Éter y Carburante'
];

describe('UI Text Truth Shield — Anti-Drift Guard', () => {
  it('blocks stale mechanics and legacy typos across every Library tab', () => {
    const allHtml = Object.values(libraryContent).join('\n');
    for (const stale of BANNED_STALE_LIBRARY_PHRASES) {
      expect(allHtml, `Stale phrase leaked into libraryData.ts: "${stale}"`).not.toContain(stale);
    }
    expect(libraryCategories.some((c) => c.id === 'economia')).toBe(true);
  });

  it('keeps Library dynamically synchronized with live SSoT constants', () => {
    const expPct = Math.round((DOMINANCE_BONUS_EXP_MULT - 1) * 100);
    const shinyPct = Math.round((DOMINANCE_BONUS_SHINY_MULT - 1) * 100);
    const dkDropPct = Math.round(DESTINY_KNOT_MISSION_DROP_CHANCE * 100);
    const vigorChestPct = Math.round(DAILY_CHEST_RARE_VIGORCANDY_CHANCE * 100);

    expect(libraryContent.guerra).toContain(`+${expPct}% EXP`);
    expect(libraryContent.guerra).toContain(`+${shinyPct}% Shiny`);
    expect(libraryContent.guerra).toContain(`${FACTION_DEFENDER_ENCOUNTER_PCT}%`);
    expect(libraryContent.guerra).toContain(`${DAILY_COIN_CAP} War Coins`);
    expect(libraryContent.guerra).toContain(`${MAX_WEEKLY_DEFENSE_WAR_COINS}/sem`);
    expect(libraryContent.guerra).toContain(`+${FACTION_VICTORY_BONUS_COINS} War Coins`);

    expect(libraryContent.crianza).toContain(`${ITEMS_BY_ID.destinyknot.warPrice} War Coins`);
    expect(libraryContent.crianza).toContain(`${dkDropPct}% drop`);
    expect(libraryContent.crianza).toContain(
      `${Math.round(DAYCARE_BERRY_REDUCTION_RATIO.berrybronze * 100)}% Bronce`
    );
    expect(libraryContent.crianza).toContain(
      `${Math.round(DAYCARE_BERRY_REDUCTION_RATIO.berrysilver * 100)}% Plata`
    );
    expect(libraryContent.crianza).toContain(
      `${Math.round(DAYCARE_BERRY_REDUCTION_RATIO.berrygold * 100)}% Oro`
    );
    expect(libraryContent.crianza).toContain(`+${BOTTLE_CAP_IV_BONUS} IV`);
    expect(libraryContent.crianza).toContain(`+${GOLD_BOTTLE_CAP_IV_BONUS} IV`);

    expect(libraryContent.economia).toContain(`${ITEMS_BY_ID.ppup.bcPrice} BC`);
    expect(libraryContent.economia).toContain(`${ITEMS_BY_ID.ppmax.bcPrice} BC`);
    expect(libraryContent.economia).toContain(`nivel × ${BATTLE_COINS_PER_LEVEL_FACTOR} BC`);
    expect(libraryContent.pvp).toContain(`${PVP_WIN_BATTLE_COINS} BC`);
    expect(libraryContent.pvp).toContain(`${PVP_LOSS_BATTLE_COINS} BC`);
    expect(libraryContent.misiones).toContain(`${vigorChestPct}%`);
  });

  it('keeps bottlecap/goldbottlecap descriptions truthful and non-inheritable', () => {
    expect(ITEMS_BY_ID.bottlecap.desc).toContain(`+${BOTTLE_CAP_IV_BONUS} IV`);
    expect(ITEMS_BY_ID.bottlecap.desc).not.toContain('Maximiza');
    expect(ITEMS_BY_ID.goldbottlecap.desc).toContain(`+${GOLD_BOTTLE_CAP_IV_BONUS} IV`);
    expect(ITEMS_BY_ID.goldbottlecap.desc).not.toContain('Maximiza todas');
  });

  it('keeps Cazabichos BC penalty wording accurate (Battle Coins, not cash)', () => {
    const penalties = PLAYER_CLASSES.cazabichos.technicalPenalties.join(' ');
    expect(penalties).toContain('Battle Coins');
    expect(penalties).not.toContain('premios en metálico');
  });

  it('prevents accidental comparison typo in ArenaCasualPanel level rule button', () => {
    const file = fs.readFileSync(
      path.resolve('src/components/modals/ArenaCasualPanel.vue'),
      'utf8'
    );
    expect(file).not.toContain(`@click="selectedLevelRule === 'flat50'"`);
    expect(file).toContain(`@click="selectedLevelRule = 'flat50'"`);
  });

  it('keeps FactionWar modal, dashboard, map list, and FactionChoiceModal aligned with live SSoT rules', () => {
    const factionChoice = fs.readFileSync(
      path.resolve('src/components/modals/FactionChoiceModal.vue'),
      'utf8'
    );
    const factionWar = fs.readFileSync(
      path.resolve('src/components/modals/FactionWarModal.vue'),
      'utf8'
    );
    const warDashboard =
      fs.readFileSync(path.resolve('src/components/war/WarDashboard.vue'), 'utf8') +
      fs.readFileSync(path.resolve('src/components/war/WarDefendersSummaryCard.vue'), 'utf8');
    const mapControlList = fs.readFileSync(
      path.resolve('src/components/war/MapControlList.vue'),
      'utf8'
    );

    expect(factionChoice).toContain('FACTION_CHANGE_COST');
    expect(factionChoice).toContain('resto del mes');

    expect(factionWar).toContain('getNextPhaseTransition');
    expect(factionWar).toContain('formatPhaseCountdown');
    expect(factionWar).toContain("modalStore.open('WarShop')");
    expect(factionWar).toContain("modalStore.open('FactionChoice')");

    for (const token of [
      'DOMINANCE_BONUS_EXP_MULT',
      'DOMINANCE_BONUS_SHINY_MULT',
      'DOMINANCE_BONUS_IV_BOOST',
      'WEEKLY_REWARD_MILESTONES',
      'MAX_WEEKLY_DEFENSE_WAR_COINS',
      'WAR_COINS_PER_DEFENSE_WIN',
      'FACTION_VICTORY_BONUS_COINS',
      'DAILY_COIN_CAP',
      'FACTION_CHANGE_COST',
      'bandera',
      '1 vez por mes'
    ]) {
      expect(warDashboard, `WarDashboard.vue missing live contract token: ${token}`).toContain(
        token
      );
    }
    expect(warDashboard).not.toContain('assignDefender');
    expect(warDashboard).not.toContain('removeDefender');

    expect(mapControlList).not.toContain('id="map-control-list-btn-currentregion"');
    expect(mapControlList).toContain('Sin actividad (0 vs 0)');
    expect(mapControlList).toContain('Libre · ir a bandera');
    expect(mapControlList).not.toContain('assignDefender');
    expect(mapControlList).not.toContain('removeDefender');
  });
});
