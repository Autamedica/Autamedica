-- Paridad validador/ranking Android (#1244).
-- El directorio seguro que consume Android (y web) ahora devuelve posición
-- por atenciones completadas dentro del país, atenciones, puntaje efectivo
-- (base + boost validador, mismo criterio que web) y condición de validador
-- del vademécum. Solo médicos aprobados, como 20261105120000.
BEGIN;
CREATE OR REPLACE FUNCTION app_private.patient_doctor_directory()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 WITH base AS (
   SELECT d.*, p.first_name, p.last_name, p.avatar_url, p.sss_validation_status,
          COALESCE(m.completed_consultations, 0) AS completed_consultations,
          COALESCE(m.overall_score, 0) AS base_overall_score
   FROM public.doctors d
   JOIN public.profiles p ON p.user_id = d.user_id
   LEFT JOIN public.doctor_ranking_metrics m ON m.doctor_id = d.id
   WHERE auth.uid() IS NOT NULL AND d.active IS TRUE
     AND d.care_country = app_private.viewer_care_country()
     AND app_private.is_doctor_dispatch_approved(d.id)
 ),
 boost AS (
   SELECT (elem->>'doctor_id')::uuid AS doctor_id,
          COALESCE((elem->>'active_validations_count')::integer, 0) AS active_validations_count,
          COALESCE((elem->>'visibility_boost')::numeric, 0) AS visibility_boost
   FROM pg_catalog.jsonb_array_elements(
     public.list_doctors_vademecum_visibility_boost(
       (SELECT COALESCE(pg_catalog.array_agg(id), '{}'::uuid[]) FROM base)
     )
   ) AS elem
 ),
 enriched AS (
   SELECT b.*,
          COALESCE(v.active_validations_count, 0) AS vademecum_validations_count,
          COALESCE(v.visibility_boost, 0) AS vademecum_visibility_boost,
          pg_catalog.round(
            LEAST(100::numeric, b.base_overall_score + COALESCE(v.visibility_boost, 0)), 2
          ) AS overall_score,
          pg_catalog.row_number() OVER (
            ORDER BY b.completed_consultations DESC, b.base_overall_score DESC, b.created_at ASC
          )::integer AS rank_position
   FROM base b
   LEFT JOIN boost v ON v.doctor_id = b.id
 )
 SELECT COALESCE(jsonb_agg(jsonb_build_object(
   'id',e.id,'user_id',e.user_id,'specialty',e.specialty,'subspecialty',e.subspecialty,
   'license_number',e.license_number,'license_type',e.license_type,'care_country',e.care_country,
   'uf_brazil',CASE WHEN e.care_country='BR' THEN e.uf_brazil END,
   'enrollment_jurisdiction',CASE WHEN e.care_country='AR' THEN e.enrollment_jurisdiction END,
   'consultation_fee',e.consultation_fee,'years_experience',e.years_experience,
   'bio',e.bio,'languages',e.languages,'active',e.active,'created_at',e.created_at,'updated_at',e.updated_at,
   'first_name',e.first_name,'last_name',e.last_name,'avatar_url',e.avatar_url,
   'sss_validation_status',CASE WHEN e.care_country='AR' THEN e.sss_validation_status END,
   'rank_position',e.rank_position,
   'completed_consultations',e.completed_consultations,
   'overall_score',e.overall_score,
   'base_overall_score',e.base_overall_score,
   'vademecum_validations_count',e.vademecum_validations_count,
   'vademecum_visibility_boost',e.vademecum_visibility_boost,
   'is_vademecum_validator',e.vademecum_validations_count > 0,
   'profile',jsonb_build_object('user_id',e.user_id,'first_name',e.first_name,'last_name',e.last_name,
     'avatar_url',e.avatar_url,'role','doctor',
     'sss_validation_status',CASE WHEN e.care_country='AR' THEN e.sss_validation_status END,
     'matricula_nacional',CASE WHEN e.care_country='AR' AND e.license_type='MN' THEN e.license_number END)
 ) ORDER BY e.overall_score DESC, e.completed_consultations DESC, e.created_at ASC),'[]'::jsonb)
 FROM enriched e;
$function$;
COMMIT;
