import { ref } from 'vue';

import type { KantoQuestId } from '@/types/world/adventure';

export interface KantoQuestToastPayload {
  readonly id: number;
  readonly kind: 'quest_completed' | 'item_received';
  readonly title: string;
  readonly subtitle: string;
  readonly questId?: KantoQuestId;
}

let nextToastId = 1;
export const activeKantoQuestToast = ref<KantoQuestToastPayload | null>(null);

export function emitKantoQuestToast(
  kind: KantoQuestToastPayload['kind'],
  title: string,
  subtitle: string,
  questId?: KantoQuestId
): void {
  activeKantoQuestToast.value = {
    id: nextToastId++,
    kind,
    title,
    subtitle,
    questId
  };
}

export function clearKantoQuestToast(id?: number): void {
  if (id === undefined || activeKantoQuestToast.value?.id === id) {
    activeKantoQuestToast.value = null;
  }
}
