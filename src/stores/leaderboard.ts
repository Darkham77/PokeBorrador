import { defineStore } from 'pinia';
import { ref } from 'vue';

import {
  LEADERBOARD_LIMIT,
  ONLINE_PRESENCE_WINDOW_MS,
  DEFAULT_INITIAL_ELO
} from '@/logic/constants/gameplay.ts';
import { logger } from '@/logic/utils/logger';
import { parseInstantSafe } from '@/logic/utils/timeUtils';
import { useGameStore } from '@/stores/game.ts';
import type { LeaderboardEntry } from '@/stores/social/social.ts';
import type { ProfileRow } from '@/types/system/database';

interface PlayerPresenceRow {
  readonly user_id: string;
  readonly last_played_at: string | null;
  readonly is_online: boolean;
}

export const useLeaderboardStore = defineStore('leaderboard', () => {
  const gameStore = useGameStore();

  const leaderboard = ref<LeaderboardEntry[]>([]);
  const leaderboardLoading = ref(false);

  async function fetchLeaderboard(sortBy = 'elo_rating'): Promise<void> {
    if (!gameStore.db) {
      leaderboard.value = [];
      return;
    }

    leaderboardLoading.value = true;
    const db = gameStore.db;

    try {
      const { data, error } = (await db
        .from('profiles')
        .select(
          'id, username, elo_rating, trainer_level, badges, player_class, faction, nick_style, avatar_style, gender'
        )
        .order(sortBy, { ascending: false })
        .limit(LEADERBOARD_LIMIT)) as { data: ProfileRow[] | null; error: unknown };

      if (error) throw error;

      if (data && data.length > 0) {
        const ids = data.map((p: ProfileRow) => p.id);
        const { data: presenceRows } = (await db.rpc('fn_get_players_presence', {
          p_user_ids: ids
        })) as {
          data: PlayerPresenceRow[] | null;
          error: unknown;
        };

        const presenceByUserId = new Map<string, PlayerPresenceRow>(
          (presenceRows || []).map((r) => [r.user_id, r])
        );

        leaderboard.value = data.map((p: ProfileRow) => {
          const presence = presenceByUserId.get(p.id);
          const isOnline =
            presence?.is_online ??
            (() => {
              const lastSeen = parseInstantSafe(presence?.last_played_at ?? undefined);
              return Boolean(
                lastSeen &&
                Temporal.Now.instant().epochMilliseconds - lastSeen.epochMilliseconds <
                  ONLINE_PRESENCE_WINDOW_MS
              );
            })();

          return {
            id: p.id,
            username: p.username,
            elo: p.elo_rating || DEFAULT_INITIAL_ELO,
            level: p.trainer_level || 1,
            badges: p.badges || 0,
            playerClass: p.player_class || undefined,
            faction: p.faction || undefined,
            nick_style: p.nick_style || undefined,
            avatar_style: p.avatar_style || undefined,
            isOnline: !!isOnline,
            gender: p.gender || 'h'
          };
        });
      }
    } catch (err) {
      logger.error('Social', `Leaderboard error: ${(err as Error).message}`);
    } finally {
      leaderboardLoading.value = false;
    }
  }

  return {
    leaderboard,
    leaderboardLoading,
    fetchLeaderboard
  };
});
