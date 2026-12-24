import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import { formatRadioBroadcast, RADIO_BROADCAST_KINDS } from '@/logic/radio/radioBroadcastEngine';
import { useRadioStore } from '@/stores/radio';

describe('radio broadcast system', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('formats guardian broadcasts in-role including species name and route name', () => {
    for (let i = 0; i < 3; i += 1) {
      const msg = formatRadioBroadcast(
        { kind: 'guardian', speciesName: 'Dragonite', routeName: 'Ruta 25' },
        i
      );
      expect(msg.kind).toBe('guardian');
      expect(msg.badge).toBe('ALERTA');
      expect(msg.accent).toBe('danger');
      expect(msg.message).toContain('Dragonite');
      expect(msg.message).toContain('Ruta 25');
      expect(msg.durationSec).toBeGreaterThanOrEqual(9);
      expect(msg.durationSec).toBeLessThanOrEqual(18);
    }
  });

  it('formats swarm, world_event, and faction broadcasts properly', () => {
    const swarm = formatRadioBroadcast(
      { kind: 'swarm', speciesName: 'Vulpix', routeName: 'Ruta 8' },
      0
    );
    expect(swarm.badge).toBe('MANADA');
    expect(swarm.accent).toBe('info');
    expect(swarm.message).toContain('Vulpix');
    expect(swarm.message).toContain('Ruta 8');

    const event = formatRadioBroadcast(
      { kind: 'world_event', eventName: 'Festival de Pesca', summary: '¡Premios dobles!' },
      0
    );
    expect(event.badge).toBe('EVENTO');
    expect(event.accent).toBe('gold');
    expect(event.message).toContain('Festival de Pesca');
    expect(event.message).toContain('¡Premios dobles!');

    const faction = formatRadioBroadcast(
      { kind: 'faction', factionName: 'Equipo Rocket', routeName: 'Ruta 24', action: 'captured' },
      0
    );
    expect(faction.badge).toBe('TERRITORIO');
    expect(faction.accent).toBe('warning');
    expect(faction.message).toContain('Equipo Rocket');
    expect(faction.message).toContain('Ruta 24');
  });

  it('queues broadcasts FIFO without overwriting the active one', () => {
    const radioStore = useRadioStore();
    expect(radioStore.isBroadcasting).toBe(false);

    const first = radioStore.broadcast(
      { kind: 'guardian', speciesName: 'Snorlax', routeName: 'Ruta 12' },
      0
    );
    const second = radioStore.broadcast(
      { kind: 'swarm', speciesName: 'Pikachu', routeName: 'Bosque Verde' },
      0
    );

    expect(radioStore.isBroadcasting).toBe(true);
    expect(radioStore.activeBroadcast?.id).toBe(first.id);
    expect(radioStore.pendingCount).toBe(1);

    radioStore.completeCurrent();
    expect(radioStore.activeBroadcast?.id).toBe(second.id);
    expect(radioStore.pendingCount).toBe(0);

    radioStore.completeCurrent();
    expect(radioStore.activeBroadcast).toBeNull();
    expect(radioStore.isBroadcasting).toBe(false);
  });

  it('supports broadcastTest for every kind and clears queue cleanly', () => {
    const radioStore = useRadioStore();
    for (const kind of RADIO_BROADCAST_KINDS) {
      radioStore.broadcastTest(kind);
    }

    expect(radioStore.isBroadcasting).toBe(true);
    expect(radioStore.pendingCount).toBe(RADIO_BROADCAST_KINDS.length - 1);

    radioStore.clearQueue();
    expect(radioStore.isBroadcasting).toBe(false);
    expect(radioStore.pendingCount).toBe(0);
  });
});
