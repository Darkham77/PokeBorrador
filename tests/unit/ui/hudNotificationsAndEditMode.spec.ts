import fs from 'node:fs';
import path from 'node:path';

// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import KantoNotificationsPopover from '@/components/adventure/KantoNotificationsPopover.vue';
import ToastNotification from '@/components/ui/ToastNotification.vue';
import { useGameStore } from '@/stores/game';
import { useHudLayoutStore } from '@/stores/hudLayout';
import { useLoadingStore } from '@/stores/loading';
import { useUIStore } from '@/stores/ui';
import type { NotificationItem } from '@/types/system/game';

function makeNotif(id: string, title: string, message: string, ts: number): NotificationItem {
  return {
    id,
    type: 'info',
    title,
    message,
    timestamp: ts,
    read: false
  };
}

describe('HUD notifications anchoring & edit mode unit contracts', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    document.body.innerHTML = '';
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('anchors widgets to nearest horizontal and vertical edge (>= 50% uses right/bottom)', () => {
    const hudLayout = useHudLayoutStore();
    hudLayout.setWidgetPosition('notifications', 99.4, 98.2);
    expect(hudLayout.widgets.notifications.xPct).toBe(99.4);
    expect(hudLayout.widgets.notifications.yPct).toBe(98.2);

    const notifStyle = hudLayout.getWidgetStyle('notifications');
    expect(notifStyle.left).toBe('auto');
    expect(String(notifStyle.right)).toContain('0.6%');
    expect(String(notifStyle.right)).toContain('calc(100% - 54px)');
    expect(notifStyle.top).toBe('auto');
    expect(String(notifStyle.bottom)).toContain('1.8%');
    expect(String(notifStyle.bottom)).toContain('calc(100% - 54px)');

    hudLayout.setWidgetPosition('route_chip', 99, 2);
    const routeStyle = hudLayout.getWidgetStyle('route_chip');
    expect(routeStyle.left).toBe('auto');
    expect(String(routeStyle.right)).toContain('1%');
    expect(routeStyle.bottom).toBe('auto');
    expect(String(routeStyle.top)).toContain('2%');

    hudLayout.setWidgetPosition('menu_cluster', 10, 80);
    const menuStyle = hudLayout.getWidgetStyle('menu_cluster');
    expect(menuStyle.right).toBe('auto');
    expect(String(menuStyle.left)).toContain('10%');
    expect(String(menuStyle.left)).toContain('calc(100% - 72px)');
    expect(menuStyle.top).toBe('auto');
    expect(String(menuStyle.bottom)).toContain('20%');
    expect(menuStyle.zoom).toBe(1);
  });

  it('filters welcome entries, reverses newest-first, applies align classes, and emits close', async () => {
    const gameStore = useGameStore();
    gameStore.state.notificationHistory = [
      makeNotif('n-1', 'Sistema', 'Bienvenido al juego', 1000),
      makeNotif('n-2', 'Gimnasio', 'Ganaste la Medalla Roca', 2000),
      makeNotif('n-3', '🏆', 'Subiste de nivel', 3000)
    ];

    const wrapper = mount(KantoNotificationsPopover, {
      props: { show: true, alignX: 'left', alignY: 'bottom' }
    });

    const panel = wrapper.get('#mmo-notifications-panel');
    expect(panel.classes()).toContain('is-align-left');
    expect(panel.classes()).toContain('is-open-bottom');
    expect(panel.text()).not.toContain('Bienvenido');
    expect(panel.text()).toContain('Notificaciones (2/50)');

    const rows = wrapper.findAll('.notif-panel-row');
    expect(rows).toHaveLength(2);
    expect(rows[0]!.text()).toContain('Subiste de nivel');
    expect(rows[1]!.text()).toContain('Ganaste la Medalla Roca');

    await wrapper.get('#btn-mmo-notifications-close').trigger('click');
    expect(wrapper.emitted('close')).toHaveLength(1);
  });

  it('keeps bell and toast stack anchored to custom corner even with modals/battle/chat open', async () => {
    const hudLayout = useHudLayoutStore();
    const loadingStore = useLoadingStore();
    const uiStore = useUIStore();
    const gameStore = useGameStore();

    loadingStore.isBootComplete = true;
    gameStore.state.notificationHistory = [makeNotif('n-10', 'Logro', 'Venciste a Brock', 5000)];
    hudLayout.setWidgetPosition('notifications', 99.4, 20);
    uiStore.isBattleActive = true;
    uiStore.isChatOpen = true;

    const wrapper = mount(ToastNotification, { attachTo: document.body });
    const stack = document.body.querySelector<HTMLElement>('#notification-stack');
    expect(stack).not.toBeNull();
    expect(stack!.classList.contains('is-modal-open')).toBe(true);
    expect(stack!.style.left).toBe('auto');
    expect(stack!.style.right).toContain('0.6%');
    expect(stack!.style.top).toContain('20%');
    expect(stack!.style.bottom).toBe('auto');

    // Moving to bottom-left switches to left/bottom anchoring and column-reverse
    hudLayout.setWidgetPosition('notifications', 5, 85);
    await wrapper.vm.$nextTick();
    expect(stack!.classList.contains('is-align-left')).toBe(true);
    expect(stack!.classList.contains('is-align-bottom')).toBe(true);
    expect(stack!.style.left).toContain('5%');
    expect(stack!.style.right).toBe('auto');
    expect(stack!.style.bottom).toContain('15%');
    expect(stack!.style.top).toBe('auto');

    // Bell badge counts unread notifications and clears when opened
    const bell = document.body.querySelector<HTMLButtonElement>('#btn-mmo-notifications');
    expect(bell).not.toBeNull();
    expect(document.body.querySelector('.notif-bell-badge')?.textContent?.trim()).toBe('1');

    bell!.click();
    await wrapper.vm.$nextTick();
    expect(document.body.querySelector('#mmo-notifications-panel')).not.toBeNull();
    expect(document.body.querySelector('.notif-bell-badge')).toBeNull();

    // Escape closes the popover
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await wrapper.vm.$nextTick();
    expect(document.body.querySelector('#mmo-notifications-panel')).toBeNull();

    // Opening popover then entering edit mode auto-closes popover and renders preview toast
    bell!.click();
    await wrapper.vm.$nextTick();
    expect(document.body.querySelector('#mmo-notifications-panel')).not.toBeNull();

    hudLayout.setEditMode(true);
    await wrapper.vm.$nextTick();
    expect(document.body.querySelector('#mmo-notifications-panel')).toBeNull();
    expect(document.body.querySelector('.is-preview-toast')?.textContent).toContain(
      'Notificaciones (arrastrar)'
    );

    wrapper.unmount();
  });

  it('keeps notification bell aligned directly below map and radar buttons on desktop and mobile', () => {
    const hudSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/adventure/KantoMmoHudOverlay.vue'),
      'utf8'
    );
    const toastSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/ui/ToastNotification.vue'),
      'utf8'
    );

    // Desktop right-edge column: map (90px, 38px) + gap (8px) + radar (136px, 38px) + gap (8px) = 182px
    expect(hudSrc).toMatch(/\.mmo-map-tools\s*\{[^}]*top:\s*90px;[^}]*right:\s*12px;/s);
    expect(hudSrc).toMatch(/\.mmo-tool-circle\s*\{[^}]*width:\s*38px;[^}]*height:\s*38px;/s);
    expect(toastSrc).toMatch(/\.toast-stack\s*\{[^}]*top:\s*182px;[^}]*right:\s*12px;/s);
    expect(toastSrc).toMatch(/\.notif-bell-btn\s*\{[^}]*width:\s*38px;[^}]*height:\s*38px;/s);

    // Mobile <= 640px: map_tools bottom 186px - gap 8px - 34px = 144px, same right: 8px
    expect(hudSrc).toMatch(
      /@media \(width <= 640px\)[\s\S]*\.mmo-map-tools\s*\{[^}]*right:\s*8px;[^}]*bottom:\s*186px;/
    );
    expect(toastSrc).toMatch(
      /@media \(width <= 640px\)[\s\S]*\.toast-stack\s*\{[\s\S]*inset:\s*auto 8px 144px auto;/
    );
    expect(toastSrc).toMatch(
      /@media \(width <= 640px\)[\s\S]*\.notif-bell-btn\s*\{[^}]*width:\s*34px;[^}]*height:\s*34px;/
    );

    // Both KantoMmoHudOverlay and ToastNotification share hudLayout.getWidgetStyle edge-aware anchoring
    expect(toastSrc).toContain("hudLayout.getWidgetStyle('notifications')");
    expect(hudSrc).toContain('centerX >= rootRect.width / 2');
    expect(hudSrc).toContain('centerY >= rootRect.height / 2');
  });
});
