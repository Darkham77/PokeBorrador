/**
 * src/logic/quests/dailyLoginAutoPrompt.ts
 *
 * Ensures DailyLoginModal opens automatically whenever the user enters the game
 * with an unclaimed daily stamp for the current GMT-3 calendar day, strictly
 * after quests/stamps state has finished loading.
 */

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

  input.openModal();
  return true;
}
