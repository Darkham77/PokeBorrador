<script setup lang="ts">
import { useClipboard } from '@vueuse/core';
import { computed } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import { parseBattleReplayRecord } from '@/logic/pvp/replayCodeGenerator';
import { useGameStore } from '@/stores/game';
import { useLivePvPStore } from '@/stores/livePvP';
import { usePvPStore } from '@/stores/pvp';
import { useUIStore } from '@/stores/ui';
import type { PersonalPvPMatchSummary } from '@/types/battle/pvp';

import ArenaMatchHistoryCard from './ArenaMatchHistoryCard.vue';

const pvpStore = usePvPStore();
const livePvPStore = useLivePvPStore();
const uiStore = useUIStore();
const gameStore = useGameStore();
const { copy } = useClipboard();

const history = computed(() => pvpStore.personalMatchHistory);

async function copyBattleCode(code: string): Promise<void> {
  await copy(code);
  uiStore.notify(`Código ${code} copiado al portapapeles.`, '📋');
}

async function watchReplay(match: PersonalPvPMatchSummary): Promise<void> {
  if (!gameStore.db) {
    uiStore.notify('Base de datos no disponible.', '⚠️');
    return;
  }
  uiStore.notify('Cargando repetición...', '⏳');
  try {
    const { data, error } = await gameStore.db
      .from('battle_replays')
      .select(
        'id, battle_code, p1_user_id, p2_user_id, p1_data, p2_data, choice_stream, initial_seed, winner_side, turns_count, theme_id, created_at'
      )
      .eq('battle_code', match.battleCode)
      .maybeSingle();

    if (error || !data) {
      uiStore.notify('Repetición no encontrada en el servidor.', '🔍');
      return;
    }
    livePvPStore.watchReplay(parseBattleReplayRecord(data as Record<string, unknown>)); // open-record: Generic key-value data dictionary container
  } catch {
    uiStore.notify('Error al cargar la repetición.', '❌');
  }
}
</script>

<template>
  <div class="arena-match-history-section">
    <div v-if="history.length === 0" class="empty-history-box">
      <span class="empty-icon"><PVIcon name="battle" :size="16" /></span>
      <h4 class="empty-title text-outline">SIN COMBATES REGISTRADOS</h4>
      <p class="empty-desc">
        Tus partidas clasificatorias y duelos amistosos aparecerán aquí automáticamente.
      </p>
    </div>

    <div v-else class="history-list">
      <ArenaMatchHistoryCard
        v-for="item in history"
        :key="item.id || item.battleCode"
        :item="item"
        @watch-replay="watchReplay"
        @copy-code="copyBattleCode"
      />
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

.arena-match-history-section {
  display: flex;
  flex-direction: column;
  gap: $spacing-md-alt;
  width: 100%;
}

.empty-history-box {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  padding: 40px 20px;
  border: 1px dashed Rgb(255 255 255 / 10%);
  border-radius: $radius-2xl;
  background: Rgb(15 23 42 / 40%);
  text-align: center;

  .empty-icon {
    font-size: var(--font-32);
    margin-bottom: 8px;
  }

  .empty-title {
    margin: 0 0 6px;
    color: var(--yellow);
    font-family: $font-family-pokemon;
    font-size: var(--font-13);
  }

  .empty-desc {
    max-width: 320px;
    margin: 0;
    color: var(--gray, var(--slate-400));
    font-size: var(--font-11);
  }
}

.history-list {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}
</style>
