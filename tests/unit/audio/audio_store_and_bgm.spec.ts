import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import { BGM_TRACK_IDS, bgmPlayer } from '@/logic/audio/bgmPlayer';
import { isValidSoundDispatchType } from '@/logic/audio/soundDispatchMap';
import { useAudioStore } from '@/stores/audio';

describe('Plan 09 — Audio Store Preferences, SFX Contract & BGM Player', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('validates canonical SFX keys including new combat and egg sounds', () => {
    expect(isValidSoundDispatchType('levelUp')).toBe(true);
    expect(isValidSoundDispatchType('eggCrack')).toBe(true);
    expect(isValidSoundDispatchType('eggHatch')).toBe(true);
    expect(isValidSoundDispatchType('hitNormal')).toBe(true);
    expect(isValidSoundDispatchType('level_up')).toBe(false);
    expect(isValidSoundDispatchType('damage')).toBe(false);
  });

  it('persists isMuted, sfxVolume, and bgmVolume inside useAudioStore', () => {
    const audio = useAudioStore();
    audio.setSfxVolume(0.4);
    audio.setBgmVolume(0.25);
    audio.toggleMute();

    expect(audio.sfxVolume).toBeCloseTo(0.4, 5);
    expect(audio.bgmVolume).toBeCloseTo(0.25, 5);
    expect(audio.isMuted).toBe(true);

    audio.toggleMute();
    expect(audio.isMuted).toBe(false);
  });

  it('handles BGM track switching and missing track files without throwing', () => {
    expect(BGM_TRACK_IDS).toContain('title');
    expect(BGM_TRACK_IDS).toContain('battleWild');

    expect(() => {
      bgmPlayer.setBgmVolume(0.3);
      bgmPlayer.setMuted(false);
      bgmPlayer.playTrack('title');
      bgmPlayer.stopTrack();
    }).not.toThrow();
  });
});
