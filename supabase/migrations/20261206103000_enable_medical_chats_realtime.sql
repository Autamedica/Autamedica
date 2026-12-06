-- Enable Supabase Realtime (`supabase_realtime` publication) for `public.medical_chats`
-- and `public.medical_messages` (QA2 C22 P0).
--
-- Root cause:
--   1. `ChatRepositoryImpl` subscribes to `postgres_changes` on `public.medical_chats`
--      (`realtime:medical-chats-list`) and `public.medical_messages`
--      (`realtime:medical-messages-<chatId>`), but neither table was ever added to
--      `PUBLICATION supabase_realtime`, causing Realtime to reject subscriptions with
--      `status: "error"` ("Unable to subscribe to changes with given parameters").
--   2. `public.medical_chats` and `public.medical_messages` retained residual anonymous
--      write privileges from the remote baseline (`GRANT ALL ... TO anon`).
--   3. `public.update_chat_last_message()` ran as `SECURITY INVOKER` while
--      `public.medical_chats` has RLS enabled and no direct client UPDATE policy,
--      preventing `medical_messages` inserts from updating `last_message_at` and
--      emitting live `UPDATE` WAL events on `public.medical_chats`.
--
-- Security invariants preserved:
--   - RLS remains enabled on both tables with existing participant-only + clinical
--     approval policies untouched (`clinical_approval_rls_contract.sql`).
--   - All privileges on both tables are explicitly revoked from `PUBLIC` and `anon`.
--   - `public.update_chat_last_message()` is `SECURITY DEFINER` with `SET search_path = ''`,
--     direct EXECUTE revoked from `PUBLIC`, `anon`, and `authenticated`, and granted only
--     to `service_role` (`internal_trigger_permissions.sql`).

BEGIN;

ALTER TABLE public.medical_chats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medical_messages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.medical_chats FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.medical_messages FROM PUBLIC, anon;

CREATE OR REPLACE FUNCTION public.update_chat_last_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
BEGIN
  UPDATE public.medical_chats
  SET last_message_at = NEW.created_at,
      updated_at = pg_catalog.now()
  WHERE id = NEW.chat_id;
  RETURN NEW;
END;
$fn$;

REVOKE ALL ON FUNCTION public.update_chat_last_message() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_chat_last_message() TO service_role;

DO $realtime_pub$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'medical_chats'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.medical_chats;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'medical_messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.medical_messages;
  END IF;
END $realtime_pub$;

COMMIT;
