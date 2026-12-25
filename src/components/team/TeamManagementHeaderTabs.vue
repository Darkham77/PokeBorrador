<script setup lang="ts">
import { useTemplateRef } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import PVTooltip from '@/components/common/PVTooltip.vue';
import { useHorizontalScrollFade } from '@/composables/ui/useHorizontalScrollFade';
import { MAX_POKEMON_TEAM_SIZE } from '@/logic/constants/gameplay';
import type { TeamManagementTab } from '@/types/battle/pvp';

withDefaults(
  defineProps<{
    activeTab: TeamManagementTab;
    adventureCount?: number;
    pvpCount?: number;
    pvp6Count?: number;
    warCount?: number;
    maxWarSlots?: number;
  }>(),
  {
    adventureCount: 0,
    pvpCount: 0,
    pvp6Count: 0,
    warCount: 0,
    maxWarSlots: MAX_POKEMON_TEAM_SIZE
  }
);

const emit = defineEmits<(e: 'select-tab', tab: TeamManagementTab) => void>();
const tabsRef = useTemplateRef<HTMLElement>('tabsRef');
const { hasMoreStart, hasMoreEnd } = useHorizontalScrollFade(tabsRef);

function selectTab(tab: TeamManagementTab, event: MouseEvent): void {
  const target = event.currentTarget as HTMLElement | null;
  target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  emit('select-tab', tab);
}
</script>

<template>
  <div
    ref="tabsRef"
    class="team-header-tabs"
    :class="{ 'has-fade-start': hasMoreStart, 'has-fade-end': hasMoreEnd }"
  >
    <PVTooltip
      title="EQUIPO DE AVENTURA"
      description="Tu equipo principal para viajar por el mapa y enfrentarte a gimnasios."
      position="top"
    >
      <button
        id="team-management-tab-adventure-btn"
        class="tm-tab"
        :class="{ active: activeTab === 'adventure' }"
        @click="selectTab('adventure', $event)"
      >
        <PVIcon name="bag" :size="16" />
        <span>AVENTURA</span>
        <span class="tab-count">{{ adventureCount }}/6</span>
      </button>
    </PVTooltip>

    <PVTooltip
      title="EQUIPO PVP 3v3"
      description="Selecciona tus 3 Pokémon para combates online 3v3 contra otros jugadores."
      position="top"
    >
      <button
        id="team-management-tab-pvp-btn"
        class="tm-tab"
        :class="{ active: activeTab === 'pvp' }"
        @click="selectTab('pvp', $event)"
      >
        <PVIcon name="battle" :size="16" />
        <span>PVP 3v3</span>
        <span class="tab-count">{{ pvpCount }}/3</span>
      </button>
    </PVTooltip>

    <PVTooltip
      title="EQUIPO PVP 6v6"
      description="Selecciona tus 6 Pokémon para combates online 6v6 contra otros jugadores."
      position="top"
    >
      <button
        id="team-management-tab-pvp6-btn"
        class="tm-tab"
        :class="{ active: activeTab === 'pvp6' }"
        @click="selectTab('pvp6', $event)"
      >
        <PVIcon name="battle" :size="16" />
        <span>PVP 6v6</span>
        <span class="tab-count">{{ pvp6Count }}/6</span>
      </button>
    </PVTooltip>

    <PVTooltip
      title="EQUIPO DE GUERRA"
      description="Tus Pokémon asignados para defender y atacar en Guerras de Clanes."
      position="top"
    >
      <button
        id="team-management-tab-war-btn"
        class="tm-tab"
        :class="{ active: activeTab === 'war' }"
        @click="selectTab('war', $event)"
      >
        <PVIcon name="defense" :size="16" />
        <span>GUERRA</span>
        <span class="tab-count">{{ warCount }}/{{ maxWarSlots }}</span>
      </button>
    </PVTooltip>
  </div>
</template>

<style scoped src="./TeamManagementHeaderTabs.styles.scss" lang="scss"></style>
