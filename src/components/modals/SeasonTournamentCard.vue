<script setup lang="ts">
import PVIcon from '@/components/common/PVIcon.vue';
import PokemonTypeTag from '@/components/shared/PokemonTypeTag.vue';
import type { PokemonType } from '@/data/battle/types';
import type { SeasonalThemeConfig } from '@/data/system/rankedData';
import { getAssetUrl, ASSET_TYPES } from '@/logic/services/assetService';

interface Props {
  currentTheme: SeasonalThemeConfig;
  allowedTypes?: readonly PokemonType[];
  levelCap?: string | number;
  clickable?: boolean;
}

withDefaults(defineProps<Props>(), {
  allowedTypes: () => [],
  levelCap: '50',
  clickable: false
});

const emit = defineEmits<(e: 'click') => void>();

const getPokemonRewardSprite = (species: string, isShiny: boolean = false): string => {
  return getAssetUrl(ASSET_TYPES.POKEMON, species, {
    shiny: isShiny,
    form: 'front'
  });
};
</script>

<template>
  <section
    id="season-tournament-card-section-clickable"
    v-gsap-hover
    role="button"
    tabindex="0"
    class="season-tournament-card"
    :class="{ 'is-clickable': clickable }"
    @click="clickable ? emit('click') : undefined"
  >
    <div class="tournament-banner-wrapper">
      <img
        :src="getAssetUrl(ASSET_TYPES.BANNER, currentTheme.bannerImage)"
        :alt="currentTheme.name"
        class="tournament-banner-img allow-aliasing"
        width="32"
        height="32"
      />
    </div>

    <div class="tournament-details">
      <div class="tournament-header-row">
        <span class="season-badge">TORNEO DE TEMPORADA</span>
        <h3 class="tournament-name text-outline">
          {{ currentTheme.name }}
        </h3>
      </div>

      <p class="tournament-desc">
        {{ currentTheme.description }}
      </p>

      <div class="tournament-badges-row">
        <span class="rule-badge text-outline">
          <PVIcon name="battle" :size="16" /> 6 vs 6 (Single)
        </span>
        <span class="rule-badge text-outline">
          <span class="emoji">⭐</span> Nivel Máx: {{ levelCap }}
        </span>
        <span v-if="currentTheme.isLittleCup" class="rule-badge special-rule text-outline">
          <PVIcon name="egg" :size="16" /> Little Cup
        </span>
        <span v-if="currentTheme.requiresMonotype" class="rule-badge special-rule text-outline">
          <PVIcon name="genetics" :size="16" /> Monotipo
        </span>
        <span v-if="currentTheme.requiresDualType" class="rule-badge special-rule text-outline">
          <PVIcon name="bolt" :size="16" /> Doble Tipo
        </span>

        <!-- Allowed Types Badges -->
        <div v-if="allowedTypes && allowedTypes.length" class="types-pills-row">
          <PokemonTypeTag v-for="t in allowedTypes" :key="t" :type="t" size="ssm" />
        </div>
        <span v-else class="rule-badge all-types text-outline"> Todos los tipos permitidos </span>
      </div>

      <!-- Shiny Reward Preview for Diamante / Maestro -->
      <div class="tournament-reward-preview">
        <img
          :src="getPokemonRewardSprite(currentTheme.rewardPokemon.maestro.species, true)"
          :alt="currentTheme.rewardPokemon.maestro.species"
          class="reward-sprite pixel-art"
          width="32"
          height="32"
        />
        <div class="reward-text-group">
          <span class="reward-tag text-outline">RECOMPENSA EXCLUSIVA MAESTRO</span>
          <span class="reward-name text-outline">
            <PVIcon name="shiny" :size="16" />
            {{ currentTheme.rewardPokemon.maestro.species }} SHINY (IVs 31x4)
          </span>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped lang="scss" src="@/styles/components/_arena.scss"></style>
<style scoped lang="scss">
.is-clickable {
  cursor: pointer;
}
</style>
