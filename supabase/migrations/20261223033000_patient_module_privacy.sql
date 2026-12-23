-- Ref #1062. Reuse signed consent history and the existing clinical records.
-- Requests and moderation actions have no prior durable store. Both are private.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE public.patient_data_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('export', 'correction', 'deletion')),
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'reviewing', 'completed', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  due_at timestamptz,
  CHECK (due_at IS NULL OR due_at >= created_at)
);
CREATE INDEX patient_request_history ON public.patient_data_requests(patient_id, created_at DESC);
CREATE UNIQUE INDEX patient_open_request ON public.patient_data_requests(patient_id, kind)
  WHERE status IN ('received', 'reviewing');
CREATE TRIGGER touch_patient_request BEFORE UPDATE ON public.patient_data_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.community_safety_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('block', 'report')),
  post_id uuid NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  comment_id uuid REFERENCES public.community_post_comments(id) ON DELETE CASCADE,
  target_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reason text CHECK (reason IN ('privacy', 'harassment', 'sales', 'diagnosis', 'other')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'removed', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  due_at timestamptz,
  CHECK ((action = 'block' AND reason IS NULL) OR (action = 'report' AND reason IS NOT NULL))
);
CREATE INDEX community_report_target ON public.community_safety_actions(post_id, comment_id);
CREATE UNIQUE INDEX community_one_block ON public.community_safety_actions(reporter_id, target_user_id)
  WHERE action = 'block' AND status = 'open';
CREATE UNIQUE INDEX community_one_open_report ON public.community_safety_actions(reporter_id, coalesce(comment_id, post_id))
  WHERE action = 'report' AND status IN ('open', 'reviewing');
CREATE TRIGGER touch_community_action BEFORE UPDATE ON public.community_safety_actions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.patient_data_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_safety_actions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.patient_data_requests, public.community_safety_actions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.patient_data_requests, public.community_safety_actions TO service_role;

-- The existing sign endpoint only accepts the original clinical types. Portal
-- grants must come from the versioned endpoint, never a client-supplied template.
ALTER TABLE public.informed_consents DROP CONSTRAINT IF EXISTS informed_consents_consent_type_check;
ALTER TABLE public.informed_consents ADD CONSTRAINT informed_consents_consent_type_check CHECK (
  consent_type IN ('general', 'psychiatry_controlled', 'telemedicine',
    'data_sharing_insurance', 'data_sharing_anmat', 'portal_community',
    'portal_identity', 'portal_communications', 'portal_prevention', 'portal_mental',
    'portal_reproductive', 'portal_voice')
);
CREATE UNIQUE INDEX patient_active_portal_consent ON public.informed_consents(patient_id, consent_type)
  WHERE revoked_at IS NULL AND left(consent_type, 7) = 'portal_';

CREATE FUNCTION app_private.patient_permitted(p_patient_id uuid, p_scope text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.informed_consents c
    WHERE c.patient_id = p_patient_id AND c.consent_type = 'portal_' || p_scope
      AND c.template_version = 'portal-1' AND c.revoked_at IS NULL
      AND (c.expires_at IS NULL OR c.expires_at > now())
      AND c.accepted_sections ->> 0 IN ('es', 'pt')
  );
$$;
REVOKE ALL ON FUNCTION app_private.patient_permitted(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.set_patient_portal_consent(
  p_user_id uuid, p_scope text, p_granted boolean, p_locale text, p_version text, p_text text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_patient uuid;
  v_type text := 'portal_' || p_scope;
  v_signed_at timestamptz := clock_timestamp();
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' OR p_scope NOT IN
    ('community', 'identity', 'communications', 'prevention', 'mental', 'reproductive', 'voice')
    OR p_locale NOT IN ('es', 'pt') OR p_version <> 'portal-1' OR nullif(btrim(p_text),'') IS NULL
    OR p_granted IS NULL THEN
    RAISE EXCEPTION 'invalid_choice' USING ERRCODE = '42501';
  END IF;
  SELECT p.id INTO STRICT v_patient
  FROM public.patients p JOIN public.profiles pr ON pr.user_id = p.user_id
  WHERE p.user_id = p_user_id AND p.active AND pr.active AND pr.role = 'patient'
    AND pr.deleted_at IS NULL FOR UPDATE OF p;

  UPDATE public.informed_consents SET revoked_at = v_signed_at,
    revoked_reason = CASE WHEN p_granted THEN 'renewed' ELSE 'patient_withdrawal' END
  WHERE patient_id = v_patient AND revoked_at IS NULL
    AND (consent_type = v_type OR (p_scope = 'community' AND NOT p_granted
      AND consent_type IN ('portal_communications', 'portal_identity')));

  IF p_granted THEN
    INSERT INTO public.informed_consents (
      patient_id, consent_type, template_version, signed_at, accepted_sections, signature_hash
    ) VALUES (
      v_patient, v_type, p_version, v_signed_at, jsonb_build_array(p_locale, p_text),
      encode(sha256(convert_to(jsonb_build_array(v_patient, v_type, p_version, p_locale, p_text, v_signed_at)::text, 'UTF8')), 'hex')
    );
  ELSIF p_scope IN ('identity', 'community') THEN
    -- Revocation affects existing snapshots too. A later opt-in never renames old posts.
    UPDATE public.community_posts SET author_display_name = NULL, is_anonymous = true
      WHERE author_id = v_patient AND NOT is_anonymous;
    UPDATE public.community_post_comments SET author_display_name = NULL, is_anonymous = true
      WHERE author_id = v_patient AND NOT is_anonymous;
  END IF;
  INSERT INTO public.audit_logs(user_id, action, resource_type, resource_id)
  VALUES (p_user_id, CASE WHEN p_granted THEN 'grant' ELSE 'revoke' END, 'portal_consent', v_patient);
END;
$$;
REVOKE ALL ON FUNCTION public.set_patient_portal_consent(uuid,text,boolean,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_patient_portal_consent(uuid,text,boolean,text,text,text) TO service_role;

CREATE FUNCTION public.patient_access_activity(p_user_id uuid)
RETURNS TABLE(started_at timestamptz, last_active timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT s.created_at, coalesce(s.refreshed_at::timestamptz, s.updated_at, s.created_at)
  FROM auth.sessions s
  WHERE auth.role() = 'service_role' AND s.user_id = p_user_id
    AND (s.not_after IS NULL OR s.not_after > now())
  ORDER BY s.created_at DESC;
$$;
REVOKE ALL ON FUNCTION public.patient_access_activity(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.patient_access_activity(uuid) TO service_role;

-- Restrict even if another permissive policy is added later. Retain existing MFA policies.
CREATE FUNCTION app_private.portal_owner(p_patient uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.patients p JOIN public.profiles pr ON pr.user_id = p.user_id
    WHERE p.id = p_patient AND p.user_id = auth.uid() AND p.active
      AND pr.active AND pr.deleted_at IS NULL AND pr.role = 'patient'
  );
$$;
REVOKE ALL ON FUNCTION app_private.portal_owner(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.portal_owner(uuid) TO authenticated;

CREATE POLICY active_intake_owner ON public.psychiatry_intakes AS RESTRICTIVE
  FOR ALL TO authenticated USING (app_private.portal_owner(patient_id))
  WITH CHECK (app_private.portal_owner(patient_id));
CREATE POLICY active_section_owner ON public.psychiatry_intake_sections AS RESTRICTIVE
  FOR ALL TO authenticated USING (EXISTS (
    SELECT 1 FROM public.psychiatry_intakes i WHERE i.id = intake_id AND app_private.portal_owner(i.patient_id)
  ));
CREATE POLICY active_screening_owner ON public.patient_screenings AS RESTRICTIVE
  FOR ALL TO authenticated USING (app_private.portal_owner(patient_id))
  WITH CHECK (app_private.portal_owner(patient_id));

CREATE FUNCTION app_private.portal_clinical_access(p_patient uuid, p_scope text, p_assignment uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.doctors d
    JOIN public.patients p ON p.id = p_patient AND p.active AND p.care_country = d.care_country
    WHERE d.user_id = auth.uid() AND app_private.is_doctor_dispatch_approved(d.id)
      AND app_private.patient_permitted(p_patient, p_scope)
      AND (
        (p_scope = 'mental' AND (p_assignment IS NULL OR p_assignment = d.id) AND EXISTS (
          SELECT 1 FROM public.appointments a
          WHERE a.patient_id = p.id AND a.doctor_id = d.id AND a.status IN ('confirmed', 'in_progress')
            AND a.deleted_at IS NULL
        )) OR
        (p_scope = 'reproductive' AND EXISTS (
          SELECT 1 FROM public.reproductive_health_specialists rs
          WHERE rs.id = p_assignment AND rs.doctor_id = d.id
        ))
      )
  );
$$;
REVOKE ALL ON FUNCTION app_private.portal_clinical_access(uuid,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.portal_clinical_access(uuid,text,uuid) TO authenticated;

ALTER POLICY doctors_view_patient_clinical_states ON public.clinical_case_states TO authenticated
  USING (
    (NOT public.is_doctor() OR public.is_system_admin() OR (SELECT public.is_clinically_authorized_doctor_read_for_patient(patient_id)))
    AND app_private.portal_clinical_access(patient_id, 'mental', assigned_doctor_id)
  );
CREATE POLICY private_clinical_state ON public.clinical_case_states AS RESTRICTIVE
  FOR SELECT TO authenticated USING (
    (NOT public.is_doctor() OR public.is_system_admin() OR (SELECT public.is_clinically_authorized_doctor_read_for_patient(patient_id)))
    AND (
      app_private.portal_owner(patient_id)
      OR app_private.portal_clinical_access(patient_id, 'mental', assigned_doctor_id)
    )
  );
CREATE POLICY own_clinical_state_insert ON public.clinical_case_states AS RESTRICTIVE
  FOR INSERT TO authenticated WITH CHECK (
    (NOT public.is_doctor() OR public.is_system_admin() OR (SELECT public.is_clinically_approved_doctor()))
    AND app_private.portal_owner(patient_id)
    AND EXISTS (SELECT 1 FROM public.psychiatry_intakes i WHERE i.id = case_id AND i.patient_id = clinical_case_states.patient_id)
  );
CREATE POLICY own_clinical_state_update ON public.clinical_case_states AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (
    (NOT public.is_doctor() OR public.is_system_admin() OR (SELECT public.is_clinically_approved_doctor()))
    AND app_private.portal_owner(patient_id)
  )
  WITH CHECK (
    (NOT public.is_doctor() OR public.is_system_admin() OR (SELECT public.is_clinically_approved_doctor()))
    AND app_private.portal_owner(patient_id)
    AND EXISTS (SELECT 1 FROM public.psychiatry_intakes i WHERE i.id = case_id AND i.patient_id = clinical_case_states.patient_id)
  );

-- Also protects service-role upserts keyed only by case_id from reassigning an existing row.
CREATE FUNCTION app_private.guard_patient_case_owner() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF OLD.patient_id IS DISTINCT FROM NEW.patient_id OR OLD.case_id IS DISTINCT FROM NEW.case_id THEN
    RAISE EXCEPTION 'case_owner_mismatch' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION app_private.guard_patient_case_owner() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_patient_case_owner BEFORE UPDATE OF patient_id, case_id ON public.clinical_case_states
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_patient_case_owner();

CREATE POLICY authorized_reproductive_professional ON public.reproductive_health_appointments
  FOR SELECT TO authenticated USING (status IN ('confirmed','in_progress')
    AND app_private.portal_clinical_access(patient_id, 'reproductive', specialist_id));
CREATE POLICY private_reproductive_appointment ON public.reproductive_health_appointments AS RESTRICTIVE
  FOR SELECT TO authenticated USING (app_private.portal_owner(patient_id) OR
    (status IN ('confirmed','in_progress') AND app_private.portal_clinical_access(patient_id, 'reproductive', specialist_id)));
CREATE POLICY reproductive_appointment_patient_insert ON public.reproductive_health_appointments AS RESTRICTIVE
  FOR INSERT TO authenticated WITH CHECK (app_private.portal_owner(patient_id));
CREATE POLICY reproductive_appointment_patient_update ON public.reproductive_health_appointments AS RESTRICTIVE
  FOR UPDATE TO authenticated USING (app_private.portal_owner(patient_id)) WITH CHECK (app_private.portal_owner(patient_id));

-- Reproductive health specialists: enforce country isolation, dispatch approval,
-- and fix the broken legacy self-update policy that compared auth.uid() to doctor_id.
CREATE POLICY country_approved_reproductive_specialists ON public.reproductive_health_specialists AS RESTRICTIVE
  FOR SELECT TO authenticated USING (
    app_private.can_view_country_doctor(doctor_id)
    AND app_private.is_doctor_dispatch_approved(doctor_id)
  );

DROP POLICY IF EXISTS "Specialists can update their own profile" ON public.reproductive_health_specialists;
CREATE POLICY "Specialists can update their own profile" ON public.reproductive_health_specialists
  FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.doctors d
    WHERE d.id = reproductive_health_specialists.doctor_id
      AND d.user_id = auth.uid() AND d.active
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.doctors d
    WHERE d.id = reproductive_health_specialists.doctor_id
      AND d.user_id = auth.uid() AND d.active
  ));

-- Community: enforce consent, identity disclosure, blocking, and verified doctors.
CREATE FUNCTION app_private.community_author_blocked(p_author_patient_id uuid, p_author_doctor_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.patients viewer
    JOIN public.community_safety_actions b
      ON b.reporter_id = viewer.id
     AND b.action = 'block'
     AND b.status = 'open'
    WHERE viewer.user_id = auth.uid()
      AND viewer.active
      AND (
        (p_author_patient_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.patients target_p
          WHERE target_p.id = p_author_patient_id AND target_p.user_id = b.target_user_id
        ))
        OR (p_author_doctor_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.doctors target_d
          WHERE target_d.id = p_author_doctor_id AND target_d.user_id = b.target_user_id
        ))
      )
  );
$$;
REVOKE ALL ON FUNCTION app_private.community_author_blocked(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.community_author_blocked(uuid, uuid) TO authenticated;

CREATE FUNCTION app_private.community_author_visible(p_author_patient_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p_author_patient_id IS NULL
    OR app_private.portal_owner(p_author_patient_id)
    OR app_private.patient_permitted(p_author_patient_id, 'community');
$$;
REVOKE ALL ON FUNCTION app_private.community_author_visible(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.community_author_visible(uuid) TO authenticated;

CREATE POLICY community_posts_privacy_select ON public.community_posts AS RESTRICTIVE
  FOR SELECT TO authenticated USING (
    NOT app_private.community_author_blocked(author_id, NULL)
    AND app_private.community_author_visible(author_id)
  );

CREATE POLICY community_posts_consent_insert ON public.community_posts AS RESTRICTIVE
  FOR INSERT TO authenticated WITH CHECK (
    app_private.portal_owner(author_id)
    AND app_private.patient_permitted(author_id, 'community')
    AND (is_anonymous OR app_private.patient_permitted(author_id, 'identity'))
  );

CREATE POLICY community_posts_consent_update ON public.community_posts AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (app_private.portal_owner(author_id))
  WITH CHECK (
    app_private.portal_owner(author_id)
    AND (
      deleted_at IS NOT NULL
      OR (
        app_private.patient_permitted(author_id, 'community')
        AND (is_anonymous OR app_private.patient_permitted(author_id, 'identity'))
      )
    )
  );

CREATE POLICY community_comments_privacy_select ON public.community_post_comments AS RESTRICTIVE
  FOR SELECT TO authenticated USING (
    NOT app_private.community_author_blocked(author_id, doctor_author_id)
    AND (author_role = 'doctor' OR app_private.community_author_visible(author_id))
  );

CREATE POLICY community_comments_consent_insert ON public.community_post_comments AS RESTRICTIVE
  FOR INSERT TO authenticated WITH CHECK (
    (
      author_role = 'patient'
      AND app_private.portal_owner(author_id)
      AND app_private.patient_permitted(author_id, 'community')
      AND (is_anonymous OR app_private.patient_permitted(author_id, 'identity'))
    )
    OR (
      author_role = 'doctor'
      AND doctor_author_id IS NOT NULL
      AND app_private.is_doctor_dispatch_approved(doctor_author_id)
    )
  );

-- Discrete, consent-gated community email notifications: never include titles,
-- content excerpts, group names, or author identities in email payloads.
CREATE OR REPLACE FUNCTION public.enqueue_community_topic_notifications()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_member record;
  v_author_user_id uuid;
BEGIN
  IF NEW.moderation_status <> 'approved' OR NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.moderation_status = 'approved' THEN
    RETURN NEW;
  END IF;

  SELECT p.user_id INTO v_author_user_id
  FROM public.patients p
  WHERE p.id = NEW.author_id;

  FOR v_member IN (
    SELECT pr.email, pr.first_name, pr.user_id, m.patient_id
    FROM public.group_memberships m
    JOIN public.patients p ON p.id = m.patient_id
    JOIN public.profiles pr ON pr.user_id = p.user_id
    WHERE m.group_id = NEW.group_id
      AND m.status = 'active'
      AND p.active = true
      AND pr.active = true
      AND pr.deleted_at IS NULL
      AND m.patient_id <> COALESCE(NEW.author_id, '00000000-0000-0000-0000-000000000000'::uuid)
      AND app_private.patient_permitted(m.patient_id, 'community')
      AND app_private.patient_permitted(m.patient_id, 'communications')
      AND (
        v_author_user_id IS NULL
        OR NOT EXISTS (
          SELECT 1 FROM public.community_safety_actions b
          WHERE b.reporter_id = m.patient_id
            AND b.action = 'block'
            AND b.status = 'open'
            AND b.target_user_id = v_author_user_id
        )
      )
      AND pr.email IS NOT NULL
      AND btrim(pr.email) <> ''
  ) LOOP
    INSERT INTO growth_os.email_jobs (
      job_type,
      recipient_email,
      recipient_name,
      user_id,
      patient_id,
      dedupe_key,
      template_data
    ) VALUES (
      'community_new_topic',
      lower(v_member.email),
      v_member.first_name,
      v_member.user_id,
      v_member.patient_id,
      'new_topic:' || NEW.id::text || ':' || v_member.user_id::text,
      jsonb_build_object(
        'topic_title', 'Nueva actividad en la comunidad',
        'topic_excerpt', '',
        'author_name', 'Comunidad AutaMedica',
        'group_name', 'Comunidad',
        'action_url', 'https://www.autamedica.com/patients/community'
      )
    )
    ON CONFLICT (dedupe_key) DO NOTHING;
  END LOOP;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enqueue_community_topic_notifications() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_community_topic_notifications() TO service_role;

CREATE OR REPLACE FUNCTION public.enqueue_community_comment_notifications()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_recipient record;
  v_post record;
  v_group_id uuid;
  v_author_user_id uuid;
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT group_id, author_id INTO v_post
  FROM public.community_posts
  WHERE id = NEW.post_id
    AND moderation_status = 'approved'
    AND deleted_at IS NULL;

  IF v_post IS NULL THEN
    RETURN NEW;
  END IF;

  v_group_id := v_post.group_id;

  IF NEW.author_role = 'patient' THEN
    SELECT p.user_id INTO v_author_user_id
    FROM public.patients p
    WHERE p.id = NEW.author_id;
  ELSE
    SELECT d.user_id INTO v_author_user_id
    FROM public.doctors d
    WHERE d.id = NEW.doctor_author_id;
  END IF;

  FOR v_recipient IN (
    SELECT p.id AS patient_id, null::uuid AS doctor_id, pr.email, pr.first_name, pr.user_id
    FROM public.community_posts pst
    JOIN public.patients p ON p.id = pst.author_id
    JOIN public.profiles pr ON pr.user_id = p.user_id
    WHERE pst.id = NEW.post_id
      AND p.active = true
      AND pr.active = true
      AND pr.deleted_at IS NULL
      AND pst.author_id <> COALESCE(NEW.author_id, '00000000-0000-0000-0000-000000000000'::uuid)
      AND app_private.patient_permitted(p.id, 'community')
      AND app_private.patient_permitted(p.id, 'communications')
      AND pr.email IS NOT NULL AND btrim(pr.email) <> ''
      AND EXISTS (
        SELECT 1 FROM public.group_memberships m
        WHERE m.group_id = pst.group_id
          AND m.patient_id = pst.author_id
          AND m.status = 'active'
      )
      AND (
        v_author_user_id IS NULL
        OR NOT EXISTS (
          SELECT 1 FROM public.community_safety_actions b
          WHERE b.reporter_id = p.id
            AND b.action = 'block'
            AND b.status = 'open'
            AND b.target_user_id = v_author_user_id
        )
      )
    UNION
    SELECT DISTINCT p.id AS patient_id, null::uuid AS doctor_id, pr.email, pr.first_name, pr.user_id
    FROM public.community_post_comments c
    JOIN public.patients p ON p.id = c.author_id
    JOIN public.profiles pr ON pr.user_id = p.user_id
    WHERE c.post_id = NEW.post_id
      AND c.deleted_at IS NULL
      AND c.author_role = 'patient'
      AND p.active = true
      AND pr.active = true
      AND pr.deleted_at IS NULL
      AND c.author_id <> COALESCE(NEW.author_id, '00000000-0000-0000-0000-000000000000'::uuid)
      AND app_private.patient_permitted(p.id, 'community')
      AND app_private.patient_permitted(p.id, 'communications')
      AND pr.email IS NOT NULL AND btrim(pr.email) <> ''
      AND EXISTS (
        SELECT 1 FROM public.group_memberships m
        WHERE m.group_id = v_group_id
          AND m.patient_id = c.author_id
          AND m.status = 'active'
      )
      AND (
        v_author_user_id IS NULL
        OR NOT EXISTS (
          SELECT 1 FROM public.community_safety_actions b
          WHERE b.reporter_id = p.id
            AND b.action = 'block'
            AND b.status = 'open'
            AND b.target_user_id = v_author_user_id
        )
      )
    UNION
    SELECT DISTINCT null::uuid AS patient_id, d.id AS doctor_id, pr.email, pr.first_name, pr.user_id
    FROM public.community_post_comments c
    JOIN public.doctors d ON d.id = c.doctor_author_id
    JOIN public.profiles pr ON pr.user_id = d.user_id
    WHERE c.post_id = NEW.post_id
      AND c.deleted_at IS NULL
      AND c.author_role = 'doctor'
      AND d.active = true
      AND pr.active = true
      AND pr.deleted_at IS NULL
      AND c.doctor_author_id <> COALESCE(NEW.doctor_author_id, '00000000-0000-0000-0000-000000000000'::uuid)
      AND pr.email IS NOT NULL AND btrim(pr.email) <> ''
  ) LOOP
    INSERT INTO growth_os.email_jobs (
      job_type,
      recipient_email,
      recipient_name,
      user_id,
      patient_id,
      dedupe_key,
      template_data
    ) VALUES (
      'community_new_comment',
      lower(v_recipient.email),
      v_recipient.first_name,
      v_recipient.user_id,
      v_recipient.patient_id,
      'new_comment:' || NEW.id::text || ':' || v_recipient.user_id::text,
      jsonb_build_object(
        'topic_title', 'Nueva respuesta en la comunidad',
        'comment_excerpt', '',
        'author_name', 'Comunidad AutaMedica',
        'group_name', 'Comunidad',
        'action_url', 'https://www.autamedica.com/patients/community'
      )
    )
    ON CONFLICT (dedupe_key) DO NOTHING;
  END LOOP;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enqueue_community_comment_notifications() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_community_comment_notifications() TO service_role;

COMMIT;
