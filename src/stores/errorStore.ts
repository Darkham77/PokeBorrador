import { defineStore } from 'pinia';
import { ref, computed } from 'vue';

import { gameBus } from '@/logic/events/gameBus';
import { logger } from '@/logic/utils/logger';

export const useErrorStore = defineStore('error', () => {
  interface ErrorData {
    message: string;
    stack: string;
    type: string;
    source: string;
    lineno: number;
    colno: number;
    userAction: string;
    isUpdateOrNetworkError: boolean;
  }

  const errors = ref<ErrorData[]>([]);
  const activeError = computed(() => errors.value[0] || null);

  interface ErrorContext {
    type?: string;
    source?: string;
    lineno?: number;
    colno?: number;
  }

  function setError(error: unknown, context: ErrorContext = {}): void {
    const errorMessage = error instanceof Error ? error.message : String(error);

    const isUpdateOrNetwork =
      errorMessage.includes('Failed to fetch dynamically imported module') ||
      errorMessage.includes('Unable to preload CSS') ||
      /Loading chunk [\w-]+ failed/i.test(errorMessage) ||
      errorMessage.includes('ChunkLoadError') ||
      errorMessage.includes('error loading dynamically imported module');

    if (isUpdateOrNetwork) {
      logger.warn(
        'errorStore',
        'Fallo de conexión o actualización detectado, activando pantalla de PWA/Relogin.',
        context
      );
      import('@/stores/update')
        .then(({ useUpdateStore }) => {
          try {
            useUpdateStore().notifyChunkLoadError(error);
          } catch {
            gameBus.emit('PWA_NEED_REFRESH');
          }
        })
        .catch(() => {
          gameBus.emit('PWA_NEED_REFRESH');
        });
      return;
    }

    Reflect.set(console, '__BYPASS_INTERCEPTOR__', true);
    logger.error('CRITICAL', `Critical Game Error: ${errorMessage}`, context);
    Reflect.set(console, '__BYPASS_INTERCEPTOR__', false);

    const lastError = errors.value[errors.value.length - 1];
    if (lastError && lastError.message === errorMessage) {
      return;
    }

    let errorStack: string;
    if (error instanceof Error && error.stack) {
      errorStack = error.stack;
    } else {
      const tempError = new Error();
      if (Error.captureStackTrace) {
        Error.captureStackTrace(tempError, setError);
      }
      errorStack = tempError.stack || 'No stack trace available.';
    }

    errors.value.push({
      message: errorMessage,
      stack: errorStack,
      type: context.type || 'Uncaught Error',
      source: context.source || 'N/A',
      lineno: context.lineno || 0,
      colno: context.colno || 0,
      userAction: '',
      isUpdateOrNetworkError: false
    });
  }

  function clearError(): void {
    errors.value = [];
  }

  return {
    errors,
    activeError,
    setError,
    clearError
  };
});
