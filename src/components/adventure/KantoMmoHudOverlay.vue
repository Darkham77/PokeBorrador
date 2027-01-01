<script setup lang="ts">
/**
 * src/components/adventure/KantoMmoHudOverlay.vue
 *
 * Implements the approved full-screen Kanto MMO HUD from `hud_mockup.html`:
 *   - Top-left: collapsible next-quest pill (`📜 <title> ▸`, no spoilers) + reward toast.
 *   - Top-right: compact route chip (`📍 <zone> · <day/night> · <faction>`) + active buffs.
 *   - Left edge: vertical 6-slot Team Rail with real Pokémon sprites, Lv, and HP bars.
 *   - Bottom-left: circular Chat button, circular `☰ Menú` button + drawer, and Eggs pill.
 *
 * Reversible via `uiStore.useLegacyHud` inside `LocalDebugPanel.vue`.
 */

import { gsap } from 'gsap';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';

type MmoHostedViewId = 'home' | 'box' | 'pokedex' | 'gyms';
import PVIcon from '@/components/common/PVIcon.vue';
import { useUnifiedRewards } from '@/composables/rewards/useUnifiedRewards';
import { useKeyboardRouter } from '@/composables/ui/useKeyboardRouter';
import { PLAYER_CLASSES } from '@/data/player/playerClasses';
import { getMapLocationById } from '@/data/world/maps';
import {
  FISHING_ROD_META,
  getOwnedFishingRods,
  hasOwnedBicycleForState,
  resolveActiveFishingRod,
  resolveLandMountForState
} from '@/logic/adventure/fishingRodHelpers';
import { resolveQuestGuidance } from '@/logic/adventure/kantoQuestEngine';
import { activeKantoQuestToast, clearKantoQuestToast } from '@/logic/adventure/kantoQuestEvents';
import type { Event as GameEvent } from '@/logic/events/eventEngine';
import { formatDailyQuestDescription, getQuestTemplate } from '@/logic/quests/dailyQuestsEngine';
import { ASSET_TYPES, getAssetUrl } from '@/logic/services/assetService';
import { getDayCycle, type DayPhase } from '@/logic/utils/timeUtils';
import { calculateMapBonuses } from '@/logic/war/warEngine';
import {
  getMechanicalWeather,
  WEATHER_REGISTRY,
  WEATHER_UI_METADATA,
  WEATHER_VISUAL_METADATA
} from '@/logic/weather/weatherRegistry';
import { getWeatherModifiersDescription } from '@/logic/weather/weatherUtils';
import { useBreedingStore } from '@/stores/breeding';
import { computeCarriedEggStats } from '@/stores/breeding/breedingStoreHelpers';
import { useEventStore } from '@/stores/events';
import { useGameStore } from '@/stores/game';
import { useGTSStore } from '@/stores/gts';
import { useGymsStore } from '@/stores/gyms';
import { useHudLayoutStore } from '@/stores/hudLayout';
import { useLeagueStore } from '@/stores/league';
import { useMapStore } from '@/stores/map';
import { useModalStore } from '@/stores/modals';
import { useQuestsStore } from '@/stores/quests';
import { useSocialStore } from '@/stores/social/social';
import { useUIStore } from '@/stores/ui';
import { useWarStore } from '@/stores/war';
import type { Pokemon } from '@/types/pokemon/pokemon';
import type { ClaimItem } from '@/types/system/game';
import type { HudWidgetId } from '@/types/ui/hudLayout';
import {
  EMPTY_KANTO_PROGRESS,
  type AdventureHmId,
  type FishingRodTier,
  type KantoKeyItemId,
  type LandMountId
} from '@/types/world/adventure';

const TOAST_AUTO_DISMISS_SEC = 3.6;
const MAX_TEAM_SLOTS = 6;
const SECONDS_PER_MIN = 60;
const SECONDS_PER_HOUR = 3600;
const HP_PCT_HIGH = 50;
const HP_PCT_LOW = 25;

const HM_LABELS: Readonly<Record<AdventureHmId, string>> = {
  cut: 'Corte',
  surf: 'Surf',
  strength: 'Fuerza',
  flash: 'Destello',
  fly: 'Vuelo',
  bicycle: 'Bici'
};

const KEY_ITEM_LABELS: Readonly<Record<KantoKeyItemId, string>> = {
  fishing_rod: 'Caña Vieja',
  good_rod: 'Caña Buena',
  super_rod: 'Supercaña',
  bike_voucher: 'Vale Bici',
  pokeflute: 'PokéFlauta',
  ss_anne_ticket: 'Ticket S.S. Anne',
  silph_scope: 'Scope Silph',
  safari_pass: 'Pase Safari',
  secret_key: 'Llave Secreta',
  card_key: 'Llave Magnética',
  ss_aqua_ticket: 'Ticket S.S. Aqua'
};

const DAY_PHASE_EMOJI: Readonly<Record<DayPhase, string>> = {
  morning: '🌅',
  day: '☀️',
  dusk: '🌇',
  night: '🌙'
};

const DAY_PHASE_LABEL: Readonly<Record<DayPhase, string>> = {
  morning: 'Mañana',
  day: 'Día',
  dusk: 'Atardecer',
  night: 'Noche'
};

interface BuffPill {
  readonly id: string;
  readonly kind: 'buff' | 'event';
  readonly icon: string;
  readonly label: string;
  readonly timeLabel: string;
  readonly tone: 'amber' | 'sky' | 'emerald';
  readonly event?: GameEvent;
}

interface TeamRailSlot {
  readonly index: number;
  readonly occupied: boolean;
  readonly name: string;
  readonly level: number;
  readonly hpPct: number;
  readonly fainted: boolean;
  readonly spriteUrl: string;
  readonly hpTone: 'high' | 'mid' | 'low';
}

const props = withDefaults(
  defineProps<{
    isMapOverviewParked?: boolean;
    occluded?: boolean;
    lowPower?: boolean;
  }>(),
  {
    isMapOverviewParked: true,
    occluded: false,
    lowPower: false
  }
);

const emit = defineEmits<{
  (e: 'toggle-overview-map'): void;
  (e: 'open-radar'): void;
  (e: 'prefetch-views'): void;
  (e: 'view-modal-change', isOpen: boolean): void;
}>();

const breedingStore = useBreedingStore();
const eventStore = useEventStore();
const gameStore = useGameStore();
const gtsStore = useGTSStore();
const gymsStore = useGymsStore();
const leagueStore = useLeagueStore();
const hudLayout = useHudLayoutStore();
const mapStore = useMapStore();
const modalStore = useModalStore();
const socialStore = useSocialStore();
const uiStore = useUIStore();
const { totalHomeNotifications: baseHomeNotifications } = useUnifiedRewards();

const hudRootRef = ref<HTMLElement | null>(null);
let activeDrag: {
  id: HudWidgetId;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  moved: boolean;
} | null = null;

function handleWidgetPointerDown(id: HudWidgetId, e: PointerEvent): void {
  if (!hudLayout.isEditMode) return;
  const rootEl = hudRootRef.value;
  const target = e.currentTarget as HTMLElement | null;
  if (!rootEl || !target) return;
  e.preventDefault();
  e.stopPropagation();

  const targetRect = target.getBoundingClientRect();
  activeDrag = {
    id,
    offsetX: e.clientX - targetRect.left,
    offsetY: e.clientY - targetRect.top,
    width: targetRect.width,
    height: targetRect.height,
    moved: false
  };
  try {
    target.setPointerCapture(e.pointerId);
  } catch {
    // Some synthetic test events lack active pointer capture state
  }
  globalThis.addEventListener('pointermove', handleWidgetPointerMove, { passive: false });
  globalThis.addEventListener('pointerup', handleWidgetPointerUp);
  globalThis.addEventListener('pointercancel', handleWidgetPointerUp);
}

function handleWidgetPointerMove(e: PointerEvent): void {
  if (!activeDrag || !hudRootRef.value) return;
  const rootRect = hudRootRef.value.getBoundingClientRect();
  if (rootRect.width <= 0 || rootRect.height <= 0) return;
  e.preventDefault();

  const xLeft = e.clientX - rootRect.left - activeDrag.offsetX;
  const yTop = e.clientY - rootRect.top - activeDrag.offsetY;
  const centerX = xLeft + activeDrag.width / 2;
  const centerY = yTop + activeDrag.height / 2;
  const xPct =
    centerX >= rootRect.width / 2
      ? ((xLeft + activeDrag.width) / rootRect.width) * 100
      : (xLeft / rootRect.width) * 100;
  const yPct =
    centerY >= rootRect.height / 2
      ? ((yTop + activeDrag.height) / rootRect.height) * 100
      : (yTop / rootRect.height) * 100;
  activeDrag.moved = true;
  hudLayout.setWidgetPosition(activeDrag.id, xPct, yPct);
}

function handleWidgetPointerUp(): void {
  activeDrag = null;
  globalThis.removeEventListener('pointermove', handleWidgetPointerMove);
  globalThis.removeEventListener('pointerup', handleWidgetPointerUp);
  globalThis.removeEventListener('pointercancel', handleWidgetPointerUp);
}

function handleExternalToggleMenu(): void {
  isMenuOpen.value = !isMenuOpen.value;
}

function handleExternalOpenTab(event: Event): void {
  const custom = event as CustomEvent<'map' | MmoHostedViewId>;
  const target = custom.detail;
  if (!target) return;
  isMenuOpen.value = false;
  if (target === 'map') {
    activeViewModal.value = null;
    uiStore.activeTab = 'map';
    return;
  }
  activeViewModal.value = activeViewModal.value === target ? null : target;
}

function openTeamSlot(index: number): void {
  const team = (gameStore.state.team ?? []) as (Pokemon | null)[];
  const mon = team[index];
  if (!mon) {
    openModal('TeamManagement');
    return;
  }
  modalStore.open('PokemonDetail', {
    pokemon: mon,
    index,
    context: 'team'
  });
}

const draggedTeamIndex = ref<number | null>(null);
const dragOverTeamIndex = ref<number | null>(null);

function onTeamDragStart(index: number, e: DragEvent): void {
  if (hudLayout.isEditMode) {
    e.preventDefault();
    return;
  }
  const team = (gameStore.state.team ?? []) as (Pokemon | null)[];
  if (!team[index]) {
    e.preventDefault();
    return;
  }
  draggedTeamIndex.value = index;
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  }
}

function onTeamDragOver(index: number): void {
  if (draggedTeamIndex.value === null || draggedTeamIndex.value === index) return;
  dragOverTeamIndex.value = index;
}

function onTeamDragLeave(index: number): void {
  if (dragOverTeamIndex.value === index) {
    dragOverTeamIndex.value = null;
  }
}

function onTeamDrop(targetIndex: number): void {
  const fromIndex = draggedTeamIndex.value;
  onTeamDragEnd();
  if (fromIndex === null || fromIndex === targetIndex) return;
  const team = [...((gameStore.state.team ?? []) as (Pokemon | null)[])];
  if (fromIndex < 0 || fromIndex >= team.length || targetIndex < 0 || targetIndex >= team.length) {
    return;
  }
  const moved = team[fromIndex];
  if (!moved) return;
  team.splice(fromIndex, 1);
  team.splice(targetIndex, 0, moved);
  gameStore.state.team = team as Pokemon[];
  gameStore.scheduleSave();
}

function onTeamDragEnd(): void {
  draggedTeamIndex.value = null;
  dragOverTeamIndex.value = null;
}

function closeAllHudPopovers(): void {
  isMenuOpen.value = false;
  isMissionOpen.value = false;
  isDailyQuestsOpen.value = false;
  isEnvOpen.value = false;
  isBuffsOpen.value = false;
  isRodPickerOpen.value = false;
}

function handleGlobalKeydown(event: KeyboardEvent): void {
  if (
    event.key === 'Escape' &&
    (isMenuOpen.value ||
      isMissionOpen.value ||
      isDailyQuestsOpen.value ||
      isEnvOpen.value ||
      isBuffsOpen.value ||
      isRodPickerOpen.value)
  ) {
    closeAllHudPopovers();
  }
}

function handleDocumentClick(event: MouseEvent): void {
  if (!isRodPickerOpen.value) return;
  const target = event.target as HTMLElement | null;
  if (!target?.closest('#kanto-rod-picker') && !target?.closest('#btn-quick-fishing-rod')) {
    isRodPickerOpen.value = false;
  }
}

onMounted(() => {
  globalThis.addEventListener('kanto-mmo-toggle-menu', handleExternalToggleMenu);
  globalThis.addEventListener('kanto-mmo-open-tab', handleExternalOpenTab);
  globalThis.addEventListener('keydown', handleGlobalKeydown);
  globalThis.addEventListener('click', handleDocumentClick);
});

const isMissionOpen = ref(false);
const isBuffsOpen = ref(false);
const isEnvOpen = ref(false);
const isMenuOpen = ref(false);
const isRodPickerOpen = ref(false);

const hasOwnedBicycle = computed<boolean>(() => hasOwnedBicycleForState(gameStore.state));
const hasOwnedSurf = computed<boolean>(() =>
  Boolean(gameStore.state.kantoProgress?.hms.includes('surf'))
);
const ownedFishingRods = computed<readonly FishingRodTier[]>(() =>
  getOwnedFishingRods(gameStore.state.kantoProgress)
);
const activeFishingRod = computed<FishingRodTier | null>(() =>
  resolveActiveFishingRod(gameStore.state.equippedFishingRod, gameStore.state.kantoProgress)
);
const effectiveLandMount = computed<LandMountId>(() => resolveLandMountForState(gameStore.state));

function toggleLandMount(): void {
  if (hudLayout.isEditMode) return;
  if (!hasOwnedBicycle.value) {
    uiStore.notify('Conseguí la Bicicleta en Ciudad Celeste para alternar montura.', 'ℹ️');
    return;
  }
  gameStore.state.equippedLandMount = effectiveLandMount.value === 'bike' ? 'walk' : 'bike';
  gameStore.scheduleSave();
}

function handleSurfSlotClick(): void {
  if (hudLayout.isEditMode) return;
  if (!hasOwnedSurf.value) {
    uiStore.notify('Desbloqueá MO03 Surf en la Zona Safari para viajar por agua.', 'ℹ️');
    return;
  }
  uiStore.notify('Surf activo automáticamente al cruzar agua.', '🌊');
}

function toggleRodPicker(): void {
  if (hudLayout.isEditMode) return;
  if (ownedFishingRods.value.length <= 1) return;
  const next = !isRodPickerOpen.value;
  closeAllHudPopovers();
  isRodPickerOpen.value = next;
}

function selectFishingRod(tier: FishingRodTier): void {
  if (!ownedFishingRods.value.includes(tier)) return;
  gameStore.state.equippedFishingRod = tier;
  gameStore.scheduleSave();
  isRodPickerOpen.value = false;
}
const menuSearchQuery = ref('');
const activeViewModal = ref<MmoHostedViewId | null>(null);

watch(activeViewModal, (next) => {
  uiStore.setOverworldOccluded(next !== null);
  emit('view-modal-change', next !== null);
});
let dismissTween: gsap.core.Tween | null = null;

let hasPrefetchedCommonModals = false;
function prefetchCommonModalsOnce(): void {
  if (hasPrefetchedCommonModals || import.meta.env.MODE === 'test') return;
  hasPrefetchedCommonModals = true;
  void import('@/components/modals/InventoryModal.vue');
  void import('@/components/modals/TeamManagementModal.vue');
  void import('@/components/box/BoxView.vue');
  emit('prefetch-views');
}

const selectedRodIndex = ref(0);
const selectedMenuIndex = ref(0);
const { registerKeyboardHandler } = useKeyboardRouter();

watch(isRodPickerOpen, (open) => {
  if (open) selectedRodIndex.value = 0;
});

watch(isMenuOpen, (open) => {
  if (open) {
    selectedMenuIndex.value = 0;
    prefetchCommonModalsOnce();
    return;
  }
  menuSearchQuery.value = '';
});

const HUD_POPOVER_KEYBOARD_PRIORITY = 20;

registerKeyboardHandler(
  'overworld',
  (e: KeyboardEvent): boolean => {
    if (isRodPickerOpen.value) {
      const rods = ownedFishingRods.value;
      if (rods.length === 0) return false;
      if (e.key === 'ArrowUp') {
        selectedRodIndex.value =
          selectedRodIndex.value <= 0 ? rods.length - 1 : selectedRodIndex.value - 1;
        return true;
      }
      if (e.key === 'ArrowDown') {
        selectedRodIndex.value = (selectedRodIndex.value + 1) % rods.length;
        return true;
      }
      if (e.key === ' ' || e.key === 'Enter') {
        const tier = rods[selectedRodIndex.value];
        if (tier) selectFishingRod(tier);
        return true;
      }
      return false;
    }

    if (isMenuOpen.value && typeof globalThis.document !== 'undefined') {
      const buttons = Array.from(
        globalThis.document.querySelectorAll<HTMLButtonElement>(
          '.mmo-menu-item, .mmo-menu-group-toggle'
        )
      ).filter((el) => el.offsetParent !== null);
      if (buttons.length === 0) return false;

      const clearKbClass = (): void => {
        for (const btn of buttons) btn.classList.remove('is-kb-selected');
      };

      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        selectedMenuIndex.value =
          selectedMenuIndex.value <= 0 ? buttons.length - 1 : selectedMenuIndex.value - 1;
        clearKbClass();
        const target = buttons[selectedMenuIndex.value];
        if (target) {
          target.classList.add('is-kb-selected');
          target.scrollIntoView?.({ block: 'nearest' });
        }
        return true;
      }

      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        selectedMenuIndex.value = (selectedMenuIndex.value + 1) % buttons.length;
        clearKbClass();
        const target = buttons[selectedMenuIndex.value];
        if (target) {
          target.classList.add('is-kb-selected');
          target.scrollIntoView?.({ block: 'nearest' });
        }
        return true;
      }

      if (e.key === ' ' || e.key === 'Enter') {
        const target = buttons[selectedMenuIndex.value];
        if (target) target.click();
        return true;
      }
    }

    return false;
  },
  HUD_POPOVER_KEYBOARD_PRIORITY
);

const progress = computed(() => gameStore.state.kantoProgress ?? EMPTY_KANTO_PROGRESS);

const drinkCounts = computed(() => {
  const inv = gameStore.state.inventory;
  return {
    freshwater: inv?.freshwater ?? 0,
    sodapop: inv?.sodapop ?? 0,
    lemonade: inv?.lemonade ?? 0
  };
});

const nextQuest = computed(
  () =>
    resolveQuestGuidance({
      progress: progress.value,
      badgeCount: gameStore.state.badges ?? 0,
      pokedexCount: (gameStore.state.pokedex ?? []).length,
      money: gameStore.state.money ?? 0,
      defeatedGyms: gameStore.state.defeatedGyms ?? [],
      hasChampionTitle: Boolean(gameStore.state.hasChampionTitle),
      drinkCounts: drinkCounts.value
    }).primaryQuest
);

const menuAvatarUrl = computed(() => {
  const cls = gameStore.state.playerClass ? PLAYER_CLASSES[gameStore.state.playerClass] : undefined;
  const spriteId = cls?.avatarSpriteId ?? 'entrenador';
  const gender = gameStore.state.gender === 'm' ? 'm' : 'h';
  return getAssetUrl(ASSET_TYPES.TRAINER, spriteId, { trainerSuffix: 'avatar', gender });
});

function formatShortDuration(secs: number): string {
  const safe = Math.max(0, Math.floor(secs));
  if (safe >= SECONDS_PER_HOUR) {
    const h = Math.floor(safe / SECONDS_PER_HOUR);
    const m = Math.floor((safe % SECONDS_PER_HOUR) / SECONDS_PER_MIN);
    return `${h}h${String(m).padStart(2, '0')}m`;
  }
  const m = Math.max(1, Math.ceil(safe / SECONDS_PER_MIN));
  return `${m}m`;
}

const activeBuffs = computed<readonly BuffPill[]>(() => {
  const s = gameStore.state;
  const list: BuffPill[] = [];
  if ((s.luckyEggSecs ?? 0) > 0) {
    list.push({
      id: 'exp',
      kind: 'buff',
      icon: '🔥',
      label: 'EXP ×2',
      timeLabel: formatShortDuration(s.luckyEggSecs),
      tone: 'amber'
    });
  }
  if ((s.shinyBoostSecs ?? 0) > 0) {
    list.push({
      id: 'shiny',
      kind: 'buff',
      icon: '✨',
      label: 'Shiny',
      timeLabel: formatShortDuration(s.shinyBoostSecs),
      tone: 'sky'
    });
  }
  if ((s.amuletCoinSecs ?? 0) > 0) {
    list.push({
      id: 'money',
      kind: 'buff',
      icon: '💰',
      label: '₱ ×2',
      timeLabel: formatShortDuration(s.amuletCoinSecs),
      tone: 'emerald'
    });
  }
  if ((s.repelSecs ?? 0) > 0) {
    list.push({
      id: 'repel',
      kind: 'buff',
      icon: '🛡️',
      label: 'Repel',
      timeLabel: formatShortDuration(s.repelSecs),
      tone: 'amber'
    });
  }
  if ((s.incenseSecs ?? 0) > 0) {
    list.push({
      id: 'incense',
      kind: 'buff',
      icon: '💨',
      label: 'Incienso',
      timeLabel: formatShortDuration(s.incenseSecs),
      tone: 'sky'
    });
  }
  if ((s.safariTicketSecs ?? 0) > 0) {
    list.push({
      id: 'safari-ticket',
      kind: 'buff',
      icon: '🎟️',
      label: 'Pase Safari',
      timeLabel: formatShortDuration(s.safariTicketSecs),
      tone: 'emerald'
    });
  }
  for (const ev of eventStore.activeEvents ?? []) {
    list.push({
      id: `ev-${ev.id}`,
      kind: 'event',
      icon: '🎉',
      label: ev.name || 'Evento activo',
      timeLabel: 'ACTIVO',
      tone: 'emerald',
      event: ev
    });
  }
  const currentMapId = mapStore.currentMap;
  const domWinner = currentMapId ? warStore.mapDominance[currentMapId]?.winner : null;
  if (!warStore.isDisputeActive && domWinner && domWinner === s.faction) {
    const domBonus = calculateMapBonuses(true);
    const expPct = Math.round((domBonus.expMult - 1) * 100);
    const shinyPct = Math.round((domBonus.shinyMult - 1) * 100);
    list.push({
      id: 'dominance-weekend',
      kind: 'buff',
      icon: '👑',
      label: `Dominio +${expPct}% EXP/+${shinyPct}% Shiny/+${domBonus.ivBoost} IV`,
      timeLabel: 'FINDE',
      tone: 'amber'
    });
  }
  return list;
});

const questsStore = useQuestsStore();
const warStore = useWarStore();
const isDailyQuestsOpen = ref(false);
const dailyCompletedCount = computed(
  () => questsStore.quests.filter((q) => q.progress >= q.target || q.claimed).length
);
const isRocketClass = computed(() => gameStore.state.playerClass === 'rocket');
const rocketCriminality = computed(() =>
  Math.min(100, Math.max(0, Number(gameStore.state.classData?.criminality ?? 0)))
);
const isRocketWanted = computed(() => rocketCriminality.value >= 100);

function getCompactQuestTitle(slot: (typeof questsStore.quests)[number]): string {
  return getQuestTemplate(slot).label;
}

function getCompactQuestDescription(slot: (typeof questsStore.quests)[number]): string {
  return formatDailyQuestDescription(slot);
}

const weatherMeta = computed(() => {
  const weatherId = mapStore.currentWeather ?? 'clear';
  const def = WEATHER_REGISTRY[weatherId];
  const visual = WEATHER_VISUAL_METADATA[weatherId];
  const mech = getMechanicalWeather(weatherId);
  const label = visual?.label || WEATHER_UI_METADATA[mech]?.label || def?.name || 'Normal';
  const modifiersText = getWeatherModifiersDescription(weatherId);
  return {
    icon: def?.icon || '☀️',
    label,
    modifiersText
  };
});

const currentSeason = computed(() => mapStore.currentSeason);
const currentDayCycle = computed(() => mapStore.currentCycle ?? getDayCycle());
const dayPhaseLabel = computed(() => DAY_PHASE_LABEL[currentDayCycle.value] ?? 'Día');

const isEntrenadorClass = computed(() => gameStore.state.playerClass === 'entrenador');
const isRocketBlackMarketUnlocked = computed(
  () => gameStore.state.playerClass === 'rocket' && (gameStore.state.classLevel ?? 1) >= 10
);
const gtsUnclaimedCount = computed(() => gtsStore.unclaimedGtsCount ?? 0);
const tradeClaimsCount = computed(() => {
  return (gameStore.state.claimQueue || []).filter(
    (c: ClaimItem) => c.source_type === 'trade' || c.source_type === 'trade_refund'
  ).length;
});
const socialUnreadCount = computed(
  () =>
    (socialStore.notifications?.chats ?? 0) +
    (socialStore.notifications?.friends ?? 0) +
    (socialStore.notifications?.trades ?? 0) +
    tradeClaimsCount.value
);
const arenaBattleCount = computed(() => socialStore.notifications?.battles ?? 0);
const gymRematchesCount = computed(() => gymsStore.availableRematchesCount ?? 0);
const leagueWeeklyRematchCount = computed(() =>
  leagueStore.isEligibleForLeague && leagueStore.isWeeklyRematchRewardAvailable ? 1 : 0
);
const totalRematchesBadge = computed(
  () => gymRematchesCount.value + leagueWeeklyRematchCount.value
);
const warehouseEggsCount = computed(() => breedingStore.warehouseEggs?.length ?? 0);
const carriedEggStats = computed(() =>
  computeCarriedEggStats(gameStore.state.eggs || [], warehouseEggsCount.value)
);
const hasWarehouseEggsOnly = computed(
  () => eggSummary.value.count === 0 && warehouseEggsCount.value > 0
);
const readyEggsCount = computed(() => carriedEggStats.value.readyEggsCount);
const crianzaBadgeValue = computed(() => carriedEggStats.value.crianzaBadgeValue);
const totalHomeNotifications = computed(() => {
  return baseHomeNotifications.value + readyEggsCount.value + gymRematchesCount.value;
});
const totalMenuBadge = computed(
  () =>
    gtsUnclaimedCount.value +
    socialUnreadCount.value +
    arenaBattleCount.value +
    totalRematchesBadge.value +
    crianzaBadgeValue.value +
    baseHomeNotifications.value
);

const dayPhaseEmoji = computed(() => DAY_PHASE_EMOJI[currentDayCycle.value] ?? '☀️');

const currentLocationLabel = computed(() => {
  const raw = mapStore.currentMap ?? gameStore.state.map?.currentMap ?? 'pallet_town';
  return getMapLocationById(raw).name;
});

const factionLabel = computed(() => {
  if (gameStore.state.faction === 'union') return 'Unión';
  if (gameStore.state.faction === 'poder') return 'Poder';
  return null;
});

const teamSlots = computed<readonly TeamRailSlot[]>(() => {
  const team = (gameStore.state.team ?? []) as (Pokemon | null)[];
  const slots: TeamRailSlot[] = [];
  for (let i = 0; i < MAX_TEAM_SLOTS; i++) {
    const mon = team[i];
    if (!mon) {
      slots.push({
        index: i,
        occupied: false,
        name: 'Ranura vacía',
        level: 0,
        hpPct: 0,
        fainted: false,
        spriteUrl: '',
        hpTone: 'high'
      });
      continue;
    }
    const maxHp = Math.max(1, mon.maxHp ?? 1);
    const hp = Math.max(0, mon.hp ?? 0);
    const hpPct = Math.min(100, Math.round((hp / maxHp) * 100));
    const fainted = hp <= 0;
    const hpTone = hpPct > HP_PCT_HIGH ? 'high' : hpPct > HP_PCT_LOW ? 'mid' : 'low';
    slots.push({
      index: i,
      occupied: true,
      name: mon.name ?? mon.id,
      level: mon.level ?? 1,
      hpPct,
      fainted,
      spriteUrl: getAssetUrl(ASSET_TYPES.POKEMON, mon.id, { shiny: Boolean(mon.isShiny) }),
      hpTone
    });
  }
  return slots;
});

const eggSummary = computed(() => {
  const eggs = gameStore.state.eggs ?? [];
  const count = eggs.length;
  if (count === 0) {
    return { count: 0, ready: false, pct: 0 };
  }
  let ready = false;
  let bestPct = 0;
  for (const egg of eggs) {
    const total = Math.max(1, egg.totalSteps ?? 1);
    const cur = Math.max(0, egg.steps ?? 0);
    const pct = Math.min(100, Math.round(((total - cur) / total) * 100));
    if (cur <= 0 || pct >= 100) ready = true;
    if (pct > bestPct) bestPct = pct;
  }
  return { count, ready, pct: ready ? 100 : bestPct };
});

const moneyFormatted = computed(() => (gameStore.state.money ?? 0).toLocaleString('es-AR'));
const battleCoinsFormatted = computed(() =>
  (gameStore.state.battleCoins ?? 0).toLocaleString('es-AR')
);

const toast = computed(() => activeKantoQuestToast.value);

const showExitFreeMapPill = computed(
  () => !props.isMapOverviewParked && !uiStore.isBattleActive && !uiStore.isAnyBlockingModalOpen
);

const hasOpenHudPopover = computed(
  () =>
    isMenuOpen.value ||
    isMissionOpen.value ||
    isDailyQuestsOpen.value ||
    isEnvOpen.value ||
    isBuffsOpen.value ||
    isRodPickerOpen.value ||
    showExitFreeMapPill.value
);

watch(
  () => hudLayout.isEditMode,
  (editing) => {
    if (editing) closeAllHudPopovers();
  }
);

function toggleMission(): void {
  const next = !isMissionOpen.value;
  closeAllHudPopovers();
  isMissionOpen.value = next;
}

function toggleDailyQuests(): void {
  const next = !isDailyQuestsOpen.value;
  closeAllHudPopovers();
  isDailyQuestsOpen.value = next;
}

function toggleBuffs(): void {
  const next = !isBuffsOpen.value;
  closeAllHudPopovers();
  isBuffsOpen.value = next;
}

function toggleEnvDetails(): void {
  const next = !isEnvOpen.value;
  closeAllHudPopovers();
  isEnvOpen.value = next;
}

type MmoMenuTabId = 'home' | 'map' | 'box' | 'pokedex' | 'gyms';
type MmoMenuModalName =
  | 'Inventory'
  | 'Daycare'
  | 'TeamManagement'
  | 'IndigoPlateau'
  | 'Shop'
  | 'BCShop'
  | 'WarShop'
  | 'ReputationShop'
  | 'BlackMarket'
  | 'GlobalMarket'
  | 'SocialCenter'
  | 'Arena'
  | 'FactionWar';

function handleStatusPillClick(pill: BuffPill): void {
  if (pill.kind === 'event' && pill.event) {
    isBuffsOpen.value = false;
    modalStore.open('EventDetail', { event: pill.event });
  }
}

function openRouteSpawns(): void {
  const routeId = mapStore.currentMap ?? gameStore.state.map?.currentMap;
  if (!routeId) return;
  try {
    const loc = getMapLocationById(routeId);
    modalStore.open('RouteSpawns', {
      map: loc,
      weather: mapStore.currentWeather ?? 'clear',
      cycle: getDayCycle()
    });
  } catch {
    openTab('map');
  }
}

function openTab(tab: MmoMenuTabId): void {
  isMenuOpen.value = false;
  if (!uiStore.useLegacyHud && tab !== 'map') {
    activeViewModal.value = tab;
    return;
  }
  uiStore.activeTab = tab;
}

function openModal(name: MmoMenuModalName): void {
  isMenuOpen.value = false;
  isMissionOpen.value = false;
  isDailyQuestsOpen.value = false;
  modalStore.open(name);
}

function openGlobalChat(): void {
  isMenuOpen.value = false;
  uiStore.isChatOpen = !uiStore.isChatOpen;
}

function openProfile(): void {
  isMenuOpen.value = false;
  uiStore.toggleProfile();
}

function openSettings(): void {
  isMenuOpen.value = false;
  uiStore.toggleSettings();
}

function openLibrary(): void {
  isMenuOpen.value = false;
  uiStore.toggleLibrary();
}

interface MmoMenuItemEntry {
  readonly id: string;
  readonly icon: string;
  readonly label: string;
  readonly section: 'main' | 'secondary';
  readonly hint?: string;
  readonly badge?: number;
  readonly run: () => void;
}

const allMenuItems = computed<readonly MmoMenuItemEntry[]>(() => {
  const items: MmoMenuItemEntry[] = [
    {
      id: 'home',
      icon: '🏠',
      label: 'Inicio',
      section: 'main',
      hint: `🏆 ${gameStore.state.badges ?? 0}/8`,
      badge: totalHomeNotifications.value,
      run: () => openTab('home')
    },
    {
      id: 'team',
      icon: '⚡',
      label: 'Equipo',
      section: 'main',
      hint: hudLayout.keybinds.team.toUpperCase(),
      run: () => openModal('TeamManagement')
    },
    {
      id: 'bag',
      icon: '🎒',
      label: 'Mochila',
      section: 'main',
      hint: hudLayout.keybinds.bag.toUpperCase(),
      run: () => openModal('Inventory')
    },
    {
      id: 'box',
      icon: '💻',
      label: 'Caja PC',
      section: 'main',
      hint: hudLayout.keybinds.box.toUpperCase(),
      run: () => openTab('box')
    },
    {
      id: 'pokedex',
      icon: '📖',
      label: 'Pokédex',
      section: 'main',
      hint: hudLayout.keybinds.pokedex.toUpperCase(),
      run: () => openTab('pokedex')
    },
    {
      id: 'market',
      icon: '🌎',
      label: 'Market Global',
      section: 'main',
      badge: gtsUnclaimedCount.value,
      run: () => openModal('GlobalMarket')
    },
    {
      id: 'bc-shop',
      icon: '🎖️',
      label: 'BC Shop',
      section: 'main',
      run: () => openModal('BCShop')
    },
    {
      id: 'war-shop',
      icon: '🚩',
      label: 'Tienda Guerra',
      section: 'main',
      run: () => openModal('WarShop')
    }
  ];

  if (isEntrenadorClass.value) {
    items.push({
      id: 'rep-shop',
      icon: '★',
      label: 'Reputación',
      section: 'main',
      run: () => openModal('ReputationShop')
    });
  }
  if (isRocketBlackMarketUnlocked.value) {
    items.push({
      id: 'black-market',
      icon: '🚀',
      label: 'Mercado Negro',
      section: 'main',
      run: () => openModal('BlackMarket')
    });
  }

  items.push(
    {
      id: 'gyms',
      icon: '🏆',
      label: 'Revanchas',
      section: 'main',
      badge: totalRematchesBadge.value,
      run: () => openTab('gyms')
    },
    {
      id: 'daycare',
      icon: '🥚',
      label: 'Guardería',
      section: 'main',
      hint: hudLayout.keybinds.daycare.toUpperCase(),
      badge: crianzaBadgeValue.value,
      run: () => openModal('Daycare')
    },
    {
      id: 'social',
      icon: '🤝',
      label: 'Amigos',
      section: 'main',
      badge: socialUnreadCount.value,
      run: () => openModal('SocialCenter')
    },
    {
      id: 'arena',
      icon: '🏟️',
      label: 'Coliseo',
      section: 'main',
      badge: arenaBattleCount.value,
      run: () => openModal('Arena')
    },
    {
      id: 'war',
      icon: '⚔️',
      label: 'Dominancia',
      section: 'main',
      run: () => openModal('FactionWar')
    },
    { id: 'library', icon: '📘', label: 'Biblioteca', section: 'secondary', run: openLibrary },
    { id: 'profile', icon: '👤', label: 'Perfil', section: 'secondary', run: openProfile },
    { id: 'settings', icon: '⚙️', label: 'Ajustes', section: 'secondary', run: openSettings }
  );

  return items;
});

const normalizedMenuQuery = computed(() => menuSearchQuery.value.trim().toLowerCase());

type MmoSubmenuId = 'pokemon' | 'shops';
const POKEMON_GROUP_IDS = new Set(['team', 'box', 'pokedex', 'daycare']);
const SHOPS_GROUP_IDS = new Set(['market', 'bc-shop', 'war-shop']);
const GROUPED_MENU_IDS = new Set([...POKEMON_GROUP_IDS, ...SHOPS_GROUP_IDS]);

const openSubmenus = ref<Record<MmoSubmenuId, boolean>>({
  pokemon: false,
  shops: false
});

function toggleSubmenu(id: MmoSubmenuId): void {
  openSubmenus.value[id] = !openSubmenus.value[id];
}

const submenuGroups = computed(() => [
  {
    id: 'pokemon' as MmoSubmenuId,
    icon: '🐾',
    label: 'Pokémon',
    items: allMenuItems.value.filter((item) => POKEMON_GROUP_IDS.has(item.id))
  },
  {
    id: 'shops' as MmoSubmenuId,
    icon: '🛒',
    label: 'Tiendas',
    items: allMenuItems.value.filter((item) => SHOPS_GROUP_IDS.has(item.id))
  }
]);

const filteredMainMenuItems = computed(() =>
  allMenuItems.value.filter(
    (item) =>
      item.section === 'main' &&
      (normalizedMenuQuery.value
        ? item.label.toLowerCase().includes(normalizedMenuQuery.value)
        : !GROUPED_MENU_IDS.has(item.id))
  )
);

const filteredSecondaryMenuItems = computed(() =>
  allMenuItems.value.filter(
    (item) =>
      item.section === 'secondary' &&
      (!normalizedMenuQuery.value || item.label.toLowerCase().includes(normalizedMenuQuery.value))
  )
);

const drawerSections = computed(() => {
  const sections: Array<{
    readonly key: string;
    readonly items: readonly MmoMenuItemEntry[];
    readonly submenu?: {
      readonly id: MmoSubmenuId;
      readonly icon: string;
      readonly label: string;
    };
    readonly dividerBefore?: boolean;
  }> = [];

  if (!normalizedMenuQuery.value) {
    for (const group of submenuGroups.value) {
      sections.push({
        key: `sub-${group.id}`,
        items: group.items,
        submenu: { id: group.id, icon: group.icon, label: group.label }
      });
    }
  }
  sections.push({ key: 'main', items: filteredMainMenuItems.value });
  sections.push({
    key: 'secondary',
    items: filteredSecondaryMenuItems.value,
    dividerBefore:
      filteredMainMenuItems.value.length > 0 && filteredSecondaryMenuItems.value.length > 0
  });
  return sections;
});

const favoriteMenuItems = computed(() =>
  hudLayout.favoriteMenuIds
    .map((id) => allMenuItems.value.find((item) => item.id === id))
    .filter((item): item is MmoMenuItemEntry => Boolean(item))
);

watch(toast, (next) => {
  if (dismissTween) {
    dismissTween.kill();
    dismissTween = null;
  }
  if (!next) return;
  const currentId = next.id;
  dismissTween = gsap.delayedCall(TOAST_AUTO_DISMISS_SEC, () => {
    clearKantoQuestToast(currentId);
  });
});

onUnmounted(() => {
  handleWidgetPointerUp();
  globalThis.removeEventListener('kanto-mmo-toggle-menu', handleExternalToggleMenu);
  globalThis.removeEventListener('kanto-mmo-open-tab', handleExternalOpenTab);
  globalThis.removeEventListener('keydown', handleGlobalKeydown);
  globalThis.removeEventListener('click', handleDocumentClick);
  if (dismissTween) {
    dismissTween.kill();
    dismissTween = null;
  }
});
</script>

<template>
  <div
    ref="hudRootRef"
    class="kanto-mmo-hud-root"
    :class="{
      'is-hud-edit-mode': hudLayout.isEditMode,
      'is-menu-open': isMenuOpen,
      'is-popover-open': hasOpenHudPopover
    }"
    :data-low-power="props.lowPower ? 'true' : undefined"
  >
    <div v-show="!props.occluded" class="kanto-mmo-hud-chrome">
      <!-- HUD Edit Mode Input Lock Backdrop -->
      <div
        v-if="hudLayout.isEditMode"
        id="mmo-hud-edit-backdrop"
        class="mmo-edit-backdrop"
        aria-hidden="true"
        @pointerdown.stop.prevent
        @pointermove.stop.prevent
        @pointerup.stop.prevent
        @wheel.stop.prevent
        @touchstart.stop.prevent
        @touchmove.stop.prevent
      />

      <!-- HUD Edit Mode Banner -->
      <div
        v-if="hudLayout.isEditMode"
        class="mmo-edit-banner"
        role="status"
        aria-label="Modo edición de HUD"
      >
        <span>Arrastrá el HUD</span>
        <button
          id="btn-mmo-hud-reset"
          type="button"
          class="mmo-edit-btn"
          @click.stop="hudLayout.resetLayout()"
        >
          Restablecer
        </button>
        <button
          id="btn-mmo-hud-done"
          type="button"
          class="mmo-edit-btn is-done"
          @click.stop="hudLayout.setEditMode(false)"
        >
          Listo
        </button>
      </div>

      <!-- Top-Left: Collapsible Next Mission Pill (no spoilers) -->
      <div
        v-show="hudLayout.isEditMode || hudLayout.widgets.mission.visible"
        class="mmo-mission-wrap"
        :class="{
          'is-editable-widget': hudLayout.isEditMode,
          'is-panel-open': isMissionOpen || isDailyQuestsOpen
        }"
        :style="hudLayout.getWidgetStyle('mission')"
        @pointerdown.capture="handleWidgetPointerDown('mission', $event)"
      >
        <button
          id="btn-kanto-quest-log"
          type="button"
          class="mmo-mission-trigger"
          :class="{ 'is-ready': nextQuest?.ready }"
          aria-label="Misión actual de Kanto"
          @click.stop="toggleMission"
        >
          <PVIcon name="scroll" :size="16" />
          <span class="mmo-mission-title">{{
            nextQuest ? nextQuest.title : 'Misiones de Kanto'
          }}</span>
          <span class="mmo-mission-arrow">{{ isMissionOpen ? '▾' : '▸' }}</span>
        </button>

        <section
          v-if="isMissionOpen"
          id="kanto-quest-log-panel"
          class="mmo-mission-body"
          aria-label="Detalle de siguiente misión"
        >
          <template v-if="nextQuest">
            <div class="mmo-mission-head">
              <span class="mmo-mission-giver"
                ><PVIcon name="location" :size="16" /> {{ nextQuest.giverLabel }}</span
              >
              <span class="mmo-badge-ready">{{ nextQuest.ready ? 'En curso' : 'Pendiente' }}</span>
            </div>
            <p class="mmo-mission-desc">
              {{ nextQuest.ready ? nextQuest.description : nextQuest.missingHint }}
            </p>
          </template>
          <p v-else class="mmo-mission-desc">
            <PVIcon name="trophy" :size="16" /> ¡Completaste todas las misiones de Kanto!
          </p>
        </section>

        <button
          v-if="questsStore.quests.length > 0"
          id="btn-mmo-daily-quests"
          type="button"
          class="mmo-mission-trigger mmo-daily-trigger"
          :class="{ 'is-ready': questsStore.unclaimedQuestsCount > 0 }"
          aria-label="Misiones diarias"
          :aria-expanded="isDailyQuestsOpen"
          @click.stop="toggleDailyQuests"
        >
          <PVIcon name="trophy" :size="14" />
          <span class="mmo-mission-title">
            Diarias {{ dailyCompletedCount }}/{{ questsStore.quests.length }}
          </span>
          <span class="mmo-mission-arrow">{{ isDailyQuestsOpen ? '▾' : '▸' }}</span>
        </button>

        <section
          v-if="isDailyQuestsOpen && questsStore.quests.length > 0"
          id="mmo-daily-quests-panel"
          class="mmo-mission-body mmo-daily-body"
          aria-label="Progreso de misiones diarias"
        >
          <div
            v-for="slot in questsStore.quests"
            :key="slot.templateId"
            class="mmo-daily-row"
            :class="{
              'is-ready': !slot.claimed && slot.progress >= slot.target,
              'is-claimed': slot.claimed
            }"
          >
            <div class="mmo-daily-info">
              <span class="mmo-daily-name">{{ getCompactQuestTitle(slot) }}</span>
              <span class="mmo-daily-desc">{{ getCompactQuestDescription(slot) }}</span>
            </div>
            <span class="mmo-daily-count">
              {{ slot.claimed || slot.progress >= slot.target ? '✓ ' : ''
              }}{{ Math.min(slot.progress, slot.target) }}/{{ slot.target }}
            </span>
          </div>
          <button
            id="btn-mmo-daily-open-missions"
            type="button"
            class="mmo-daily-open-btn"
            @click.stop="openModal('EventMissions')"
          >
            Ver / Reclamar
          </button>
        </section>
      </div>

      <!-- Top-Right: Route Chip + Weather + Spawns + Unified Events/Buffs Dropdown -->
      <div
        v-show="hudLayout.isEditMode || hudLayout.widgets.route_chip.visible"
        class="mmo-top-right-wrap"
        :class="{
          'is-editable-widget': hudLayout.isEditMode,
          'is-dropdown-open': isEnvOpen || isBuffsOpen
        }"
        :style="hudLayout.getWidgetStyle('route_chip')"
        @pointerdown.capture="handleWidgetPointerDown('route_chip', $event)"
      >
        <div class="mmo-route-row">
          <button
            id="btn-mmo-route-chip"
            type="button"
            class="mmo-route-chip"
            aria-label="Ubicación y estado ambiental actual"
            :aria-expanded="isEnvOpen"
            @click.stop="toggleEnvDetails"
          >
            <PVIcon name="location" :size="16" />
            <span class="mmo-route-name">{{ currentLocationLabel }}</span>
            <span class="mmo-chip-sep">·</span>
            <span class="emoji" :title="currentSeason.label">{{ currentSeason.icon }}</span>
            <span class="mmo-chip-sep">·</span>
            <span class="emoji" :title="weatherMeta.label">{{ weatherMeta.icon }}</span>
            <span class="mmo-chip-sep">·</span>
            <span class="emoji" :title="dayPhaseLabel">{{ dayPhaseEmoji }}</span>
            <template v-if="factionLabel">
              <span class="mmo-chip-sep">·</span>
              <span class="mmo-faction-text">{{ factionLabel }}</span>
            </template>
            <span class="mmo-chip-arrow">{{ isEnvOpen ? '▴' : '▾' }}</span>
          </button>

          <button
            id="btn-mmo-route-spawns"
            type="button"
            class="mmo-spawns-chip"
            title="Ver spawns de la ruta"
            aria-label="Ver spawns de la ruta actual"
            @click.stop="openRouteSpawns"
          >
            <PVIcon name="search" :size="20" />
          </button>

          <section
            v-if="isEnvOpen"
            id="kanto-env-details-panel"
            class="mmo-env-dropdown"
            aria-label="Estado ambiental de la ruta"
          >
            <div class="mmo-buffs-dd-title"><span class="emoji">🌤️</span> ESTADO AMBIENTAL</div>
            <div class="mmo-env-grid">
              <span class="mmo-env-row">
                <span class="mmo-env-label">Estación:</span>
                <span class="mmo-env-value">
                  <span class="emoji">{{ currentSeason.icon }}</span> {{ currentSeason.label }}
                </span>
              </span>
              <span class="mmo-env-row">
                <span class="mmo-env-label">Ciclo:</span>
                <span class="mmo-env-value">
                  <span class="emoji">{{ dayPhaseEmoji }}</span> {{ dayPhaseLabel }}
                </span>
              </span>
              <span class="mmo-env-row">
                <span class="mmo-env-label">Clima:</span>
                <span class="mmo-env-value">
                  <span class="emoji">{{ weatherMeta.icon }}</span> {{ weatherMeta.label }}
                </span>
              </span>
            </div>
            <p class="mmo-env-modifiers" :class="{ 'is-empty': !weatherMeta.modifiersText }">
              {{
                weatherMeta.modifiersText
                  ? weatherMeta.modifiersText
                  : 'Sin modificadores de clima activos.'
              }}
            </p>
          </section>
        </div>

        <div
          v-if="isRocketClass"
          id="mmo-rocket-criminality-bar"
          class="mmo-criminality-wrap"
          :class="{ 'is-wanted': isRocketWanted }"
          :title="`Criminalidad Team Rocket: ${rocketCriminality}/100`"
        >
          <span class="mmo-criminality-label">
            {{ isRocketWanted ? 'Policía' : 'Crim.' }} {{ rocketCriminality }}
          </span>
          <div class="mmo-criminality-track">
            <div class="mmo-criminality-fill" :style="{ width: `${rocketCriminality}%` }" />
          </div>
        </div>

        <!-- Unified Events & Buffs: always compact icon/count chip; expands into full list on click -->
        <div v-if="activeBuffs.length > 0" class="mmo-buffs-collapsible">
          <button
            id="btn-mmo-buffs-toggle"
            type="button"
            class="mmo-buffs-toggle"
            :aria-expanded="isBuffsOpen"
            aria-label="Eventos y buffs activos"
            @click.stop="toggleBuffs"
          >
            <PVIcon name="bolt" :size="14" />
            <span v-for="buff in activeBuffs.slice(0, 4)" :key="buff.id" class="mmo-buff-mini">
              {{ buff.icon }}
            </span>
            <span v-if="activeBuffs.length > 4" class="mmo-buff-more">
              +{{ activeBuffs.length - 4 }}
            </span>
            <span>{{ isBuffsOpen ? '▴' : '▾' }}</span>
          </button>

          <div v-if="isBuffsOpen" class="mmo-buffs-dropdown">
            <div class="mmo-buffs-dd-title">
              <PVIcon name="bolt" :size="16" /> Eventos y Buffs ({{ activeBuffs.length }})
            </div>
            <button
              v-for="buff in activeBuffs"
              :key="buff.id"
              type="button"
              class="mmo-buffs-dd-row"
              :class="{ 'is-event': buff.kind === 'event' }"
              @click.stop="handleStatusPillClick(buff)"
            >
              <span>{{ buff.icon }} {{ buff.label }}</span>
              <span class="mmo-buffs-dd-time">{{ buff.timeLabel }}</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Map & Radar Tools (Editable HUD widget matching MMO aesthetics) -->
      <aside
        v-show="hudLayout.isEditMode || hudLayout.widgets.map_tools.visible"
        id="kanto-map-tools"
        class="mmo-map-tools"
        :class="{ 'is-editable-widget': hudLayout.isEditMode }"
        :style="hudLayout.getWidgetStyle('map_tools')"
        aria-label="Herramientas de mapa y radar"
        @pointerdown.capture="handleWidgetPointerDown('map_tools', $event)"
      >
        <button
          id="btn-free-map"
          type="button"
          class="mmo-tool-circle"
          :title="props.isMapOverviewParked ? 'Ver Mapa Completo' : 'Volver a Ubicación'"
          :aria-label="props.isMapOverviewParked ? 'Ver Mapa Completo' : 'Volver a Ubicación'"
          @click.stop="emit('toggle-overview-map')"
        >
          <PVIcon :name="props.isMapOverviewParked ? 'map' : 'location'" :size="16" />
        </button>
        <button
          id="btn-radar"
          type="button"
          class="mmo-tool-circle"
          title="Radar Rápido"
          aria-label="Abrir Radar Rápido"
          @click.stop="emit('open-radar')"
        >
          <PVIcon name="compass" :size="16" />
        </button>
      </aside>

      <!-- Quick Gear Slots: Land Mount, Surf Mount, Fishing Rod -->
      <aside
        v-show="hudLayout.isEditMode || hudLayout.widgets.quick_gear.visible"
        id="kanto-quick-gear"
        class="mmo-quick-gear"
        :class="{ 'is-editable-widget': hudLayout.isEditMode }"
        :style="hudLayout.getWidgetStyle('quick_gear')"
        aria-label="Accesos rápidos de montura y caña"
        @pointerdown.capture="handleWidgetPointerDown('quick_gear', $event)"
      >
        <button
          id="btn-quick-land-mount"
          type="button"
          class="mmo-gear-slot"
          :class="{
            'is-active': effectiveLandMount === 'bike',
            'is-locked': !hasOwnedBicycle
          }"
          :aria-pressed="effectiveLandMount === 'bike'"
          :title="
            !hasOwnedBicycle
              ? 'Montura terrestre: A pie (Bici en Ciudad Celeste)'
              : effectiveLandMount === 'bike'
                ? 'Montura terrestre: Bicicleta (clic para caminar)'
                : 'Montura terrestre: A pie (clic para usar Bici)'
          "
          :aria-label="
            effectiveLandMount === 'bike'
              ? 'Cambiar montura terrestre a pie'
              : 'Cambiar montura terrestre a bicicleta'
          "
          @click.stop="toggleLandMount"
        >
          <img
            v-if="effectiveLandMount === 'bike'"
            :src="getAssetUrl(ASSET_TYPES.ITEM, 'bicycle')"
            alt="Bicicleta"
            width="24"
            height="24"
            class="mmo-gear-sprite"
          />
          <PVIcon v-else name="walk" :size="18" />
        </button>

        <button
          id="btn-quick-surf-mount"
          type="button"
          class="mmo-gear-slot is-surf-slot"
          :class="{
            'is-active': hasOwnedSurf,
            'is-locked': !hasOwnedSurf,
            'is-hidden-mobile': !hasOwnedSurf
          }"
          :title="
            hasOwnedSurf
              ? 'Montura acuática: Surf (se activa al cruzar agua)'
              : 'Montura acuática bloqueada (MO03 Surf en Zona Safari)'
          "
          :aria-label="hasOwnedSurf ? 'Montura acuática Surf activa' : 'Montura acuática bloqueada'"
          @click.stop="handleSurfSlotClick"
        >
          <PVIcon :name="hasOwnedSurf ? 'type_water' : 'lock'" :size="18" />
        </button>

        <div
          v-if="activeFishingRod || hudLayout.isEditMode"
          class="mmo-gear-rod-wrap"
          :class="{ 'is-hidden-mobile': !activeFishingRod }"
        >
          <button
            id="btn-quick-fishing-rod"
            type="button"
            class="mmo-gear-slot is-active"
            :aria-expanded="isRodPickerOpen"
            aria-controls="kanto-rod-picker"
            :title="
              activeFishingRod
                ? `${FISHING_ROD_META[activeFishingRod].label}: ${FISHING_ROD_META[activeFishingRod].bonusSummary}`
                : 'Caña de pescar'
            "
            :aria-label="
              activeFishingRod
                ? `Caña equipada: ${FISHING_ROD_META[activeFishingRod].label}`
                : 'Caña de pescar'
            "
            @click.stop="toggleRodPicker"
          >
            <img
              :src="
                getAssetUrl(ASSET_TYPES.ITEM, FISHING_ROD_META[activeFishingRod ?? 'old'].itemId)
              "
              :alt="FISHING_ROD_META[activeFishingRod ?? 'old'].label"
              width="24"
              height="24"
              class="mmo-gear-sprite"
            />
          </button>

          <div
            v-if="isRodPickerOpen && ownedFishingRods.length > 1"
            id="kanto-rod-picker"
            class="mmo-rod-picker"
            role="menu"
            aria-label="Elegir caña de pescar"
          >
            <button
              v-for="(tier, idx) in ownedFishingRods"
              :id="`btn-pick-rod-${tier}`"
              :key="tier"
              type="button"
              role="menuitemradio"
              :aria-checked="activeFishingRod === tier"
              class="mmo-rod-picker-row"
              :class="{
                'is-active': activeFishingRod === tier,
                'is-kb-selected': !uiStore.isTouchDevice && idx === selectedRodIndex
              }"
              @click.stop="selectFishingRod(tier)"
            >
              <img
                :src="getAssetUrl(ASSET_TYPES.ITEM, FISHING_ROD_META[tier].itemId)"
                :alt="FISHING_ROD_META[tier].label"
                width="20"
                height="20"
                class="mmo-gear-sprite"
              />
              <span>{{ FISHING_ROD_META[tier].label }}</span>
            </button>
          </div>
        </div>
      </aside>

      <button
        v-if="showExitFreeMapPill"
        id="btn-exit-free-map"
        type="button"
        class="mmo-free-map-exit-pill"
        aria-label="Salir de Mapa libre y volver a tu ubicación"
        @click.stop="emit('toggle-overview-map')"
      >
        Mapa libre · Volver
      </button>

      <!-- Left Edge: Vertical 6-Slot Team Rail -->
      <aside
        v-show="hudLayout.isEditMode || hudLayout.widgets.team_rail.visible"
        id="kanto-team-rail"
        class="mmo-team-rail"
        :class="{ 'is-editable-widget': hudLayout.isEditMode }"
        :style="hudLayout.getWidgetStyle('team_rail')"
        aria-label="Equipo Pokémon"
        @pointerdown.capture="handleWidgetPointerDown('team_rail', $event)"
      >
        <button
          v-for="slot in teamSlots"
          :key="slot.index"
          :id="`btn-team-rail-${slot.index}`"
          type="button"
          class="mmo-team-slot"
          :class="{
            'is-empty': !slot.occupied,
            'is-fainted': slot.fainted,
            'is-dragging': draggedTeamIndex === slot.index,
            'is-drag-over': dragOverTeamIndex === slot.index
          }"
          :draggable="!hudLayout.isEditMode && slot.occupied"
          :title="
            slot.occupied
              ? `${slot.name} Nv.${slot.level} (${slot.hpPct}% HP) · Arrastrá para reordenar`
              : 'Ranura vacía'
          "
          @dragstart="onTeamDragStart(slot.index, $event)"
          @dragover.prevent="onTeamDragOver(slot.index)"
          @dragleave="onTeamDragLeave(slot.index)"
          @drop.prevent="onTeamDrop(slot.index)"
          @dragend="onTeamDragEnd"
          @click.stop="openTeamSlot(slot.index)"
        >
          <span class="mmo-slot-num">{{ slot.index + 1 }}</span>
          <img
            v-if="slot.occupied"
            :src="slot.spriteUrl"
            :alt="slot.name"
            width="40"
            height="40"
            decoding="async"
            class="mmo-slot-sprite"
          />
          <span v-else class="mmo-slot-empty-dot">—</span>
          <span v-if="slot.occupied" class="mmo-slot-lv">Nv.{{ slot.level }}</span>
          <span v-if="slot.occupied" class="mmo-slot-hp-track">
            <span
              class="mmo-slot-hp-fill"
              :class="{
                'is-high': slot.hpTone === 'high',
                'is-mid': slot.hpTone === 'mid',
                'is-low': slot.hpTone === 'low'
              }"
              :style="{ width: `${slot.hpPct}%` }"
            />
          </span>
        </button>
      </aside>

      <!-- Bottom-Left: Chat + Circular Menu Button + Drawer + Eggs Pill -->
      <div
        v-show="hudLayout.isEditMode || hudLayout.widgets.menu_cluster.visible"
        class="mmo-bottom-left-cluster"
        :class="{ 'is-editable-widget': hudLayout.isEditMode }"
        :style="hudLayout.getWidgetStyle('menu_cluster')"
        @pointerdown.capture="handleWidgetPointerDown('menu_cluster', $event)"
      >
        <div class="mmo-left-stack">
          <button
            id="btn-mmo-chat"
            type="button"
            class="mmo-chat-circle"
            aria-label="Abrir chat global"
            @click.stop="openGlobalChat"
          >
            <PVIcon name="chat" :size="16" />
          </button>

          <div class="mmo-menu-anchor">
            <nav
              v-if="isMenuOpen"
              id="kanto-mmo-menu-drawer"
              class="mmo-menu-drawer"
              :class="{
                'is-cols-2': hudLayout.menuColumns === 2,
                'is-cols-3': hudLayout.menuColumns === 3
              }"
              aria-label="Menú principal"
            >
              <div class="mmo-menu-profile">
                <img
                  :src="menuAvatarUrl"
                  alt="Avatar del entrenador"
                  class="mmo-menu-avatar"
                  width="36"
                  height="36"
                  draggable="false"
                />
                <div class="mmo-menu-profile-info">
                  <span class="mmo-menu-trainer">{{
                    gameStore.state.trainer || 'Entrenador'
                  }}</span>
                  <div class="mmo-menu-currencies-row">
                    <span class="mmo-menu-currencies">₱{{ moneyFormatted }}</span>
                    <span class="mmo-menu-bc">{{ battleCoinsFormatted }} BC</span>
                  </div>
                </div>
              </div>

              <div class="mmo-menu-search-wrap">
                <input
                  id="mmo-menu-search-input"
                  v-model="menuSearchQuery"
                  type="text"
                  class="mmo-menu-search"
                  placeholder="Buscar en el menú..."
                  aria-label="Buscar en el menú principal"
                  @click.stop
                />
              </div>

              <div
                v-if="!normalizedMenuQuery && favoriteMenuItems.length > 0"
                class="mmo-menu-favs"
              >
                <div class="mmo-menu-favs-label">FAVORITOS</div>
                <div class="mmo-menu-favs-grid">
                  <button
                    v-for="fav in favoriteMenuItems"
                    :key="`fav-${fav.id}`"
                    :id="`btn-mmo-menu-fav-quick-${fav.id}`"
                    type="button"
                    class="mmo-fav-chip"
                    :title="fav.label"
                    @click.stop="fav.run()"
                  >
                    <span class="emoji">{{ fav.icon }}</span>
                    <span class="mmo-fav-chip-text">{{ fav.label }}</span>
                  </button>
                </div>
              </div>

              <template v-for="section in drawerSections" :key="section.key">
                <div v-if="section.dividerBefore" class="mmo-menu-divider" />
                <div :class="section.submenu ? 'mmo-submenu-block' : undefined">
                  <button
                    v-if="section.submenu"
                    :id="`btn-mmo-submenu-${section.submenu.id}`"
                    type="button"
                    class="mmo-submenu-trigger"
                    :class="{ 'is-open': openSubmenus[section.submenu.id] }"
                    @click.stop="toggleSubmenu(section.submenu.id)"
                  >
                    <span>
                      <span class="emoji">{{ section.submenu.icon }}</span>
                      {{ section.submenu.label }}
                    </span>
                    <span class="mmo-submenu-arrow">{{
                      openSubmenus[section.submenu.id] ? '▾' : '▸'
                    }}</span>
                  </button>
                  <div
                    v-if="!section.submenu || openSubmenus[section.submenu.id]"
                    class="mmo-menu-items-grid"
                    :class="{ 'mmo-submenu-content': Boolean(section.submenu) }"
                  >
                    <div v-for="item in section.items" :key="item.id" class="mmo-menu-row">
                      <button
                        :id="`btn-mmo-menu-${item.id}`"
                        type="button"
                        class="mmo-menu-item"
                        @click.stop="item.run()"
                      >
                        <span> <span class="emoji">{{ item.icon }}</span> {{ item.label }} </span>
                        <span v-if="item.badge && item.badge > 0" class="mmo-menu-badge">{{
                          item.badge
                        }}</span>
                        <span v-else-if="item.hint" class="mmo-menu-hint">{{ item.hint }}</span>
                      </button>
                      <button
                        :id="`btn-mmo-fav-toggle-${item.id}`"
                        type="button"
                        class="mmo-fav-star"
                        :class="{ 'is-pinned': hudLayout.isFavoriteMenuItem(item.id) }"
                        :aria-label="
                          hudLayout.isFavoriteMenuItem(item.id)
                            ? `Quitar ${item.label} de favoritos`
                            : `Fijar ${item.label} en favoritos`
                        "
                        @click.stop="hudLayout.toggleFavoriteMenuItem(item.id)"
                      >
                        {{ hudLayout.isFavoriteMenuItem(item.id) ? '★' : '☆' }}
                      </button>
                    </div>
                  </div>
                </div>
              </template>

              <div
                v-if="filteredMainMenuItems.length === 0 && filteredSecondaryMenuItems.length === 0"
                class="mmo-menu-empty"
              >
                Sin resultados para "{{ menuSearchQuery }}"
              </div>
            </nav>

            <button
              id="btn-kanto-mmo-menu"
              type="button"
              class="mmo-menu-circle"
              aria-label="Abrir menú principal"
              @click.stop="isMenuOpen = !isMenuOpen"
            >
              <span class="mmo-menu-icon">{{ isMenuOpen ? '✕' : '☰' }}</span>
              <span class="mmo-menu-label">Menú</span>
              <span v-if="!isMenuOpen && totalMenuBadge > 0" class="mmo-menu-circle-badge">
                {{ totalMenuBadge > 99 ? '99+' : totalMenuBadge }}
              </span>
            </button>
          </div>
        </div>
      </div>

      <!-- Independent Draggable Eggs Incubation Pill -->
      <button
        v-if="eggSummary.count > 0 || warehouseEggsCount > 0 || hudLayout.isEditMode"
        v-show="hudLayout.isEditMode || hudLayout.widgets.eggs_pill.visible"
        id="btn-mmo-eggs-pill"
        type="button"
        class="mmo-eggs-pill"
        :class="{
          'is-ready': eggSummary.ready || hasWarehouseEggsOnly,
          'is-editable-widget': hudLayout.isEditMode
        }"
        :style="hudLayout.getWidgetStyle('eggs_pill')"
        aria-label="Abrir incubadora de huevos"
        @pointerdown.capture="handleWidgetPointerDown('eggs_pill', $event)"
        @click.stop="!hudLayout.isEditMode && openModal('Daycare')"
      >
        <PVIcon name="egg" :size="16" />
        <span class="mmo-eggs-count">{{
          eggSummary.count > 0 ? eggSummary.count : warehouseEggsCount
        }}</span>
        <span v-if="eggSummary.count > 0 && !eggSummary.ready" class="mmo-eggs-bar">
          <span class="mmo-eggs-fill" :style="{ width: `${eggSummary.pct}%` }" />
        </span>
        <span class="mmo-eggs-pct">{{
          hasWarehouseEggsOnly
            ? '¡Huevo en Ruta 5!'
            : eggSummary.ready
              ? '¡LISTO!'
              : `${eggSummary.pct}%`
        }}</span>
      </button>

      <!-- Reward / Mission Completed Popup -->
      <section
        v-if="toast"
        id="kanto-quest-toast"
        class="mmo-quest-toast"
        aria-label="Notificación de misión"
      >
        <span v-if="toast.kind === 'quest_completed'" class="emoji mmo-toast-icon">🎉</span>
        <PVIcon v-else name="gift" :size="16" class="mmo-toast-icon" />
        <div class="mmo-toast-body">
          <strong class="mmo-toast-title">{{ toast.title }}</strong>
          <span class="mmo-toast-sub">{{ toast.subtitle }}</span>
        </div>
        <button
          type="button"
          class="mmo-toast-close"
          aria-label="Cerrar aviso"
          @click.stop="clearKantoQuestToast(toast.id)"
        >
          ✕
        </button>
      </section>
    </div>

    <!-- Hosted Modal Wrapper for Home / Box / Pokédex / Gyms (provided by parent view) -->
    <slot name="view-modal" :view-id="activeViewModal" :close="() => (activeViewModal = null)" />
  </div>
</template>

<style scoped lang="scss">
.kanto-mmo-hud-root {
  position: absolute;
  z-index: calc(var(--z-low) - 8);
  pointer-events: none;
  inset: 0;

  &.is-menu-open,
  &.is-popover-open {
    z-index: calc(var(--z-low) + 20);
  }

  &.is-hud-edit-mode {
    z-index: var(--z-critical);
    pointer-events: auto;
  }

  &[data-low-power='true'] {
    .mmo-edit-banner,
    .mmo-mission-trigger,
    .mmo-mission-body,
    .mmo-tool-circle,
    .mmo-gear-slot,
    .mmo-rod-picker,
    .mmo-route-chip,
    .mmo-quest-toast,
    .mmo-menu-drawer,
    .mmo-eggs-pill {
      box-shadow: none;
      backdrop-filter: none;
      filter: none;
    }
  }
}

.kanto-mmo-hud-chrome {
  position: absolute;
  pointer-events: none;
  inset: 0;
}

.mmo-edit-backdrop {
  position: fixed;
  z-index: var(--z-base);
  background: color-mix(in sRGB, $slate-900 45%, transparent);
  inset: 0;
  pointer-events: auto;
  touch-action: none;
}

.mmo-edit-banner {
  position: fixed;
  top: 50%;
  left: 50%;
  z-index: var(--z-hud);
  display: inline-flex;
  align-items: center;
  gap: $spacing-lg;
  max-width: calc(100dvw - 32px);
  padding: $spacing-lg $spacing-3xl;
  border: 3px solid var(--yellow);
  border-radius: $radius-2xl;
  background: color-mix(in sRGB, $slate-900 96%, transparent);
  color: $yellow-light;
  font-size: $font-size-32;
  font-weight: $font-weight-extrabold;
  line-height: 1.15;
  transform: Translate(-50%, -50%);
  white-space: nowrap;
  pointer-events: auto;
  box-shadow: $shadow-2xl, $shadow-glow-yellow-lg;
}

.mmo-edit-btn {
  padding: $spacing-md $spacing-xl;
  border: 2px solid Rgb(148 163 184 / 45%);
  border-radius: $radius-full;
  background: $slate-800;
  color: $white;
  font-size: $font-size-18;
  font-weight: $font-weight-extrabold;
  line-height: 1;
  cursor: pointer;

  &.is-done {
    background: $emerald-500;
    color: $slate-900;
    border-color: $emerald-500;
  }
}

.is-hud-edit-mode .is-editable-widget {
  z-index: var(--z-content);
}

.is-editable-widget {
  border-radius: $radius-lg-alt;
  outline: 2px dashed #fbbf24;
  outline-offset: 4px;
  cursor: grab !important;
  touch-action: none;
  user-select: none;

  &:active {
    cursor: grabbing !important;
  }

  * {
    pointer-events: none;
  }
}

/* --- Top-Left: Mission Pill --- */
.mmo-mission-wrap {
  position: absolute;
  top: 10px;
  left: 10px;
  z-index: calc(var(--z-low) - 1);
  max-width: min(320px, 72dvw);
  border: 1px solid Rgb(250 204 21 / 55%);
  border-radius: $radius-lg-alt;
  background: Rgb(15 23 42 / 92%);
  color: var(--white, #fff);
  pointer-events: auto;
  box-shadow: $shadow-card;
  overflow: visible;

  &.is-panel-open {
    z-index: calc(var(--z-low) + 5);
  }
}

.mmo-mission-trigger {
  display: flex;
  align-items: center;
  gap: $spacing-sm-alt;
  width: 100%;
  padding: 6px 10px;
  border: none;
  background: transparent;
  color: $white;
  font-size: $font-size-12;
  font-weight: $font-weight-extrabold;
  cursor: pointer;

  &.is-ready .mmo-mission-title {
    color: var(--emerald-300, #6ee7b7);
  }
}

.mmo-mission-title {
  text-align: left;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mmo-mission-arrow {
  color: var(--gray, #94a3b8);
  font-size: $font-size-12;
}

.mmo-mission-body {
  position: absolute;
  top: 0;
  left: calc(100% + 8px);
  z-index: calc(var(--z-low) + 6);
  display: flex;
  flex-direction: column;
  gap: $spacing-sm-alt;
  width: min(272px, calc(100dvw - 260px));
  padding: 9px 11px;
  border: 1px solid Rgb(250 204 21 / 55%);
  border-radius: $radius-lg-alt;
  background: Rgb(15 23 42 / 96%);
  box-shadow: $shadow-card-dark;
}

.mmo-mission-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm-alt;
}

.mmo-mission-giver {
  color: var(--amber-300, #fcd34d);
  font-size: $font-size-11;
  font-weight: $font-weight-bold;
}

.mmo-badge-ready {
  padding: 1px 6px;
  border-radius: $radius-full;
  background: var(--emerald-500, #10b981);
  color: $slate-900;
  font-size: $font-size-10;
  font-weight: $font-weight-black;
}

.mmo-mission-desc {
  margin: 0;
  color: var(--slate-200, #e2e8f0);
  font-size: $font-size-11;
  line-height: 1.3;
}

/* --- Top-Right: Route Chip + Buffs --- */
.mmo-top-right-wrap {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: calc(var(--z-low) - 2);
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: $spacing-sm-alt;
  pointer-events: auto;

  &.is-dropdown-open {
    z-index: calc(var(--z-low) + 5);
  }
}

.mmo-map-tools {
  position: absolute;
  top: 90px;
  right: 12px;
  z-index: calc(var(--z-low) - 6);
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  pointer-events: auto;
}

.mmo-tool-circle {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  width: 38px;
  height: 38px;
  border: 1px solid Rgb(148 163 184 / 45%);
  border-radius: $radius-full;
  background: Rgb(15 23 42 / 92%);
  color: var(--white, #fff);
  font-size: $font-size-16;
  cursor: pointer;
  box-shadow: $shadow-card;

  &:hover {
    border-color: var(--amber-300, #fcd34d);
  }
}

.mmo-quick-gear {
  position: absolute;
  right: 16px;
  bottom: 14px;
  z-index: calc(var(--z-low) + 2);
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: $spacing-xs;
  pointer-events: auto;
}

.mmo-gear-rod-wrap {
  position: relative;
}

.mmo-gear-slot {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  width: 42px;
  height: 42px;
  border: 1px solid color-mix(in sRGB, var(--white) 24%, transparent);
  border-radius: $radius-md;
  background: color-mix(in sRGB, $slate-900 92%, transparent);
  color: var(--white);
  cursor: pointer;
  box-shadow: $shadow-card;

  &.is-active {
    border-color: var(--yellow);
  }

  &.is-locked {
    opacity: 0.55;
  }
}

.mmo-gear-sprite {
  @include sprite-render;

  width: 24px;
  height: 24px;
  object-fit: contain;
}

.mmo-rod-picker {
  position: absolute;
  right: 0;
  bottom: calc(100% + 8px);
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  min-width: 152px;
  padding: $spacing-xs;
  border: 1px solid color-mix(in sRGB, var(--white) 20%, transparent);
  border-radius: $radius-md;
  background: color-mix(in sRGB, $slate-900 96%, transparent);
  box-shadow: $shadow-card-dark;
}

.mmo-rod-picker-row {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  padding: $spacing-xs $spacing-sm;
  border: 1px solid transparent;
  border-radius: $radius-sm;
  background: transparent;
  color: var(--white);
  font-size: var(--font-10);
  font-weight: $font-weight-bold;
  text-align: left;
  cursor: pointer;
  white-space: nowrap;

  &.is-active {
    background: color-mix(in sRGB, var(--blue) 22%, $slate-800);
    border-color: var(--blue);
  }
}

.mmo-route-chip {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs-5;
  padding: 6px 11px;
  border: 1px solid Rgb(148 163 184 / 45%);
  border-radius: $radius-full;
  background: Rgb(15 23 42 / 92%);
  color: var(--white, #fff);
  font-size: $font-size-12;
  font-weight: $font-weight-bold;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: $shadow-card;
}

.mmo-chip-sep {
  color: var(--gray, #94a3b8);
}

.mmo-faction-text {
  color: $sky;
  font-weight: $font-weight-extrabold;
}

.mmo-route-row {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: $spacing-sm-alt;
}

.mmo-spawns-chip {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  width: 38px;
  height: 38px;
  border: 2px solid color-mix(in sRGB, var(--yellow) 70%, transparent);
  border-radius: $radius-full;
  background: color-mix(in sRGB, $slate-900 94%, transparent);
  color: var(--yellow);
  font-size: $font-size-14;
  cursor: pointer;
  box-shadow: $shadow-card;

  &:hover {
    transform: Scale(1.08);
    border-color: var(--amber-300, #fcd34d);
  }
}

.mmo-criminality-wrap {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  padding: 3px 8px;
  border: 1px solid color-mix(in sRGB, var(--red) 40%, transparent);
  border-radius: $radius-full;
  background: color-mix(in sRGB, $slate-900 90%, transparent);

  &.is-wanted {
    background: color-mix(in sRGB, var(--red) 45%, $slate-900);
    border-color: var(--red);
  }
}

.mmo-criminality-label {
  color: var(--red);
  font-size: var(--font-8);
  font-weight: $font-weight-bold;
  white-space: nowrap;
}

.mmo-criminality-track {
  width: 64px;
  height: 6px;
  border-radius: $radius-full;
  background: color-mix(in sRGB, $slate-900 95%, transparent);
  overflow: hidden;
}

.mmo-criminality-fill {
  height: 100%;
  background: linear-gradient(90deg, var(--orange), var(--red));
}

.mmo-daily-trigger {
  margin-top: $spacing-xs;
}

.mmo-daily-body {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.mmo-daily-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: $spacing-sm;
  color: var(--white);
  font-size: var(--font-9);
  border-left: 2px solid transparent;
  padding-left: 6px;

  &.is-ready {
    border-left-color: var(--yellow);
  }

  &.is-claimed {
    opacity: 0.72;
    border-left-color: $emerald-400;
  }
}

.mmo-daily-row.is-ready .mmo-daily-count {
  color: var(--yellow);
}

.mmo-daily-row.is-claimed .mmo-daily-count {
  color: $emerald-400;
}

.mmo-daily-info {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  min-width: 0;
  flex: 1;
}

.mmo-daily-name {
  font-weight: $font-weight-bold;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mmo-daily-desc {
  color: $gray;
  font-size: var(--font-8);
  line-height: 1.45;
}

.mmo-daily-count {
  color: $gray;
  font-weight: $font-weight-bold;
  font-variant-numeric: tabular-nums;
}

.mmo-daily-open-btn {
  padding: 6px 10px;
  border: 1px solid Rgb(250 204 21 / 45%);
  border-radius: $radius-sm;
  background: Rgb(250 204 21 / 14%);
  color: var(--yellow);
  font-size: var(--font-8);
  font-weight: $font-weight-bold;
  line-height: 1.3;
  margin-top: $spacing-xs;
  cursor: pointer;
}

.mmo-buffs-collapsible {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}

.mmo-buff-more {
  color: $amber-300;
  font-size: $font-size-10;
  font-weight: $font-weight-extrabold;
}

.mmo-buffs-toggle {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs-5;
  padding: 4px 9px;
  border: 1px solid Rgb(251 191 36 / 55%);
  border-radius: $radius-full;
  background: Rgb(15 23 42 / 92%);
  color: var(--white, #fff);
  font-size: $font-size-11;
  font-weight: $font-weight-bold;
  cursor: pointer;
}

.mmo-buffs-dropdown {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: calc(var(--z-low) + 5);
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  min-width: 215px;
  padding: 8px;
  border: 1px solid Rgb(148 163 184 / 45%);
  border-radius: $radius-lg-alt;
  background: Rgb(15 23 42 / 96%);
  color: var(--white, #fff);
  font-size: $font-size-11;
  box-shadow: $shadow-card;
}

.mmo-chip-arrow {
  color: $slate-400;
  font-size: $font-size-10;
  margin-left: 2px;
}

.mmo-env-dropdown {
  position: absolute;
  z-index: calc(var(--z-low) + 6);
  display: flex;
  flex-direction: column;
  gap: $spacing-xs-5;
  min-width: 225px;
  max-width: 290px;
  padding: 9px 11px;
  border: 1px solid Rgb(148 163 184 / 45%);
  border-radius: $radius-lg-alt;
  background: Rgb(15 23 42 / 96%);
  color: var(--white, #fff);
  inset-block-start: calc(100% + 6px);
  inset-inline-end: 0;
  box-shadow: $shadow-card-dark;
}

.mmo-env-grid {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
}

.mmo-env-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
  font-size: $font-size-11;
}

.mmo-env-label {
  color: $slate-400;
}

.mmo-env-value {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  color: var(--white, #fff);
  font-weight: $font-weight-bold;
}

.mmo-env-modifiers {
  margin: 2px 0 0;
  color: var(--yellow);
  font-size: $font-size-11;
  line-height: 1.35;
  padding-top: $spacing-xs;
  border-top: 1px solid color-mix(in sRGB, $gray 22%, transparent);
  white-space: pre-line;

  &.is-empty {
    color: $slate-400;
  }
}

.mmo-buffs-dd-title {
  font-weight: $font-weight-extrabold;
  border-bottom: 1px solid Rgb(255 255 255 / 12%);
  padding-bottom: 3px;
}

.mmo-buffs-dd-row {
  display: flex;
  justify-content: space-between;
  gap: $spacing-sm;
  width: 100%;
  padding: 3px 5px;
  border: none;
  border-radius: $radius-md;
  background: transparent;
  color: $white;
  font-size: inherit;
  text-align: left;
  cursor: default;

  &.is-event {
    color: $emerald-400;
    cursor: pointer;

    &:hover {
      background: $slate-800;
    }
  }
}

.mmo-buffs-dd-time {
  color: var(--gray, #94a3b8);
}

/* --- Left Edge: Vertical 6-Slot Team Rail --- */
.mmo-team-rail {
  position: absolute;
  top: 104px;
  left: 10px;
  display: flex;
  flex-direction: column;
  gap: $spacing-xs-5;
  pointer-events: auto;
}

.mmo-team-slot {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  width: 48px;
  min-height: 52px;
  padding: 3px 4px 4px;
  border: 1px solid Rgb(148 163 184 / 40%);
  border-radius: $radius-lg;
  background: Rgb(15 23 42 / 88%);
  color: var(--white, #fff);
  cursor: pointer;
  box-shadow: $shadow-card;

  &:hover {
    border-color: var(--amber-300, #fcd34d);
  }

  &.is-empty {
    opacity: 0.78;
    border-color: Rgb(148 163 184 / 45%);
  }

  &.is-fainted {
    opacity: 0.6;
    border-color: Rgb(244 63 94 / 55%);
  }

  &.is-dragging {
    opacity: 0.45;
  }

  &.is-drag-over {
    border-color: $amber;
    outline: 2px dashed #fbbf24;
    outline-offset: -2px;
  }
}

.mmo-slot-num {
  position: absolute;
  top: 1px;
  left: 4px;
  color: var(--gray, #94a3b8);
  font-size: $font-size-8;
  font-weight: $font-weight-extrabold;
}

.mmo-slot-sprite {
  width: 28px;
  height: 28px;
  object-fit: contain;
  image-rendering: pixelated;
}

.mmo-slot-empty-dot {
  color: var(--slate-300, #cbd5e1);
  font-size: $font-size-13;
}

.mmo-slot-lv {
  font-size: $font-size-9;
  font-weight: $font-weight-extrabold;
  line-height: 1.1;
}

.mmo-slot-hp-track {
  display: block;
  width: 100%;
  height: 4px;
  border-radius: $radius-full;
  background: Rgb(51 65 85 / 90%);
  margin-top: 2px;
  overflow: hidden;
}

.mmo-slot-hp-fill {
  display: block;
  height: 100%;
  border-radius: $radius-full;

  &.is-high {
    background: $emerald-400;
  }

  &.is-mid {
    background: $amber;
  }

  &.is-low {
    background: $red-light;
  }
}

/* --- Bottom-Left: Chat + Circular Menu + Eggs Pill --- */
.mmo-bottom-left-cluster {
  position: absolute;
  bottom: 16px;
  left: 14px;
  display: flex;
  align-items: flex-end;
  gap: $spacing-sm;
  pointer-events: auto;
}

.mmo-left-stack {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-sm;
}

.mmo-chat-circle {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 40px;
  height: 40px;
  border: 1px solid Rgb(148 163 184 / 45%);
  border-radius: $radius-full;
  background: Rgb(15 23 42 / 92%);
  color: var(--white, #fff);
  font-size: $font-size-16;
  cursor: pointer;
  box-shadow: $shadow-card;
}

.mmo-menu-anchor {
  position: relative;
}

.mmo-menu-circle {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: $spacing-2xs;
  width: 56px;
  height: 56px;
  padding: 2px;
  border: 2px solid Rgb(255 255 255 / 35%);
  border-radius: $radius-full;
  background: $amber-dark;
  color: $slate-900;
  cursor: pointer;
  box-shadow: $shadow-card;
}

.mmo-menu-icon {
  font-size: $font-size-14;
  font-weight: $font-weight-black;
  line-height: 1;
}

.mmo-menu-label {
  font-size: $font-size-9;
  font-weight: $font-weight-black;
  line-height: 1.2;
}

.mmo-free-map-exit-pill {
  position: fixed;
  top: 12px;
  left: 50%;
  z-index: calc(var(--z-low) + 12);
  padding: 6px 14px;
  border: 2px solid var(--yellow);
  border-radius: $radius-full;
  background: color-mix(in sRGB, $slate-900 94%, transparent);
  color: $yellow-light;
  font-size: $font-size-11;
  font-weight: $font-weight-extrabold;
  transform: Translatex(-50%);
  white-space: nowrap;
  pointer-events: auto;
  cursor: pointer;
  box-shadow: $shadow-card;

  &:hover {
    background: $slate-800;
  }
}

.mmo-menu-drawer {
  position: absolute;
  bottom: calc(100% + 10px);
  left: 0;
  z-index: calc(var(--z-low) + 10);
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  min-width: 240px;
  max-height: calc(100dvh - 100px);
  padding: 6px 8px;
  border: 1px solid Rgb(250 204 21 / 50%);
  border-radius: $radius-xl-alt;
  background: Rgb(15 23 42 / 96%);
  color: var(--white, #fff);
  overflow: hidden auto;
  scrollbar-gutter: stable;
  box-shadow: $shadow-card-dark;

  &.is-cols-2 {
    min-width: min(92dvw, 440px);

    .mmo-menu-items-grid {
      display: grid;
      gap: $spacing-2xs $spacing-xs;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  &.is-cols-3 {
    min-width: min(95dvw, 620px);

    .mmo-menu-items-grid {
      display: grid;
      gap: $spacing-2xs $spacing-xs;
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
}

.mmo-menu-items-grid {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
}

.mmo-submenu-block {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  flex-shrink: 0;
}

.mmo-submenu-trigger {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  min-height: 30px;
  padding: 6px 8px;
  border: 1px solid Rgb(148 163 184 / 22%);
  border-radius: $radius-md;
  background: Rgb(30 41 59 / 85%);
  color: $white;
  font-size: $font-size-11;
  font-weight: $font-weight-extrabold;
  line-height: 1.2;
  box-sizing: border-box;
  cursor: pointer;
  flex-shrink: 0;

  &:hover,
  &.is-open {
    color: var(--amber-300, #fcd34d);
    border-color: Rgb(250 204 21 / 55%);
  }
}

.mmo-submenu-arrow {
  color: var(--amber-300, #fcd34d);
  font-size: $font-size-12;
}

.mmo-submenu-content {
  padding-left: 8px;
  border-left: 2px solid Rgb(250 204 21 / 30%);
  margin-left: 4px;
}

.mmo-menu-profile {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  min-width: 0;
  padding: 8px 10px;
  border-radius: $radius-lg;
  background: $slate-800;
  font-size: $font-size-11;
  overflow: hidden;
  margin-bottom: 6px;
}

.mmo-menu-avatar {
  width: 36px;
  height: 36px;
  border: 1px solid Rgb(250 204 21 / 55%);
  border-radius: $radius-md;
  background: $slate-900;
  object-fit: cover;
  image-rendering: pixelated;
  flex-shrink: 0;
}

.mmo-menu-profile-info {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  min-width: 0;
  flex: 1;
}

.mmo-menu-trainer {
  display: block;
  max-width: 100%;
  color: $white;
  font-weight: $font-weight-extrabold;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.mmo-menu-currencies-row {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  white-space: nowrap;
}

.mmo-menu-currencies {
  color: var(--amber-300, #fcd34d);
  font-weight: $font-weight-bold;
}

.mmo-menu-bc {
  color: var(--sky-300, #7dd3fc);
  font-weight: $font-weight-bold;
}

.mmo-menu-search-wrap {
  margin-bottom: 5px;
}

.mmo-menu-search {
  width: 100%;
  padding: 5px 8px;
  border: 1px solid Rgb(148 163 184 / 35%);
  border-radius: $radius-7;
  background: $slate-900;
  color: var(--white, #fff);
  font-size: $font-size-11;
  box-sizing: border-box;

  &::placeholder {
    color: var(--gray, #94a3b8);
  }
}

.mmo-menu-favs {
  padding: 5px;
  border: 1px solid Rgb(250 204 21 / 25%);
  border-radius: $radius-lg;
  background: Rgb(250 204 21 / 8%);
  margin-bottom: 5px;
}

.mmo-menu-favs-label {
  color: var(--amber-300, #fcd34d);
  font-size: $font-size-9;
  font-weight: $font-weight-black;
  letter-spacing: 0.06em;
  margin-bottom: 4px;
}

.mmo-menu-favs-grid {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-xs;
}

.mmo-fav-chip {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  padding: 3px 7px;
  border: 1px solid Rgb(250 204 21 / 40%);
  border-radius: $radius-full;
  background: $slate-800;
  color: var(--white, #fff);
  font-size: $font-size-10;
  font-weight: $font-weight-bold;
  cursor: pointer;

  &:hover {
    border-color: var(--amber-300, #fcd34d);
  }
}

.mmo-fav-chip-text {
  max-width: 78px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mmo-menu-row {
  display: flex;
  align-items: center;
  gap: $spacing-2xs;
}

.mmo-fav-star {
  height: 24px;
  border: none;
  border-radius: $radius-md;
  background: transparent;
  color: var(--gray, #94a3b8);
  font-size: $font-size-12;
  flex: 0 0 22px;
  cursor: pointer;

  &:hover {
    background: $slate-800;
  }

  &.is-pinned {
    color: $amber;
  }
}

.mmo-menu-empty {
  padding: 10px 6px;
  color: var(--gray, #94a3b8);
  font-size: $font-size-11;
  text-align: center;
}

.mmo-menu-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  min-width: 0;
  padding: 4px 9px;
  border: none;
  border-radius: $radius-7;
  background: transparent;
  color: var(--white, #fff);
  font-size: $font-size-12;
  font-weight: $font-weight-bold;
  flex: 1;
  cursor: pointer;

  &:hover {
    background: $slate-800;
  }
}

.mmo-menu-hint {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  min-width: 18px;
  height: 18px;
  border: 1px solid Rgb(148 163 184 / 35%);
  border-radius: $radius-md;
  background: Rgb(15 23 42 / 75%);
  color: var(--slate-200, #e2e8f0);
  font-size: $font-size-10;
  font-weight: $font-weight-bold;
  line-height: 1.35;
  padding-block: 0;
  padding-inline: 5px;
}

.mmo-menu-badge {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: $radius-full;
  background: $red-600;
  color: $white;
  font-size: $font-size-10;
  font-weight: $font-weight-extrabold;
}

.mmo-menu-circle-badge {
  position: absolute;
  top: -3px;
  right: -3px;
  display: inline-flex;
  justify-content: center;
  align-items: center;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border: 2px solid #0f172a;
  border-radius: $radius-full;
  background: $red-600;
  color: $white;
  font-size: $font-size-10;
  font-weight: $font-weight-black;
}

.mmo-menu-divider {
  height: 1px;
  margin: 3px 0;
  background: Rgb(255 255 255 / 12%);
}

.mmo-eggs-pill {
  position: absolute;
  bottom: 16px;
  left: 108px;
  z-index: calc(var(--z-low) + 2);
  display: inline-flex;
  align-items: center;
  gap: $spacing-sm;
  padding: 7px 12px;
  border: 1px solid Rgb(148 163 184 / 45%);
  border-radius: $radius-full;
  background: Rgb(15 23 42 / 92%);
  color: var(--white, #fff);
  font-size: $font-size-12;
  font-weight: $font-weight-extrabold;
  pointer-events: auto;
  cursor: pointer;
  box-shadow: $shadow-card;

  &.is-ready {
    border: 2px solid #fbbf24;
    background: Rgb(120 53 15 / 92%);
    color: $amber-300;
  }
}

.mmo-eggs-bar {
  display: block;
  width: 44px;
  height: 6px;
  border-radius: $radius-full;
  background: $slate-700;
  overflow: hidden;
}

.mmo-eggs-fill {
  height: 100%;
  border-radius: $radius-full;
  background: $amber;
}

.mmo-eggs-pct {
  color: $amber-300;
  font-size: $font-size-11;
}

/* --- Toast --- */
.mmo-quest-toast {
  position: absolute;
  top: 14px;
  left: 50%;
  z-index: var(--z-map-spawns);
  display: flex;
  align-items: center;
  gap: $spacing-md-alt;
  min-width: 240px;
  max-width: 90%;
  padding: 10px 14px;
  border: 2px solid var(--emerald-400, #34d399);
  border-radius: $radius-xl-alt;
  background: Rgb(15 23 42 / 96%);
  color: var(--white, #fff);
  transform: Translatex(-50%);
  pointer-events: auto;
  box-shadow: $shadow-card-dark;
}

.mmo-toast-icon {
  font-size: $font-size-18;
}

.mmo-toast-body {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  flex: 1;
}

.mmo-toast-title {
  color: var(--emerald-300, #6ee7b7);
  font-size: $font-size-13;
}

.mmo-toast-sub {
  color: var(--slate-200, #e2e8f0);
  font-size: $font-size-11;
}

.mmo-toast-close {
  border: none;
  background: transparent;
  color: var(--gray, #94a3b8);
  font-size: $font-size-14;
  cursor: pointer;
}

@media (width <= 640px) {
  .mmo-mission-wrap {
    top: 52px;
    left: 8px;
    gap: $spacing-xs;
    max-width: calc(100dvw - 116px);
  }

  .mmo-mission-body {
    position: static;
    width: auto;
    padding: 7px 10px 9px;
    border: none;
    border-radius: 0 0 $radius-lg-alt $radius-lg-alt;
    background: transparent;
    border-top: 1px solid Rgb(255 255 255 / 12%);
    box-shadow: none;
  }

  .mmo-free-map-exit-pill {
    top: auto;
    bottom: 72px;
    left: 50%;
    z-index: calc(var(--z-low) + 25);
  }

  .mmo-daily-trigger {
    margin-top: 0;
  }

  .mmo-top-right-wrap {
    top: 8px;
    right: 8px;
    left: 8px;
    align-items: flex-end;
    max-width: calc(100% - 16px);
  }

  .mmo-route-row {
    justify-content: flex-end;
    max-width: 100%;
  }

  .mmo-route-chip {
    max-width: calc(100dvw - 56px);
    overflow: hidden;
  }

  .mmo-route-name {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mmo-map-tools {
    top: auto;
    right: 8px;
    bottom: 186px;
    flex-direction: column;
    gap: $spacing-sm-alt;
  }

  .mmo-tool-circle {
    width: 34px;
    height: 34px;
    font-size: $font-size-14;
  }

  .mmo-buffs-collapsible {
    align-self: flex-end;
    margin-top: 2px;
  }

  .mmo-team-rail {
    top: 136px;
    left: 8px;
    gap: $spacing-2xs;
  }

  .mmo-team-slot {
    width: 40px;
    height: 40px;
  }

  .mmo-bottom-left-cluster {
    bottom: 10px;
    left: 10px;
    z-index: calc(var(--z-low) + 20);
  }

  .mmo-edit-banner {
    flex-wrap: wrap;
    justify-content: center;
    gap: $spacing-sm;
    max-width: calc(100dvw - 24px);
    padding: $spacing-md $spacing-lg;
    font-size: $font-size-18;
    text-align: center;
    white-space: normal;
  }

  .mmo-edit-btn {
    padding: $spacing-sm $spacing-md;
    font-size: $font-size-13;
  }

  .mmo-left-stack {
    flex-direction: row;
    align-items: center;
    gap: $spacing-sm-alt;
  }

  .mmo-chat-circle {
    width: 38px;
    height: 38px;
  }

  .mmo-menu-circle {
    gap: 0;
    width: 46px;
    height: 46px;
  }

  .mmo-menu-label {
    display: none;
  }

  .mmo-eggs-pill {
    bottom: 64px;
    left: 10px;
  }

  .mmo-quick-gear {
    right: 8px;
    bottom: 268px;
    flex-direction: column;
    gap: $spacing-2xs;
  }

  .mmo-gear-slot {
    width: 40px;
    height: 40px;
  }

  .is-hidden-mobile {
    display: none;
  }
}

.mmo-menu-item.is-kb-selected,
.mmo-menu-group-toggle.is-kb-selected,
.mmo-rod-picker-row.is-kb-selected {
  outline: 2px solid var(--yellow);
  outline-offset: -2px;
}
</style>
