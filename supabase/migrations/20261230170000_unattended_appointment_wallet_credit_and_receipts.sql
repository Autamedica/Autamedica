-- Issue #1428: Automated, atomic, idempotent monetary wallet credit for paid
-- scheduled appointments without proven clinical attendance (#1430 facts:
-- medico_ausente / sin_match), coherent mixed-payment leg restoration and
-- post-credit PSP refund/chargeback reversal (with shortfall tracking when
-- already spent), doctor_earnings protection (cancel unsettled, never mutate
-- already-paid settlements), and universal idempotent email receipts for every
-- patient_wallet_ledger credit_grant, refund_credit, and credit_reversal.
--
-- Additive & idempotent migration with safe pre-application degradation in app
-- code. Does NOT touch Mercado Pago webhook confirmation, wallet_topup logic,
-- mixed checkout pricing, or guardia/dispatch credit engine (already monetary
-- since 20261227030000). Does NOT run any historical backfill or mass emails.

BEGIN;

CREATE SCHEMA IF NOT EXISTS app_private;

-- ---------------------------------------------------------------------------
-- 1. Additive audit table for unrecovered wallet reversal shortfalls
--    (when an external refund/chargeback arrives after patient spent wallet credit)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.patient_wallet_reversal_shortfalls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  payment_domain text NOT NULL CHECK (payment_domain IN ('appointment', 'pharmacy_dispatch')),
  payment_id uuid NOT NULL,
  appointment_id uuid REFERENCES public.appointments(id) ON DELETE SET NULL,
  provider_payment_id text,
  currency text NOT NULL CHECK (currency IN ('ARS', 'BRL')),
  expected_reversal_cents bigint NOT NULL CHECK (expected_reversal_cents > 0),
  reversed_cents bigint NOT NULL DEFAULT 0 CHECK (reversed_cents >= 0 AND reversed_cents < expected_reversal_cents),
  shortfall_cents bigint NOT NULL CHECK (
    shortfall_cents > 0
    AND shortfall_cents = expected_reversal_cents - reversed_cents
  ),
  reversal_ledger_id uuid REFERENCES public.patient_wallet_ledger(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'recovered', 'waived')),
  reason text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (payment_domain, payment_id)
);

CREATE INDEX IF NOT EXISTS idx_patient_wallet_reversal_shortfalls_patient_status
  ON public.patient_wallet_reversal_shortfalls (patient_id, status, created_at DESC);

ALTER TABLE public.patient_wallet_reversal_shortfalls ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.patient_wallet_reversal_shortfalls FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.patient_wallet_reversal_shortfalls TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.patient_wallet_reversal_shortfalls TO service_role;

DROP POLICY IF EXISTS "patient_wallet_reversal_shortfalls_select_admin"
  ON public.patient_wallet_reversal_shortfalls;
CREATE POLICY "patient_wallet_reversal_shortfalls_select_admin"
  ON public.patient_wallet_reversal_shortfalls
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles pr
      WHERE pr.user_id = (SELECT auth.uid())
        AND pr.active IS TRUE
        AND pr.role IN ('admin', 'platform_admin', 'organization_admin')
    )
  );

COMMENT ON TABLE public.patient_wallet_reversal_shortfalls IS
  'Tracks unrecovered monetary shortfalls when a PSP refund or chargeback arrives after a patient already spent an unattended-appointment wallet credit. Balances never go negative; finance reconciles open shortfalls explicitly.';

-- ---------------------------------------------------------------------------
-- 2. Extend growth_os.email_jobs for universal wallet credit & reversal receipts
--    (includes existing main job types + #1429 job types so merge order is safe)
-- ---------------------------------------------------------------------------
ALTER TABLE growth_os.email_jobs
  ADD COLUMN IF NOT EXISTS wallet_ledger_id uuid REFERENCES public.patient_wallet_ledger(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_growth_email_jobs_wallet_ledger_type
  ON growth_os.email_jobs (wallet_ledger_id, job_type)
  WHERE wallet_ledger_id IS NOT NULL;

ALTER TABLE growth_os.email_jobs DROP CONSTRAINT IF EXISTS email_jobs_job_type_check;
ALTER TABLE growth_os.email_jobs ADD CONSTRAINT email_jobs_job_type_check
  CHECK (job_type IN (
    'welcome',
    'anamnesis_reminder',
    'appointment_reminder',
    'newsletter',
    'doctor_new_appointment',
    'doctor_appointment_reminder_2h',
    'doctor_appointment_reminder_15m',
    'doctor_patient_waiting_room',
    'doctor_agenda_reconfirm_warning',
    'doctor_appointment_cancelled',
    'doctor_anamnesis_ready',
    'patient_appointment_cancelled',
    'patient_prescription_ready',
    'patient_medical_order_ready',
    'patient_certificate_ready',
    'patient_wallet_credit_receipt',
    'patient_wallet_reversal_receipt',
    'nurturing',
    'community_new_topic',
    'community_new_comment'
  ));

-- ---------------------------------------------------------------------------
-- 3. Universal idempotent trigger: enqueue ONE email receipt per NEW wallet
--    credit_grant, refund_credit, or credit_reversal ledger row (any origin:
--    unattended appointment, wallet_topup, admin credit, dispatch, reversal).
--    Never fires for historical rows; never blocks financial ledger commits.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION growth_os.enqueue_patient_wallet_movement_receipt()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_job_type text;
  v_dedupe_key text;
  v_origin_code text;
  v_receipt_code text;
  v_country text;
  v_locale text;
  v_profile record;
  v_meta_source text;
BEGIN
  IF NEW.kind NOT IN ('credit_grant', 'refund_credit', 'credit_reversal') THEN
    RETURN NEW;
  END IF;

  IF NEW.patient_id IS NULL OR NEW.amount_cents IS NULL OR NEW.amount_cents <= 0 THEN
    RETURN NEW;
  END IF;

  SELECT
    p.user_id,
    pg_catalog.lower(
      pg_catalog.btrim(
        COALESCE(
          NULLIF(pg_catalog.btrim(COALESCE(pr.email, '')), ''),
          COALESCE(au.email, '')
        )
      )
    ) AS email,
    NULLIF(pg_catalog.btrim(COALESCE(pr.first_name, '')), '') AS first_name
  INTO v_profile
  FROM public.patients p
  LEFT JOIN public.profiles pr ON pr.user_id = p.user_id
  LEFT JOIN auth.users au ON au.id = p.user_id
  WHERE p.id = NEW.patient_id
  LIMIT 1;

  IF NOT FOUND OR v_profile.email IS NULL OR v_profile.email = '' THEN
    RETURN NEW;
  END IF;

  v_job_type := CASE
    WHEN NEW.kind = 'credit_reversal' THEN 'patient_wallet_reversal_receipt'
    ELSE 'patient_wallet_credit_receipt'
  END;

  v_meta_source := pg_catalog.lower(COALESCE(NEW.metadata->>'source', ''));

  v_origin_code := CASE
    WHEN NEW.kind = 'credit_reversal' THEN
      CASE
        WHEN v_meta_source IN ('external_refund_reversal', 'mixed_payment_refund_dedup', 'unattended_appointment_psp_reversal')
             OR NEW.ref LIKE 'unattended_%_wallet_reversal:%'
             OR NEW.ref LIKE 'wallet_reservation_ext_dedup:%'
          THEN 'external_refund_reversal'
        ELSE 'wallet_adjustment_reversal'
      END
    WHEN NEW.ref LIKE 'wallet_topup:%' OR v_meta_source = 'mercadopago_topup'
      THEN 'wallet_topup'
    WHEN NEW.ref LIKE 'unattended_appointment_%'
         OR v_meta_source IN ('unattended_appointment_credit', 'unattended_appointment_wallet_leg')
      THEN 'unattended_appointment'
    WHEN NEW.ref LIKE 'unattended_dispatch_%'
      THEN 'unattended_dispatch'
    WHEN NEW.ref LIKE 'wallet_reservation_refund:%' OR v_meta_source = 'mixed_payment_refund'
      THEN 'mixed_payment_refund'
    WHEN NEW.ref LIKE 'consultation_credit_convert:%' OR v_meta_source = 'consultation_credit_migration'
      THEN 'consultation_credit_migration'
    ELSE 'admin_credit'
  END;

  v_country := CASE WHEN NEW.currency = 'BRL' THEN 'BR' ELSE 'AR' END;
  v_locale := CASE WHEN NEW.currency = 'BRL' THEN 'pt' ELSE 'es' END;
  v_receipt_code := (CASE WHEN NEW.kind = 'credit_reversal' THEN 'AM-RV-' ELSE 'AM-CR-' END)
    || pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(NEW.id::text, '-', ''), 1, 8));
  v_dedupe_key := 'wallet_receipt:' || NEW.kind || ':' || NEW.id::text;

  BEGIN
    INSERT INTO growth_os.email_jobs (
      job_type,
      recipient_email,
      recipient_name,
      user_id,
      patient_id,
      appointment_id,
      wallet_ledger_id,
      dedupe_key,
      template_data
    ) VALUES (
      v_job_type,
      v_profile.email,
      v_profile.first_name,
      v_profile.user_id,
      NEW.patient_id,
      NEW.appointment_id,
      NEW.id,
      v_dedupe_key,
      jsonb_build_object(
        'receipt_code', v_receipt_code,
        'movement_kind', NEW.kind,
        'origin_code', v_origin_code,
        'amount_cents', NEW.amount_cents,
        'balance_after_cents', NEW.balance_after_cents,
        'currency', NEW.currency,
        'occurred_at', COALESCE(NEW.created_at, pg_catalog.now()),
        'expires_at', NEW.expires_at,
        'country', v_country,
        'locale', v_locale,
        'support_email', 'soporte@autamedica.com',
        'action_url', 'https://patients.autamedica.com/patients/payments'
      )
    )
    ON CONFLICT (dedupe_key) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    -- Never fail or roll back a confirmed monetary ledger entry due to email queue errors.
    RAISE WARNING 'wallet_receipt_email_enqueue_failed for ledger %: %', NEW.id, SQLERRM;
  END;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION growth_os.enqueue_patient_wallet_movement_receipt()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION growth_os.enqueue_patient_wallet_movement_receipt()
  TO service_role;

DROP TRIGGER IF EXISTS trg_enqueue_patient_wallet_movement_receipt
  ON public.patient_wallet_ledger;
CREATE TRIGGER trg_enqueue_patient_wallet_movement_receipt
AFTER INSERT ON public.patient_wallet_ledger
FOR EACH ROW
WHEN (NEW.kind IN ('credit_grant', 'refund_credit', 'credit_reversal'))
EXECUTE FUNCTION growth_os.enqueue_patient_wallet_movement_receipt();

-- ---------------------------------------------------------------------------
-- 4. Atomic, idempotent monetary wallet credit RPC for paid scheduled
--    appointments with proven #1430 final state (medico_ausente | sin_match)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.credit_unattended_appointment_to_wallet(
  p_appointment_id uuid,
  p_attendance_final_state text,
  p_attendance_closed_at timestamptz DEFAULT NULL,
  p_attendance_evidence jsonb DEFAULT '{}'::jsonb,
  p_actor_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_appointment public.appointments%ROWTYPE;
  v_payment public.appointment_payments%ROWTYPE;
  v_wallet public.patient_wallets%ROWTYPE;
  v_reservation public.patient_wallet_reservations%ROWTYPE;
  v_earning public.doctor_earnings%ROWTYPE;
  v_care_country text;
  v_existing_ledger_id uuid;
  v_total_cents bigint;
  v_wallet_leg_cents bigint := 0;
  v_external_leg_cents bigint := 0;
  v_wallet_leg_ref text;
  v_external_leg_ref text;
  v_wallet_leg_ledger_id uuid;
  v_external_leg_ledger_id uuid;
  v_grant_row record;
  v_clean_evidence jsonb;
  v_doctor_earning_action text := 'none';
  v_appointment_closed boolean := false;
BEGIN
  IF p_appointment_id IS NULL THEN
    RETURN jsonb_build_object(
      'ok', false,
      'credited', false,
      'idempotent', false,
      'code', 'APPOINTMENT_ID_REQUIRED'
    );
  END IF;

  -- Only proven #1430 states medico_ausente and sin_match are eligible.
  -- atendida, paciente_ausente, ambos_ausentes, and ambigua NEVER auto-credit.
  IF p_attendance_final_state IS NULL
     OR p_attendance_final_state NOT IN ('medico_ausente', 'sin_match') THEN
    RETURN jsonb_build_object(
      'ok', false,
      'credited', false,
      'idempotent', false,
      'code', 'ATTENDANCE_STATE_NOT_ELIGIBLE',
      'attendance_final_state', p_attendance_final_state
    );
  END IF;

  -- Canonical lock order: appointments -> appointment_payments -> patient_wallets
  SELECT * INTO v_appointment
  FROM public.appointments
  WHERE id = p_appointment_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'credited', false,
      'idempotent', false,
      'code', 'APPOINTMENT_NOT_FOUND'
    );
  END IF;

  IF v_appointment.patient_id IS NULL THEN
    RETURN jsonb_build_object(
      'ok', false,
      'credited', false,
      'idempotent', false,
      'code', 'APPOINTMENT_PATIENT_MISSING'
    );
  END IF;

  SELECT * INTO v_payment
  FROM public.appointment_payments ap
  WHERE ap.appointment_id = v_appointment.id
  ORDER BY
    CASE WHEN ap.status = 'approved' THEN 0 ELSE 1 END,
    ap.paid_at DESC NULLS LAST,
    ap.created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'credited', false,
      'idempotent', false,
      'code', 'PAYMENT_NOT_FOUND'
    );
  END IF;

  IF v_payment.status <> 'approved' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'credited', false,
      'idempotent', false,
      'code', 'PAYMENT_NOT_APPROVED',
      'payment_status', v_payment.status
    );
  END IF;

  IF v_payment.gross_amount IS NULL OR v_payment.gross_amount <= 0
     OR v_payment.currency NOT IN ('ARS', 'BRL') THEN
    RETURN jsonb_build_object(
      'ok', false,
      'credited', false,
      'idempotent', false,
      'code', 'INVALID_PAYMENT_AMOUNT_OR_CURRENCY'
    );
  END IF;

  v_care_country := CASE v_payment.currency WHEN 'ARS' THEN 'AR' ELSE 'BR' END;
  v_wallet := app_private.lock_patient_wallet_for_credit(v_payment.patient_id, v_care_country);

  IF v_wallet.id IS NULL OR v_wallet.currency IS DISTINCT FROM v_payment.currency THEN
    RETURN jsonb_build_object(
      'ok', false,
      'credited', false,
      'idempotent', false,
      'code', 'BILLING_CURRENCY_CONFLICT',
      'payment_currency', v_payment.currency,
      'wallet_currency', v_wallet.currency
    );
  END IF;

  v_external_leg_ref := 'unattended_appointment_wallet_credit:' || v_payment.id::text;
  v_wallet_leg_ref := 'unattended_appointment_wallet_leg:' || v_payment.id::text;

  -- Comprehensive idempotency guard covering automated refs, legacy/manual
  -- admin_wallet_credit:mercadopago:<provider_payment_id> refs, and direct FK links.
  SELECT l.id INTO v_existing_ledger_id
  FROM public.patient_wallet_ledger l
  WHERE l.ref = v_external_leg_ref
     OR l.ref = v_wallet_leg_ref
     OR (
       v_payment.provider_payment_id IS NOT NULL
       AND NULLIF(pg_catalog.btrim(v_payment.provider_payment_id), '') IS NOT NULL
       AND l.ref = 'admin_wallet_credit:mercadopago:' || pg_catalog.btrim(v_payment.provider_payment_id)
     )
     OR (l.appointment_payment_id = v_payment.id AND l.kind IN ('credit_grant', 'refund_credit'))
     OR (l.appointment_id = v_appointment.id AND l.kind IN ('credit_grant', 'refund_credit'))
  ORDER BY l.created_at ASC
  LIMIT 1;

  IF v_existing_ledger_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'credited', false,
      'idempotent', true,
      'already_credited', true,
      'code', 'ALREADY_CREDITED',
      'existing_ledger_id', v_existing_ledger_id,
      'currency', v_wallet.currency,
      'available_credit_cents', v_wallet.available_credit_cents
    );
  END IF;

  -- Never double-credit if an active/converted legacy unit consultation credit exists for this payment.
  IF EXISTS (
    SELECT 1
    FROM public.patient_consultation_credits c
    WHERE c.source_domain = 'appointment'
      AND c.source_payment_id = v_payment.id
      AND c.status IN ('available', 'reserved', 'consumed', 'converted_to_wallet')
  ) THEN
    RETURN jsonb_build_object(
      'ok', true,
      'credited', false,
      'idempotent', true,
      'already_credited', true,
      'code', 'LEGACY_CONSULTATION_CREDIT_EXISTS',
      'currency', v_wallet.currency,
      'available_credit_cents', v_wallet.available_credit_cents
    );
  END IF;

  -- Strip any accidental PII keys from evidence metadata defensively.
  v_clean_evidence := COALESCE(p_attendance_evidence, '{}'::jsonb)
    - ARRAY['email', 'phone', 'patient_email', 'doctor_email', 'patient_name', 'doctor_name', 'dni', 'cpf'];

  -- Compute exact monetary breakdown by funding leg (mixed vs full wallet vs external only).
  v_total_cents := v_payment.gross_amount::bigint;
  IF v_payment.provider = 'autamedica_wallet' THEN
    v_wallet_leg_cents := v_total_cents;
    v_external_leg_cents := 0;
  ELSE
    v_wallet_leg_cents := LEAST(v_total_cents, GREATEST(0, COALESCE(v_payment.wallet_credit_cents, 0)::bigint));
    v_external_leg_cents := GREATEST(0, v_total_cents - v_wallet_leg_cents);
  END IF;

  -- 1. Restore wallet leg (for full-wallet or mixed payments) without creating duplicate balance.
  IF v_wallet_leg_cents > 0 THEN
    IF v_payment.wallet_reservation_id IS NOT NULL THEN
      SELECT * INTO v_reservation
      FROM public.patient_wallet_reservations
      WHERE id = v_payment.wallet_reservation_id
      FOR UPDATE;

      IF FOUND AND v_reservation.status = 'committed' THEN
        UPDATE public.patient_wallets
           SET available_credit_cents = available_credit_cents + v_wallet_leg_cents,
               updated_at = pg_catalog.now()
         WHERE id = v_wallet.id
         RETURNING * INTO v_wallet;

        INSERT INTO public.patient_wallet_ledger (
          patient_id,
          kind,
          amount_cents,
          currency,
          balance_after_cents,
          ref,
          appointment_id,
          appointment_payment_id,
          reservation_id,
          reason,
          metadata,
          created_by
        ) VALUES (
          v_payment.patient_id,
          'refund_credit',
          v_wallet_leg_cents,
          v_wallet.currency,
          v_wallet.available_credit_cents,
          CASE WHEN v_external_leg_cents = 0 THEN v_external_leg_ref ELSE v_wallet_leg_ref END,
          v_appointment.id,
          v_payment.id,
          v_reservation.id,
          'Saldo restituido por consulta programada sin atención',
          jsonb_build_object(
            'source', 'unattended_appointment_wallet_leg',
            'non_withdrawable', true,
            'funding_leg', 'wallet',
            'attendance_final_state', p_attendance_final_state,
            'attendance_closed_at', p_attendance_closed_at,
            'total_amount_cents', v_total_cents,
            'wallet_leg_cents', v_wallet_leg_cents,
            'external_leg_cents', v_external_leg_cents,
            'evidence', v_clean_evidence
          ),
          p_actor_id
        )
        RETURNING id INTO v_wallet_leg_ledger_id;

        UPDATE public.patient_wallet_reservations
           SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
                 'unattended_wallet_leg_restored_ledger_id', v_wallet_leg_ledger_id,
                 'unattended_wallet_leg_restored_at', pg_catalog.now(),
                 'attendance_final_state', p_attendance_final_state
               ),
               updated_at = pg_catalog.now()
         WHERE id = v_reservation.id;
      ELSIF FOUND AND v_reservation.status = 'reserved' THEN
        PERFORM public.release_patient_wallet_reservation(
          v_reservation.id,
          'unattended_appointment_' || p_attendance_final_state
        );
        SELECT * INTO v_wallet FROM public.patient_wallets WHERE id = v_wallet.id;
      END IF;
    ELSE
      -- Full wallet payment (provider = 'autamedica_wallet') via canonical grant_patient_wallet_credit
      SELECT * INTO v_grant_row
      FROM public.grant_patient_wallet_credit(
        v_payment.patient_id,
        v_wallet_leg_cents,
        'Saldo acreditado por consulta programada sin atención',
        v_appointment.id,
        p_actor_id,
        v_external_leg_ref,
        NULL
      );
      v_wallet_leg_ledger_id := v_grant_row.ledger_id;

      UPDATE public.patient_wallet_ledger
         SET appointment_payment_id = v_payment.id,
             metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
               'source', 'unattended_appointment_credit',
               'non_withdrawable', true,
               'funding_leg', 'wallet_full',
               'attendance_final_state', p_attendance_final_state,
               'attendance_closed_at', p_attendance_closed_at,
               'total_amount_cents', v_total_cents,
               'wallet_leg_cents', v_wallet_leg_cents,
               'external_leg_cents', 0,
               'evidence', v_clean_evidence
             )
       WHERE id = v_wallet_leg_ledger_id;

      SELECT * INTO v_wallet FROM public.patient_wallets WHERE id = v_wallet.id;
    END IF;
  END IF;

  -- 2. Credit external leg (Mercado Pago portion) via canonical grant_patient_wallet_credit
  IF v_external_leg_cents > 0 THEN
    SELECT * INTO v_grant_row
    FROM public.grant_patient_wallet_credit(
      v_payment.patient_id,
      v_external_leg_cents,
      'Saldo acreditado por consulta programada sin atención',
      v_appointment.id,
      p_actor_id,
      v_external_leg_ref,
      NULL
    );
    v_external_leg_ledger_id := v_grant_row.ledger_id;

    UPDATE public.patient_wallet_ledger
       SET appointment_payment_id = v_payment.id,
           reservation_id = COALESCE(reservation_id, v_payment.wallet_reservation_id),
           metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
             'source', 'unattended_appointment_credit',
             'non_withdrawable', true,
             'funding_leg', CASE WHEN v_wallet_leg_cents > 0 THEN 'external_mixed' ELSE 'external_only' END,
             'provider_payment_id', v_payment.provider_payment_id,
             'attendance_final_state', p_attendance_final_state,
             'attendance_closed_at', p_attendance_closed_at,
             'total_amount_cents', v_total_cents,
             'wallet_leg_cents', v_wallet_leg_cents,
             'external_leg_cents', v_external_leg_cents,
             'evidence', v_clean_evidence
           )
     WHERE id = v_external_leg_ledger_id;

    SELECT * INTO v_wallet FROM public.patient_wallets WHERE id = v_wallet.id;
  END IF;

  -- 3. Close appointment & open care episode so credited appointment cannot be
  --    re-joined, rescheduled, or consumed again as a paid consultation.
  IF v_appointment.status::text IN ('scheduled', 'confirmed', 'in_progress') THEN
    UPDATE public.appointments
       SET status = 'cancelled',
           updated_at = pg_catalog.now()
     WHERE id = v_appointment.id
       AND status::text IN ('scheduled', 'confirmed', 'in_progress');
    v_appointment_closed := FOUND;
  END IF;

  UPDATE public.care_episodes
     SET status = 'closed',
         metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
           'closed_reason', 'unattended_appointment_credited_to_wallet',
           'attendance_final_state', p_attendance_final_state,
           'closed_at', pg_catalog.now()
         ),
         updated_at = pg_catalog.now()
   WHERE source_appointment_id = v_appointment.id
     AND status = 'open';

  UPDATE public.appointment_payments
     SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
           'unattended_wallet_credited_at', pg_catalog.now(),
           'unattended_attendance_final_state', p_attendance_final_state,
           'unattended_wallet_credit_ledger_id', v_external_leg_ledger_id,
           'unattended_wallet_leg_ledger_id', v_wallet_leg_ledger_id,
           'unattended_credited_total_cents', v_total_cents,
           'unattended_credited_wallet_leg_cents', v_wallet_leg_cents,
           'unattended_credited_external_leg_cents', v_external_leg_cents
         ),
         updated_at = pg_catalog.now()
   WHERE id = v_payment.id;

  -- 4. Doctor earnings & settlements: cancel unsettled rows; NEVER touch already-paid payouts!
  SELECT * INTO v_earning
  FROM public.doctor_earnings
  WHERE appointment_id = v_appointment.id
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    IF v_earning.status IN ('pending', 'failed') THEN
      UPDATE public.doctor_earnings
         SET status = 'cancelled',
             metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
               'previous_status', v_earning.status,
               'cancelled_reason', 'unattended_appointment_wallet_credit:' || p_attendance_final_state,
               'cancelled_at', pg_catalog.now(),
               'wallet_credit_ledger_id', COALESCE(v_external_leg_ledger_id, v_wallet_leg_ledger_id)
             ),
             updated_at = pg_catalog.now()
       WHERE id = v_earning.id;

      IF v_earning.settlement_id IS NOT NULL THEN
        UPDATE public.payment_settlements
           SET status = 'cancelled',
               last_error = 'unattended_appointment_wallet_credit:' || p_attendance_final_state
         WHERE id = v_earning.settlement_id
           AND status IN ('pending', 'failed');
      END IF;

      v_doctor_earning_action := 'cancelled';
    ELSIF v_earning.status IN ('paid', 'processing') THEN
      -- Preserve already-paid/processing doctor payout untouched; flag for finance review.
      v_doctor_earning_action := 'untouched_already_settled';
      INSERT INTO public.admin_approval_decisions (
        domain, status, proposed_by, summary, risk_reason, impact_scope, payload
      ) VALUES (
        'money',
        'PENDING_HUMAN_APPROVAL',
        'system',
        'Crédito en billetera por turno sin atención con liquidación médica ya pagada/en curso',
        'No se modificó la liquidación médica ya abonada; requiere revisión financiera manual',
        'Turno programado acreditado en billetera del paciente; liquidación médica intacta',
        jsonb_build_object(
          'action_type', 'unattended_credit_doctor_earning_already_settled',
          'appointment_payment_id', v_payment.id,
          'currency', v_payment.currency,
          'amount_cents', v_total_cents,
          'attendance_final_state', p_attendance_final_state
        )
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'credited', true,
    'idempotent', false,
    'already_credited', false,
    'code', 'CREDITED',
    'currency', v_wallet.currency,
    'total_credited_cents', v_total_cents,
    'wallet_leg_cents', v_wallet_leg_cents,
    'external_leg_cents', v_external_leg_cents,
    'wallet_leg_ledger_id', v_wallet_leg_ledger_id,
    'external_leg_ledger_id', v_external_leg_ledger_id,
    'primary_ledger_id', COALESCE(v_external_leg_ledger_id, v_wallet_leg_ledger_id),
    'new_available_credit_cents', v_wallet.available_credit_cents,
    'appointment_closed', v_appointment_closed,
    'doctor_earning_action', v_doctor_earning_action
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.credit_unattended_appointment_to_wallet(uuid, text, timestamptz, jsonb, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_unattended_appointment_to_wallet(uuid, text, timestamptz, jsonb, uuid)
  TO service_role;

-- ---------------------------------------------------------------------------
-- 5. Extend refund_patient_wallet_reservation() to ALSO deduplicate mixed
--    scheduled appointments whose wallet leg was already restored on unattended credit.
--    Preserves 100% of existing pharmacy_dispatch and standard mixed refund behavior.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.refund_patient_wallet_reservation(
  p_reservation_id uuid,
  p_reason text DEFAULT 'external_payment_refunded',
  p_provider_payment_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_res public.patient_wallet_reservations%ROWTYPE;
  v_wallet public.patient_wallets%ROWTYPE;
  v_ledger_id uuid;
  v_ref text;
  v_reason text;
BEGIN
  IF p_reservation_id IS NULL THEN
    RAISE EXCEPTION 'reservation_id_required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_res
  FROM public.patient_wallet_reservations
  WHERE id = p_reservation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('refunded', false, 'code', 'RESERVATION_NOT_FOUND');
  END IF;

  IF v_res.status = 'refunded' THEN
    SELECT * INTO v_wallet
    FROM public.patient_wallets
    WHERE patient_id = v_res.patient_id;
    RETURN jsonb_build_object(
      'refunded', true,
      'idempotent', true,
      'reservation_id', v_res.id,
      'ledger_id', v_res.refund_ledger_id,
      'restored_cents', 0,
      'available_credit_cents', COALESCE(v_wallet.available_credit_cents, 0)
    );
  END IF;

  IF v_res.status = 'reserved' THEN
    RETURN public.release_patient_wallet_reservation(p_reservation_id, p_reason);
  END IF;

  IF v_res.status IN ('released', 'expired') THEN
    RETURN jsonb_build_object(
      'refunded', true,
      'idempotent', true,
      'reservation_id', v_res.id,
      'restored_cents', 0,
      'code', 'ALREADY_RELEASED'
    );
  END IF;

  SELECT * INTO v_wallet
  FROM public.patient_wallets
  WHERE patient_id = v_res.patient_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('refunded', false, 'code', 'WALLET_NOT_FOUND');
  END IF;

  v_ref := 'wallet_reservation_refund:' || v_res.id::text;
  v_reason := COALESCE(NULLIF(pg_catalog.btrim(COALESCE(p_reason, '')), ''), 'Reversión de saldo por reembolso/contracargo');

  -- Case A: Unattended appointment credit ALREADY restored the wallet leg separately
  -- (and credited the external leg which is reversed by reconcile_approved_appointment_pending_status).
  -- Never restore wallet_amount_cents a second time!
  IF v_res.payment_domain = 'appointment' AND (
    NULLIF(pg_catalog.btrim(COALESCE(v_res.metadata->>'unattended_wallet_leg_restored_ledger_id', '')), '') IS NOT NULL
    OR EXISTS (
      SELECT 1
      FROM public.appointment_payments ap
      JOIN public.patient_wallet_ledger ul
        ON ul.ref IN (
          'unattended_appointment_wallet_leg:' || ap.id::text,
          'unattended_appointment_wallet_credit:' || ap.id::text
        )
      WHERE ap.appointment_id = v_res.target_id
    )
  ) THEN
    SELECT l.id INTO v_ledger_id
    FROM public.patient_wallet_ledger l
    WHERE l.reservation_id = v_res.id
      AND l.kind = 'refund_credit'
    ORDER BY l.created_at DESC
    LIMIT 1;

    UPDATE public.patient_wallet_reservations
       SET status = 'refunded',
           refunded_at = COALESCE(refunded_at, pg_catalog.now()),
           refund_reason = v_reason || ' (dedup_unattended_appointment_credit)',
           refund_ledger_id = COALESCE(refund_ledger_id, v_ledger_id),
           updated_at = pg_catalog.now()
     WHERE id = v_res.id;

    RETURN jsonb_build_object(
      'refunded', true,
      'idempotent', false,
      'deduplicated_against_unattended_credit', true,
      'reservation_id', v_res.id,
      'ledger_id', v_ledger_id,
      'restored_cents', 0,
      'available_credit_cents', v_wallet.available_credit_cents
    );
  END IF;

  -- Case B (preserved from 20261227030000): unattended pharmacy_dispatch wallet credit
  IF v_res.payment_domain = 'pharmacy_dispatch' AND EXISTS (
    SELECT 1
    FROM public.pharmacy_dispatch_payments p
    JOIN public.patient_wallet_ledger ul
      ON ul.ref = 'unattended_dispatch_wallet_credit:' || p.id::text
    WHERE p.dispatch_request_id = v_res.target_id
  ) THEN
    DECLARE
      v_ext_reversal bigint := LEAST(v_wallet.available_credit_cents, v_res.external_amount_cents);
      v_rev_ref text := 'wallet_reservation_ext_dedup:' || v_res.id::text;
    BEGIN
      SELECT id INTO v_ledger_id
      FROM public.patient_wallet_ledger
      WHERE ref = v_rev_ref
      LIMIT 1;

      IF v_ledger_id IS NULL AND v_ext_reversal > 0 THEN
        UPDATE public.patient_wallets
           SET available_credit_cents = available_credit_cents - v_ext_reversal,
               updated_at = pg_catalog.now()
         WHERE id = v_wallet.id
         RETURNING * INTO v_wallet;

        INSERT INTO public.patient_wallet_ledger (
          patient_id,
          kind,
          amount_cents,
          currency,
          balance_after_cents,
          ref,
          dispatch_request_id,
          reservation_id,
          reason,
          metadata
        ) VALUES (
          v_res.patient_id,
          'credit_reversal',
          v_ext_reversal,
          v_res.currency,
          v_wallet.available_credit_cents,
          v_rev_ref,
          v_res.target_id,
          v_res.id,
          'Ajuste por reembolso externo (evita duplicación con saldo acreditado)',
          jsonb_build_object(
            'source', 'mixed_payment_refund_dedup',
            'payment_domain', v_res.payment_domain,
            'target_id', v_res.target_id,
            'provider_payment_id', COALESCE(NULLIF(pg_catalog.btrim(COALESCE(p_provider_payment_id, '')), ''), v_res.provider_payment_id),
            'external_amount_cents', v_res.external_amount_cents,
            'reversed_cents', v_ext_reversal
          )
        )
        RETURNING id INTO v_ledger_id;
      END IF;

      UPDATE public.patient_wallet_reservations
         SET status = 'refunded',
             refunded_at = COALESCE(refunded_at, pg_catalog.now()),
             refund_reason = v_reason || ' (dedup_unattended_credit)',
             refund_ledger_id = COALESCE(refund_ledger_id, v_ledger_id),
             updated_at = pg_catalog.now()
       WHERE id = v_res.id;

      RETURN jsonb_build_object(
        'refunded', true,
        'idempotent', false,
        'deduplicated_against_unattended_credit', true,
        'reservation_id', v_res.id,
        'ledger_id', v_ledger_id,
        'restored_cents', 0,
        'reversed_external_credit_cents', v_ext_reversal,
        'available_credit_cents', v_wallet.available_credit_cents
      );
    END;
  END IF;

  -- Case C (preserved): Standard mixed payment refund before unattended credit
  SELECT id INTO v_ledger_id
  FROM public.patient_wallet_ledger
  WHERE ref = v_ref
  LIMIT 1;

  IF v_ledger_id IS NULL THEN
    UPDATE public.patient_wallets
       SET available_credit_cents = available_credit_cents + v_res.wallet_amount_cents,
           updated_at = pg_catalog.now()
     WHERE id = v_wallet.id
     RETURNING * INTO v_wallet;

    INSERT INTO public.patient_wallet_ledger (
      patient_id,
      kind,
      amount_cents,
      currency,
      balance_after_cents,
      ref,
      appointment_id,
      dispatch_request_id,
      reservation_id,
      reason,
      metadata
    ) VALUES (
      v_res.patient_id,
      'refund_credit',
      v_res.wallet_amount_cents,
      v_res.currency,
      v_wallet.available_credit_cents,
      v_ref,
      CASE WHEN v_res.payment_domain = 'appointment' THEN v_res.target_id ELSE NULL END,
      CASE WHEN v_res.payment_domain = 'pharmacy_dispatch' THEN v_res.target_id ELSE NULL END,
      v_res.id,
      v_reason,
      jsonb_build_object(
        'source', 'mixed_payment_refund',
        'payment_domain', v_res.payment_domain,
        'target_id', v_res.target_id,
        'provider_payment_id', COALESCE(NULLIF(pg_catalog.btrim(COALESCE(p_provider_payment_id, '')), ''), v_res.provider_payment_id),
        'wallet_amount_cents', v_res.wallet_amount_cents,
        'external_amount_cents', v_res.external_amount_cents,
        'policy', 'external_leg_refunded_by_psp_wallet_leg_restored'
      )
    )
    RETURNING id INTO v_ledger_id;
  END IF;

  UPDATE public.patient_wallet_reservations
     SET status = 'refunded',
         refunded_at = COALESCE(refunded_at, pg_catalog.now()),
         refund_reason = v_reason,
         refund_ledger_id = COALESCE(refund_ledger_id, v_ledger_id),
         updated_at = pg_catalog.now()
   WHERE id = v_res.id;

  UPDATE public.patient_consultation_credits
     SET status = 'revoked',
         revoked_at = pg_catalog.now(),
         revoke_reason = 'mixed_wallet_refunded',
         updated_at = pg_catalog.now()
   WHERE source_domain = v_res.payment_domain
     AND source_request_id = v_res.target_id
     AND status = 'available';

  RETURN jsonb_build_object(
    'refunded', true,
    'idempotent', false,
    'reservation_id', v_res.id,
    'ledger_id', v_ledger_id,
    'restored_cents', v_res.wallet_amount_cents,
    'available_credit_cents', v_wallet.available_credit_cents
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.refund_patient_wallet_reservation(uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_patient_wallet_reservation(uuid, text, text)
  TO service_role;

-- ---------------------------------------------------------------------------
-- 6. Upgrade appointment_payments reconciliation trigger:
--    When a payment that previously received an unattended wallet credit is
--    later refunded, partially_refunded, or charged_back by Mercado Pago,
--    atomically reverse ONLY the external-leg credited amount from available
--    wallet balance (recording any shortfall if already spent; never negative).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.reconcile_approved_appointment_pending_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_credit_ledger public.patient_wallet_ledger%ROWTYPE;
  v_wallet public.patient_wallets%ROWTYPE;
  v_external_credited_cents bigint := 0;
  v_target_total_reversal bigint := 0;
  v_already_reversed bigint := 0;
  v_delta_to_reverse bigint := 0;
  v_reclaimable bigint := 0;
  v_shortfall bigint := 0;
  v_rev_ref text;
  v_rev_ledger_id uuid;
BEGIN
  IF NEW.status = 'approved' AND NEW.appointment_id IS NOT NULL THEN
    IF pg_catalog.current_setting('role', true) NOT IN ('anon', 'authenticated') THEN
      UPDATE public.appointments
         SET status = 'confirmed',
             updated_at = pg_catalog.now()
       WHERE id = NEW.appointment_id
         AND status::text = 'payment_pending';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status IN ('partially_refunded', 'refunded', 'charged_back') THEN
    IF NEW.status IN ('refunded', 'charged_back') THEN
      UPDATE public.patient_consultation_credits
         SET status = 'revoked',
             revoked_at = pg_catalog.now(),
             revoke_reason = NEW.status,
             updated_at = pg_catalog.now()
       WHERE source_domain = 'appointment'
         AND source_payment_id = NEW.id
         AND status = 'available';
    END IF;

    -- Locate any unattended external-leg wallet credit issued for this payment
    -- (automated ref OR manual admin_wallet_credit:mercadopago:<provider_payment_id>).
    SELECT * INTO v_credit_ledger
    FROM public.patient_wallet_ledger l
    WHERE l.kind = 'credit_grant'
      AND (
        l.ref = 'unattended_appointment_wallet_credit:' || NEW.id::text
        OR (
          NEW.provider_payment_id IS NOT NULL
          AND NULLIF(pg_catalog.btrim(NEW.provider_payment_id), '') IS NOT NULL
          AND l.ref = 'admin_wallet_credit:mercadopago:' || pg_catalog.btrim(NEW.provider_payment_id)
        )
      )
    ORDER BY l.created_at ASC
    LIMIT 1;

    IF FOUND AND NEW.provider <> 'autamedica_wallet' THEN
      -- For mixed payments, ONLY reverse up to the external leg credited (never reverse
      -- the patient's own restored wallet leg!).
      v_external_credited_cents := LEAST(
        v_credit_ledger.amount_cents,
        GREATEST(0, COALESCE(NEW.external_amount_cents, NEW.gross_amount - COALESCE(NEW.wallet_credit_cents, 0))::bigint)
      );

      IF NEW.status IN ('refunded', 'charged_back') THEN
        v_target_total_reversal := v_external_credited_cents;
      ELSE
        v_target_total_reversal := LEAST(
          v_external_credited_cents,
          GREATEST(0, COALESCE(NEW.refunded_amount_cents, 0)::bigint)
        );
      END IF;

      SELECT COALESCE(pg_catalog.sum(l.amount_cents), 0)::bigint
      INTO v_already_reversed
      FROM public.patient_wallet_ledger l
      WHERE l.kind = 'credit_reversal'
        AND l.appointment_payment_id = NEW.id
        AND l.ref LIKE 'unattended_appointment_wallet_reversal:' || NEW.id::text || '%';

      v_delta_to_reverse := GREATEST(0, v_target_total_reversal - v_already_reversed);

      IF v_delta_to_reverse > 0 THEN
        SELECT * INTO v_wallet
        FROM public.patient_wallets
        WHERE patient_id = v_credit_ledger.patient_id
        FOR UPDATE;

        IF FOUND THEN
          v_reclaimable := LEAST(v_wallet.available_credit_cents, v_delta_to_reverse);
          v_shortfall := GREATEST(0, v_delta_to_reverse - v_reclaimable);

          IF v_reclaimable > 0 THEN
            v_rev_ref := CASE
              WHEN NEW.status IN ('refunded', 'charged_back')
                THEN 'unattended_appointment_wallet_reversal:' || NEW.id::text
              ELSE 'unattended_appointment_wallet_reversal:' || NEW.id::text || ':partial:' || v_target_total_reversal::text
            END;

            IF NOT EXISTS (SELECT 1 FROM public.patient_wallet_ledger WHERE ref = v_rev_ref) THEN
              UPDATE public.patient_wallets
                 SET available_credit_cents = available_credit_cents - v_reclaimable,
                     updated_at = pg_catalog.now()
               WHERE id = v_wallet.id
               RETURNING * INTO v_wallet;

              INSERT INTO public.patient_wallet_ledger (
                patient_id,
                kind,
                amount_cents,
                currency,
                balance_after_cents,
                ref,
                appointment_id,
                appointment_payment_id,
                reservation_id,
                reason,
                metadata
              ) VALUES (
                v_credit_ledger.patient_id,
                'credit_reversal',
                v_reclaimable,
                v_credit_ledger.currency,
                v_wallet.available_credit_cents,
                v_rev_ref,
                NEW.appointment_id,
                NEW.id,
                NEW.wallet_reservation_id,
                'Reversión de saldo acreditado por devolución en medio de pago (' || NEW.status || ')',
                jsonb_build_object(
                  'source', 'unattended_appointment_psp_reversal',
                  'provider_status', NEW.status,
                  'provider_payment_id', NEW.provider_payment_id,
                  'original_credit_ledger_id', v_credit_ledger.id,
                  'expected_reversal_cents', v_delta_to_reverse,
                  'reversed_cents', v_reclaimable,
                  'shortfall_cents', v_shortfall
                )
              )
              RETURNING id INTO v_rev_ledger_id;
            END IF;
          END IF;

          IF v_shortfall > 0 THEN
            INSERT INTO public.patient_wallet_reversal_shortfalls (
              patient_id,
              payment_domain,
              payment_id,
              appointment_id,
              provider_payment_id,
              currency,
              expected_reversal_cents,
              reversed_cents,
              shortfall_cents,
              reversal_ledger_id,
              status,
              reason,
              metadata
            ) VALUES (
              v_credit_ledger.patient_id,
              'appointment',
              NEW.id,
              NEW.appointment_id,
              NEW.provider_payment_id,
              v_credit_ledger.currency,
              v_target_total_reversal,
              v_already_reversed + v_reclaimable,
              v_target_total_reversal - (v_already_reversed + v_reclaimable),
              v_rev_ledger_id,
              'open',
              'wallet_credit_already_used_before_' || NEW.status,
              jsonb_build_object(
                'original_credit_ledger_id', v_credit_ledger.id,
                'provider_status', NEW.status
              )
            )
            ON CONFLICT (payment_domain, payment_id) DO UPDATE
              SET expected_reversal_cents = EXCLUDED.expected_reversal_cents,
                  reversed_cents = EXCLUDED.reversed_cents,
                  shortfall_cents = EXCLUDED.shortfall_cents,
                  reversal_ledger_id = COALESCE(EXCLUDED.reversal_ledger_id, public.patient_wallet_reversal_shortfalls.reversal_ledger_id),
                  reason = EXCLUDED.reason,
                  updated_at = pg_catalog.now();

            INSERT INTO public.admin_approval_decisions (
              domain, status, proposed_by, summary, risk_reason, impact_scope, payload
            ) VALUES (
              'money',
              'PENDING_HUMAN_APPROVAL',
              'system',
              'Reembolso/contracargo posterior a crédito en billetera ya utilizado',
              'El saldo disponible no alcanzó para revertir la totalidad del crédito acreditado; se registró faltante sin saldo negativo',
              'Billetera de paciente con faltante de reversa por reembolso externo',
              jsonb_build_object(
                'action_type', 'unattended_wallet_reversal_shortfall',
                'appointment_payment_id', NEW.id,
                'currency', v_credit_ledger.currency,
                'expected_reversal_cents', v_target_total_reversal,
                'reversed_cents', v_already_reversed + v_reclaimable,
                'shortfall_cents', v_target_total_reversal - (v_already_reversed + v_reclaimable),
                'provider_status', NEW.status
              )
            );
          END IF;
        END IF;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.reconcile_approved_appointment_pending_status()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.reconcile_approved_appointment_pending_status()
  TO service_role;

DROP TRIGGER IF EXISTS trg_reconcile_approved_appointment_pending_status
  ON public.appointment_payments;
CREATE TRIGGER trg_reconcile_approved_appointment_pending_status
AFTER INSERT OR UPDATE OF status, refunded_amount_cents ON public.appointment_payments
FOR EACH ROW
EXECUTE FUNCTION app_private.reconcile_approved_appointment_pending_status();

-- ---------------------------------------------------------------------------
-- 7. Retire legacy unit-credit trigger on scheduled appointments:
--    - Release any uncommitted wallet reservation when an appointment is cancelled.
--    - NEVER mint legacy unit patient_consultation_credits on cancelled/no_show;
--      unattended appointment credits flow exclusively through #1430 evidence
--      into public.credit_unattended_appointment_to_wallet() (monetary wallet).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.sync_consultation_credit_on_unattended_appointment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_res_id uuid;
BEGIN
  IF NEW.status::text NOT IN ('cancelled', 'no_show')
     OR OLD.status::text = NEW.status::text THEN
    RETURN NEW;
  END IF;

  IF NEW.status::text = 'cancelled' THEN
    FOR v_res_id IN
      SELECT r.id
      FROM public.patient_wallet_reservations r
      WHERE r.payment_domain = 'appointment'
        AND r.target_id = NEW.id
        AND r.status = 'reserved'
    LOOP
      PERFORM public.release_patient_wallet_reservation(v_res_id, 'appointment_cancelled');
    END LOOP;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.sync_consultation_credit_on_unattended_appointment()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.sync_consultation_credit_on_unattended_appointment()
  TO service_role;

COMMIT;
