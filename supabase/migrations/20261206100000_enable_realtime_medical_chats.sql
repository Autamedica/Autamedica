-- QA2 C22: Enable Supabase Realtime (postgres_changes) publication for
-- public.medical_chats and public.medical_messages so Android and Web clients
-- can subscribe to realtime:medical-chats-list and realtime:medical-messages-*
-- without server-side subscription rejection ("Unable to subscribe to changes
-- with given parameters").
-- Existing row-level security policies on both tables remain strictly enforced.

BEGIN;

DO $$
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
END $$;

COMMIT;
