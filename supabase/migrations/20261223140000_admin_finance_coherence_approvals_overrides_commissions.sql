-- Ref #1068: Admin finance coherence, versioned commission rules, authorization queue
-- lifecycle/SLA/effect tracking, audited manual overrides with dual-approval policy,
-- and explicit QA/test data isolation.
--
-- IMPORTANT: Additive & idempotent migration. Do not rewrite historical ledger rows.

BEGIN;

CREATE SCHEMA IF NOT EXISTS app_private;

-- ---------------------------------------------------------------------------
-- 1. Explicit QA/test data markers on financial & authorization entities
-- ---------------------------------------------------------------------------
ALTER TABLE public.appointment_payments
  ADD COLUMN IF NOT EXISTS is_test_data boolean NOT NULL DEFAULT false;

ALTER TABLE public.pharmacy_dispatch_payments
  ADD COLUMN IF NOT EXISTS is_test_data boolean NOT NULL DEFAULT false;

ALTER TABLE public.payment_ledger_entries
  ADD COLUMN IF NOT EXISTS is_test_data boolean NOT NULL DEFAULT false;

ALTER TABLE public.admin_approval_decisions
  ADD COLUMN IF NOT EXISTS is_test_data boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_appointment_payments_is_test_data
  ON public.appointment_payments (is_test_data, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pharmacy_dispatch_payments_is_test_data
  ON public.pharmacy_dispatch_payments (is_test_data, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_ledger_entries_is_test_data
  ON public.payment_ledger_entries (is_test_data, created_at DESC);

-- ---------------------------------------------------------------------------
-- 2. Versioned commission rules (effective-dated, append-only history)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.financial_commission_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version integer NOT NULL CHECK (version >= 1),
  country_code text NOT NULL CHECK (country_code IN ('AR', 'BR', 'ALL')),
  payment_domain text NOT NULL CHECK (payment_domain IN ('appointment', 'pharmacy_dispatch')),
  specialty text,
  doctor_id uuid REFERENCES public.doctors(id) ON DELETE RESTRICT,
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  commission_mode text NOT NULL CHECK (commission_mode IN ('percentage_bps', 'fixed_minor', 'disabled')),
  rate_bps integer NOT NULL DEFAULT 0 CHECK (rate_bps BETWEEN 0 AND 10000),
  fixed_minor integer NOT NULL DEFAULT 0 CHECK (fixed_minor >= 0),
  recognition_event text NOT NULL DEFAULT 'payment_confirmed'
    CHECK (recognition_event IN ('booking', 'payment_confirmed', 'appointment_completed')),
  reversal_policy text NOT NULL DEFAULT 'full_reversal_entry'
    CHECK (reversal_policy IN ('full_reversal_entry', 'proportional_adjustment')),
  effective_from timestamptz NOT NULL DEFAULT now(),
  effective_to timestamptz,
  commercial_decision_reason text NOT NULL CHECK (length(btrim(commercial_decision_reason)) >= 8),
  commercial_decision_ref text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (effective_to IS NULL OR effective_to > effective_from),
  CHECK (
    (commission_mode = 'disabled' AND rate_bps = 0 AND fixed_minor = 0)
    OR (commission_mode = 'percentage_bps' AND rate_bps > 0 AND fixed_minor = 0)
    OR (commission_mode = 'fixed_minor' AND fixed_minor > 0 AND rate_bps = 0)
  )
);

CREATE INDEX IF NOT EXISTS idx_financial_commission_rules_lookup
  ON public.financial_commission_rules (payment_domain, country_code, effective_from DESC)
  WHERE effective_to IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_financial_commission_rules_active_scope
  ON public.financial_commission_rules (
    payment_domain,
    country_code,
    COALESCE(specialty, ''),
    COALESCE(doctor_id, '00000000-0000-0000-0000-000000000000'::uuid)
  )
  WHERE effective_to IS NULL;

ALTER TABLE public.financial_commission_rules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.financial_commission_rules FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.financial_commission_rules TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.financial_commission_rules TO service_role;

DROP POLICY IF EXISTS "financial_commission_rules_select_admin_or_doctor" ON public.financial_commission_rules;
CREATE POLICY "financial_commission_rules_select_admin_or_doctor"
  ON public.financial_commission_rules
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles pr
      WHERE pr.user_id = (SELECT auth.uid())
        AND pr.active IS TRUE
        AND pr.role IN ('admin', 'platform_admin', 'organization_admin')
    )
    OR (
      doctor_id IS NULL
      AND EXISTS (
        SELECT 1 FROM public.doctors d
        WHERE d.user_id = (SELECT auth.uid())
      )
    )
    OR EXISTS (
      SELECT 1 FROM public.doctors d
      WHERE d.id = financial_commission_rules.doctor_id
        AND d.user_id = (SELECT auth.uid())
    )
  );

CREATE OR REPLACE FUNCTION app_private.guard_commission_rule_immutability()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'commission_rule_cannot_be_deleted' USING ERRCODE = '42501';
  END IF;

  -- Historical terms are immutable; only closing effective_to on an active rule is permitted.
  IF NEW.version IS DISTINCT FROM OLD.version
     OR NEW.country_code IS DISTINCT FROM OLD.country_code
     OR NEW.payment_domain IS DISTINCT FROM OLD.payment_domain
     OR NEW.specialty IS DISTINCT FROM OLD.specialty
     OR NEW.doctor_id IS DISTINCT FROM OLD.doctor_id
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.commission_mode IS DISTINCT FROM OLD.commission_mode
     OR NEW.rate_bps IS DISTINCT FROM OLD.rate_bps
     OR NEW.fixed_minor IS DISTINCT FROM OLD.fixed_minor
     OR NEW.recognition_event IS DISTINCT FROM OLD.recognition_event
     OR NEW.reversal_policy IS DISTINCT FROM OLD.reversal_policy
     OR NEW.effective_from IS DISTINCT FROM OLD.effective_from
     OR NEW.commercial_decision_reason IS DISTINCT FROM OLD.commercial_decision_reason
     OR OLD.effective_to IS NOT NULL THEN
    RAISE EXCEPTION 'commission_rule_version_immutable' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.guard_commission_rule_immutability()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_guard_commission_rule_immutability ON public.financial_commission_rules;
CREATE TRIGGER trg_guard_commission_rule_immutability
BEFORE UPDATE OR DELETE ON public.financial_commission_rules
FOR EACH ROW EXECUTE FUNCTION app_private.guard_commission_rule_immutability();

-- Seed baseline effective commission rules idempotently (no retroactive mutation).
INSERT INTO public.financial_commission_rules (
  version, country_code, payment_domain, currency,
  commission_mode, rate_bps, fixed_minor,
  recognition_event, reversal_policy,
  effective_from, commercial_decision_reason, commercial_decision_ref
)
SELECT
  1, 'AR', 'appointment', 'ARS',
  'percentage_bps', 1800, 0,
  'payment_confirmed', 'full_reversal_entry',
  '2026-01-01T00:00:00Z'::timestamptz,
  'Regla vigente de plataforma AutaMedica: 18% sobre consultas agendadas pagadas en ARS; revertida por asiento compensatorio ante reembolso.',
  'POLICY-COMM-AR-APT-V1'
WHERE NOT EXISTS (
  SELECT 1 FROM public.financial_commission_rules
  WHERE payment_domain = 'appointment' AND country_code = 'AR' AND specialty IS NULL AND doctor_id IS NULL
);

INSERT INTO public.financial_commission_rules (
  version, country_code, payment_domain, currency,
  commission_mode, rate_bps, fixed_minor,
  recognition_event, reversal_policy,
  effective_from, commercial_decision_reason, commercial_decision_ref
)
SELECT
  1, 'BR', 'appointment', 'BRL',
  'percentage_bps', 1800, 0,
  'payment_confirmed', 'full_reversal_entry',
  '2026-01-01T00:00:00Z'::timestamptz,
  'Regra vigente da plataforma AutaMedica: 18% sobre consultas agendadas pagas em BRL; estornada por lançamento compensatório em caso de reembolso.',
  'POLICY-COMM-BR-APT-V1'
WHERE NOT EXISTS (
  SELECT 1 FROM public.financial_commission_rules
  WHERE payment_domain = 'appointment' AND country_code = 'BR' AND specialty IS NULL AND doctor_id IS NULL
);

INSERT INTO public.financial_commission_rules (
  version, country_code, payment_domain, currency,
  commission_mode, rate_bps, fixed_minor,
  recognition_event, reversal_policy,
  effective_from, commercial_decision_reason, commercial_decision_ref
)
SELECT
  1, 'BR', 'pharmacy_dispatch', 'BRL',
  'disabled', 0, 0,
  'payment_confirmed', 'full_reversal_entry',
  '2026-01-01T00:00:00Z'::timestamptz,
  'Comissão percentual de plataforma desativada por decisão comercial em Farmácia Express BR: receita governada por tarifário fixo por país e comissão de canal (Jordan/parceiro) na primeira aquisição.',
  'POLICY-COMM-BR-PHARM-V1'
WHERE NOT EXISTS (
  SELECT 1 FROM public.financial_commission_rules
  WHERE payment_domain = 'pharmacy_dispatch' AND country_code = 'BR' AND specialty IS NULL AND doctor_id IS NULL
);

INSERT INTO public.financial_commission_rules (
  version, country_code, payment_domain, currency,
  commission_mode, rate_bps, fixed_minor,
  recognition_event, reversal_policy,
  effective_from, commercial_decision_reason, commercial_decision_ref
)
SELECT
  1, 'AR', 'pharmacy_dispatch', 'ARS',
  'disabled', 0, 0,
  'payment_confirmed', 'full_reversal_entry',
  '2026-01-01T00:00:00Z'::timestamptz,
  'Comisión porcentual de plataforma desactivada por decisión comercial en Farmacia Express AR: margen gobernado por tarifario fijo por país y comisión de canal cuando corresponde.',
  'POLICY-COMM-AR-PHARM-V1'
WHERE NOT EXISTS (
  SELECT 1 FROM public.financial_commission_rules
  WHERE payment_domain = 'pharmacy_dispatch' AND country_code = 'AR' AND specialty IS NULL AND doctor_id IS NULL
);

-- Service-role RPC to publish a new version of a commission rule without mutating past history.
CREATE OR REPLACE FUNCTION public.admin_publish_commission_rule(
  p_actor_id uuid,
  p_country_code text,
  p_payment_domain text,
  p_currency text,
  p_commission_mode text,
  p_rate_bps integer,
  p_fixed_minor integer,
  p_recognition_event text,
  p_reversal_policy text,
  p_commercial_decision_reason text,
  p_commercial_decision_ref text DEFAULT NULL,
  p_specialty text DEFAULT NULL,
  p_doctor_id uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_prev public.financial_commission_rules%ROWTYPE;
  v_next_version integer := 1;
  v_now timestamptz := now();
  v_created public.financial_commission_rules%ROWTYPE;
  v_clean_reason text := btrim(COALESCE(p_commercial_decision_reason, ''));
  v_clean_ref text := NULLIF(btrim(COALESCE(p_commercial_decision_ref, '')), '');
  v_clean_specialty text := NULLIF(btrim(COALESCE(p_specialty, '')), '');
BEGIN
  IF p_actor_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles pr
    WHERE pr.user_id = p_actor_id
      AND pr.active IS TRUE
      AND pr.role IN ('admin', 'platform_admin')
  ) THEN
    RAISE EXCEPTION 'active_platform_admin_required' USING ERRCODE = '42501';
  END IF;

  IF length(v_clean_reason) < 8 THEN
    RAISE EXCEPTION 'commission_rule_reason_required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_prev
  FROM public.financial_commission_rules r
  WHERE r.payment_domain = p_payment_domain
    AND r.country_code = p_country_code
    AND COALESCE(r.specialty, '') = COALESCE(v_clean_specialty, '')
    AND COALESCE(r.doctor_id, '00000000-0000-0000-0000-000000000000'::uuid)
        = COALESCE(p_doctor_id, '00000000-0000-0000-0000-000000000000'::uuid)
    AND r.effective_to IS NULL
  FOR UPDATE;

  IF FOUND THEN
    v_next_version := v_prev.version + 1;
    UPDATE public.financial_commission_rules
       SET effective_to = v_now
     WHERE id = v_prev.id;
  END IF;

  INSERT INTO public.financial_commission_rules (
    version, country_code, payment_domain, specialty, doctor_id, currency,
    commission_mode, rate_bps, fixed_minor, recognition_event, reversal_policy,
    effective_from, commercial_decision_reason, commercial_decision_ref, created_by
  ) VALUES (
    v_next_version, p_country_code, p_payment_domain, v_clean_specialty, p_doctor_id, upper(btrim(p_currency)),
    p_commission_mode, COALESCE(p_rate_bps, 0), COALESCE(p_fixed_minor, 0),
    COALESCE(p_recognition_event, 'payment_confirmed'),
    COALESCE(p_reversal_policy, 'full_reversal_entry'),
    v_now, v_clean_reason, v_clean_ref, p_actor_id
  )
  RETURNING * INTO v_created;

  INSERT INTO public.audit_logs (user_id, action, resource_type, resource_id, metadata)
  VALUES (
    p_actor_id,
    'financial_commission_rule_published',
    'financial_commission_rules',
    v_created.id,
    jsonb_build_object(
      'previous_rule_id', v_prev.id,
      'version', v_created.version,
      'country_code', v_created.country_code,
      'payment_domain', v_created.payment_domain,
      'currency', v_created.currency,
      'commission_mode', v_created.commission_mode,
      'rate_bps', v_created.rate_bps,
      'fixed_minor', v_created.fixed_minor,
      'commercial_decision_reason', v_created.commercial_decision_reason,
      'commercial_decision_ref', v_created.commercial_decision_ref
    )
  );

  RETURN to_jsonb(v_created);
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_publish_commission_rule(
  uuid, text, text, text, text, integer, integer, text, text, text, text, text, uuid
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_publish_commission_rule(
  uuid, text, text, text, text, integer, integer, text, text, text, text, text, uuid
) TO service_role;

-- ---------------------------------------------------------------------------
-- 3. Authorizations workflow hardening (5 states, SLA, owner, expiry, effect)
-- ---------------------------------------------------------------------------
ALTER TABLE public.admin_approval_decisions
  DROP CONSTRAINT IF EXISTS admin_approval_decisions_status_check;

ALTER TABLE public.admin_approval_decisions
  ADD CONSTRAINT admin_approval_decisions_status_check
  CHECK (status IN ('PENDING_HUMAN_APPROVAL', 'APPROVED', 'REJECTED', 'EXPIRED', 'REVOKED'));

ALTER TABLE public.admin_approval_decisions
  ADD COLUMN IF NOT EXISTS object_type text NOT NULL DEFAULT 'operation',
  ADD COLUMN IF NOT EXISTS object_id text,
  ADD COLUMN IF NOT EXISTS criteria text,
  ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS sla_due_at timestamptz,
  ADD COLUMN IF NOT EXISTS expiry_consequence text,
  ADD COLUMN IF NOT EXISTS effect_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS effect_summary text,
  ADD COLUMN IF NOT EXISTS effect_executed_at timestamptz,
  ADD COLUMN IF NOT EXISTS requester_notified_at timestamptz,
  ADD COLUMN IF NOT EXISTS requester_notification_note text,
  ADD COLUMN IF NOT EXISTS revoked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz,
  ADD COLUMN IF NOT EXISTS revoked_reason text,
  ADD COLUMN IF NOT EXISTS country_code text,
  ADD COLUMN IF NOT EXISTS currency text,
  ADD COLUMN IF NOT EXISTS amount_minor integer;

DO $approval_constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.admin_approval_decisions'::regclass
      AND conname = 'admin_approval_decisions_priority_check'
  ) THEN
    ALTER TABLE public.admin_approval_decisions
      ADD CONSTRAINT admin_approval_decisions_priority_check
      CHECK (priority IN ('low', 'normal', 'high', 'urgent'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.admin_approval_decisions'::regclass
      AND conname = 'admin_approval_decisions_effect_status_check'
  ) THEN
    ALTER TABLE public.admin_approval_decisions
      ADD CONSTRAINT admin_approval_decisions_effect_status_check
      CHECK (effect_status IN ('pending', 'executed', 'not_applicable', 'failed', 'expired_no_effect', 'revoked'));
  END IF;
END;
$approval_constraints$;

CREATE INDEX IF NOT EXISTS idx_admin_approval_decisions_queue
  ON public.admin_approval_decisions (status, priority, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_admin_approval_decisions_expires
  ON public.admin_approval_decisions (expires_at ASC)
  WHERE status = 'PENDING_HUMAN_APPROVAL' AND expires_at IS NOT NULL;

CREATE OR REPLACE FUNCTION public.expire_overdue_admin_approvals()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_expired_count integer := 0;
BEGIN
  UPDATE public.admin_approval_decisions
     SET status = 'EXPIRED',
         effect_status = 'expired_no_effect',
         effect_summary = COALESCE(
           expiry_consequence,
           'Authorization expired before admin review; no downstream action executed.'
         ),
         updated_at = now()
   WHERE status = 'PENDING_HUMAN_APPROVAL'
     AND expires_at IS NOT NULL
     AND expires_at <= now();

  GET DIAGNOSTICS v_expired_count = ROW_COUNT;
  RETURN v_expired_count;
END;
$function$;

REVOKE ALL ON FUNCTION public.expire_overdue_admin_approvals()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_overdue_admin_approvals()
  TO service_role;

-- ---------------------------------------------------------------------------
-- 4. Audited manual override registry + configurable dual-approval policies
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.financial_override_policies (
  currency text PRIMARY KEY CHECK (currency ~ '^[A-Z]{3}$'),
  dual_approval_threshold_minor integer NOT NULL CHECK (dual_approval_threshold_minor >= 0),
  allowed_roles text[] NOT NULL DEFAULT ARRAY['admin', 'platform_admin']::text[],
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  reason text NOT NULL DEFAULT 'Initial dual-approval governance policy'
);

ALTER TABLE public.financial_override_policies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.financial_override_policies FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.financial_override_policies TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.financial_override_policies TO service_role;

DROP POLICY IF EXISTS "financial_override_policies_select_admin" ON public.financial_override_policies;
CREATE POLICY "financial_override_policies_select_admin"
  ON public.financial_override_policies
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

INSERT INTO public.financial_override_policies (currency, dual_approval_threshold_minor, allowed_roles, reason)
VALUES
  ('BRL', 20000, ARRAY['admin', 'platform_admin'], 'Default dual-approval threshold for BRL overrides (R$ 200,00)'),
  ('ARS', 5000000, ARRAY['admin', 'platform_admin'], 'Default dual-approval threshold for ARS overrides (ARS 50.000,00)'),
  ('USD', 5000, ARRAY['admin', 'platform_admin'], 'Default dual-approval threshold for USD overrides (USD 50.00)')
ON CONFLICT (currency) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.financial_manual_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_domain text NOT NULL
    CHECK (target_domain IN ('pharmacy_dispatch_payment', 'appointment_payment', 'settlement', 'authorization')),
  target_id uuid NOT NULL,
  approval_decision_id uuid REFERENCES public.admin_approval_decisions(id) ON DELETE RESTRICT,
  ledger_entry_id uuid REFERENCES public.payment_ledger_entries(id) ON DELETE RESTRICT,
  country_code text CHECK (country_code IS NULL OR country_code IN ('AR', 'BR')),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  amount_minor integer NOT NULL DEFAULT 0 CHECK (amount_minor >= 0),
  before_state jsonb NOT NULL CHECK (jsonb_typeof(before_state) = 'object'),
  after_state jsonb NOT NULL CHECK (jsonb_typeof(after_state) = 'object'),
  reason_category text NOT NULL DEFAULT 'operational_exception'
    CHECK (reason_category IN (
      'webhook_delay', 'manual_pix_receipt', 'psp_timeout',
      'provider_mismatch', 'operational_exception', 'other'
    )),
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 10 AND 2000),
  evidence_reference text NOT NULL CHECK (length(btrim(evidence_reference)) BETWEEN 4 AND 300),
  requested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  approved_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  dual_approval_required boolean NOT NULL DEFAULT false,
  dual_approval_threshold_minor integer,
  status text NOT NULL DEFAULT 'applied'
    CHECK (status IN ('pending_second_approval', 'applied', 'rejected', 'expired')),
  is_test_data boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  applied_at timestamptz,
  CONSTRAINT financial_manual_overrides_dual_approval_distinct_actors
    CHECK (
      NOT dual_approval_required
      OR status <> 'applied'
      OR (approved_by IS NOT NULL AND approved_by <> requested_by)
    )
);

CREATE INDEX IF NOT EXISTS idx_financial_manual_overrides_created
  ON public.financial_manual_overrides (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_financial_manual_overrides_target
  ON public.financial_manual_overrides (target_domain, target_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_financial_manual_overrides_actor
  ON public.financial_manual_overrides (requested_by, created_at DESC);

ALTER TABLE public.financial_manual_overrides ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.financial_manual_overrides FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.financial_manual_overrides TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.financial_manual_overrides TO service_role;

DROP POLICY IF EXISTS "financial_manual_overrides_select_admin" ON public.financial_manual_overrides;
CREATE POLICY "financial_manual_overrides_select_admin"
  ON public.financial_manual_overrides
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

CREATE OR REPLACE FUNCTION app_private.guard_financial_manual_override_immutability()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'financial_manual_override_cannot_be_deleted' USING ERRCODE = '42501';
  END IF;

  IF OLD.status <> 'pending_second_approval' THEN
    RAISE EXCEPTION 'financial_manual_override_immutable_after_resolution' USING ERRCODE = '42501';
  END IF;

  IF NEW.target_domain IS DISTINCT FROM OLD.target_domain
     OR NEW.target_id IS DISTINCT FROM OLD.target_id
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.amount_minor IS DISTINCT FROM OLD.amount_minor
     OR NEW.before_state IS DISTINCT FROM OLD.before_state
     OR NEW.reason IS DISTINCT FROM OLD.reason
     OR NEW.evidence_reference IS DISTINCT FROM OLD.evidence_reference
     OR NEW.requested_by IS DISTINCT FROM OLD.requested_by
     OR NEW.dual_approval_required IS DISTINCT FROM OLD.dual_approval_required THEN
    RAISE EXCEPTION 'financial_manual_override_core_fields_immutable' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.guard_financial_manual_override_immutability()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_guard_financial_manual_override_immutability ON public.financial_manual_overrides;
CREATE TRIGGER trg_guard_financial_manual_override_immutability
BEFORE UPDATE OR DELETE ON public.financial_manual_overrides
FOR EACH ROW EXECUTE FUNCTION app_private.guard_financial_manual_override_immutability();

COMMENT ON TABLE public.financial_commission_rules IS
  'Effective-dated, immutable-version commission rules per country/domain/specialty/doctor contract.';
COMMENT ON TABLE public.financial_override_policies IS
  'Configurable dual-approval threshold policies per currency governed by admin/platform_admin.';
COMMENT ON TABLE public.financial_manual_overrides IS
  'Append-only audited registry of manual financial overrides with before/after snapshots and dual-approval enforcement.';

COMMIT;
