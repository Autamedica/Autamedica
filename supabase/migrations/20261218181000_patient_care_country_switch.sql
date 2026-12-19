-- Patient-selected market. Identity, consent evidence and historic ledger/document
-- denominations belong to the person or the original encounter. Never infer a
-- switch (or a backfill) from a CPF, DNI, nationality, device locale or wallet.
BEGIN;

COMMENT ON COLUMN public.patients.care_country IS
  'Explicit current care market. Changes are owner-confirmed through set_my_care_country.';

-- Only a bounded, authenticated transition may change an existing selection.
-- Direct REST writes and unrelated security-definer routines retain their old guards.
CREATE OR REPLACE FUNCTION app_private.guard_patient_care_country()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.care_country IS NOT NULL
     AND NEW.care_country IS DISTINCT FROM OLD.care_country THEN
    IF current_user NOT IN ('postgres','supabase_admin')
       OR auth.role() IS DISTINCT FROM 'authenticated'
       OR auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM OLD.user_id
       OR NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.care_country IS NULL
       OR current_setting('autamedica.switch_patient', true) IS DISTINCT FROM OLD.id::text THEN
      RAISE EXCEPTION 'care_country_already_selected' USING ERRCODE='42501';
    END IF;
  END IF;
  IF NEW.care_country IS NOT NULL AND (TG_OP='INSERT' OR OLD.care_country IS NULL)
     AND auth.uid() IS DISTINCT FROM NEW.user_id
     AND NOT (current_user IN ('postgres','supabase_admin') AND auth.uid() IS NULL
       AND COALESCE(auth.jwt()->>'role','') NOT IN ('authenticated','anon'))
     AND COALESCE(auth.jwt()->>'role','') <> 'service_role'
     AND NOT public.is_system_admin() THEN
    RAISE EXCEPTION 'care_country_selection_owner_required' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.set_my_care_country(p_country text, p_expected_country text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
  patient uuid;
  previous text;
  confirmed text;
  previous_switch text;
BEGIN
  IF actor IS NULL OR auth.role() IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE='42501';
  END IF;
  IF p_country IS NULL OR p_country NOT IN ('AR','BR')
     OR (p_expected_country IS NOT NULL AND p_expected_country NOT IN ('AR','BR')) THEN
    RAISE EXCEPTION 'care_country_invalid' USING ERRCODE='22023';
  END IF;
  SELECT p.id, p.care_country INTO STRICT patient, previous
    FROM public.patients p JOIN public.profiles pr ON pr.user_id=p.user_id
    WHERE p.user_id=actor AND p.active IS TRUE
      AND pr.active IS TRUE AND pr.deleted_at IS NULL AND pr.role='patient'
    FOR UPDATE OF p;
  IF previous IS DISTINCT FROM p_expected_country THEN
    RAISE EXCEPTION 'care_country_changed' USING ERRCODE='40001';
  END IF;
  IF previous = p_country THEN RETURN previous; END IF;
  -- Keep a live visit (including its payment) in the market where it began.
  IF previous IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.pharmacy_dispatch_requests r
      WHERE r.patient_id=patient AND r.status IN ('pending_payment','searching','matched','in_call'))
    OR EXISTS (SELECT 1 FROM public.appointment_payments pay
      WHERE pay.patient_id=patient AND pay.status='pending' AND pay.checkout_url IS NOT NULL
        AND EXISTS (SELECT 1 FROM public.appointments a WHERE a.id=pay.appointment_id
          AND a.deleted_at IS NULL AND a.status='payment_pending' AND a.start_time>now()))
    OR EXISTS (SELECT 1 FROM public.appointments a
      WHERE a.patient_id=patient AND a.deleted_at IS NULL AND a.status='in_progress')
  ) THEN
    RAISE EXCEPTION 'care_country_visit_active' USING ERRCODE='55000';
  END IF;
  -- Scope the marker to this UPDATE without requiring a custom function SET
  -- at migration time. An exception rolls back both the update and SET LOCAL.
  previous_switch := current_setting('autamedica.switch_patient', true);
  PERFORM set_config('autamedica.switch_patient',patient::text,true);
  UPDATE public.patients SET care_country=p_country
    WHERE id=patient AND user_id=actor AND active IS TRUE
    RETURNING care_country INTO STRICT confirmed;
  PERFORM set_config('autamedica.switch_patient',coalesce(previous_switch, ''),true);
  RETURN confirmed;
END;
$$;
REVOKE ALL ON FUNCTION public.set_my_care_country(text,text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.set_my_care_country(text,text) TO authenticated;

-- Serialize a clinical write with a concurrent country change. The existing
-- document triggers separately compare country_code for prescriptions and certificates.
CREATE OR REPLACE FUNCTION app_private.assert_care_country_pair(p_patient_id uuid,p_doctor_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE patient_country text; doctor_country text;
BEGIN
  SELECT care_country INTO patient_country FROM public.patients
    WHERE id=p_patient_id AND active IS TRUE FOR SHARE;
  SELECT care_country INTO doctor_country FROM public.doctors
    WHERE id=p_doctor_id AND active IS TRUE;
  IF patient_country IS NULL OR doctor_country IS DISTINCT FROM patient_country THEN
    RAISE EXCEPTION 'care_country_mismatch_or_unset' USING ERRCODE='42501';
  END IF;
  RETURN patient_country;
END;
$$;

-- The directory and availability RPCs already filter by viewer_care_country().
-- Apply the same clinical eligibility test to direct schedule and specialty reads.
CREATE OR REPLACE FUNCTION app_private.can_view_country_doctor(p_doctor_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.doctors d WHERE d.id=p_doctor_id AND (
      d.user_id=auth.uid() OR public.is_system_admin() OR
      (d.active IS TRUE AND d.care_country=app_private.viewer_care_country()
        AND app_private.is_doctor_dispatch_approved(d.id))
    )
  );
$$;

-- Service-backed search cannot rely on authenticated RLS. Reuse #1118's
-- eligibility decision in one batch, including for specialty suggestions.
CREATE FUNCTION public.admin_approved_market_doctors(p_country text)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT ARRAY(SELECT d.id FROM public.doctors d
    WHERE d.active IS TRUE AND d.care_country=p_country AND p_country IN ('AR','BR')
      AND app_private.is_doctor_dispatch_approved(d.id));
$$;
REVOKE ALL ON FUNCTION public.admin_approved_market_doctors(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_approved_market_doctors(text) TO service_role;

CREATE FUNCTION app_private.doctor_in_viewer_country(p_doctor_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT p_doctor_id IS NULL OR EXISTS (
    SELECT 1 FROM public.doctors d
    WHERE d.id=p_doctor_id AND d.care_country=app_private.viewer_care_country()
  );
$$;
REVOKE ALL ON FUNCTION app_private.doctor_in_viewer_country(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.doctor_in_viewer_country(uuid)
  TO authenticated, service_role;

CREATE POLICY patient_country_specialties ON public.doctor_specialties AS RESTRICTIVE
  FOR SELECT TO authenticated USING (app_private.can_view_country_doctor(doctor_id));
CREATE POLICY patient_country_specialties_anon ON public.doctor_specialties AS RESTRICTIVE
  FOR SELECT TO anon USING (false);
CREATE POLICY patient_country_duty ON public.doctor_duty_status AS RESTRICTIVE
  FOR SELECT TO authenticated USING (app_private.can_view_country_doctor(doctor_id));
CREATE POLICY patient_country_duty_anon ON public.doctor_duty_status AS RESTRICTIVE
  FOR SELECT TO anon USING (false);
CREATE POLICY patient_country_appointment ON public.appointments AS RESTRICTIVE
  FOR INSERT TO authenticated WITH CHECK (
    (NOT public.is_doctor() OR public.is_clinically_approved_doctor()) AND (
      NOT public.is_patient() OR app_private.can_view_country_doctor(doctor_id)
    )
  );

-- Limit the patient-facing read paths as well as new bookings. Historic rows
-- remain intact and are available again when the patient returns to that country.
CREATE POLICY patient_market_agenda ON public.appointments AS RESTRICTIVE
  FOR SELECT TO authenticated USING (
    (NOT public.is_doctor() OR public.is_clinically_authorized_doctor_read_for_patient(patient_id)) AND (
      NOT public.is_patient() OR app_private.doctor_in_viewer_country(doctor_id)
    )
  );
CREATE POLICY patient_market_dispatch ON public.pharmacy_dispatch_requests AS RESTRICTIVE
  FOR SELECT TO authenticated USING (
    (NOT public.is_doctor() OR public.is_clinically_authorized_doctor_read_for_patient(patient_id)) AND (
      NOT public.is_patient() OR care_country=app_private.viewer_care_country()
    )
  );
CREATE POLICY patient_market_prescriptions ON public.prescriptions AS RESTRICTIVE
  FOR SELECT TO authenticated USING (
    (NOT public.is_doctor() OR public.is_clinically_authorized_doctor_read_for_patient(patient_id)) AND (
      NOT public.is_patient() OR country_code=app_private.viewer_care_country()
    )
  );
CREATE POLICY patient_market_certificates ON public.medical_certificates AS RESTRICTIVE
  FOR SELECT TO authenticated USING (
    (NOT public.is_doctor() OR public.is_clinically_authorized_doctor_read_for_patient(patient_id)) AND (
      NOT public.is_patient() OR country_code=app_private.viewer_care_country()
    )
  );
CREATE POLICY patient_market_orders ON public.medical_orders AS RESTRICTIVE
  FOR SELECT TO authenticated USING (
    (NOT public.is_doctor() OR public.is_clinically_authorized_doctor_read_for_patient(patient_id)) AND (
      NOT public.is_patient() OR app_private.doctor_in_viewer_country(doctor_id)
    )
  );

-- This provider feed bypasses table RLS and belongs exclusively to BR.
CREATE OR REPLACE FUNCTION public.patient_memed_prescriptions_get()
RETURNS TABLE (
  id uuid,
  doctor_id uuid,
  patient_id uuid,
  memed_id text,
  status text,
  provider_data jsonb,
  digital_link_data jsonb,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT mp.id, mp.doctor_id, mp.patient_id, mp.memed_id, mp.status,
         mp.provider_data, mp.digital_link_data, mp.created_at
  FROM public.memed_prescriptions mp
  WHERE mp.patient_id = (
    SELECT p.id FROM public.patients p
    WHERE p.user_id = auth.uid() AND p.active IS TRUE AND p.care_country = 'BR'
    LIMIT 1
  )
    AND mp.status <> 'deleted'
  ORDER BY mp.created_at DESC;
$function$;

-- Never reinterpret a wallet, including during refunds or reconciliation.
-- A patient without a market must select one before opening a new wallet.
CREATE OR REPLACE FUNCTION public.ensure_patient_wallet(p_patient_id uuid)
RETURNS public.patient_wallets LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  wallet public.patient_wallets;
  denomination text;
BEGIN
  IF p_patient_id IS NULL THEN RAISE EXCEPTION 'patient_id_required'; END IF;
  SELECT * INTO wallet FROM public.patient_wallets WHERE patient_id=p_patient_id;
  IF FOUND THEN RETURN wallet; END IF;
  SELECT CASE care_country WHEN 'AR' THEN 'ARS' WHEN 'BR' THEN 'BRL' END
    INTO denomination FROM public.patients WHERE id=p_patient_id AND active IS TRUE FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'patient_not_found'; END IF;
  IF denomination IS NULL THEN RAISE EXCEPTION 'billing_currency_unresolved'; END IF;
  INSERT INTO public.patient_wallets(patient_id,currency) VALUES (p_patient_id,denomination)
    ON CONFLICT (patient_id) DO NOTHING;
  SELECT * INTO STRICT wallet FROM public.patient_wallets WHERE patient_id=p_patient_id;
  IF wallet.currency IS DISTINCT FROM denomination THEN RAISE EXCEPTION 'billing_currency_conflict'; END IF;
  RETURN wallet;
END;
$$;

-- Top-up clients can open a ledger directly. Serialize that path too.
CREATE FUNCTION app_private.guard_new_wallet_market()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE denomination text;
BEGIN
  SELECT CASE care_country WHEN 'AR' THEN 'ARS' WHEN 'BR' THEN 'BRL' END
    INTO denomination FROM public.patients WHERE id=NEW.patient_id AND active IS TRUE FOR SHARE;
  IF denomination IS NULL OR NEW.currency IS DISTINCT FROM denomination THEN
    RAISE EXCEPTION 'billing_currency_conflict' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION app_private.guard_new_wallet_market() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER trg_new_wallet_market BEFORE INSERT ON public.patient_wallets
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_new_wallet_market();

-- Also enforced for privileged API clients and wallet payments. Historical
-- refunds/cancellations don't open a new visit or change denominations.
CREATE FUNCTION app_private.guard_appointment_payment_market()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE country text;
BEGIN
  IF TG_OP='UPDATE' THEN
    IF (NEW.appointment_id,NEW.patient_id,NEW.doctor_id,NEW.currency)
       IS DISTINCT FROM (OLD.appointment_id,OLD.patient_id,OLD.doctor_id,OLD.currency) THEN
      RAISE EXCEPTION 'billing_currency_conflict' USING ERRCODE='42501';
    END IF;
    IF NEW.status IS NOT DISTINCT FROM OLD.status OR NEW.status IN ('cancelled','refunded','rejected') THEN
      RETURN NEW;
    END IF;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.appointments a WHERE a.id=NEW.appointment_id
      AND a.doctor_id=NEW.doctor_id AND a.patient_id=NEW.patient_id AND a.deleted_at IS NULL) THEN
    RAISE EXCEPTION 'appointment_payment_identity_mismatch' USING ERRCODE='42501';
  END IF;
  country := app_private.assert_care_country_pair(NEW.patient_id,NEW.doctor_id);
  IF NEW.currency IS DISTINCT FROM (CASE country WHEN 'AR' THEN 'ARS' WHEN 'BR' THEN 'BRL' END) THEN
    RAISE EXCEPTION 'billing_currency_conflict' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION app_private.guard_appointment_payment_market() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER trg_appointment_payment_market BEFORE INSERT OR UPDATE ON public.appointment_payments
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_appointment_payment_market();

-- Quotes are filled by the existing pricing trigger. Check the resulting row,
-- including authenticated direct inserts, and lock the same patient as the switch.
CREATE FUNCTION app_private.guard_dispatch_market()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE market text;
BEGIN
  IF TG_WHEN='BEFORE' THEN
    -- Reject a forged denomination before the pricing trigger overwrites it.
    IF NEW.currency IS NOT NULL AND NEW.currency IS DISTINCT FROM
       (CASE NEW.care_country WHEN 'AR' THEN 'ARS' WHEN 'BR' THEN 'BRL' END) THEN
      RAISE EXCEPTION 'billing_currency_conflict' USING ERRCODE='42501';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.patient_id IS NOT NULL THEN
    SELECT care_country INTO market FROM public.patients
      WHERE id=NEW.patient_id AND active IS TRUE FOR SHARE;
    IF market IS DISTINCT FROM NEW.care_country THEN
      RAISE EXCEPTION 'care_country_dispatch_mismatch' USING ERRCODE='42501';
    END IF;
  END IF;
  IF NEW.care_country IS NULL OR NEW.currency IS DISTINCT FROM
     (CASE NEW.care_country WHEN 'AR' THEN 'ARS' WHEN 'BR' THEN 'BRL' END) THEN
    RAISE EXCEPTION 'billing_currency_conflict' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION app_private.guard_dispatch_market() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER aa_dispatch_input_market BEFORE INSERT OR UPDATE OF currency
  ON public.pharmacy_dispatch_requests FOR EACH ROW EXECUTE FUNCTION app_private.guard_dispatch_market();
CREATE TRIGGER trg_dispatch_checked_market AFTER INSERT OR UPDATE OF patient_id,care_country,currency
  ON public.pharmacy_dispatch_requests FOR EACH ROW EXECUTE FUNCTION app_private.guard_dispatch_market();

-- A service-side checkout must match the quote frozen on this exact request.
CREATE FUNCTION app_private.guard_dispatch_payment_market()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.pharmacy_dispatch_requests r
    WHERE r.id=NEW.dispatch_request_id AND r.currency=NEW.currency
      AND r.price_minor=NEW.amount_minor
      AND NEW.currency=CASE r.care_country WHEN 'BR' THEN 'BRL' WHEN 'AR' THEN 'ARS' END
  ) THEN
    RAISE EXCEPTION 'billing_currency_conflict' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION app_private.guard_dispatch_payment_market() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER trg_dispatch_payment_market BEFORE INSERT OR UPDATE OF dispatch_request_id,currency,amount_minor
  ON public.pharmacy_dispatch_payments FOR EACH ROW EXECUTE FUNCTION app_private.guard_dispatch_payment_market();

COMMIT;
