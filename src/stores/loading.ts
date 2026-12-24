import { gsap } from 'gsap';
import { defineStore } from 'pinia';
import { ref, computed } from 'vue';

import { logger } from '@/logic/utils/logger';

interface LoadingItem {
  id: string;
  message: string;
  subMessage: string;
  isGlobal: boolean;
  timestamp: number;
  icon?: string;
}

interface LoadingStartOptions {
  timeoutMs?: number;
}

interface FailsafeEntry {
  nonce: number;
  tween: gsap.core.Tween;
}

export const useLoadingStore = defineStore('loading', () => {
  // A stack of loading states to support nested/parallel operations without overwriting each other
  const stack = ref<LoadingItem[]>([]);
  const isAppMounted = ref(false);
  const isBootComplete = ref(false);
  const failsafes = new Map<string, FailsafeEntry>();
  let nextNonce = 0;

  function clearFailsafe(id: string): void {
    const entry = failsafes.get(id);
    if (!entry) return;
    entry.tween.kill();
    failsafes.delete(id);
  }

  function clearAllFailsafes(): void {
    for (const entry of failsafes.values()) {
      entry.tween.kill();
    }
    failsafes.clear();
  }

  /**
   * Starts a loading operation and adds it to the stack.
   * @param {string} id - Unique identifier for the operation
   * @param {string} message - Primary message to display
   * @param {string} subMessage - Secondary/hint text
   * @param {boolean} isGlobal - If true, it uses the dark global overlay (higher priority)
   * @param {string} icon - Emoji or icon to display (default: '📶')
   * @param {LoadingStartOptions} options - Optional failsafe configuration
   */
  function start(
    id: string,
    message = 'Procesando...',
    subMessage = 'Por favor, no cierres la ventana',
    isGlobal = true,
    icon = '📶',
    options?: LoadingStartOptions
  ): void {
    // If ID already exists, update it instead of pushing
    const index = stack.value.findIndex((item) => item.id === id);
    const payload: LoadingItem = {
      id,
      message,
      subMessage,
      isGlobal,
      timestamp: Temporal.Now.instant().epochMilliseconds,
      icon
    };

    if (index !== -1) {
      stack.value[index] = payload;
    } else {
      stack.value.push(payload);
    }

    clearFailsafe(id);
    if (options?.timeoutMs && options.timeoutMs > 0) {
      const nonce = ++nextNonce;
      const tween = gsap.delayedCall(options.timeoutMs / 1000, () => {
        const active = failsafes.get(id);
        if (!active || active.nonce !== nonce) return;
        failsafes.delete(id);
        logger.warn(
          'LoadingStore',
          `Failsafe timeout reached for "${id}" (${options.timeoutMs}ms)`
        );
        finish(id);
      });
      failsafes.set(id, { nonce, tween });
    }

    logger.debug('LoadingStore', `Started: ${id} ("${message}")`);
  }

  /**
   * Removes a loading operation from the stack by its ID.
   * @param {string} id - The identifier used in start()
   */
  function finish(id: string): void {
    clearFailsafe(id);
    const originalLen = stack.value.length;
    stack.value = stack.value.filter((item) => item.id !== id);

    if (stack.value.length !== originalLen) {
      logger.debug('LoadingStore', `Finished: ${id}`);
    }
  }

  /**
   * Clears the entire loading stack.
   */
  function clearAll(): void {
    clearAllFailsafes();
    stack.value = [];
  }

  // Returns the current active loading state (the one at the top of the stack)
  const current = computed(() => {
    if (stack.value.length === 0) return null;

    // Prioritize global overlays if any
    const globalItems = stack.value.filter((i) => i.isGlobal);
    if (globalItems.length > 0) {
      return globalItems[globalItems.length - 1];
    }

    // Otherwise return the most recent one
    return stack.value[stack.value.length - 1];
  });

  const isActive = computed(() => stack.value.length > 0);

  /**
   * Updates the message or subMessage of an active loading state.
   * @param {string} id - The identifier used in start()
   * @param {string} message - New primary message (optional)
   * @param {string} subMessage - New secondary message (optional)
   */
  function setProgress(
    id: string,
    message: string | null = null,
    subMessage: string | null = null
  ): void {
    const item = stack.value.find((i) => i.id === id);
    if (item) {
      if (message !== null) item.message = message;
      if (subMessage !== null) item.subMessage = subMessage;
    }
  }

  function markAppMounted(): void {
    isAppMounted.value = true;
    logger.success('LoadingStore', 'App View Mounted');
  }

  function sealBoot(): void {
    if (isBootComplete.value) return;
    isBootComplete.value = true;
    logger.success('LoadingStore', 'Boot Readiness Gate sealed open');
  }

  function resetBoot(): void {
    clearAllFailsafes();
    isBootComplete.value = false;
  }

  const isGateOpen = computed(() => {
    // The gate opens ONLY when the app is mounted AND there are no active loading tasks
    return isAppMounted.value && stack.value.length === 0;
  });

  return {
    stack,
    current,
    isActive,
    isAppMounted,
    isBootComplete,
    isGateOpen,
    start,
    finish,
    setProgress,
    clearAll,
    markAppMounted,
    sealBoot,
    resetBoot
  };
});
