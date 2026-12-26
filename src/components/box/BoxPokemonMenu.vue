<script setup lang="ts">
import { computed } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import PVSpriteFX from '@/components/common/PVSpriteFX.vue';
import PVTooltip from '@/components/common/PVTooltip.vue';
import FriendshipSealBadge from '@/components/pokemon/FriendshipSealBadge.vue';
import PokemonTypePills from '@/components/shared/PokemonTypePills.vue';
import UnifiedBadgePill from '@/components/shared/UnifiedBadgePill.vue';
import { getNatureInfo } from '@/data/battle/natures';
import { toPokemonType, type PokemonType } from '@/data/battle/types';
import { getItemById } from '@/data/inventory/items';
import { MAX_POKEMON_TEAM_SIZE } from '@/logic/constants/gameplay';
import { isPokemonBusy } from '@/logic/constants/tags';
import { getFieldPassiveBadges } from '@/logic/pokemon/pokemonFieldAbilities';
import {
  calculateTotalPower,
  getPokemonTier,
  calculateRocketSellPrice as calculatePrice
} from '@/logic/pokemon/pokemonUtils';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { getAssetUrl, ASSET_TYPES } from '@/logic/services/assetService';
import { useBoxStore } from '@/stores/box';
import { useGameStore } from '@/stores/game';
import { useInventoryStore } from '@/stores/inventory/inventory';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';
import type { Pokemon } from '@/types/pokemon/pokemon';

import BoxPokemonMenuHeader from './BoxPokemonMenuHeader.vue';
import BoxPokemonMenuSummary from './BoxPokemonMenuSummary.vue';

interface Props {
  show?: boolean;
  boxIndex: number;
}

const props = withDefaults(defineProps<Props>(), {
  show: true
});

const emit = defineEmits<(e: 'close') => void>();

const gameStore = useGameStore();
const uiStore = useUIStore();
const boxStore = useBoxStore();

const pokemon = computed(() => gameStore.state.box[props.boxIndex] || null);
const natureData = computed(() => {
  const nat = pokemon.value?.nature;
  return nat ? getNatureInfo(nat) : null;
});
const pokemonTypes = computed<PokemonType[]>(() => {
  const p = pokemon.value;
  if (!p) return [];
  const types: PokemonType[] = [toPokemonType(p.type)];
  if (p.type2) types.push(toPokemonType(p.type2));
  return types;
});
interface EnrichedTeamMember {
  pokemon: Pokemon;
  index: number;
  tier: ReturnType<typeof getPokemonTier>;
  isPremiumTier: boolean;
  isDisabled: boolean;
  fieldPassive: ReturnType<typeof getFieldPassiveBadges>;
  spriteUrl: string;
}

const team = computed(() => gameStore.state.team || []);
const canAddToTeam = computed(() => team.value.length < MAX_POKEMON_TEAM_SIZE);
const totalPower = computed(() => (pokemon.value ? calculateTotalPower(pokemon.value) : 0));
const tierInfo = computed(() => (pokemon.value ? getPokemonTier(pokemon.value) : null));
const fieldPassive = computed(() => (pokemon.value ? getFieldPassiveBadges(pokemon.value) : null));
const isRocketMode = computed(() => gameStore.state.playerClass === 'rocket');

const totalIvs = computed(() => {
  if (!pokemon.value?.ivs) return 0;
  return Object.values(pokemon.value.ivs).reduce((sum, val) => sum + (Number(val) || 0), 0);
});

const pokemonSpriteUrl = computed(() => {
  if (!pokemon.value) return '';
  return getAssetUrl(ASSET_TYPES.POKEMON, pokemon.value.id, { isShiny: pokemon.value.isShiny });
});

const busyInfo = computed(() => {
  const p = pokemon.value;
  if (!p || !isPokemonBusy(p)) return null;
  if (p.inDaycare) return { icon: '🥚', label: 'Guardería' };
  if (p.onMission) return { icon: '🧭', label: 'Misión' };
  if (p.onEvent) return { icon: '🏆', label: 'Evento' };
  return { icon: '🛡️', label: 'Defensa' };
});

const enrichedTeam = computed<EnrichedTeamMember[]>(() => {
  const busyCurrent = isPokemonBusy(pokemon.value);
  return team.value.map((t, index) => {
    const tier = getPokemonTier(t);
    return {
      pokemon: t,
      index,
      tier,
      isPremiumTier: tier.tier === 'S' || tier.tier === 'S+',
      isDisabled: busyCurrent || isPokemonBusy(t),
      fieldPassive: getFieldPassiveBadges(t),
      spriteUrl: getAssetUrl(ASSET_TYPES.POKEMON, t.id, { isShiny: t.isShiny })
    };
  });
});

const abilityData = computed(() => {
  if (!pokemon.value || !pokemon.value.ability) return { name: '', desc: '' };
  const data = pokemonDataProvider.getAbilityData(pokemon.value.ability);
  return {
    name: data ? data.name : pokemon.value.ability,
    desc: data ? data.desc : ''
  };
});

const handleMoveToTeam = (): void => {
  const res = boxStore.moveBoxToTeam(props.boxIndex);
  if (res.success) {
    uiStore.notify(res.msg, '➕');
    emit('close');
  } else {
    uiStore.notify(res.msg, '⚠️');
  }
};

const handleSwap = (teamIndex: number): void => {
  const res = boxStore.swapBoxWithTeam(props.boxIndex, teamIndex);
  if (res.success) {
    uiStore.notify(res.msg, '↔️');
    emit('close');
  } else {
    uiStore.notify(res.msg, '⚠️');
  }
};

const handleDetail = (): void => {
  if (pokemon.value) {
    uiStore.openPokemonDetail(pokemon.value, props.boxIndex, 'box');
  }
};

const handleUseItem = (): void => {
  // Set target context directly in uiStore and open modal via modalStore
  // to avoid circular dependency issues with uiStore.toggleInventory
  uiStore.inventoryTarget = { context: 'box', index: props.boxIndex };
  useModalStore().open('Inventory');
};

const handleUnequipItem = (): void => {
  const inventoryStore = useInventoryStore();
  const unequipped = inventoryStore.unequipItem('box', props.boxIndex);
  if (unequipped) {
    const itemData = getItemById(unequipped);
    const displayName = itemData ? itemData.name : unequipped;
    uiStore.notify(`¡Se ha quitado el objeto: ${displayName}!`, '🎒');
  }
};

const handleMoveToBox = (): void => {
  useModalStore().open('BoxMove', {
    pokemon: pokemon.value,
    boxIndex: props.boxIndex
  });
};

const handleRelease = (): void => {
  if (!pokemon.value) return;
  if (pokemon.value.inDaycare) {
    uiStore.notify('No se puede liberar un Pokémon en la Guardería.', '⚠️');
    return;
  }

  uiStore.openConfirm({
    title: '⚡ LIBERAR POKÉMON',
    message: `¿Estás seguro de que querés liberar a ${pokemon.value.name}? Esta acción es permanente.`,
    onConfirm: () => {
      boxStore.boxReleaseSelected = [props.boxIndex];
      const names = boxStore.doBoxRelease();
      uiStore.notify(`¡${names[0]} fue liberado!`, '🌿');
      emit('close');
    }
  });
};

const handleSellRocket = (): void => {
  if (!pokemon.value) return;
  const price = calculatePrice(pokemon.value);

  uiStore.openConfirm({
    title: 'VENTA MERCADO NEGRO',
    message: `¿Estás seguro de que querés vender a ${pokemon.value.name} al Mercado Negro por ₽${price.toLocaleString()}? Esta acción es permanente.`,
    onConfirm: () => {
      boxStore.boxRocketSelected = [props.boxIndex];
      const { value } = boxStore.doBoxRocketSell();
      uiStore.notify(`¡Vendido por ₽${value.toLocaleString()}! 💀`, '🚀');
      emit('close');
    }
  });
};
</script>

<template>
  <BaseModal
    :show="show"
    variant="retro"
    max-width="500px"
    hide-header
    padding="raw"
    @close="emit('close')"
  >
    <div v-if="pokemon" class="box-menu-content">
      <!-- Premium Header Section -->
      <BoxPokemonMenuHeader
        :pokemon="pokemon"
        :tier-info="tierInfo"
        :total-ivs="totalIvs"
        :total-power="totalPower"
        :field-passive="fieldPassive"
      />

      <!-- Pokémon Summary (Sprite & Types) -->
      <BoxPokemonMenuSummary
        :pokemon="pokemon"
        :tier-info="tierInfo"
        :pokemon-sprite-url="pokemonSpriteUrl"
        :pokemon-types="pokemonTypes"
        :nature-data="natureData"
        :ability-data="abilityData"
        @detail="handleDetail"
      />

      <!-- Warning label for busy Pokémon -->
      <div v-if="busyInfo" class="busy-warning-banner">
        <PVIcon name="warning" :size="16" class="warning-icon" />
        <span class="warning-text">
          Este Pokémon está ocupado (<span class="emoji">{{ busyInfo.icon }}</span>
          {{ busyInfo.label }}). Las acciones de equipo, venta y liberación están bloqueadas.
        </span>
      </div>

      <!-- Action Grid -->
      <div class="box-action-grid">
        <button
          v-if="canAddToTeam"
          id="box-pokemon-menu-btn-agregar-al-equipo"
          class="menu-action-btn success-btn"
          :disabled="isPokemonBusy(pokemon)"
          @click.stop="handleMoveToTeam"
        >
          <span class="emoji">➕</span> AGREGAR AL EQUIPO
        </button>

        <!-- Swap Section -->
        <div class="swap-section">
          <h4 class="section-title">INTERCAMBIAR POR</h4>
          <div class="team-swap-grid">
            <div
              v-for="m in enrichedTeam"
              id="box-pokemon-menu-div-1"
              :key="m.pokemon.uid"
              role="button"
              tabindex="0"
              class="team-swap-card"
              :class="{
                'is-premium-tier': m.isPremiumTier,
                'is-disabled': m.isDisabled
              }"
              :style="{ '--tier-color': m.tier.color }"
              @click.stop="!m.isDisabled && handleSwap(m.index)"
            >
              <!-- Tier Badge (Top Left) -->
              <div
                class="slot-rank m-badge-tier"
                :style="{ '--tier-color': m.tier.color, '--tier-bg': m.tier.bg }"
              >
                {{ m.tier.tier }}
              </div>

              <!-- Status Indicators (Top Right) -->
              <div class="slot-status-indicators">
                <FriendshipSealBadge :friendship="m.pokemon.friendship" size="sm" />
                <PVTooltip
                  v-if="m.fieldPassive"
                  :title="`HABILIDAD: ${m.fieldPassive.label.toUpperCase()}`"
                  :description="m.fieldPassive.desc"
                  position="top"
                >
                  <span class="status-indicator field-passive">
                    <span class="emoji">{{ m.fieldPassive.icon }}</span>
                  </span>
                </PVTooltip>
              </div>

              <span class="ts-name">{{ m.pokemon.nickname || m.pokemon.name }}</span>

              <PokemonTypePills :pokemon="m.pokemon" size="ssm" class="ts-types" />

              <!-- Sprite (Center) -->
              <div class="ts-sprite-box">
                <PVSpriteFX :is-shiny="m.pokemon.isShiny" :is-guardian="m.pokemon.isGuardian">
                  <img
                    :src="m.spriteUrl"
                    :alt="m.pokemon.name || 'Pokémon'"
                    class="ts-sprite"
                    width="32"
                    height="32"
                  />
                </PVSpriteFX>
              </div>

              <!-- Tags (Bottom) -->
              <div class="slot-tags">
                <UnifiedBadgePill :pokemon="m.pokemon" size="sm" :vertical="false" inline />
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Footer Actions -->
      <div class="footer-actions">
        <button
          id="box-pokemon-menu-btn-usar-objeto"
          class="menu-action-btn"
          @click.stop="handleUseItem"
        >
          <PVIcon name="bag" :size="16" /> USAR OBJETO
        </button>
        <button
          id="box-pokemon-menu-btn-quitar-objeto"
          class="menu-action-btn danger-btn"
          :disabled="!pokemon?.heldItem"
          @click.stop="handleUnequipItem"
        >
          <PVIcon name="error" :size="16" /> QUITAR OBJETO
        </button>
        <button
          id="box-pokemon-menu-btn-mover-caja"
          class="menu-action-btn"
          @click.stop="handleMoveToBox"
        >
          <PVIcon name="box" :size="16" /> MOVER CAJA
        </button>
        <button
          id="box-pokemon-menu-btn-liberar"
          class="menu-action-btn secondary-btn full-width"
          :disabled="isPokemonBusy(pokemon)"
          @click.stop="handleRelease"
        >
          <PVIcon name="bolt" :size="16" /> LIBERAR
        </button>
        <button
          v-if="isRocketMode"
          id="box-pokemon-menu-btn-vender-mercado-negro"
          class="menu-action-btn danger-btn full-width"
          :disabled="isPokemonBusy(pokemon)"
          @click.stop="handleSellRocket"
        >
          <PVIcon name="skull" :size="16" /> VENDER MERCADO NEGRO
        </button>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '../../styles/components/box-menu' as *;

.busy-warning-banner {
  display: flex;
  align-items: center;
  gap: $spacing-md;
  margin: 12px 16px;
  padding: 10px 14px;
  border: 1px solid Rgb(239 68 68 / 25%);
  border-radius: $radius-xl;
  background: Rgb(239 68 68 / 8%);

  .warning-icon {
    font-size: var(--font-16);
  }

  .warning-text {
    color: var(--rose);
    font-family: var(--font-pixel);
    font-size: var(--font-7);
    line-height: 1.5;
  }
}
</style>
