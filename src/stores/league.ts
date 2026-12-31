import { defineStore } from 'pinia';
import { computed, ref } from 'vue';

import type { NpcSpriteId } from '@/data/pokemon/npcSpriteCatalog';
import { isPokemonSpeciesId, type PokemonSpeciesId } from '@/data/pokemon/pokedex';
import {
  LEAGUE_DRAFT_ENTRY_FEE,
  LEAGUE_GHOST_CHALLENGER_CHANCE,
  LEAGUE_REQUIRED_BADGES,
  getLeagueChallengerByRoom,
  getTitleDefenseChallengerById,
  pickRandomTitleDefenseId
} from '@/data/world/pokemonLeague';
import { deserializePokemonTeam, serializePokemonTeam } from '@/logic/auth/savePokemonSerializer';
import { supabase as db } from '@/logic/db/supabase';
import { calculateTotalHealCost } from '@/logic/economy/economyFormulas';
import { gameBus } from '@/logic/events/gameBus';
import {
  evaluateLeagueAwards,
  getLeagueWeekKey,
  resolveLeagueCompletionRewards,
  validateMonotypeTeam
} from '@/logic/league/leagueEngine';
import { getRegionalLevelCap } from '@/logic/pokemon/levelCapEngine';
import { makePokemon } from '@/logic/pokemon/pokemonFactory';
import { cloneReactive } from '@/logic/utils/cloneUtils';
import { logger } from '@/logic/utils/logger';
import { useAuthStore } from '@/stores/auth';
import { useGameStore } from '@/stores/game';
import { useInventoryStore } from '@/stores/inventory/inventory';
import { useModalStore } from '@/stores/modals';
import { useRadioStore } from '@/stores/radio';
import { useUIStore } from '@/stores/ui';
import {
  LEAGUE_MUTATOR_IDS,
  MONOTYPE_SEAL_BY_TYPE,
  TITLE_DEFENSE_CHALLENGER_IDS,
  type HallOfFameEntry,
  type LeagueActiveRun,
  type LeagueAwardsSummary,
  type LeagueChallenger,
  type LeagueGhostChallenger,
  type LeagueMasterySealId,
  type LeagueModeId,
  type LeagueMutatorId,
  type LeagueRoomBattleSummary,
  type LeagueRunPokemonMetric,
  type LeagueTier
} from '@/types/league/league';
import type { Pokemon } from '@/types/pokemon/pokemon';

interface HallOfFameRow {
  id?: string;
  user_id?: string;
  trainer_name?: string;
  tier?: string;
  mode?: string;
  mutators?: unknown;
  turns_count?: number;
  mvp_species_id?: string | null;
  run_number?: number;
  team_data?: unknown;
  serialized_team?: unknown;
  inducted_at?: string;
}

interface GhostChallengerRow {
  id?: string;
  trainer_name?: string;
  mode?: string;
  serialized_team?: unknown;
  inducted_at?: string;
}

const MUTATOR_IDS_SET: ReadonlySet<string> = new Set(LEAGUE_MUTATOR_IDS);

function isLeagueMutatorId(value: unknown): value is LeagueMutatorId {
  return typeof value === 'string' && MUTATOR_IDS_SET.has(value);
}

function parseMutators(raw: unknown): LeagueMutatorId[] {
  let list: unknown = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch (err) {
      logger.warn('[LeagueStore] Failed to parse mutators JSON', { cause: err });
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list.filter(isLeagueMutatorId);
}

function parseMode(raw: unknown): LeagueModeId {
  if (raw === 'title_defense' || raw === 'draft') return raw;
  return 'classic';
}

function parseTier(raw: unknown): LeagueTier {
  if (raw === 'rematch' || raw === 'free') return raw;
  return 'initial';
}

function parseTeamSummary(raw: unknown): HallOfFameEntry['teamSummary'] {
  try {
    const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (Array.isArray(parsed)) {
      return parsed as HallOfFameEntry['teamSummary'];
    }
  } catch (err) {
    logger.warn('[LeagueStore] Failed to parse teamSummary JSON', { cause: err });
    return [];
  }
  return [];
}

function mergePokemonMetrics(
  existing: readonly LeagueRunPokemonMetric[],
  incoming: readonly LeagueRunPokemonMetric[]
): readonly LeagueRunPokemonMetric[] {
  const byKey = new Map<string, LeagueRunPokemonMetric>();
  for (const m of existing) {
    byKey.set(m.uid || `${m.speciesId}:${m.name}`, m);
  }
  for (const m of incoming) {
    const key = m.uid || `${m.speciesId}:${m.name}`;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, { ...m });
    } else {
      byKey.set(key, {
        ...(prev.uid !== undefined ? { uid: prev.uid } : {}),
        speciesId: prev.speciesId,
        name: prev.name,
        kos: prev.kos + m.kos,
        damageTaken: prev.damageTaken + m.damageTaken,
        survivedRedHp: prev.survivedRedHp + m.survivedRedHp,
        superEffectiveHits: prev.superEffectiveHits + m.superEffectiveHits
      });
    }
  }
  return Array.from(byKey.values());
}

export interface StartLeagueRunOptions {
  readonly tier?: LeagueTier;
  readonly mode?: LeagueModeId;
  readonly mutators?: readonly LeagueMutatorId[];
  readonly draftTeam?: readonly Pokemon[];
}

export const useLeagueStore = defineStore('league', () => {
  const authStore = useAuthStore();
  const gameStore = useGameStore();
  const inventoryStore = useInventoryStore();
  const modalStore = useModalStore();
  const radioStore = useRadioStore();
  const uiStore = useUIStore();

  const hallOfFameEntries = ref<HallOfFameEntry[]>([]);
  const communityHofEntries = ref<HallOfFameEntry[]>([]);
  const ghostChallengers = ref<LeagueGhostChallenger[]>([]);
  const isLoadingHof = ref(false);
  const lastRunAwards = ref<LeagueAwardsSummary | null>(null);
  const lastDraftEnemyPool = ref<readonly Pokemon[]>([]);
  const pendingDraftSwap = ref(false);
  const isFirstCrownCeremonyPending = ref(false);

  const activeRun = computed<LeagueActiveRun | null>({
    get: () => gameStore.state.activeLeagueRun ?? null,
    set: (value: LeagueActiveRun | null) => {
      gameStore.state.activeLeagueRun = value;
    }
  });

  const hasChampionTitle = computed<boolean>({
    get: () => Boolean(gameStore.state.hasChampionTitle),
    set: (value: boolean) => {
      gameStore.state.hasChampionTitle = value;
    }
  });

  const lastRematchRewardWeek = computed<string | null>(() => {
    for (const entry of hallOfFameEntries.value) {
      if (entry.tier !== 'rematch' || !entry.inductedAt) continue;
      try {
        return getLeagueWeekKey(Temporal.Instant.from(entry.inductedAt));
      } catch (err) {
        logger.warn('[LeagueStore] Invalid inductedAt timestamp in HoF entry', { cause: err });
        continue;
      }
    }
    return null;
  });

  const currentWeekKey = computed<string>(() => getLeagueWeekKey());

  const isEligibleForLeague = computed<boolean>(
    () => (gameStore.state.badges ?? 0) >= LEAGUE_REQUIRED_BADGES
  );

  const isWeeklyRematchRewardAvailable = computed<boolean>(
    () => !hasChampionTitle.value || lastRematchRewardWeek.value !== currentWeekKey.value
  );

  const currentChallenger = computed<LeagueChallenger | null>(() => {
    if (!activeRun.value) return null;
    if (activeRun.value.mode === 'title_defense' && activeRun.value.currentRoomIndex === 4) {
      return getTitleDefenseChallengerById(TITLE_DEFENSE_CHALLENGER_IDS[0]);
    }
    return getLeagueChallengerByRoom(activeRun.value.currentRoomIndex);
  });

  const currentLevelCap = computed<number>(() =>
    getRegionalLevelCap('kanto', gameStore.state.badges ?? 0, hasChampionTitle.value)
  );

  function healTeamAtLobby(): void {
    const playerClass = gameStore.state.playerClass ?? 'entrenador';
    const trainerLevel = gameStore.state.trainerLevel ?? 1;
    const cost = calculateTotalHealCost(gameStore.state.team, trainerLevel, playerClass);

    if (cost > 0) {
      if ((gameStore.state.money ?? 0) < cost) {
        uiStore.notify(`Necesitás ₽${cost.toLocaleString()} para curar en Meseta Añil.`, '⚠️');
        return;
      }
      gameStore.state.money = (gameStore.state.money ?? 0) - cost;
    }

    for (const poke of gameStore.state.team) {
      if (!poke) continue;
      poke.hp = poke.maxHp;
      poke.status = '';
      poke.fainted = false;
      poke.volatileCounters = {};
      for (const move of poke.moves) {
        if (!move) continue;
        move.pp = move.maxPP ?? move.pp;
        move.disabled = false;
      }
    }
    uiStore.notify(
      cost > 0
        ? `¡Equipo curado en Meseta Añil! (-₽${cost.toLocaleString()})`
        : '¡Tu equipo fue curado al 100% en Meseta Añil!',
      '💖'
    );
    void gameStore.save(false);
  }

  function startLeagueRun(options: StartLeagueRunOptions = {}): boolean {
    if (!isEligibleForLeague.value) {
      uiStore.notify(`Necesitás las ${LEAGUE_REQUIRED_BADGES} medallas de Kanto.`, '🏅');
      return false;
    }

    const mode: LeagueModeId =
      options.mode ?? (hasChampionTitle.value ? 'title_defense' : 'classic');
    const mutators: LeagueMutatorId[] = [...(options.mutators ?? [])];

    let tier: LeagueTier;
    if (options.tier) {
      tier = options.tier;
    } else if (!hasChampionTitle.value) {
      tier = 'initial';
    } else if (mode === 'draft' || !isWeeklyRematchRewardAvailable.value) {
      tier = 'free';
    } else {
      tier = 'rematch';
    }

    const activeTeam = mode === 'draft' ? (options.draftTeam ?? []) : gameStore.state.team;
    const living = activeTeam.filter((p) => p && (p.hp ?? 0) > 0);
    if (living.length === 0) {
      uiStore.notify('Necesitás al menos 1 Pokémon vivo en tu equipo.', '⚠️');
      return false;
    }

    let monotypeType: LeagueActiveRun['monotypeType'] = null;
    if (mutators.includes('monotype')) {
      const check = validateMonotypeTeam(living);
      if (!check.valid || !check.sharedType) {
        uiStore.notify('El mutador Monotype exige que todo tu equipo comparta 1 tipo.', '⚠️');
        return false;
      }
      monotypeType = check.sharedType;
    }

    if (mode === 'draft') {
      if ((gameStore.state.money ?? 0) < LEAGUE_DRAFT_ENTRY_FEE) {
        uiStore.notify(
          `Necesitás ₽${LEAGUE_DRAFT_ENTRY_FEE.toLocaleString()} para inscribirte en Liga Draft.`,
          '⚠️'
        );
        return false;
      }
      gameStore.state.money = (gameStore.state.money ?? 0) - LEAGUE_DRAFT_ENTRY_FEE;
    }

    activeRun.value = {
      tier,
      mode,
      mutators,
      monotypeType,
      currentRoomIndex: 0,
      faintedUids: [],
      draftTeam: mode === 'draft' ? (options.draftTeam ?? []).map((p) => cloneReactive(p)) : [],
      runStats: {
        totalTurns: 0,
        totalKos: 0,
        pokemonMetrics: []
      },
      startedAt: Temporal.Now.instant().toString()
    };
    pendingDraftSwap.value = false;
    lastDraftEnemyPool.value = [];
    void gameStore.save(false);
    modalStore.open('LeagueCorridor');
    return true;
  }

  function applyDraftSwap(replaceIndex: number, stolenEnemy: Pokemon): void {
    const run = activeRun.value;
    if (!run || run.mode !== 'draft') return;
    if (replaceIndex < 0 || replaceIndex >= run.draftTeam.length) return;
    const nextDraft = [...run.draftTeam];
    nextDraft[replaceIndex] = stolenEnemy;
    activeRun.value = {
      ...run,
      draftTeam: nextDraft
    };
    pendingDraftSwap.value = false;
    lastDraftEnemyPool.value = [];
    void gameStore.save(false);
  }

  function skipDraftSwap(): void {
    pendingDraftSwap.value = false;
    lastDraftEnemyPool.value = [];
  }

  function abandonLeagueRun(): void {
    activeRun.value = null;
    pendingDraftSwap.value = false;
    lastDraftEnemyPool.value = [];
    void gameStore.save(false);
    uiStore.notify('Te retiraste de la Meseta Añil.', '🏳️');
    modalStore.open('IndigoPlateau');
  }

  async function resolveRoom5Opponent(challengerBase: LeagueChallenger): Promise<{
    trainerName: string;
    spriteId: NpcSpriteId;
    quote: string;
    enemyTeam: Pokemon[];
  }> {
    const run = activeRun.value;
    if (!run || run.mode !== 'title_defense') {
      const roster =
        run?.tier === 'rematch' ? challengerBase.rematchTeam : challengerBase.initialTeam;
      const team = roster
        .map((spec) =>
          makePokemon(spec.speciesId, spec.level, spec.heldItem ? { heldItem: spec.heldItem } : {})
        )
        .filter((p): p is Pokemon => Boolean(p));
      return {
        trainerName: challengerBase.name,
        spriteId: challengerBase.spriteId,
        quote: challengerBase.introLine,
        enemyTeam: team
      };
    }

    if (ghostChallengers.value.length === 0) {
      await loadGhostChallengers();
    }

    if (ghostChallengers.value.length > 0 && Math.random() < LEAGUE_GHOST_CHALLENGER_CHANCE) {
      const ghost =
        ghostChallengers.value[Math.floor(Math.random() * ghostChallengers.value.length)]!;
      try {
        const parsed: unknown = JSON.parse(ghost.serializedTeam);
        const restored = deserializePokemonTeam(parsed);
        if (restored.length > 0) {
          const normalized = restored.map((mon) => ({
            ...mon,
            level: Math.max(78, Math.min(85, mon.level || 80)),
            hp: mon.maxHp,
            status: '' as const,
            fainted: false
          }));
          return {
            trainerName: `Campeón ${ghost.trainerName}`,
            spriteId: 'blue-gen3champion',
            quote: `¡Vine a defender mi lugar en el Salón de la Fama contra vos!`,
            enemyTeam: normalized
          };
        }
      } catch (err) {
        logger.warn('[LeagueStore] Ghost challenger lookup failed, falling back to PvE', {
          cause: err
        });
      }
    }

    const pve = getTitleDefenseChallengerById(pickRandomTitleDefenseId());
    const team = pve.rematchTeam
      .map((spec) =>
        makePokemon(spec.speciesId, spec.level, spec.heldItem ? { heldItem: spec.heldItem } : {})
      )
      .filter((p): p is Pokemon => Boolean(p));
    return {
      trainerName: pve.name,
      spriteId: pve.spriteId,
      quote: pve.introLine,
      enemyTeam: team
    };
  }

  async function recordHallOfFameEntry(
    run: LeagueActiveRun,
    awards: LeagueAwardsSummary
  ): Promise<void> {
    const userId = authStore.currentUserId;
    const trainerName = authStore.user?.user_metadata?.username || 'Entrenador';
    const sourceTeam = run.mode === 'draft' ? [...run.draftTeam] : gameStore.state.team;
    const validTeam = sourceTeam.filter((p): p is Pokemon => Boolean(p));
    const teamSummary = validTeam.map((p) => ({
      speciesId: p.id,
      name: p.name,
      level: p.level,
      isShiny: Boolean(p.isShiny)
    }));
    const serializedTeam = serializePokemonTeam(validTeam);
    const mvpSpeciesId = awards.mvp?.speciesId ?? validTeam[0]?.id ?? null;

    const entryId = crypto.randomUUID();
    const inductedAt = Temporal.Now.instant().toString();
    const runNumber = hallOfFameEntries.value.length + 1;

    const entry: HallOfFameEntry = {
      id: entryId,
      userId,
      trainerName,
      tier: run.tier,
      mode: run.mode,
      mutators: [...run.mutators],
      turnsCount: run.runStats.totalTurns,
      mvpSpeciesId,
      runNumber,
      teamSummary,
      serializedTeam: JSON.stringify(serializedTeam),
      inductedAt
    };

    hallOfFameEntries.value = [entry, ...hallOfFameEntries.value];

    const { data, error } = await db.rpc('record_hall_of_fame', {
      p_tier: run.tier,
      p_team_data: teamSummary,
      p_mode: run.mode,
      p_mutators: [...run.mutators],
      p_turns_count: run.runStats.totalTurns,
      p_mvp_species_id: mvpSpeciesId,
      p_serialized_team: serializedTeam
    });
    const res = data as { ok?: boolean; id?: string; run_number?: number } | null;
    if (error || !res?.ok) {
      hallOfFameEntries.value = hallOfFameEntries.value.filter((e) => e.id !== entryId);
      logger.warn('LeagueStore', 'Failed to persist hall_of_fame entry', {
        cause: error ?? res
      });
      return;
    }
    if (res.id || typeof res.run_number === 'number') {
      const updatedEntry: HallOfFameEntry = {
        ...entry,
        ...(res.id ? { id: res.id } : {}),
        ...(typeof res.run_number === 'number' ? { runNumber: res.run_number } : {})
      };
      hallOfFameEntries.value = hallOfFameEntries.value.map((e) =>
        e.id === entryId ? updatedEntry : e
      );
    }
  }

  async function onLeagueBattleFinished(
    won: boolean,
    roomSummary?: LeagueRoomBattleSummary,
    enemyTeamPool?: readonly Pokemon[]
  ): Promise<void> {
    const run = activeRun.value;
    if (!run) return;

    if (hallOfFameEntries.value.length === 0) {
      await loadHallOfFame();
    }

    const challenger = getLeagueChallengerByRoom(run.currentRoomIndex);
    const updatedMetrics = roomSummary
      ? mergePokemonMetrics(run.runStats.pokemonMetrics, roomSummary.pokemonMetrics)
      : [...run.runStats.pokemonMetrics];
    const roomKos = roomSummary ? roomSummary.pokemonMetrics.reduce((acc, m) => acc + m.kos, 0) : 0;
    const updatedStats = {
      totalTurns: run.runStats.totalTurns + (roomSummary?.turns ?? 0),
      totalKos: run.runStats.totalKos + roomKos,
      pokemonMetrics: updatedMetrics
    };

    const nextFainted = new Set(run.faintedUids);
    if (run.mutators.includes('permadeath_run')) {
      const teamToCheck = run.mode === 'draft' ? run.draftTeam : gameStore.state.team;
      for (const mon of teamToCheck) {
        if (mon && (mon.hp ?? 0) <= 0) {
          nextFainted.add(mon.uid);
        }
      }
    }

    if (!won) {
      activeRun.value = null;
      pendingDraftSwap.value = false;
      lastDraftEnemyPool.value = [];
      healTeamAtLobby();
      uiStore.notify('Caíste en la Liga Pokémon. Volvés al lobby de Meseta Añil.', '😵');
      modalStore.open('IndigoPlateau');
      return;
    }

    if (run.currentRoomIndex < 4) {
      activeRun.value = {
        ...run,
        currentRoomIndex: run.currentRoomIndex + 1,
        faintedUids: [...nextFainted],
        runStats: updatedStats
      };
      if (run.mode === 'draft' && enemyTeamPool && enemyTeamPool.length > 0) {
        lastDraftEnemyPool.value = [...enemyTeamPool];
        pendingDraftSwap.value = true;
      }
      uiStore.notify(
        `¡Venciste a ${challenger.name}! Prepará tu equipo para la siguiente sala.`,
        '🏆'
      );
      void gameStore.save(false);
      modalStore.open('LeagueCorridor');
      return;
    }

    // Champion defeated!
    const completedRun: LeagueActiveRun = {
      ...run,
      faintedUids: [...nextFainted],
      runStats: updatedStats
    };
    const isFirstTime = !hasChampionTitle.value;
    const rewards = resolveLeagueCompletionRewards({
      isFirstTime,
      tier: run.tier,
      currentWeekKey: currentWeekKey.value,
      lastRematchRewardWeek: lastRematchRewardWeek.value,
      mutators: run.mutators,
      playerClass: gameStore.state.playerClass ?? 'entrenador'
    });

    gameStore.state.money = (gameStore.state.money ?? 0) + rewards.money;
    gameStore.state.battleCoins = (gameStore.state.battleCoins ?? 0) + rewards.battleCoins;
    for (const item of rewards.items) {
      inventoryStore.addItem(item.id, item.qty);
    }
    if (rewards.reputationBonus > 0 && gameStore.state.classData) {
      gameStore.state.classData.reputation =
        (Number(gameStore.state.classData.reputation) || 0) + rewards.reputationBonus;
    }

    const unlocked = new Set(gameStore.state.unlockedCosmetics ?? []);
    if (rewards.unlockLevelCap100) {
      hasChampionTitle.value = true;
      gameStore.state.hasChampionTitle = true;
      unlocked.add('league_champion');
      unlocked.add('av-league-champion');
      unlocked.add('av-sq-league-champion');
    }

    const seals = new Set<LeagueMasterySealId>(gameStore.state.leagueMasterySeals ?? []);
    if (run.mutators.length > 0) {
      seals.add('mutator_clear');
      unlocked.add('league_master');
      unlocked.add('nt-league-master');
    }
    if (run.mutators.includes('monotype') && run.monotypeType) {
      const sealKey = MONOTYPE_SEAL_BY_TYPE[run.monotypeType];
      seals.add(sealKey);
      unlocked.add('league_monotype');
      unlocked.add('nt-monotype-champ');
    }
    gameStore.state.leagueMasterySeals = [...seals];
    gameStore.state.unlockedCosmetics = [...unlocked];

    const awards = evaluateLeagueAwards(updatedStats.pokemonMetrics);
    lastRunAwards.value = awards;
    isFirstCrownCeremonyPending.value = isFirstTime;

    await recordHallOfFameEntry(completedRun, awards);
    activeRun.value = null;
    pendingDraftSwap.value = false;
    lastDraftEnemyPool.value = [];

    gameBus.emit('PLAY_SOUND', 'levelUp');

    uiStore.notify(
      rewards.money > 0
        ? `¡Campeón de Kanto! +₽${rewards.money.toLocaleString()} y +${rewards.battleCoins} BC`
        : `¡Victoria de Liga registrada! +${rewards.battleCoins} BC`,
      '👑'
    );
    await gameStore.save(false, true, true);
    modalStore.open('HallOfFame');
  }

  function completeFirstCrownCredits(): void {
    if (!isFirstCrownCeremonyPending.value) return;
    isFirstCrownCeremonyPending.value = false;
    radioStore.broadcast({
      kind: 'world_event',
      eventName: 'Meseta Añil',
      summary: '¡Tenemos nuevo Campeón en Kanto! Se detectan movimientos inusuales en la región.'
    });
  }

  function mapHofRow(r: HallOfFameRow): HallOfFameEntry {
    const rawMvp = typeof r.mvp_species_id === 'string' ? r.mvp_species_id : null;
    const mvpSpeciesId: PokemonSpeciesId | null =
      rawMvp && isPokemonSpeciesId(rawMvp) ? rawMvp : null;
    const serializedTeam =
      r.serialized_team === null || r.serialized_team === undefined
        ? undefined
        : typeof r.serialized_team === 'string'
          ? r.serialized_team
          : JSON.stringify(r.serialized_team);

    return {
      id: String(r.id ?? ''),
      userId: String(r.user_id ?? ''),
      trainerName: String(r.trainer_name ?? 'Entrenador'),
      tier: parseTier(r.tier),
      mode: parseMode(r.mode),
      mutators: parseMutators(r.mutators),
      turnsCount: Number(r.turns_count ?? 0),
      mvpSpeciesId,
      runNumber: Number(r.run_number ?? 1),
      teamSummary: parseTeamSummary(r.team_data),
      serializedTeam,
      inductedAt: String(r.inducted_at ?? '')
    };
  }

  async function loadHallOfFame(): Promise<void> {
    isLoadingHof.value = true;
    try {
      const { data, error } = await db
        .from('hall_of_fame')
        .select(
          'id, user_id, trainer_name, tier, mode, mutators, turns_count, mvp_species_id, run_number, team_data, serialized_team, inducted_at'
        )
        .eq('user_id', authStore.currentUserId)
        .order('inducted_at', { ascending: false })
        .limit(20);

      if (error) {
        logger.warn('LeagueStore', 'Failed loading hall_of_fame', { cause: error });
        return;
      }

      hallOfFameEntries.value = ((data ?? []) as HallOfFameRow[]).map(mapHofRow);
    } finally {
      isLoadingHof.value = false;
    }
  }

  async function loadCommunityHallOfFame(): Promise<void> {
    const { data, error } = await db
      .from('hall_of_fame')
      .select(
        'id, user_id, trainer_name, tier, mode, mutators, turns_count, mvp_species_id, run_number, team_data, inducted_at'
      )
      .order('inducted_at', { ascending: false })
      .limit(15);

    if (error) {
      logger.warn('LeagueStore', 'Failed loading community hall_of_fame', { cause: error });
      return;
    }

    communityHofEntries.value = ((data ?? []) as HallOfFameRow[]).map(mapHofRow);
  }

  async function loadGhostChallengers(): Promise<void> {
    const { data, error } = await db.rpc('get_league_ghost_challengers', {
      p_limit: 10
    });
    if (error || !Array.isArray(data)) return;
    ghostChallengers.value = (data as GhostChallengerRow[])
      .filter((r) => Boolean(r.serialized_team))
      .map((r) => ({
        id: String(r.id ?? ''),
        trainerName: String(r.trainer_name ?? 'Campeón'),
        mode: parseMode(r.mode),
        serializedTeam:
          typeof r.serialized_team === 'string'
            ? r.serialized_team
            : JSON.stringify(r.serialized_team),
        inductedAt: String(r.inducted_at ?? '')
      }));
  }

  return {
    activeRun,
    hallOfFameEntries,
    communityHofEntries,
    ghostChallengers,
    isLoadingHof,
    lastRunAwards,
    lastDraftEnemyPool,
    pendingDraftSwap,
    isFirstCrownCeremonyPending,
    hasChampionTitle,
    lastRematchRewardWeek,
    currentWeekKey,
    isEligibleForLeague,
    isWeeklyRematchRewardAvailable,
    currentChallenger,
    currentLevelCap,
    healTeamAtLobby,
    startLeagueRun,
    applyDraftSwap,
    skipDraftSwap,
    abandonLeagueRun,
    resolveRoom5Opponent,
    onLeagueBattleFinished,
    completeFirstCrownCredits,
    loadHallOfFame,
    loadCommunityHallOfFame,
    loadGhostChallengers
  };
});
