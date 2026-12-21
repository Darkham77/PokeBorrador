-- Migration: 20261221140000_pvp_ranked_matchmaking_rpc.sql
-- Description: Plan 08 — Atomic ranked queue matching RPC (avoids RLS failure when deleting rival row).

CREATE OR REPLACE FUNCTION public.fn_match_ranked_queue(p_opponent_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_deleted_count INT := 0;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'No autenticado.';
  END IF;

  DELETE FROM public.ranked_queue
  WHERE user_id IN (v_caller_id, p_opponent_id);

  GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
  RETURN v_deleted_count = 2;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_match_ranked_queue(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_match_ranked_queue(UUID) TO authenticated, service_role;

INSERT INTO public.system_config (key, value)
VALUES ('db_version', '20261221140000'::jsonb)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();
