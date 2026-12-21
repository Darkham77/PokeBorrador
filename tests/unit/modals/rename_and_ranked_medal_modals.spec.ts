import { describe, expect, it } from 'vite-plus/test';

import { updateLocalUserStorage, validateRenameRequest } from '@/components/modals/renameHelpers';
import { extractSelectColumns } from '@/logic/db/proxyQueryHelpers';
import { BATTLE_MODAL_REGISTRY } from '@/logic/modals/registries/battleModals';
import { LOCAL_STORAGE_KEYS, safeStorage } from '@/logic/utils/storage';

describe('Plan 01 UI, Modal Registry & Rename Helpers Regressions', () => {
  it('registers RankedTournamentDetail in BATTLE_MODAL_REGISTRY', () => {
    expect('RankedTournamentDetail' in BATTLE_MODAL_REGISTRY).toBe(true);
  });

  it('allows free gender change even when username rename cooldown is active', () => {
    const err = validateRenameRequest(
      'Ash',
      { genderChanged: true, nameChanged: false, canRename: false },
      25
    );
    expect(err).toBeNull();
  });

  it('blocks username change when rename cooldown is active', () => {
    const err = validateRenameRequest(
      'Red',
      { genderChanged: false, nameChanged: true, canRename: false },
      25
    );
    expect(err).not.toBeNull();
    expect(err?.message).toContain('25');
  });

  it('blocks request when neither name nor gender changed', () => {
    const err = validateRenameRequest(
      'Ash',
      { genderChanged: false, nameChanged: false, canRename: true },
      0
    );
    expect(err).not.toBeNull();
    expect(err?.message).toContain('cambios');
  });

  it('blocks invalid short trainer name', () => {
    const err = validateRenameRequest(
      'A',
      { genderChanged: false, nameChanged: true, canRename: true },
      0
    );
    expect(err).not.toBeNull();
  });

  it('does not overwrite last_renamed_at when only gender changes in local storage', () => {
    const originalTimestamp = '2026-11-01T00:00:00Z';
    safeStorage.setItem(
      LOCAL_STORAGE_KEYS.LOCAL_USER,
      JSON.stringify({
        id: 'local_1',
        user_metadata: {
          username: 'Ash',
          gender: 'h',
          last_renamed_at: originalTimestamp
        }
      })
    );

    updateLocalUserStorage('local_1', undefined, 'Ash', 'm', '2026-12-20T00:00:00Z', false);
    const saved = JSON.parse(safeStorage.getItem(LOCAL_STORAGE_KEYS.LOCAL_USER) || '{}') as {
      user_metadata?: { username?: string; gender?: string; last_renamed_at?: string };
    };
    expect(saved.user_metadata?.gender).toBe('m');
    expect(saved.user_metadata?.username).toBe('Ash');
    expect(saved.user_metadata?.last_renamed_at).toBe(originalTimestamp);
  });

  it('updates last_renamed_at when username changes in local storage', () => {
    const newTimestamp = '2026-12-20T12:00:00Z';
    updateLocalUserStorage('local_1', undefined, 'Red', 'm', newTimestamp, true);
    const saved = JSON.parse(safeStorage.getItem(LOCAL_STORAGE_KEYS.LOCAL_USER) || '{}') as {
      user_metadata?: { username?: string; gender?: string; last_renamed_at?: string };
    };
    expect(saved.user_metadata?.username).toBe('Red');
    expect(saved.user_metadata?.last_renamed_at).toBe(newTimestamp);
  });

  it('projects explicit column list in ProxyQuery extractSelectColumns', () => {
    expect(extractSelectColumns([{ type: 'select', args: ['id, username'] }])).toBe('id, username');
    expect(extractSelectColumns([{ type: 'select', args: ['*'] }])).toBe('*');
    expect(extractSelectColumns([])).toBe('*');
  });
});
