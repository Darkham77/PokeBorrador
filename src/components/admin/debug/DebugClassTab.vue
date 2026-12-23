<script setup lang="ts">
import { ref, computed } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import { useDebugStore } from '@/stores/debug';
import { useGameStore } from '@/stores/game';

interface ViteDebugBridge extends Record<string, unknown> {
  // open-record: Generic key-value data dictionary container
  setClassLevel: (val: number) => void;
  setReputation: (val: number) => void;
  setPlayerClass: (cls: string) => void;
  clearClassCooldowns: () => void;
  toggleFastRankedDelay?: () => boolean;
}

const game = useGameStore();
const debugStore = useDebugStore();

const debugClassLevel = ref(game.state.classLevel || 1);
const debugReputation = ref(game.state.classData?.reputation || 0);

const isFastRanked = computed(() => debugStore.fastRankedDelay);

const getDebugBridge = (): ViteDebugBridge => globalThis.__VITE_DEBUG__ as ViteDebugBridge;

const setClassLevel = (): void => getDebugBridge().setClassLevel(debugClassLevel.value);
const setReputation = (): void => getDebugBridge().setReputation(debugReputation.value);
function setPlayerClass(c: string): void {
  getDebugBridge().setPlayerClass(c);
}
function clearClassCooldowns(): void {
  getDebugBridge().clearClassCooldowns();
}
function toggleFastRanked(): void {
  debugStore.fastRankedDelay = !debugStore.fastRankedDelay;
}
</script>

<template>
  <div class="debug-grid">
    <div class="debug-card">
      <label>Clase Jugador</label>
      <div class="button-row wrap">
        <PVTooltip
          v-for="c in ['entrenador', 'criador', 'cazabichos', 'rocket']"
          :key="c"
          :title="`Cambiar tu clase a ${c}.`"
        >
          <button
            id="debug-class-tab-btn-c"
            class="small-btn uppercase-btn"
            :class="{ active: game.state.playerClass === c }"
            @click.stop="setPlayerClass(c)"
          >
            {{ c }}
          </button>
        </PVTooltip>
        <PVTooltip title="Resetear tu clase de jugador.">
          <button
            id="debug-class-tab-btn-resetear"
            class="small-btn"
            @click.stop="setPlayerClass('none')"
          >
            RESETEAR
          </button>
        </PVTooltip>
      </div>
    </div>

    <div class="debug-card">
      <label>Cooldowns de Clases</label>
      <div class="button-row">
        <PVTooltip
          title="Elimina todos los cooldowns de clases (Rutas preferidas, Extorsión, Escáner IVs, etc.), Centro Pokémon y perfil"
        >
          <button
            id="debug-class-tab-btn-eliminar-cooldowns"
            class="btn-vicio-danger btn-vicio-sm"
            @click.stop="clearClassCooldowns"
          >
            <PVIcon name="bolt" :size="16" /> ELIMINAR COOLDOWNS
          </button>
        </PVTooltip>
      </div>
    </div>

    <div class="debug-card">
      <label>Nivel Clase</label>
      <div class="input-group">
        <input
          id="debug-class-tab-input-debugclasslevel"
          v-model="debugClassLevel"
          type="number"
          aria-label="Nivel Clase"
        />
        <PVTooltip title="Establece tu nivel de la clase activa.">
          <button id="debug-class-tab-btn-fijar" @click.stop="setClassLevel">FIJAR</button>
        </PVTooltip>
      </div>
    </div>

    <div class="debug-card">
      <label>Reputación</label>
      <div class="input-group">
        <input
          id="debug-class-tab-input-debugreputation"
          v-model="debugReputation"
          type="number"
          aria-label="Reputación"
        />
        <PVTooltip title="Establece tu reputación (clase Entrenador).">
          <button id="debug-class-tab-btn-fijar-2" @click.stop="setReputation">FIJAR</button>
        </PVTooltip>
      </div>
    </div>

    <div class="debug-card">
      <label>Demora Entrada a Ranked</label>
      <div class="button-row">
        <PVTooltip
          title="Alterna la demora para entrar a Ranked entre 5s (rápido para pruebas) y 60s (normal)."
        >
          <button
            id="debug-class-tab-btn-1"
            class="small-btn"
            :class="{ active: isFastRanked }"
            @click.stop="toggleFastRanked"
          >
            <span class="emoji">⏱️</span>
            {{ isFastRanked ? 'ESPERA RANKED: 5s (ACTIVO)' : 'ESPERA RANKED: 60s (NORMAL)' }}
          </button>
        </PVTooltip>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/components/debug';

.uppercase-btn {
  text-transform: uppercase;
}
</style>
