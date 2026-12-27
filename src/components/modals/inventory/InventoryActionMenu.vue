<script setup lang="ts">
import { computed } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import { getItemById } from '@/data/inventory/items';
import { isProtectedKeyItem } from '@/logic/adventure/kantoQuestEngine';
import { isEquippableHeldItem } from '@/logic/items/helpers/itemTargetValidator';
import { useGameStore } from '@/stores/game';
import { isItemUsableOutsideCombat } from '@/stores/inventory/inventory';
import type { Item } from '@/stores/inventory/inventory';
import { isItemUsableOn } from '@/stores/inventory/inventoryHelpers';
import { useUIStore } from '@/stores/ui';
import type { ItemMenuAction } from '@/types/inventory/items';

interface Props {
  show: boolean;
  item: Item | null;
  battleMode?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  battleMode: false
});

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'action', type: ItemMenuAction): void;
}>();

const uiStore = useUIStore();
const gameStore = useGameStore();

const isUsableOnInventoryTarget = computed(() => {
  if (!props.item || !uiStore.inventoryTarget) return false;
  const { context, index } = uiStore.inventoryTarget;
  const list = context === 'team' ? gameStore.state.team : gameStore.state.box;
  const pokemon = list[index];
  if (!pokemon) return false;
  return isItemUsableOn(props.item.id, pokemon);
});

const isItemUsableOrEquippable = computed(() => {
  if (!props.item) return false;
  const dbItem = getItemById(props.item.id);
  if (!dbItem) return false;
  return isItemUsableOutsideCombat(dbItem);
});

const isItemHeld = computed(() => {
  if (!props.item) return false;
  const dbItem = getItemById(props.item.id);
  if (!dbItem) return false;
  return isEquippableHeldItem(dbItem);
});

const isProtectedItem = computed(() => (props.item ? isProtectedKeyItem(props.item.id) : false));

const handleSelect = (actionType: ItemMenuAction): void => {
  emit('action', actionType);
};
</script>

<template>
  <BaseModal
    v-if="item"
    :show="show"
    max-width="320px"
    variant="retro"
    accent-color="var(--red)"
    @close="emit('close')"
  >
    <template #header>
      <div class="action-menu-header">
        {{ item.name }}
      </div>
    </template>
    <div class="action-menu-body">
      <button
        v-if="uiStore.inventoryTarget && isUsableOnInventoryTarget"
        id="inventory-action-menu-btn-use-target"
        type="button"
        class="menu-btn vicio-primary"
        @click.stop="handleSelect('use')"
      >
        <PVIcon name="shiny" :size="16" class="icon" /> USAR / EQUIPAR
      </button>
      <button
        v-else-if="!uiStore.inventoryTarget && !battleMode && isItemUsableOrEquippable"
        id="inventory-action-menu-btn-use"
        type="button"
        class="menu-btn vicio-primary"
        @click.stop="handleSelect('use')"
      >
        <template v-if="isItemHeld">
          <PVIcon name="bag" :size="16" class="icon" /> EQUIPAR
        </template>
        <template v-else> <PVIcon name="shiny" :size="16" class="icon" /> USAR </template>
      </button>
      <button
        v-if="!battleMode && !isProtectedItem"
        id="inventory-action-menu-btn-sell"
        type="button"
        class="menu-btn vicio-warning"
        @click.stop="handleSelect('sell')"
      >
        <PVIcon name="money" :size="16" class="icon" /> VENDER
      </button>
      <button
        v-if="!battleMode && !isProtectedItem"
        id="inventory-action-menu-btn-release"
        type="button"
        class="menu-btn vicio-danger"
        @click.stop="handleSelect('release')"
      >
        <PVIcon name="trash" :size="16" class="icon" /> TIRAR
      </button>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;

.action-menu-header {
  @include pixelated;

  width: 100%;
  color: var(--yellow);
  font-size: var(--font-10);
  text-align: center;
}

.action-menu-body {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
  padding: 16px 0;

  .menu-btn {
    width: 100%;
    margin-bottom: 8px;

    &.vicio-primary {
      @include btn-vicio('primary', 'md', true);
    }
    &.vicio-warning {
      @include btn-vicio('primary', 'md', true);
    }
    &.vicio-danger {
      @include btn-vicio('danger', 'md', true);
    }

    .icon {
      font-size: var(--font-16);
    }
  }
}
</style>
