-- Guardia production remediation:
-- 1. Idempotently guarantee SECURITY DEFINER (locked search_path = '') on
--    public.set_jordan_br_dispatch_quote() and app_private.guard_jordan_br_referral()
--    so authenticated inserts into public.pharmacy_dispatch_requests never fail
--    with SQLSTATE 42501 while public.pharmacy_dispatch_pricing_configs stays
--    strictly revoked from anon/authenticated.
-- 2. Install an auditable, evidence-based, fail-closed care_country backfill
--    toolkit in app_private:
--      - Never infers care_country from timezone (default is Buenos Aires),
--        UI locale, phone prefix, or empty legacy ARS wallets.
--      - Never overwrites an already-set care_country.
--      - Never auto-assigns patients with conflicting (AR + BR) or zero evidence.
--      - Requires explicit operator invocation of
--        app_private.apply_patient_care_country_backfill(false) after inspecting
--        app_private.preview_patient_care_country_backfill().

CREATE OR REPLACE FUNCTION public.set_jordan_br_dispatch_quote()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_code text;
  v_active boolean;
  v_config public.pharmacy_dispatch_pricing_configs%ROWTYPE;
BEGIN
  IF NEW.care_country NOT IN ('BR','AR') THEN
    RAISE EXCEPTION 'pharmacy_dispatch_country_required' USING ERRCODE='23514';
  END IF;

  SELECT * INTO v_config
  FROM public.pharmacy_dispatch_pricing_configs
  WHERE country_code=NEW.care_country;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'pharmacy_dispatch_pricing_not_configured' USING ERRCODE='23514';
  END IF;

  IF NEW.referral_partner_id IS NOT NULL THEN
    SELECT p.code,p.active INTO v_code,v_active
    FROM public.commercial_referral_partners p
    WHERE p.id=NEW.referral_partner_id;
    IF NOT FOUND OR v_active IS DISTINCT FROM TRUE THEN
      RAISE EXCEPTION 'referral_partner_inactive_or_missing' USING ERRCODE='23514';
    END IF;
    IF v_code='JORDAN' AND NEW.tier_requested::text<>'general' THEN
      RAISE EXCEPTION 'jordan_general_consultation_only' USING ERRCODE='23514';
    END IF;
  END IF;

  IF NEW.price_minor IS NOT NULL AND NEW.price_minor<>v_config.consultation_price_minor THEN
    RAISE EXCEPTION 'pharmacy_consultation_quote_conflict' USING ERRCODE='23514';
  END IF;
  IF NEW.doctor_fee_minor IS NOT NULL AND NEW.doctor_fee_minor<>v_config.doctor_fee_minor THEN
    RAISE EXCEPTION 'pharmacy_doctor_fee_quote_conflict' USING ERRCODE='23514';
  END IF;

  NEW.currency:=v_config.currency;
  NEW.price_minor:=v_config.consultation_price_minor;
  NEW.doctor_fee_minor:=v_config.doctor_fee_minor;
  NEW.price_brl:=CASE WHEN NEW.care_country='BR' THEN v_config.consultation_price_minor::numeric/100 ELSE NULL END;
  NEW.doctor_fee_brl:=CASE WHEN NEW.care_country='BR' THEN v_config.doctor_fee_minor::numeric/100 ELSE NULL END;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION app_private.guard_jordan_br_referral()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_partner_code text; v_active boolean;
BEGIN
  IF NEW.referral_partner_id IS NULL THEN RETURN NEW; END IF;
  SELECT code,active INTO v_partner_code,v_active
  FROM public.commercial_referral_partners
  WHERE id=NEW.referral_partner_id;
  IF v_partner_code IS NULL OR v_active IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'referral_partner_inactive_or_missing' USING ERRCODE='23514';
  END IF;
  IF v_partner_code='JORDAN' AND (NEW.care_country NOT IN ('AR','BR') OR NEW.tier_requested::text<>'general') THEN
    RAISE EXCEPTION 'jordan_general_consultation_only' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_jordan_br_dispatch_quote() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_jordan_br_dispatch_quote() TO service_role;
REVOKE ALL ON FUNCTION app_private.guard_jordan_br_referral() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.guard_jordan_br_referral() TO service_role;

-- Strict Receita Federal modulo-11 Brazilian CPF check (weights 10..2 and 11..2).
CREATE OR REPLACE FUNCTION app_private.is_valid_brazilian_cpf(p_raw text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $function$
DECLARE
  v_digits text;
  v_sum integer;
  v_idx integer;
  v_rem integer;
  v_d1 integer;
  v_d2 integer;
BEGIN
  v_digits := regexp_replace(COALESCE(p_raw, ''), '\D', '', 'g');
  IF length(v_digits) <> 11 OR v_digits ~ '^(\d)\1{10}$' THEN
    RETURN false;
  END IF;

  v_sum := 0;
  FOR v_idx IN 1..9 LOOP
    v_sum := v_sum + substring(v_digits, v_idx, 1)::integer * (11 - v_idx);
  END LOOP;
  v_rem := (v_sum * 10) % 11;
  v_d1 := CASE WHEN v_rem = 10 THEN 0 ELSE v_rem END;
  IF v_d1 <> substring(v_digits, 10, 1)::integer THEN
    RETURN false;
  END IF;

  v_sum := 0;
  FOR v_idx IN 1..10 LOOP
    v_sum := v_sum + substring(v_digits, v_idx, 1)::integer * (12 - v_idx);
  END LOOP;
  v_rem := (v_sum * 10) % 11;
  v_d2 := CASE WHEN v_rem = 10 THEN 0 ELSE v_rem END;
  RETURN v_d2 = substring(v_digits, 11, 1)::integer;
END;
$function$;

CREATE TABLE IF NOT EXISTS app_private.patient_care_country_backfill_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL UNIQUE REFERENCES public.patients(id) ON DELETE CASCADE,
  previous_care_country text CHECK (previous_care_country IS NULL OR previous_care_country IN ('AR','BR')),
  applied_care_country text NOT NULL CHECK (applied_care_country IN ('AR','BR')),
  resolution_status text NOT NULL CHECK (resolution_status IN ('ready_ar','ready_br')),
  ar_sources text[] NOT NULL DEFAULT ARRAY[]::text[],
  br_sources text[] NOT NULL DEFAULT ARRAY[]::text[],
  applied_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE app_private.patient_care_country_backfill_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE app_private.patient_care_country_backfill_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE app_private.patient_care_country_backfill_audit TO service_role;

-- Classify every active patient strictly from verifiable clinical/document evidence.
-- Explicitly excludes timezone, UI locale, phone prefix, and zero-activity legacy wallets.
CREATE OR REPLACE FUNCTION app_private.classify_patient_care_country_candidates()
RETURNS TABLE (
  patient_id uuid,
  current_care_country text,
  proposed_care_country text,
  resolution_status text,
  ar_sources text[],
  br_sources text[]
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  WITH evidence AS (
    SELECT
      p.id AS patient_id,
      p.care_country AS current_care_country,
      ARRAY_REMOVE(ARRAY[
        CASE WHEN p.identity_status = 'verified_renaper'
               OR NULLIF(btrim(p.official_cuil), '') IS NOT NULL
             THEN 'patient_verified_renaper' END,
        CASE WHEN regexp_replace(COALESCE(p.cuil, ''), '\D', '', 'g') ~ '^[0-9]{11}$'
             THEN 'patient_cuil' END,
        CASE WHEN regexp_replace(COALESCE(p.dni, ''), '\D', '', 'g') ~ '^[0-9]{6,9}$'
             THEN 'patient_dni' END,
        CASE WHEN EXISTS (
               SELECT 1
               FROM public.pharmacy_dispatch_requests r
               WHERE (r.patient_id = p.id OR r.requested_by_user_id = p.user_id)
                 AND r.care_country = 'AR'
                 AND r.status <> 'cancelled'
             ) THEN 'dispatch_ar' END,
        CASE WHEN EXISTS (
               SELECT 1
               FROM public.prescriptions rx
               LEFT JOIN public.doctors d ON d.id = rx.doctor_id
               WHERE rx.patient_id = p.id
                 AND rx.status <> 'draft'
                 AND (rx.vendor_name ILIKE '%farmalink%' OR d.care_country = 'AR')
             ) THEN 'prescription_ar' END,
        CASE WHEN EXISTS (
               SELECT 1
               FROM public.appointments a
               JOIN public.doctors d ON d.id = a.doctor_id
               WHERE a.patient_id = p.id
                 AND a.status IN ('confirmed', 'in_progress', 'completed')
                 AND d.care_country = 'AR'
             ) THEN 'appointment_ar_doctor' END
      ], NULL) AS ar_sources,
      ARRAY_REMOVE(ARRAY[
        CASE WHEN app_private.is_valid_brazilian_cpf(p.cpf)
             THEN 'patient_cpf' END,
        CASE WHEN regexp_replace(COALESCE(p.cns, ''), '\D', '', 'g') ~ '^[0-9]{15}$'
             THEN 'patient_cns' END,
        CASE WHEN COALESCE(p.telemedicine_consent_version, '') ILIKE 'br-%'
             THEN 'patient_br_telemedicine_consent' END,
        CASE WHEN EXISTS (
               SELECT 1
               FROM public.patient_wallets w
               WHERE w.patient_id = p.id
                 AND upper(btrim(w.currency)) = 'BRL'
             ) THEN 'wallet_brl' END,
        CASE WHEN EXISTS (
               SELECT 1
               FROM public.pharmacy_dispatch_requests r
               WHERE (r.patient_id = p.id OR r.requested_by_user_id = p.user_id)
                 AND r.care_country = 'BR'
                 AND r.status <> 'cancelled'
             ) THEN 'dispatch_br' END,
        CASE WHEN EXISTS (
               SELECT 1
               FROM public.prescriptions rx
               LEFT JOIN public.doctors d ON d.id = rx.doctor_id
               WHERE rx.patient_id = p.id
                 AND rx.status <> 'draft'
                 AND (
                   rx.country_code = 'BR'
                   OR rx.vendor_name ILIKE '%memed%'
                   OR d.care_country = 'BR'
                 )
             ) THEN 'prescription_br' END,
        CASE WHEN EXISTS (
               SELECT 1
               FROM public.appointments a
               JOIN public.doctors d ON d.id = a.doctor_id
               WHERE a.patient_id = p.id
                 AND a.status IN ('confirmed', 'in_progress', 'completed')
                 AND d.care_country = 'BR'
             ) THEN 'appointment_br_doctor' END
      ], NULL) AS br_sources
    FROM public.patients p
    WHERE p.active IS TRUE
  )
  SELECT
    e.patient_id,
    e.current_care_country,
    CASE
      WHEN e.current_care_country IS NOT NULL THEN e.current_care_country
      WHEN cardinality(e.ar_sources) > 0 AND cardinality(e.br_sources) > 0 THEN NULL
      WHEN cardinality(e.ar_sources) > 0 THEN 'AR'
      WHEN cardinality(e.br_sources) > 0 THEN 'BR'
      ELSE NULL
    END AS proposed_care_country,
    CASE
      WHEN e.current_care_country IS NOT NULL THEN 'already_set'
      WHEN cardinality(e.ar_sources) > 0 AND cardinality(e.br_sources) > 0 THEN 'conflict_manual_review'
      WHEN cardinality(e.ar_sources) > 0 THEN 'ready_ar'
      WHEN cardinality(e.br_sources) > 0 THEN 'ready_br'
      ELSE 'unresolved_no_evidence'
    END AS resolution_status,
    e.ar_sources,
    e.br_sources
  FROM evidence e;
$function$;

CREATE OR REPLACE FUNCTION app_private.preview_patient_care_country_backfill()
RETURNS TABLE (
  resolution_status text,
  patient_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT c.resolution_status, count(*)::bigint AS patient_count
  FROM app_private.classify_patient_care_country_candidates() c
  GROUP BY c.resolution_status
  ORDER BY c.resolution_status;
$function$;

CREATE OR REPLACE FUNCTION app_private.apply_patient_care_country_backfill(
  p_dry_run boolean DEFAULT true
)
RETURNS TABLE (
  dry_run boolean,
  already_set_count bigint,
  ready_ar_count bigint,
  ready_br_count bigint,
  conflict_count bigint,
  unresolved_count bigint,
  updated_ar_count bigint,
  updated_br_count bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_already_set bigint := 0;
  v_ready_ar bigint := 0;
  v_ready_br bigint := 0;
  v_conflict bigint := 0;
  v_unresolved bigint := 0;
  v_updated_ar bigint := 0;
  v_updated_br bigint := 0;
BEGIN
  IF COALESCE(auth.jwt()->>'role', '') IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'care_country_backfill_service_only' USING ERRCODE = '42501';
  END IF;

  SELECT
    count(*) FILTER (WHERE c.resolution_status = 'already_set'),
    count(*) FILTER (WHERE c.resolution_status = 'ready_ar'),
    count(*) FILTER (WHERE c.resolution_status = 'ready_br'),
    count(*) FILTER (WHERE c.resolution_status = 'conflict_manual_review'),
    count(*) FILTER (WHERE c.resolution_status = 'unresolved_no_evidence')
  INTO v_already_set, v_ready_ar, v_ready_br, v_conflict, v_unresolved
  FROM app_private.classify_patient_care_country_candidates() c;

  IF NOT p_dry_run THEN
    WITH eligible AS (
      SELECT
        c.patient_id,
        c.proposed_care_country,
        c.resolution_status,
        c.ar_sources,
        c.br_sources
      FROM app_private.classify_patient_care_country_candidates() c
      WHERE c.current_care_country IS NULL
        AND c.resolution_status IN ('ready_ar', 'ready_br')
        AND c.proposed_care_country IN ('AR', 'BR')
    ),
    updated AS (
      UPDATE public.patients p
      SET care_country = e.proposed_care_country
      FROM eligible e
      WHERE p.id = e.patient_id
        AND p.active IS TRUE
        AND p.care_country IS NULL
      RETURNING p.id, p.care_country
    ),
    logged AS (
      INSERT INTO app_private.patient_care_country_backfill_audit (
        patient_id,
        previous_care_country,
        applied_care_country,
        resolution_status,
        ar_sources,
        br_sources
      )
      SELECT
        u.id,
        NULL,
        u.care_country,
        e.resolution_status,
        e.ar_sources,
        e.br_sources
      FROM updated u
      JOIN eligible e ON e.patient_id = u.id
      ON CONFLICT (patient_id) DO NOTHING
      RETURNING applied_care_country
    )
    SELECT
      count(*) FILTER (WHERE applied_care_country = 'AR'),
      count(*) FILTER (WHERE applied_care_country = 'BR')
    INTO v_updated_ar, v_updated_br
    FROM logged;
  END IF;

  RETURN QUERY
  SELECT
    p_dry_run,
    v_already_set,
    v_ready_ar,
    v_ready_br,
    v_conflict,
    v_unresolved,
    v_updated_ar,
    v_updated_br;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.is_valid_brazilian_cpf(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.is_valid_brazilian_cpf(text) TO service_role;
REVOKE ALL ON FUNCTION app_private.classify_patient_care_country_candidates() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.classify_patient_care_country_candidates() TO service_role;
REVOKE ALL ON FUNCTION app_private.preview_patient_care_country_backfill() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.preview_patient_care_country_backfill() TO service_role;
REVOKE ALL ON FUNCTION app_private.apply_patient_care_country_backfill(boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.apply_patient_care_country_backfill(boolean) TO service_role;
