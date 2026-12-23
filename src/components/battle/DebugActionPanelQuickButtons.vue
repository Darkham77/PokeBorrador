<script setup lang="ts">
import PVIcon from '@/components/common/PVIcon.vue';
import { useBattleStore } from '@/stores/battle/battle';

const battleStore = useBattleStore();

const defeatEnemy = async (): Promise<void> => {
  const e = battleStore.enemy;
  if (!e) return;
  battleStore.addLog('DEBUG: Ejecutando Daño Máximo...', 'log-info', e);
  e.hp = 0;
  await battleStore.handleFaint('enemy');
};

const defeatPlayer = async (): Promise<void> => {
  const p = battleStore.player;
  if (!p) return;
  battleStore.addLog('DEBUG: Ejecutando Suicidio...', 'log-info', p);
  p.hp = 0;
  await battleStore.handleFaint('player');
};

const healPlayer = (): void => {
  const p = battleStore.player;
  if (!p) return;
  p.hp = p.maxHp;
  p.status = '';
  battleStore.addLog('DEBUG: Jugador curado.', 'log-info', p);
};

const healEnemy = (): void => {
  const e = battleStore.enemy;
  if (!e) return;
  e.hp = e.maxHp;
  e.status = '';
  battleStore.addLog('DEBUG: Enemigo curado.', 'log-info', e);
};

const addExpForNextLevel = async (): Promise<void> => {
  await battleStore.awardDebugExp();
};

const drainPP = (): void => {
  const p = battleStore.player;
  if (!p) return;
  p.moves.forEach((m) => {
    if (m) m.pp = 1;
  });
  battleStore.addLog('DEBUG: PP de todos los movimientos seteados a 1.', 'log-info', p);
};
</script>

<template>
  <div class="quick-actions-group">
    <div class="debug-row">
      <button id="battle-debug-kill-enemy-btn" class="debug-btn kill-btn" @click.stop="defeatEnemy">
        KILL ENEMY
      </button>
      <button
        id="battle-debug-kill-player-btn"
        class="debug-btn kill-btn"
        @click.stop="defeatPlayer"
      >
        KILL ME
      </button>
      <button id="battle-debug-heal-player-btn" class="debug-btn heal-btn" @click.stop="healPlayer">
        HEAL ME
      </button>
      <button id="battle-debug-heal-enemy-btn" class="debug-btn heal-btn" @click.stop="healEnemy">
        HEAL ENEMY
      </button>
    </div>
    <div class="debug-row">
      <button id="battle-debug-exp-btn" class="debug-btn exp-btn" @click.stop="addExpForNextLevel">
        <PVIcon name="bolt" :size="16" /> EXP AL SIGUIENTE NIVEL
      </button>
    </div>
    <div class="debug-row">
      <button id="battle-debug-pp-btn" class="debug-btn pp-drain-btn" @click.stop="drainPP">
        <span class="emoji">🧪</span> PP <span class="emoji">→</span> 1 (SOFTLOCK TEST)
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss" src="@/styles/components/_debug-action-panel.scss"></style>
