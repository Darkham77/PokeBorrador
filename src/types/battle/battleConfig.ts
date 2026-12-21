export const BATTLE_MODES = [
  'wild',
  'trainer',
  'gym',
  'league',
  'faction_war',
  'pvp_casual',
  'pvp_ranked',
  'pvp_spectator',
  'replay'
] as const;

export type BattleMode = (typeof BATTLE_MODES)[number];

export interface BattleUiConfig {
  readonly mode: BattleMode;
  readonly isWild: boolean;
  readonly isNpc: boolean;
  readonly isPvP: boolean;
  readonly showEnvironmentPill: boolean;
  readonly showTurnTimer: boolean;
  readonly allowBag: boolean;
  readonly allowCatch: boolean;
  readonly allowFlee: boolean;
  readonly allowForfeit: boolean;
  readonly showTeamPreview: boolean;
  readonly showLeaderDialogue: boolean;
  readonly enableContinuousSearch: boolean;
  readonly showActionButtons: boolean;
  readonly showSpectatorBadge: boolean;
  readonly showReplayControls: boolean;
  readonly showRankedSidebars: boolean;
}

export function createBattleUiConfig(
  mode: BattleMode,
  overrides?: Partial<BattleUiConfig>
): BattleUiConfig {
  const isPvP = mode === 'pvp_casual' || mode === 'pvp_ranked';
  const isSpectator = mode === 'pvp_spectator';
  const isReplay = mode === 'replay';
  const isGym = mode === 'gym';
  const isLeague = mode === 'league';
  const isTrainer = mode === 'trainer';
  const isWild = mode === 'wild';
  const isNpc = isTrainer || isGym || isLeague;

  const baseConfig: BattleUiConfig = {
    mode,
    isWild,
    isNpc,
    isPvP,
    showEnvironmentPill: !isGym && !isLeague,
    showTurnTimer: isPvP || isSpectator,
    allowBag: !isPvP && !isSpectator && !isReplay,
    allowCatch: isWild,
    allowFlee: isWild,
    allowForfeit: isPvP,
    showTeamPreview: isPvP,
    showLeaderDialogue: isGym || isLeague,
    enableContinuousSearch: isWild,
    showActionButtons: !isSpectator && !isReplay,
    showSpectatorBadge: isSpectator,
    showReplayControls: isReplay,
    showRankedSidebars: mode === 'pvp_ranked' || isSpectator
  };

  if (!overrides) {
    return baseConfig;
  }

  return {
    ...baseConfig,
    ...overrides
  };
}
