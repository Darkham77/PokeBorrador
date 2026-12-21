/**
 * src/logic/audio/bgmPlayer.ts
 *
 * Lightweight, fail-safe Background Music (BGM) player decoupled from SFX gain.
 * Gracefully degrades to silence when an audio file is not yet bundled in public/assets/audio/bgm/.
 */

import { logger } from '@/logic/utils/logger';

export const BGM_TRACK_IDS = [
  'title',
  'route',
  'battleWild',
  'battleTrainer',
  'battleGym',
  'battlePvP',
  'victory'
] as const;

export type BgmTrackId = (typeof BGM_TRACK_IDS)[number];

/** Tracks physically bundled under public/assets/audio/bgm/. Empty until music assets are added. */
const AVAILABLE_BGM_TRACKS: ReadonlySet<BgmTrackId> = new Set<BgmTrackId>();

export const AUDIO_DEFAULT_BGM_VOLUME = 0.25;

export function clampVolume(val: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(val) ? val : 0));
}

class BgmPlayer {
  private currentTrack: BgmTrackId | null = null;
  private volume = AUDIO_DEFAULT_BGM_VOLUME;
  private muted = false;
  private audioEl: HTMLAudioElement | null = null;

  public getCurrentTrack(): BgmTrackId | null {
    return this.currentTrack;
  }

  public setBgmVolume(val: number): void {
    this.volume = clampVolume(val);
    if (this.audioEl) {
      this.audioEl.volume = this.muted ? 0 : this.volume;
    }
  }

  public setMuted(isMuted: boolean): void {
    this.muted = isMuted;
    if (this.audioEl) {
      this.audioEl.volume = this.muted ? 0 : this.volume;
    }
  }

  public playTrack(trackId: BgmTrackId): void {
    if (this.currentTrack === trackId) return;
    this.stopTrack();
    this.currentTrack = trackId;

    if (!AVAILABLE_BGM_TRACKS.has(trackId)) {
      return;
    }
    if (typeof globalThis.Audio === 'undefined') {
      return;
    }

    try {
      const baseUrl = import.meta.env?.BASE_URL ?? '/';
      const cleanBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
      const el = new globalThis.Audio(`${cleanBase}assets/audio/bgm/${trackId}.ogg`);
      el.loop = true;
      el.volume = this.muted ? 0 : this.volume;
      this.audioEl = el;
      void el.play().catch((err: unknown) => {
        logger.debug('BgmPlayer', 'Autoplay rejected until user gesture:', err);
      });
    } catch {
      // Audio element creation failed in restricted environment; degrade to silence
      this.audioEl = null;
    }
  }

  public stopTrack(): void {
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.currentTime = 0;
      this.audioEl = null;
    }
    this.currentTrack = null;
  }
}

export const bgmPlayer = new BgmPlayer();
