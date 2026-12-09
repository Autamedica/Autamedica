-- Fix QA5 Case 4 (SOAP): allow 'in_progress' in public.appointment_history.action.
--
-- Root cause:
--   public.enforce_appointment_participant_updates() requires doctors to transition
--   scheduled/confirmed appointments through 'in_progress' before 'completed'.
--   On that transition, public.log_appointment_change() inserts v_action := NEW.status
--   ('in_progress') into public.appointment_history, which was rejected with SQLSTATE
--   23514 by appointment_history_action_check.
--
-- Scope: update only appointment_history_action_check without modifying triggers.

BEGIN;

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '20s';

ALTER TABLE public.appointment_history
  DROP CONSTRAINT IF EXISTS appointment_history_action_check;

ALTER TABLE public.appointment_history
  ADD CONSTRAINT appointment_history_action_check
  CHECK (action IN (
    'created',
    'confirmed',
    'in_progress',
    'cancelled',
    'no_show',
    'completed',
    'rescheduled',
    'updated'
  ));

DO $invariants$
DECLARE
  v_def text;
BEGIN
  SELECT pg_get_constraintdef(oid)
    INTO v_def
  FROM pg_constraint
  WHERE conrelid = 'public.appointment_history'::regclass
    AND conname = 'appointment_history_action_check'
    AND contype = 'c';

  IF v_def IS NULL OR v_def NOT LIKE '%in_progress%' THEN
    RAISE EXCEPTION 'appointment_history_action_check missing in_progress: %', coalesce(v_def, '<null>');
  END IF;
END;
$invariants$;

COMMIT;
