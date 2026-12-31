<script setup lang="ts">
import { gsap } from 'gsap';
import { storeToRefs } from 'pinia';
import { computed, nextTick, onMounted, ref } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import { STARTER_POKEMON } from '@/data/pokemon/starters';
import { LEAGUE_MUTATOR_CONFIGS, LEAGUE_ROOM_WEATHERS } from '@/data/world/pokemonLeague';
import { makePokemon } from '@/logic/pokemon/pokemonFactory';
import { ASSET_TYPES, getAssetUrl } from '@/logic/services/assetService';
import { useBattleStore } from '@/stores/battle/battle';
import { useGameStore } from '@/stores/game';
import { useLeagueStore } from '@/stores/league';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';
import type { Pokemon } from '@/types/pokemon/pokemon';

interface Props {
  id?: string;
  show?: boolean;
}

withDefaults(defineProps<Props>(), {
  id: 'league-corridor-modal',
  show: true
});

const emit = defineEmits<{
  close: [];
}>();

const CORRIDOR_ENTRANCE_DUR_SEC = 0.35 as const;
const CORRIDOR_Y_OFFSET_PX = 12 as const;

const ROOM_THEME_CLASSES = [
  'room-ice',
  'room-fighting',
  'room-ghost',
  'room-dragon',
  'room-champion'
] as const;

const STARTER_IDS_SET: ReadonlySet<PokemonSpeciesId> = new Set<PokemonSpeciesId>(
  STARTER_POKEMON.map((s) => s.id)
);

const leagueStore = useLeagueStore();
const battleStore = useBattleStore();
const gameStore = useGameStore();
const modalStore = useModalStore();
const uiStore = useUIStore();

const { activeRun, currentChallenger, pendingDraftSwap } = storeToRefs(leagueStore);
const cardRef = ref<HTMLElement | null>(null);

const roomIndex = computed(() => activeRun.value?.currentRoomIndex ?? 0);
const roomLabel = computed(() => `SALA ${roomIndex.value + 1} / 5`);
const roomThemeClass = computed(() => ROOM_THEME_CLASSES[roomIndex.value] ?? 'room-champion');

const isDraftMode = computed(() => activeRun.value?.mode === 'draft');
const faintedSet = computed(() => new Set(activeRun.value?.faintedUids ?? []));

const displayedTeam = computed<readonly Pokemon[]>(() => {
  const run = activeRun.value;
  if (!run) return [];
  if (run.mode === 'draft') {
    return run.draftTeam;
  }
  return gameStore.state.team.filter((p): p is Pokemon => Boolean(p));
});

const eligibleLivingTeam = computed<Pokemon[]>(() => {
  const isPermadeath = activeRun.value?.mutators.includes('permadeath_run') ?? false;
  return displayedTeam.value.filter(
    (p) => (p.hp ?? 0) > 0 && (!isPermadeath || !faintedSet.value.has(p.uid))
  );
});

const reactiveChampionLine = computed<string | null>(() => {
  const run = activeRun.value;
  if (!run || run.tier !== 'initial' || roomIndex.value !== 4) return null;
  const dexCount = gameStore.state.pokedex.length;
  const hasStarter = displayedTeam.value.some((p) => STARTER_IDS_SET.has(p.id));
  if (hasStarter) {
    return `Veo que seguís con tu compañero inicial y ya registraste ${dexCount} especies. ¡Yo también pasé al Alto Mando antes que vos!`;
  }
  return `Registraste ${dexCount} especies para llegar hasta acá, pero yo ya vencí al Alto Mando primero.`;
});

onMounted(async () => {
  await nextTick();
  if (pendingDraftSwap.value) {
    modalStore.open('LeagueDraft');
  }
  if (!cardRef.value) return;
  const reducedMotion =
    typeof globalThis !== 'undefined' &&
    typeof globalThis.matchMedia === 'function' &&
    globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) return;
  gsap.from(cardRef.value, {
    opacity: 0,
    y: CORRIDOR_Y_OFFSET_PX,
    duration: CORRIDOR_ENTRANCE_DUR_SEC,
    ease: 'power2.out',
    clearProps: 'transform,opacity'
  });
});

const openBag = (): void => {
  modalStore.open('Inventory');
};

const openTeam = (): void => {
  modalStore.open('TeamManagement');
};

const openDraftSwap = (): void => {
  modalStore.open('LeagueDraft');
};

const handleRetire = (): void => {
  modalStore.open('Confirm', {
    title: 'ABANDONAR LIGA',
    message: '¿Seguro que querés retirarte de Meseta Añil? Perderás el progreso de esta corrida.',
    onConfirm: () => {
      leagueStore.abandonLeagueRun();
    }
  });
};

const handleStartRoom = async (): Promise<void> => {
  const run = activeRun.value;
  const challenger = currentChallenger.value;
  if (!run || !challenger || battleStore.isBattleActive) return;

  if (eligibleLivingTeam.value.length === 0) {
    uiStore.notify('No tenés Pokémon habilitados con HP para continuar.', '⚠️');
    return;
  }

  let trainerName = challenger.name;
  let trainerSprite = challenger.spriteId;
  let trainerQuote = challenger.introLine;
  let enemyTeam: Pokemon[] = [];

  if (run.currentRoomIndex === 4 && run.mode === 'title_defense') {
    const resolved = await leagueStore.resolveRoom5Opponent(challenger);
    trainerName = resolved.trainerName;
    trainerSprite = resolved.spriteId;
    trainerQuote = resolved.quote;
    enemyTeam = resolved.enemyTeam;
  } else {
    const roster = run.tier === 'initial' ? challenger.initialTeam : challenger.rematchTeam;
    for (const spec of roster) {
      const mon = makePokemon(
        spec.speciesId,
        spec.level,
        spec.heldItem ? { heldItem: spec.heldItem } : {}
      );
      if (mon) enemyTeam.push(mon);
    }
  }

  const lead = enemyTeam[0];
  if (!lead) {
    uiStore.notify('No se pudo preparar el equipo del retador.', '⚠️');
    return;
  }

  const noItems = run.mutators.includes('no_items');
  const useRoomWeather = run.mutators.includes('room_weather');
  const usePlayerTeamOverride = run.mode === 'draft' || run.mutators.includes('permadeath_run');

  emit('close');
  await battleStore.startBattle(lead, {
    isTrainer: true,
    isLeague: true,
    cannotEscape: true,
    wasSearching: false,
    locationId: 'indigo_plateau',
    trainerName,
    trainerSprite,
    trainerQuote,
    enemyTeam,
    allowBag: !noItems,
    ...(useRoomWeather
      ? { fixedWeather: LEAGUE_ROOM_WEATHERS[run.currentRoomIndex] ?? 'clear' }
      : {}),
    ...(usePlayerTeamOverride ? { playerTeam: [...eligibleLivingTeam.value] } : {})
  });
};
</script>

<template>
  <BaseModal
    :id="id"
    :show="show"
    :title="`PASILLO INTER-SALA - ${roomLabel}`"
    title-color="var(--yellow)"
    max-width="680px"
    variant="retro"
    @close="emit('close')"
  >
    <div v-if="currentChallenger && activeRun" class="corridor-body" :class="roomThemeClass">
      <div ref="cardRef" class="next-challenger-card">
        <img
          :src="getAssetUrl(ASSET_TYPES.TRAINER, currentChallenger.spriteId)"
          :alt="currentChallenger.name"
          width="72"
          height="72"
          class="challenger-sprite"
        />
        <span class="next-label">PRÓXIMO RETADOR</span>
        <span class="next-name">{{
          roomIndex === 4 &amp;&amp; activeRun.mode === 'title_defense'
            ? 'Retador al Trono'
            : currentChallenger.name
        }}</span>
        <span class="next-spec"
          >{{ currentChallenger.title }} - Tipo {{ currentChallenger.specialty }}</span
        >
        <p class="next-quote">"{{ reactiveChampionLine ?? currentChallenger.introLine }}"</p>
      </div>

      <div class="run-meta-strip">
        <span>Turnos acumulados: {{ activeRun.runStats.totalTurns }}</span>
        <span>KOs: {{ activeRun.runStats.totalKos }}</span>
        <span class="pc-locked-badge">PC bloqueado durante la corrida</span>
        <span v-if="activeRun.mutators.length > 0">
          Mutadores:
          {{ activeRun.mutators.map((m) => LEAGUE_MUTATOR_CONFIGS[m].label).join(', ') }}
        </span>
      </div>

      <div class="team-status-list">
        <div
          v-for="(poke, idx) in displayedTeam"
          :id="'league-corridor-poke-' + idx"
          :key="poke.uid"
          class="status-row"
          :class="{ 'is-locked': faintedSet.has(poke.uid) }"
        >
          <span class="status-name">{{ poke.name }}</span>
          <span class="status-hp">
            {{ faintedSet.has(poke.uid) ? 'BLOQUEADO' : `HP ${poke.hp ?? 0} / ${poke.maxHp ?? 0}` }}
          </span>
        </div>
      </div>

      <div v-if="pendingDraftSwap" class="draft-swap-banner">
        <button
          id="league-corridor-draft-swap-btn"
          type="button"
          class="corr-btn"
          @click="openDraftSwap"
        >
          Reclutar Pokémon del rival derrotado
        </button>
      </div>

      <div class="corridor-actions">
        <button
          id="league-corridor-bag-btn"
          type="button"
          class="corr-btn"
          :disabled="isDraftMode"
          @click="openBag"
        >
          <PVIcon name="bag" :size="16" />
          <span>Mochila</span>
        </button>
        <button
          id="league-corridor-team-btn"
          type="button"
          class="corr-btn"
          :disabled="isDraftMode"
          @click="openTeam"
        >
          <PVIcon name="bolt" :size="16" />
          <span>Equipo</span>
        </button>
        <button
          id="league-corridor-retire-btn"
          type="button"
          class="corr-btn corr-btn-danger"
          @click="handleRetire"
        >
          Retirarse
        </button>
        <button
          id="league-corridor-next-btn"
          type="button"
          class="corr-btn corr-btn-primary"
          :disabled="eligibleLivingTeam.length === 0"
          @click="handleStartRoom"
        >
          Avanzar a {{ roomLabel }}
        </button>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;
@use '@/styles/core/tools' as *;

.corridor-body {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
  padding: $spacing-md;
}

.next-challenger-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-xs;
  padding: 14px;
  border: 1px solid Rgb(250 204 21 / 30%);
  border-radius: $radius-lg;
  background: Rgb(15 23 42 / 90%);
  text-align: center;
}

.room-ice .next-challenger-card {
  border-color: var(--blue);
}

.room-fighting .next-challenger-card {
  border-color: var(--orange);
}

.room-ghost .next-challenger-card {
  border-color: var(--purple);
}

.room-dragon .next-challenger-card {
  border-color: var(--red);
}

.room-champion .next-challenger-card {
  border-color: var(--yellow);
}

.challenger-sprite {
  width: 72px;
  height: 72px;
  image-rendering: pixelated;
  object-fit: contain;
}

.next-label {
  @include pixelated;

  color: var(--yellow);
  font-size: var(--font-7);
}

.next-name {
  @include pixelated;

  color: var(--white);
  font-size: var(--font-12);
}

.next-spec {
  color: $gray;
  font-size: var(--font-8);
}

.next-quote {
  margin: 6px 0 0;
  color: var(--white);
  font-size: var(--font-8);
  font-style: italic;
}

.run-meta-strip {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: $spacing-md;
  color: $gray;
  font-size: var(--font-7);
}

.team-status-list {
  display: grid;
  gap: $spacing-sm-alt;
  grid-template-columns: repeat(2, 1fr);
}

.status-row {
  display: flex;
  justify-content: space-between;
  padding: 6px 10px;
  border: 1px solid Rgb(255 255 255 / 10%);
  border-radius: $radius-sm;
  background: Rgb(0 0 0 / 35%);
  font-size: var(--font-8);

  &.is-locked {
    opacity: 0.5;
    border-color: var(--red);
  }
}

.status-name {
  color: var(--white);
}

.status-hp {
  color: $gray;
}

.draft-swap-banner {
  display: flex;
  justify-content: center;
}

.corridor-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: $spacing-sm;
}

.corr-btn {
  @include pixelated;

  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: $spacing-sm-alt;
  padding: 10px 12px;
  border: 1px solid Rgb(255 255 255 / 15%);
  border-radius: $radius-md;
  background: Rgb(15 23 42 / 90%);
  color: var(--white);
  font-size: var(--font-8);
  flex: 1;
  cursor: pointer;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.corr-btn-danger {
  color: var(--red);
  border-color: Rgb(239 68 68 / 45%);
}

.corr-btn-primary {
  background: var(--yellow);
  color: var(--black);
  border-color: var(--yellow);
}
</style>
