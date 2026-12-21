import { defineStore } from 'pinia';
import { ref, shallowRef } from 'vue';

import {
  AUDIO_DEFAULT_BGM_VOLUME,
  bgmPlayer,
  clampVolume,
  type BgmTrackId
} from '@/logic/audio/bgmPlayer';
import { playPokemonCry } from '@/logic/audio/pokemonCryPlayer';
import { dispatchSound } from '@/logic/audio/soundDispatchMap';
import { AUDIO_MASTER_GAIN_VOLUME } from '@/logic/constants/audio';
import { gameBus } from '@/logic/events/gameBus';
import { logger } from '@/logic/utils/logger';
import { safeStorage } from '@/logic/utils/storage';

const AUDIO_DEBOUNCE_WINDOW_MS = 60;
const STORAGE_KEY_MUTED = 'pokevicio_audio_muted';
const STORAGE_KEY_SFX_VOLUME = 'pokevicio_audio_sfx_vol';
const STORAGE_KEY_BGM_VOLUME = 'pokevicio_audio_bgm_vol';

function readStoredVolume(key: string, fallback: number): number {
  const raw = safeStorage.getItem(key);
  if (raw === null) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? clampVolume(parsed) : fallback;
}

/**
 * AudioStore
 * Handles 8-bit sound synthesis using Web Audio API via audioEngine logic.
 */
export const useAudioStore = defineStore('audio', () => {
  const context = shallowRef<AudioContext | null>(null);
  const masterGain = shallowRef<GainNode | null>(null);
  const isInitialized = ref(false);
  const isMuted = ref(safeStorage.getItem(STORAGE_KEY_MUTED) === 'true');
  const sfxVolume = ref(readStoredVolume(STORAGE_KEY_SFX_VOLUME, AUDIO_MASTER_GAIN_VOLUME));
  const bgmVolume = ref(readStoredVolume(STORAGE_KEY_BGM_VOLUME, AUDIO_DEFAULT_BGM_VOLUME));
  const lastPlayTimeMap = new Map<string, number>();

  const syncGainNodes = (): void => {
    if (masterGain.value) {
      masterGain.value.gain.value = isMuted.value ? 0 : sfxVolume.value;
    }
    bgmPlayer.setMuted(isMuted.value);
    bgmPlayer.setBgmVolume(bgmVolume.value);
  };

  const toggleMute = (): void => {
    isMuted.value = !isMuted.value;
    safeStorage.setItem(STORAGE_KEY_MUTED, String(isMuted.value));
    syncGainNodes();
  };

  const setSfxVolume = (val: number): void => {
    sfxVolume.value = clampVolume(val);
    safeStorage.setItem(STORAGE_KEY_SFX_VOLUME, String(sfxVolume.value));
    syncGainNodes();
  };

  const setBgmVolume = (val: number): void => {
    bgmVolume.value = clampVolume(val);
    safeStorage.setItem(STORAGE_KEY_BGM_VOLUME, String(bgmVolume.value));
    syncGainNodes();
  };

  const playBgm = (trackId: BgmTrackId): void => {
    syncGainNodes();
    bgmPlayer.playTrack(trackId);
  };

  const stopBgm = (): void => {
    bgmPlayer.stopTrack();
  };

  /**
   * Initializes the audio context.
   */
  const init = (): void => {
    if (isInitialized.value) return;

    try {
      const AudioContextClass =
        globalThis.AudioContext ||
        (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) return;
      const ctx = new AudioContextClass();
      context.value = ctx;
      const gain = ctx.createGain();
      gain.gain.value = isMuted.value ? 0 : sfxVolume.value;
      gain.connect(ctx.destination);
      masterGain.value = gain;
      syncGainNodes();
      isInitialized.value = true;
      initListeners();
    } catch (e) {
      logger.error('Audio', `Web Audio API not supported: ${(e as Error).message}`);
    }
  };

  /**
   * Resumes the context.
   */
  const resume = async (): Promise<void> => {
    if (!context.value) init();
    if (context.value && context.value.state === 'suspended') {
      await context.value.resume();
    }
  };

  const playCry = async (pokemonName: string, isFaint = false): Promise<void> => {
    if (!isInitialized.value) init();
    await resume();

    const ctx = context.value;
    const dest = masterGain.value;
    if (!ctx || !dest) return;

    await playPokemonCry(pokemonName, ctx, dest, isFaint);
  };

  const initListeners = (): void => {
    gameBus.on('PLAY_SOUND', async (e: Event) => {
      const type = (e as CustomEvent).detail as string;
      if (type) await play(type);
    });
    gameBus.on('PLAY_CRY', async (e: Event) => {
      const detail = (e as CustomEvent).detail as { name: string; isFaint?: boolean } | undefined;
      if (detail && detail.name) {
        await playCry(detail.name, detail.isFaint || false);
      }
    });
  };

  /**
   * Plays a sound using the centralized engine.
   */
  const play = async (type: string): Promise<void> => {
    const now =
      typeof performance !== 'undefined'
        ? performance.now()
        : Temporal.Now.instant().epochMilliseconds;
    const lastTime = lastPlayTimeMap.get(type) ?? 0;
    if (now - lastTime < AUDIO_DEBOUNCE_WINDOW_MS) {
      return;
    }
    lastPlayTimeMap.set(type, now);

    if (!isInitialized.value) init();
    await resume();

    const ctx = context.value;
    const dest = masterGain.value;
    if (!ctx || !dest) return;

    dispatchSound(type, ctx, dest);
  };

  return {
    init,
    resume,
    play,
    isMuted,
    sfxVolume,
    bgmVolume,
    toggleMute,
    setSfxVolume,
    setBgmVolume,
    playBgm,
    stopBgm
  };
});
