-- Migration: 20261220220000_security_rpc_parity_and_fixes.sql
-- Description: Plan 01 security hardening, safe trade partner & presence RPCs,
--              battle_invites.room_code, awards metadata columns, claim_award replay protection,
--              and idempotent event/ranked closure permissions.

-- 1. Add missing columns to battle_invites and awards
ALTER TABLE public.battle_invites
  ADD COLUMN IF NOT EXISTS room_code TEXT;

CREATE INDEX IF NOT EXISTS idx_battle_invites_room_code
  ON public.battle_invites (room_code)
  WHERE room_code IS NOT NULL;

ALTER TABLE public.awards
  ADD COLUMN IF NOT EXISTS rank TEXT,
  ADD COLUMN IF NOT EXISTS category_id TEXT,
  ADD COLUMN IF NOT EXISTS category_name TEXT;

-- 2. Safe Trade Partner Pokémon RPC (strictly friends, strictly tradable team/box, zero inventory/money/chats)
CREATE OR REPLACE FUNCTION public.fn_get_trade_partner_pokemon(p_friend_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_is_friend BOOLEAN := FALSE;
  v_save_data JSONB;
  v_team JSONB;
  v_box JSONB;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'No autenticado.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.friendships
    WHERE status = 'accepted'
      AND (
        (requester_id = v_caller_id AND addressee_id = p_friend_id)
        OR (requester_id = p_friend_id AND addressee_id = v_caller_id)
      )
  ) INTO v_is_friend;

  IF NOT v_is_friend THEN
    RAISE EXCEPTION 'Solo podés intercambiar con amigos.';
  END IF;

  SELECT save_data INTO v_save_data
  FROM public.game_saves
  WHERE user_id = p_friend_id;

  IF v_save_data IS NULL THEN
    RETURN jsonb_build_object('team', '[]'::jsonb, 'box', '[]'::jsonb);
  END IF;

  SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb)
  INTO v_team
  FROM jsonb_array_elements(COALESCE(v_save_data->'team', '[]'::jsonb)) AS elem
  WHERE elem IS NOT NULL
    AND jsonb_typeof(elem) = 'object'
    AND COALESCE((elem->>'isIllegal')::boolean, false) = false
    AND COALESCE((elem->>'onMission')::boolean, false) = false
    AND COALESCE((elem->>'onEvent')::boolean, false) = false
    AND COALESCE((elem->>'inDaycare')::boolean, false) = false
    AND COALESCE((elem->>'onDefense')::boolean, false) = false;

  SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb)
  INTO v_box
  FROM jsonb_array_elements(COALESCE(v_save_data->'box', '[]'::jsonb)) AS elem
  WHERE elem IS NOT NULL
    AND jsonb_typeof(elem) = 'object'
    AND COALESCE((elem->>'isIllegal')::boolean, false) = false
    AND COALESCE((elem->>'onMission')::boolean, false) = false
    AND COALESCE((elem->>'onEvent')::boolean, false) = false
    AND COALESCE((elem->>'inDaycare')::boolean, false) = false
    AND COALESCE((elem->>'onDefense')::boolean, false) = false;

  RETURN jsonb_build_object('team', v_team, 'box', v_box);
END;
$$;

REVOKE ALL ON FUNCTION public.fn_get_trade_partner_pokemon(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_get_trade_partner_pokemon(UUID) TO authenticated, service_role;

-- 3. Safe Players Presence RPC (reads profiles.last_played_at only, never game_saves)
CREATE OR REPLACE FUNCTION public.fn_get_players_presence(p_user_ids UUID[])
RETURNS TABLE (user_id UUID, last_played_at TIMESTAMPTZ, is_online BOOLEAN)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p.id AS user_id,
    p.last_played_at,
    (p.last_played_at IS NOT NULL AND p.last_played_at >= NOW() - INTERVAL '5 minutes') AS is_online
  FROM public.profiles p
  WHERE p.id = ANY(p_user_ids);
$$;

REVOKE ALL ON FUNCTION public.fn_get_players_presence(UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_get_players_presence(UUID[]) TO authenticated, service_role;

-- 4. Safe PvP Room Join RPC
CREATE OR REPLACE FUNCTION public.fn_join_pvp_room(p_room_code TEXT)
RETURNS public.battle_invites
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_invite public.battle_invites;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'No autenticado.';
  END IF;

  SELECT * INTO v_invite
  FROM public.battle_invites
  WHERE room_code = TRIM(p_room_code)
    AND status = 'pending'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sala no encontrada o ya ocupada.';
  END IF;

  IF v_invite.sender_id = v_caller_id THEN
    RAISE EXCEPTION 'No puedes unirte a tu propia sala.';
  END IF;

  UPDATE public.battle_invites
  SET opponent_id = v_caller_id,
      status = 'accepted'
  WHERE id = v_invite.id
  RETURNING * INTO v_invite;

  RETURN v_invite;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_join_pvp_room(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_join_pvp_room(TEXT) TO authenticated, service_role;

-- 5. Harden claim_award against double-claim & concurrent replay
CREATE OR REPLACE FUNCTION public.claim_award(p_award_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_award RECORD;
  v_caller_id UUID := auth.uid();
BEGIN
  IF v_caller_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No autenticado.');
  END IF;

  SELECT * INTO v_award
  FROM public.awards
  WHERE id = p_award_id
    AND winner_id = v_caller_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Recompensa no encontrada.');
  END IF;

  IF COALESCE(v_award.claimed, false) OR v_award.received_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Recompensa ya reclamada.');
  END IF;

  UPDATE public.awards
  SET claimed = true,
      claimed_at = NOW(),
      received_at = NOW()
  WHERE id = p_award_id;

  RETURN jsonb_build_object('ok', true, 'success', true, 'prize', v_award.prize);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_award(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_award(UUID) TO authenticated, service_role;

-- 6. Ensure automated closure RPCs are executable by authenticated players
GRANT EXECUTE ON FUNCTION public.fn_award_event_automated(TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_award_ranked_season_automated(TEXT) TO authenticated, service_role;

-- 7. Bump monotonic DB version
INSERT INTO public.system_config (key, value)
VALUES ('db_version', '20261220220000'::jsonb)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();
