import { defineStore } from 'pinia';
import { computed, ref } from 'vue';

import {
  formatRadioBroadcast,
  type RadioBroadcastKind,
  type RadioBroadcastMessage,
  type RadioBroadcastPayload
} from '@/logic/radio/radioBroadcastEngine';

const DEBUG_TEST_PAYLOADS: Readonly<Record<RadioBroadcastKind, RadioBroadcastPayload>> = {
  guardian: {
    kind: 'guardian',
    speciesName: 'Dragonite',
    routeName: 'Ruta 25'
  },
  swarm: {
    kind: 'swarm',
    speciesName: 'Vulpix',
    routeName: 'Ruta 8'
  },
  world_event: {
    kind: 'world_event',
    eventName: 'Festival de Pesca',
    summary: '¡Hay premios especiales en toda la costa!'
  },
  faction: {
    kind: 'faction',
    factionName: 'Equipo Rocket',
    routeName: 'Ruta 24',
    action: 'captured'
  },
  roaming_bird: {
    kind: 'roaming_bird',
    birdName: 'Zapdos',
    hint: 'corrientes eléctricas entre desfiladeros al este de Ciudad Celeste'
  },
  postgame_anomaly: {
    kind: 'postgame_anomaly'
  }
};

export const useRadioStore = defineStore('radio', () => {
  const activeBroadcast = ref<RadioBroadcastMessage | null>(null);
  const queue = ref<RadioBroadcastMessage[]>([]);

  const isBroadcasting = computed(() => activeBroadcast.value !== null);
  const pendingCount = computed(() => queue.value.length);

  function broadcast(
    payload: RadioBroadcastPayload,
    templateIndex?: number
  ): RadioBroadcastMessage {
    const entry = formatRadioBroadcast(payload, templateIndex);
    if (activeBroadcast.value === null) {
      activeBroadcast.value = entry;
    } else {
      queue.value.push(entry);
    }
    return entry;
  }

  function broadcastTest(kind: RadioBroadcastKind): RadioBroadcastMessage {
    return broadcast(DEBUG_TEST_PAYLOADS[kind]);
  }

  function completeCurrent(): void {
    const next = queue.value.shift() ?? null;
    activeBroadcast.value = next;
  }

  function clearQueue(): void {
    queue.value = [];
    activeBroadcast.value = null;
  }

  return {
    activeBroadcast,
    queue,
    isBroadcasting,
    pendingCount,
    broadcast,
    broadcastTest,
    completeCurrent,
    clearQueue
  };
});
