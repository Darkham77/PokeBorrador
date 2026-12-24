/**
 * src/logic/quests/dailyLoginAutoPrompt.ts
 *
 * Ensures DailyLoginModal opens automatically at most once per GMT-3 calendar day
 * per authenticated user, strictly after quests/stamps state has finished loading.
 */

import { safeStorage } from '@/logic/utils/storage';

const DAILY_LOGIN_SHOWN_DATE_PREFIX = 'pokevicio_daily_login_shown_date';

function buildDailyLoginShownKey(userId: string): string {
  return `${DAILY_LOGIN_SHOWN_DATE_PREFIX}:${userId}`;
}

export interface DailyLoginAutoPromptInput {
  readonly userId: string | null | undefined;
  readonly isLoaded: boolean;
  readonly canClaimDailyStamp: boolean;
  readonly todayKey: string;
  readonly openModal: () => void;
}

/**
 * Returns true if the modal was opened, false if skipped.
 */
export function maybeAutoOpenDailyLoginModal(input: DailyLoginAutoPromptInput): boolean {
  if (!input.userId || !input.isLoaded || !input.canClaimDailyStamp || !input.todayKey) {
    return false;
  }

  const key = buildDailyLoginShownKey(input.userId);
  if (safeStorage.getItem(key) === input.todayKey) {
    return false;
  }

  safeStorage.setItem(key, input.todayKey);
  input.openModal();
  return true;
}
