import type { DisplayText } from '@francogp/auditor';

import * as engine from './audioEngine.ts';

type SoundDispatcher = (eng: typeof engine, ctx: AudioContext, dest: AudioNode) => void;

const SOUND_DISPATCH_MAP = {
  shiny: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) => eng.playShinySound(ctx, dest),
  rival: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) =>
    eng.playRivalEncounterSound(ctx, dest),
  levelUp: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) =>
    eng.playLevelUpSound(ctx, dest),
  evolution: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) =>
    eng.playEvolutionSound(ctx, dest),
  caught: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) =>
    eng.playCaptureSuccessSound(ctx, dest),
  flee: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) => eng.playFleeSound(ctx, dest),
  item: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) => eng.playItemSound(ctx, dest),
  sentMsg: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) =>
    eng.playMessageSentSound(ctx, dest),
  receivedMsg: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) =>
    eng.playMessageReceivedSound(ctx, dest),
  money: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) => eng.playMoneySound(ctx, dest),
  heal: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) => eng.playHealSound(ctx, dest),
  faint: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) => eng.playFaintSound(ctx, dest),
  wobble: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) =>
    eng.playWobbleSound(ctx, dest),
  ballHit: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) =>
    eng.playBallHitSound(ctx, dest),
  statusDamage: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) =>
    eng.playStatusDamageSound(ctx, dest),
  victoryTrainer: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) =>
    eng.playVictoryTrainerSound(ctx, dest),
  defeat: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) =>
    eng.playDefeatSound(ctx, dest),
  steal: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) => eng.playStealSound(ctx, dest),
  siren: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) => eng.playSirenSound(ctx, dest),
  pvpChallenge: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) =>
    eng.playPvPChallengeSound(ctx, dest),
  criticalThrow: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) =>
    eng.playCriticalThrowSound(ctx, dest),
  hitNormal: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) =>
    eng.playBallHitSound(ctx, dest),
  hitSuperEffective: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) =>
    eng.playCriticalThrowSound(ctx, dest),
  hitNotVeryEffective: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) =>
    eng.playStatusDamageSound(ctx, dest),
  hitCritical: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) =>
    eng.playCriticalThrowSound(ctx, dest),
  statUp: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) => eng.playItemSound(ctx, dest),
  statDown: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) =>
    eng.playStatusDamageSound(ctx, dest),
  eggCrack: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) =>
    eng.playWobbleSound(ctx, dest),
  eggHatch: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) =>
    eng.playEvolutionSound(ctx, dest),
  uiClick: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) =>
    eng.playMessageSentSound(ctx, dest),
  radioBroadcast: (eng: typeof engine, ctx: AudioContext, dest: AudioNode) =>
    eng.playRadioBroadcastSound(ctx, dest)
};

export type SoundDispatchType = keyof typeof SOUND_DISPATCH_MAP;

export function isValidSoundDispatchType(type: string): type is SoundDispatchType {
  return Object.hasOwn(SOUND_DISPATCH_MAP, type);
}

export function dispatchSound(type: string, ctx: AudioContext, dest: AudioNode): void {
  const dispatcher = (SOUND_DISPATCH_MAP as Record<DisplayText, SoundDispatcher | undefined>)[type]; // open-record: Sound dispatcher lookup
  if (dispatcher) {
    dispatcher(engine, ctx, dest);
  }
}
