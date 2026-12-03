-- ============================================================================
-- Migration: 20261202153500_create_clinical_vademecum_guardia.sql
-- Purpose: Guardia-first Clinical Pharmacology Vademecum & Full-Regimen CDSS
-- Source: Goodman & Gilman: Las Bases Farmacologicas de la Terapeutica, 14e
-- Architecture Alignment:
--   * Unified with AutaMedica CEEDS clinical_rules, terminology_code_map,
--     admin_approval_decisions, doctors, patients, and prescriptions.
--   * Enforces explicit publication governance: newly seeded/extracted data
--     defaults to 'pending_clinical_approval' and is never exposed as published
--     clinical content until explicitly approved via approve_vademecum_publication.
--   * Full-treatment (tratamiento completo) evaluation across ALL prescription
--     items + active baseline comedications + structured patient clinical context.
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm') THEN
        IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'extensions') THEN
            CREATE EXTENSION pg_trgm WITH SCHEMA extensions;
        ELSE
            CREATE EXTENSION pg_trgm;
        END IF;
    END IF;
END $$;

SET LOCAL search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 0. SHARED HELPERS (TIMESTAMPS, NORMALIZATION, AUDIT IMMUTABILITY)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_vademecum_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at := pg_catalog.now();
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_vademecum_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    RAISE EXCEPTION 'Vademecum governance and clinical evaluation audit logs are immutable.'
        USING ERRCODE = '22000';
END;
$$;

CREATE OR REPLACE FUNCTION public._vademecum_norm(p_text text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
    SELECT pg_catalog.btrim(
        pg_catalog.regexp_replace(
            pg_catalog.translate(
                pg_catalog.lower(COALESCE(p_text, '')),
                'áéíóúüñàãõâêôç',
                'aeiouunaaoaeoc'
            ),
            '\s+',
            ' ',
            'g'
        )
    );
$$;

REVOKE ALL ON FUNCTION public.set_vademecum_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prevent_vademecum_audit_mutation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._vademecum_norm(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public._vademecum_norm(text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 1. MASTER INVENTORY OF SOURCE CHAPTERS & APPENDICES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vademecum_chapters (
    id                  text PRIMARY KEY, -- e.g. 'CH-42', 'APP-02'
    chapter_number      integer,          -- 1..76 for chapters, NULL for appendices
    is_appendix         boolean NOT NULL DEFAULT false,
    title               text NOT NULL,
    pdf_page_start      integer NOT NULL CHECK (pdf_page_start >= 1),
    pdf_page_end        integer NOT NULL CHECK (pdf_page_end >= pdf_page_start),
    page_count          integer GENERATED ALWAYS AS (pdf_page_end - pdf_page_start + 1) STORED,
    guardia_wave        text NOT NULL CHECK (guardia_wave IN (
                            'wave_0_appendices',
                            'wave_1_guardia_critical',
                            'wave_2_specialty_clinical',
                            'wave_3_foundational_pk_pd'
                        )),
    guardia_domains     text[] NOT NULL DEFAULT '{}',
    status              text NOT NULL DEFAULT 'pending' CHECK (status IN (
                            'pending',
                            'in_progress',
                            'completed_validated',
                            'incomplete'
                        )),
    drugs_extracted     integer NOT NULL DEFAULT 0 CHECK (drugs_extracted >= 0),
    interactions_count  integer NOT NULL DEFAULT 0 CHECK (interactions_count >= 0),
    context_rules_count integer NOT NULL DEFAULT 0 CHECK (context_rules_count >= 0),
    adverse_rx_count    integer NOT NULL DEFAULT 0 CHECK (adverse_rx_count >= 0),
    alternatives_count  integer NOT NULL DEFAULT 0 CHECK (alternatives_count >= 0),
    validation_notes    text,
    bibliographic_ref   text NOT NULL,
    -- Publication Governance (explicitly separated from editorial extraction)
    publication_status  text NOT NULL DEFAULT 'pending_clinical_approval' CHECK (publication_status IN (
                            'draft_extracted',
                            'pending_clinical_approval',
                            'approved_published',
                            'archived'
                        )),
    approved_by         uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
    approved_at         timestamptz,
    approval_notes      text,
    content_hash        text,
    updated_at          timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 2. PHARMACOLOGICAL FAMILIES (CLASS-LEVEL GUARDIA ALERTS & CROSS-REACTIVITY)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vademecum_drug_families (
    id                      text PRIMARY KEY, -- e.g. 'FAM-NSAID'
    name_es                 text NOT NULL,
    parent_family_id        text REFERENCES public.vademecum_drug_families(id) ON DELETE SET NULL,
    source_chapter_id       text NOT NULL REFERENCES public.vademecum_chapters(id) ON DELETE RESTRICT,
    source_pages            text NOT NULL,
    category                text NOT NULL,
    clinical_domain         text NOT NULL DEFAULT 'general' CHECK (clinical_domain IN (
                                'cardiovascular',
                                'hematology',
                                'analgesia_inflammation',
                                'renal',
                                'pk_classifier',
                                'endocrine_metabolic',
                                'infectious_disease',
                                'neurology_psychiatry',
                                'immunology',
                                'general'
                            )),
    atc_class_code          text,
    snomed_concept_id       text,
    linked_clinical_rule_id uuid REFERENCES public.clinical_rules(id) ON DELETE SET NULL,
    mechanism_of_action     text NOT NULL,
    class_guardia_alerts    text[] NOT NULL DEFAULT '{}',
    cross_reactivity_notes  text NOT NULL,
    evidence_level          text NOT NULL CHECK (evidence_level IN ('clinical', 'pharmacological', 'theoretical')),
    bibliographic_ref       text NOT NULL,
    validation_status       text NOT NULL CHECK (validation_status IN ('validated', 'extracted_pending_review', 'cross_ref_stub')),
    publication_status      text NOT NULL DEFAULT 'pending_clinical_approval' CHECK (publication_status IN (
                                'draft_extracted',
                                'pending_clinical_approval',
                                'approved_published',
                                'archived'
                            )),
    approved_by             uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
    approved_at             timestamptz,
    approval_notes          text,
    content_hash            text,
    created_at              timestamptz NOT NULL DEFAULT now(),
    updated_at              timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vademecum_families_parent
    ON public.vademecum_drug_families (parent_family_id)
    WHERE parent_family_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_vademecum_families_domain_pub
    ON public.vademecum_drug_families (clinical_domain, publication_status);

-- ----------------------------------------------------------------------------
-- 3. ACTIVE INGREDIENTS (NORMALIZED INN/DCI/DCB + TERMINOLOGY + PK)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vademecum_active_ingredients (
    id                              text PRIMARY KEY, -- e.g. 'DRG-IBUPROFENO'
    inn_es                          text NOT NULL,
    inn_en                          text NOT NULL,
    dcb_pt                          text,
    synonyms                        text[] NOT NULL DEFAULT '{}',
    family_id                       text REFERENCES public.vademecum_drug_families(id) ON DELETE SET NULL,
    category                        text NOT NULL,
    primary_chapter_id              text NOT NULL REFERENCES public.vademecum_chapters(id) ON DELETE RESTRICT,
    source_pages                    text NOT NULL,
    monograph_status                text NOT NULL CHECK (monograph_status IN ('validated_monograph', 'stub_from_cross_reference')),
    guardia_priority                text NOT NULL CHECK (guardia_priority IN ('critical', 'high', 'medium', 'low')),
    guardia_clinical_indications    text[] NOT NULL DEFAULT '{}',
    mechanism_of_action             text NOT NULL,
    -- Terminology & Regulatory Bridges (CEEDS / ANVISA / Farmalink / WHO)
    atc_code                        text,
    snomed_concept_id               text,
    rxnorm_cui                      text,
    farmalink_code                  text,
    anvisa_dcb_code                 text,
    -- Pharmacokinetics, Metabolism & Elimination
    pk_oral_bioavailability         text,
    pk_half_life                    text,
    pk_protein_binding              text,
    metabolism_pathway              text NOT NULL, -- CYPs / UGTs / enzymes / transporters
    elimination_route               text NOT NULL, -- Renal / Hepatic / Biliary + % if specified in PDF
    -- Guardia Quick-Reference Dosing & Adjustments
    guardia_adult_dosing            text,
    renal_adjustment_summary        text NOT NULL,
    hepatic_adjustment_summary      text NOT NULL,
    pregnancy_lactation_summary     text NOT NULL,
    -- Traceability & Publication Governance
    evidence_level                  text NOT NULL CHECK (evidence_level IN ('clinical', 'pharmacological', 'theoretical')),
    bibliographic_ref               text NOT NULL,
    validation_status               text NOT NULL CHECK (validation_status IN ('validated', 'extracted_pending_review', 'cross_ref_stub')),
    publication_status              text NOT NULL DEFAULT 'pending_clinical_approval' CHECK (publication_status IN (
                                        'draft_extracted',
                                        'pending_clinical_approval',
                                        'approved_published',
                                        'archived'
                                    )),
    approved_by                     uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
    approved_at                     timestamptz,
    approval_notes                  text,
    content_hash                    text,
    created_at                      timestamptz NOT NULL DEFAULT now(),
    updated_at                      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_vademecum_ingredient_inn_es UNIQUE (inn_es)
);

CREATE INDEX IF NOT EXISTS idx_vademecum_ingredients_inn_trgm
    ON public.vademecum_active_ingredients
    USING gin (inn_es gin_trgm_ops, inn_en gin_trgm_ops, dcb_pt gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_vademecum_ingredients_synonyms_gin
    ON public.vademecum_active_ingredients
    USING gin (synonyms);

CREATE INDEX IF NOT EXISTS idx_vademecum_ingredients_chapter
    ON public.vademecum_active_ingredients (primary_chapter_id, monograph_status, publication_status);

CREATE INDEX IF NOT EXISTS idx_vademecum_ingredients_family
    ON public.vademecum_active_ingredients (family_id)
    WHERE family_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_vademecum_ingredients_codes
    ON public.vademecum_active_ingredients (atc_code, snomed_concept_id)
    WHERE atc_code IS NOT NULL OR snomed_concept_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 4. DRUG-DRUG / DRUG-FAMILY INTERACTIONS (GUARDIA FIRST + EVIDENCE LAYER)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vademecum_drug_interactions (
    id                          text PRIMARY KEY, -- e.g. 'INT-CH42-001'
    source_chapter_id           text NOT NULL REFERENCES public.vademecum_chapters(id) ON DELETE RESTRICT,
    source_pages                text NOT NULL,
    source_section              text NOT NULL,
    drug_a_id                   text NOT NULL REFERENCES public.vademecum_active_ingredients(id) ON DELETE RESTRICT,
    target_type                 text NOT NULL CHECK (target_type IN ('drug', 'family')),
    target_drug_id              text REFERENCES public.vademecum_active_ingredients(id) ON DELETE RESTRICT,
    target_family_id            text REFERENCES public.vademecum_drug_families(id) ON DELETE RESTRICT,
    interaction_type            text NOT NULL CHECK (interaction_type IN ('pharmacodynamic', 'pharmacokinetic', 'mixed')),
    -- Guardia Decision Layer (<5s read)
    severity_tier               text NOT NULL CHECK (severity_tier IN (
                                    'contraindicated',
                                    'major_action_required',
                                    'moderate_monitor',
                                    'minor'
                                )),
    clinical_consequence        text NOT NULL,
    onset_window                text NOT NULL, -- immediate | hours | days_weeks | not_specified_in_source
    action_now                  text NOT NULL,
    monitoring_required         text NOT NULL,
    patient_risk_modifiers      text[] NOT NULL DEFAULT '{}',
    -- Evidence & Mechanism Layer
    mechanism                   text NOT NULL,
    aucr_or_magnitude           text,
    evidence_level              text NOT NULL CHECK (evidence_level IN ('clinical', 'pharmacological', 'theoretical')),
    justified_alternatives      jsonb NOT NULL DEFAULT '[]'::jsonb,
    bibliographic_ref           text NOT NULL,
    validation_status           text NOT NULL CHECK (validation_status IN ('validated', 'extracted_pending_review')),
    publication_status          text NOT NULL DEFAULT 'pending_clinical_approval' CHECK (publication_status IN (
                                    'draft_extracted',
                                    'pending_clinical_approval',
                                    'approved_published',
                                    'archived'
                                )),
    approved_by                 uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
    approved_at                 timestamptz,
    approval_notes              text,
    content_hash                text,
    created_at                  timestamptz NOT NULL DEFAULT now(),
    updated_at                  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_interaction_target CHECK (
        (target_type = 'drug' AND target_drug_id IS NOT NULL AND target_family_id IS NULL) OR
        (target_type = 'family' AND target_family_id IS NOT NULL AND target_drug_id IS NULL)
    ),
    CONSTRAINT chk_interaction_distinct_drugs CHECK (
        target_type <> 'drug' OR drug_a_id <> target_drug_id
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_vademecum_int_drug_canonical
    ON public.vademecum_drug_interactions (
        LEAST(drug_a_id, target_drug_id),
        GREATEST(drug_a_id, target_drug_id),
        interaction_type
    )
    WHERE target_type = 'drug';

CREATE UNIQUE INDEX IF NOT EXISTS uq_vademecum_int_family
    ON public.vademecum_drug_interactions (drug_a_id, target_family_id, interaction_type)
    WHERE target_type = 'family';

CREATE INDEX IF NOT EXISTS idx_vademecum_interactions_pair
    ON public.vademecum_drug_interactions (drug_a_id, target_drug_id, severity_tier, publication_status);

CREATE INDEX IF NOT EXISTS idx_vademecum_interactions_target_drug
    ON public.vademecum_drug_interactions (target_drug_id)
    WHERE target_drug_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_vademecum_interactions_target_family
    ON public.vademecum_drug_interactions (target_family_id)
    WHERE target_family_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 5. PATIENT CONTEXT RULES (RENAL, HEPATIC, PREGNANCY, ALLERGY, COMORBIDITY)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vademecum_patient_context_rules (
    id                          text PRIMARY KEY, -- e.g. 'CTX-CH42-001'
    source_chapter_id           text NOT NULL REFERENCES public.vademecum_chapters(id) ON DELETE RESTRICT,
    source_pages                text NOT NULL,
    source_section              text NOT NULL,
    applies_to_type             text NOT NULL CHECK (applies_to_type IN ('drug', 'family')),
    drug_id                     text REFERENCES public.vademecum_active_ingredients(id) ON DELETE RESTRICT,
    family_id                   text REFERENCES public.vademecum_drug_families(id) ON DELETE RESTRICT,
    context_domain              text NOT NULL CHECK (context_domain IN (
                                    'renal',
                                    'hepatic',
                                    'pregnancy',
                                    'lactation',
                                    'age_elderly',
                                    'age_pediatric',
                                    'allergy_cross_reactivity',
                                    'comorbidity'
                                )),
    condition_key               text NOT NULL,
    condition_label_es          text NOT NULL,
    threshold_spec              text NOT NULL, -- exact threshold from PDF or 'threshold_not_specified_in_source'
    -- Structured Computable Predicates + CEEDS Terminology Alignment
    rule_metric                 text CHECK (rule_metric IS NULL OR rule_metric IN (
                                    'egfr_ml_min',
                                    'crcl_ml_min',
                                    'age_years',
                                    'weight_kg',
                                    'gestational_weeks',
                                    'hepatic_child_pugh',
                                    'boolean_flag',
                                    'allergy_class',
                                    'cie10_prefix',
                                    'manual_key'
                                )),
    rule_operator               text CHECK (rule_operator IS NULL OR rule_operator IN (
                                    '<', '<=', '>', '>=', 'between', 'equals', 'any_match', 'manual_key'
                                )),
    rule_min_value              numeric(10, 2),
    rule_max_value              numeric(10, 2),
    match_clinical_flags        text[] NOT NULL DEFAULT '{}',
    match_allergy_classes       text[] NOT NULL DEFAULT '{}',
    cie10_codes                 text[] NOT NULL DEFAULT '{}',
    snomed_concept_ids          text[] NOT NULL DEFAULT '{}',
    linked_clinical_rule_id     uuid REFERENCES public.clinical_rules(id) ON DELETE SET NULL,
    severity_tier               text NOT NULL CHECK (severity_tier IN (
                                    'contraindicated',
                                    'major_action_required',
                                    'moderate_monitor',
                                    'precaution'
                                )),
    clinical_consequence        text NOT NULL,
    mechanism                   text NOT NULL,
    dose_adjustment_rule        text NOT NULL,
    action_now                  text NOT NULL,
    monitoring_required         text NOT NULL,
    cross_reactivity_evidence   text, -- mandatory for allergy_cross_reactivity; never infer safety without evidence
    justified_alternatives      jsonb NOT NULL DEFAULT '[]'::jsonb,
    evidence_level              text NOT NULL CHECK (evidence_level IN ('clinical', 'pharmacological', 'theoretical')),
    bibliographic_ref           text NOT NULL,
    validation_status           text NOT NULL CHECK (validation_status IN ('validated', 'extracted_pending_review')),
    publication_status          text NOT NULL DEFAULT 'pending_clinical_approval' CHECK (publication_status IN (
                                    'draft_extracted',
                                    'pending_clinical_approval',
                                    'approved_published',
                                    'archived'
                                )),
    approved_by                 uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
    approved_at                 timestamptz,
    approval_notes              text,
    content_hash                text,
    created_at                  timestamptz NOT NULL DEFAULT now(),
    updated_at                  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_context_target CHECK (
        (applies_to_type = 'drug' AND drug_id IS NOT NULL AND family_id IS NULL) OR
        (applies_to_type = 'family' AND family_id IS NOT NULL AND drug_id IS NULL)
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_vademecum_ctx_drug
    ON public.vademecum_patient_context_rules (drug_id, context_domain, condition_key)
    WHERE drug_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_vademecum_ctx_family
    ON public.vademecum_patient_context_rules (family_id, context_domain, condition_key)
    WHERE family_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_vademecum_context_lookup
    ON public.vademecum_patient_context_rules (context_domain, condition_key, severity_tier, publication_status);

CREATE INDEX IF NOT EXISTS idx_vademecum_context_drug
    ON public.vademecum_patient_context_rules (drug_id)
    WHERE drug_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_vademecum_context_family
    ON public.vademecum_patient_context_rules (family_id)
    WHERE family_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_vademecum_context_cie10_gin
    ON public.vademecum_patient_context_rules USING gin (cie10_codes);

CREATE INDEX IF NOT EXISTS idx_vademecum_context_flags_gin
    ON public.vademecum_patient_context_rules USING gin (match_clinical_flags);

-- ----------------------------------------------------------------------------
-- 6. RELEVANT ADVERSE REACTIONS (GUARDIA RED FLAGS VS MANAGEABLE)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vademecum_adverse_reactions (
    id                      text PRIMARY KEY, -- e.g. 'ADR-CH42-001'
    source_chapter_id       text NOT NULL REFERENCES public.vademecum_chapters(id) ON DELETE RESTRICT,
    source_pages            text NOT NULL,
    applies_to_type         text NOT NULL CHECK (applies_to_type IN ('drug', 'family')),
    drug_id                 text REFERENCES public.vademecum_active_ingredients(id) ON DELETE RESTRICT,
    family_id               text REFERENCES public.vademecum_drug_families(id) ON DELETE RESTRICT,
    organ_system            text NOT NULL,
    reaction_name_es        text NOT NULL,
    guardia_alert_tier      text NOT NULL CHECK (guardia_alert_tier IN ('red_flag_stop_immediately', 'serious_monitor', 'common_manageable')),
    clinical_presentation   text NOT NULL,
    mechanism               text NOT NULL,
    predisposing_factors    text[] NOT NULL DEFAULT '{}',
    action_now              text NOT NULL,
    evidence_level          text NOT NULL CHECK (evidence_level IN ('clinical', 'pharmacological', 'theoretical')),
    bibliographic_ref       text NOT NULL,
    validation_status       text NOT NULL CHECK (validation_status IN ('validated', 'extracted_pending_review')),
    publication_status      text NOT NULL DEFAULT 'pending_clinical_approval' CHECK (publication_status IN (
                                'draft_extracted',
                                'pending_clinical_approval',
                                'approved_published',
                                'archived'
                            )),
    approved_by             uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
    approved_at             timestamptz,
    approval_notes          text,
    content_hash            text,
    created_at              timestamptz NOT NULL DEFAULT now(),
    updated_at              timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_adr_target CHECK (
        (applies_to_type = 'drug' AND drug_id IS NOT NULL AND family_id IS NULL) OR
        (applies_to_type = 'family' AND family_id IS NOT NULL AND drug_id IS NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_vademecum_adr_drug
    ON public.vademecum_adverse_reactions (drug_id, guardia_alert_tier, publication_status)
    WHERE drug_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_vademecum_adr_family
    ON public.vademecum_adverse_reactions (family_id, guardia_alert_tier, publication_status)
    WHERE family_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 7. JUSTIFIED THERAPEUTIC ALTERNATIVES (SAFE REPLACEMENT MATRIX)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vademecum_therapeutic_alternatives (
    id                              text PRIMARY KEY, -- e.g. 'ALT-CH42-001'
    source_chapter_id               text NOT NULL REFERENCES public.vademecum_chapters(id) ON DELETE RESTRICT,
    source_pages                    text NOT NULL,
    problematic_drug_id             text NOT NULL REFERENCES public.vademecum_active_ingredients(id) ON DELETE RESTRICT,
    blocking_scenario_key           text NOT NULL,
    blocking_scenario_es            text NOT NULL,
    alternative_drug_id             text NOT NULL REFERENCES public.vademecum_active_ingredients(id) ON DELETE RESTRICT,
    clinical_justification          text NOT NULL,
    metabolic_or_safety_advantage   text NOT NULL,
    cross_reactivity_status         text NOT NULL CHECK (cross_reactivity_status IN (
                                        'no_cross_reactivity_documented_with_evidence',
                                        'partial_or_possible_cross_reactivity',
                                        'cross_reactivity_not_ruled_out_in_source',
                                        'not_applicable_non_allergic'
                                    )),
    residual_risks_and_limits       text NOT NULL,
    evidence_level                  text NOT NULL CHECK (evidence_level IN ('clinical', 'pharmacological', 'theoretical')),
    bibliographic_ref               text NOT NULL,
    validation_status               text NOT NULL CHECK (validation_status IN ('validated', 'extracted_pending_review')),
    publication_status              text NOT NULL DEFAULT 'pending_clinical_approval' CHECK (publication_status IN (
                                        'draft_extracted',
                                        'pending_clinical_approval',
                                        'approved_published',
                                        'archived'
                                    )),
    approved_by                     uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
    approved_at                     timestamptz,
    approval_notes                  text,
    content_hash                    text,
    created_at                      timestamptz NOT NULL DEFAULT now(),
    updated_at                      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_alt_distinct_drugs CHECK (problematic_drug_id <> alternative_drug_id),
    CONSTRAINT uq_vademecum_alt_mapping UNIQUE (problematic_drug_id, blocking_scenario_key, alternative_drug_id)
);

CREATE INDEX IF NOT EXISTS idx_vademecum_alternatives_lookup
    ON public.vademecum_therapeutic_alternatives (problematic_drug_id, blocking_scenario_key, publication_status);

-- ----------------------------------------------------------------------------
-- 8. CLINICAL GOVERNANCE & AUDIT TABLES (UNIFIED WITH CEEDS & PRESCRIPTIONS)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vademecum_publication_audits (
    id                          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at                  timestamptz NOT NULL DEFAULT now(),
    actor_user_id               uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
    action_type                 text NOT NULL CHECK (action_type IN (
                                    'chapter_submitted',
                                    'records_approved_published',
                                    'records_archived',
                                    'content_changed_reverted_to_pending'
                                )),
    chapter_id                  text NOT NULL REFERENCES public.vademecum_chapters(id) ON DELETE RESTRICT,
    entity_table                text NOT NULL,
    affected_count              integer NOT NULL CHECK (affected_count >= 0),
    entity_ids                  text[] NOT NULL DEFAULT '{}',
    admin_approval_decision_id  uuid REFERENCES public.admin_approval_decisions(id) ON DELETE SET NULL,
    notes                       text
);

CREATE INDEX IF NOT EXISTS idx_vademecum_pub_audits_chapter
    ON public.vademecum_publication_audits (chapter_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_vademecum_publication_audits_immutable ON public.vademecum_publication_audits;
CREATE TRIGGER trg_vademecum_publication_audits_immutable
    BEFORE UPDATE OR DELETE ON public.vademecum_publication_audits
    FOR EACH STATEMENT EXECUTE FUNCTION public.prevent_vademecum_audit_mutation();

CREATE TABLE IF NOT EXISTS public.vademecum_regimen_evaluations (
    id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at              timestamptz NOT NULL DEFAULT now(),
    doctor_id               uuid NOT NULL REFERENCES public.doctors(id) ON DELETE RESTRICT,
    patient_id              uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
    prescription_id         uuid REFERENCES public.prescriptions(id) ON DELETE SET NULL,
    linked_clinical_rule_id uuid REFERENCES public.clinical_rules(id) ON DELETE SET NULL,
    care_country            text CHECK (care_country IS NULL OR care_country IN ('AR', 'BR')),
    overall_decision        text NOT NULL CHECK (overall_decision IN (
                                'clear',
                                'moderate_monitor',
                                'major_action_required',
                                'contraindicated',
                                'incomplete_coverage',
                                'pending_clinical_approval'
                            )),
    candidate_drugs         jsonb NOT NULL DEFAULT '[]'::jsonb,
    comedication_drugs      jsonb NOT NULL DEFAULT '[]'::jsonb,
    patient_context         jsonb NOT NULL DEFAULT '{}'::jsonb,
    evaluation_snapshot     jsonb NOT NULL DEFAULT '{}'::jsonb,
    override_reason         text,
    overridden_by_user_id   uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_vademecum_eval_patient
    ON public.vademecum_regimen_evaluations (patient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_vademecum_eval_doctor
    ON public.vademecum_regimen_evaluations (doctor_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_vademecum_regimen_evaluations_immutable ON public.vademecum_regimen_evaluations;
CREATE TRIGGER trg_vademecum_regimen_evaluations_immutable
    BEFORE UPDATE OR DELETE ON public.vademecum_regimen_evaluations
    FOR EACH STATEMENT EXECUTE FUNCTION public.prevent_vademecum_audit_mutation();

-- Attach updated_at triggers across all 7 catalog tables
DO $$
DECLARE
    tbl text;
    tbls text[] := ARRAY[
        'vademecum_chapters',
        'vademecum_drug_families',
        'vademecum_active_ingredients',
        'vademecum_drug_interactions',
        'vademecum_patient_context_rules',
        'vademecum_adverse_reactions',
        'vademecum_therapeutic_alternatives'
    ];
BEGIN
    FOREACH tbl IN ARRAY tbls LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_%s_updated_at ON public.%I;', tbl, tbl);
        EXECUTE format(
            'CREATE TRIGGER trg_%s_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_vademecum_updated_at();',
            tbl, tbl
        );
    END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 9. HARDENED RLS & TABLE PRIVILEGES (ZERO ANON/UNTRUSTED PRIVS, INITPLAN SAFE)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    tbl text;
    ref_tbls text[] := ARRAY[
        'vademecum_chapters',
        'vademecum_drug_families',
        'vademecum_active_ingredients',
        'vademecum_drug_interactions',
        'vademecum_patient_context_rules',
        'vademecum_adverse_reactions',
        'vademecum_therapeutic_alternatives'
    ];
BEGIN
    FOREACH tbl IN ARRAY ref_tbls LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated;', tbl);
        EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated;', tbl);
        EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role;', tbl);

        EXECUTE format('DROP POLICY IF EXISTS "%s_select_authenticated" ON public.%I;', tbl, tbl);
        EXECUTE format('DROP POLICY IF EXISTS "%s_select_published_or_admin" ON public.%I;', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY "%s_select_published_or_admin" ON public.%I FOR SELECT TO authenticated USING ((publication_status = ''approved_published'') OR (SELECT public.is_platform_or_org_admin((SELECT auth.uid()))));',
            tbl, tbl
        );

        EXECUTE format('DROP POLICY IF EXISTS "%s_service_role_all" ON public.%I;', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY "%s_service_role_all" ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true);',
            tbl, tbl
        );
    END LOOP;
END $$;

ALTER TABLE public.vademecum_publication_audits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.vademecum_publication_audits FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.vademecum_publication_audits TO authenticated;
GRANT ALL ON TABLE public.vademecum_publication_audits TO service_role;

DROP POLICY IF EXISTS "vademecum_publication_audits_admin_select" ON public.vademecum_publication_audits;
CREATE POLICY "vademecum_publication_audits_admin_select"
    ON public.vademecum_publication_audits
    FOR SELECT
    TO authenticated
    USING ((SELECT public.is_platform_or_org_admin((SELECT auth.uid()))));

DROP POLICY IF EXISTS "vademecum_publication_audits_service_role_all" ON public.vademecum_publication_audits;
CREATE POLICY "vademecum_publication_audits_service_role_all"
    ON public.vademecum_publication_audits
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

ALTER TABLE public.vademecum_regimen_evaluations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.vademecum_regimen_evaluations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.vademecum_regimen_evaluations TO authenticated;
GRANT ALL ON TABLE public.vademecum_regimen_evaluations TO service_role;

DROP POLICY IF EXISTS "vademecum_regimen_evaluations_doctor_or_admin_select" ON public.vademecum_regimen_evaluations;
CREATE POLICY "vademecum_regimen_evaluations_doctor_or_admin_select"
    ON public.vademecum_regimen_evaluations
    FOR SELECT
    TO authenticated
    USING (
        (SELECT public.is_platform_or_org_admin((SELECT auth.uid())))
        OR EXISTS (
            SELECT 1
            FROM public.doctors d
            WHERE d.id = vademecum_regimen_evaluations.doctor_id
              AND d.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS "vademecum_regimen_evaluations_service_role_all" ON public.vademecum_regimen_evaluations;
CREATE POLICY "vademecum_regimen_evaluations_service_role_all"
    ON public.vademecum_regimen_evaluations
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

-- ----------------------------------------------------------------------------
-- 10. INGREDIENT NORMALIZER & MULTI-LANGUAGE SEARCH RPC (ES / EN / PT-BR)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._vademecum_strip_dosage(p_raw_name text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
    SELECT public._vademecum_norm(
        pg_catalog.regexp_replace(
            pg_catalog.regexp_replace(
                COALESCE(p_raw_name, ''),
                '\([^)]*\)',
                ' ',
                'g'
            ),
            '\s+\d+([.,]\d+)?\s*(mg|mcg|ug|µg|g|kg|ml|l|ui|iu|%|meq|mmol|comprimidos?|capsulas?|ampollas?|sobres?|aerosol|gotas?|jeringas?)\b.*$',
            '',
            'i'
        )
    );
$$;

REVOKE ALL ON FUNCTION public._vademecum_strip_dosage(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public._vademecum_strip_dosage(text) TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.search_vademecum_ingredients(text, int);
CREATE OR REPLACE FUNCTION public.search_vademecum_ingredients(
    search_query         text,
    max_results          int DEFAULT 20,
    p_include_unapproved boolean DEFAULT false
)
RETURNS SETOF public.vademecum_active_ingredients
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_clean text := trim(COALESCE(search_query, ''));
    v_base_norm text := public._vademecum_strip_dosage(v_clean);
    v_raw_norm text := public._vademecum_norm(v_clean);
    v_limit int := LEAST(GREATEST(COALESCE(max_results, 20), 1), 100);
    v_allow_unapproved boolean := COALESCE(p_include_unapproved, false) AND (
        COALESCE((auth.jwt() ->> 'role') = 'service_role', false)
        OR public.is_platform_or_org_admin(auth.uid())
    );
BEGIN
    IF v_clean = '' OR v_base_norm = '' THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT ing.*
    FROM public.vademecum_active_ingredients ing
    WHERE (ing.publication_status = 'approved_published' OR v_allow_unapproved)
      AND (
          upper(ing.id) = upper(v_clean)
          OR upper(COALESCE(ing.atc_code, '')) = upper(v_clean)
          OR public._vademecum_norm(ing.inn_es) LIKE '%' || v_base_norm || '%'
          OR public._vademecum_norm(ing.inn_en) LIKE '%' || v_base_norm || '%'
          OR public._vademecum_norm(COALESCE(ing.dcb_pt, '')) LIKE '%' || v_base_norm || '%'
          OR EXISTS (
              SELECT 1
              FROM unnest(ing.synonyms) s
              WHERE public._vademecum_norm(s) LIKE '%' || v_base_norm || '%'
          )
          OR (length(v_base_norm) >= 4 AND (
              ing.inn_es % v_base_norm
              OR ing.inn_en % v_base_norm
              OR COALESCE(ing.dcb_pt, '') % v_base_norm
          ))
      )
    ORDER BY
        (
            public._vademecum_norm(ing.inn_es) IN (v_raw_norm, v_base_norm)
            OR public._vademecum_norm(ing.inn_en) IN (v_raw_norm, v_base_norm)
            OR public._vademecum_norm(COALESCE(ing.dcb_pt, '')) IN (v_raw_norm, v_base_norm)
        ) DESC,
        (
            public._vademecum_norm(ing.inn_es) LIKE v_base_norm || '%'
            OR public._vademecum_norm(ing.inn_en) LIKE v_base_norm || '%'
            OR public._vademecum_norm(COALESCE(ing.dcb_pt, '')) LIKE v_base_norm || '%'
        ) DESC,
        (ing.monograph_status = 'validated_monograph') DESC,
        GREATEST(
            similarity(public._vademecum_norm(ing.inn_es), v_base_norm),
            similarity(public._vademecum_norm(ing.inn_en), v_base_norm),
            similarity(public._vademecum_norm(COALESCE(ing.dcb_pt, '')), v_base_norm)
        ) DESC,
        ing.inn_es ASC
    LIMIT v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.search_vademecum_ingredients(text, int, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_vademecum_ingredients(text, int, boolean) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 11. FULL-TREATMENT EVALUATION ENGINE (EVALUATES ENTIRE REGIMEN + CONTEXT)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._vademecum_resolve_single_token(
    p_drug_id            text,
    p_raw_name           text,
    p_allow_unapproved   boolean
)
RETURNS TABLE (
    matched_id           text,
    inn_es               text,
    family_id            text,
    monograph_status     text,
    publication_status   text,
    resolution_state     text
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_id_clean text := upper(NULLIF(trim(COALESCE(p_drug_id, '')), ''));
    v_raw_norm text := public._vademecum_norm(p_raw_name);
    v_base_norm text := public._vademecum_strip_dosage(p_raw_name);
    v_row public.vademecum_active_ingredients%ROWTYPE;
BEGIN
    IF v_id_clean IS NOT NULL THEN
        SELECT * INTO v_row
        FROM public.vademecum_active_ingredients
        WHERE id = v_id_clean
        LIMIT 1;
    END IF;

    IF v_row.id IS NULL AND v_base_norm <> '' THEN
        SELECT ing.* INTO v_row
        FROM public.vademecum_active_ingredients ing
        WHERE public._vademecum_norm(ing.inn_es) IN (v_raw_norm, v_base_norm)
           OR public._vademecum_norm(ing.inn_en) IN (v_raw_norm, v_base_norm)
           OR public._vademecum_norm(COALESCE(ing.dcb_pt, '')) IN (v_raw_norm, v_base_norm)
           OR EXISTS (
               SELECT 1
               FROM unnest(ing.synonyms) s
               WHERE public._vademecum_norm(s) IN (v_raw_norm, v_base_norm)
           )
        ORDER BY (ing.monograph_status = 'validated_monograph') DESC, ing.id ASC
        LIMIT 1;
    END IF;

    IF v_row.id IS NULL AND length(v_base_norm) >= 4 THEN
        SELECT ing.* INTO v_row
        FROM public.vademecum_active_ingredients ing
        WHERE GREATEST(
            similarity(public._vademecum_norm(ing.inn_es), v_base_norm),
            similarity(public._vademecum_norm(ing.inn_en), v_base_norm),
            similarity(public._vademecum_norm(COALESCE(ing.dcb_pt, '')), v_base_norm)
        ) >= 0.72
           OR EXISTS (
               SELECT 1
               FROM unnest(ing.synonyms) s
               WHERE similarity(public._vademecum_norm(s), v_base_norm) >= 0.78
           )
        ORDER BY
            (ing.monograph_status = 'validated_monograph') DESC,
            GREATEST(
                similarity(public._vademecum_norm(ing.inn_es), v_base_norm),
                similarity(public._vademecum_norm(ing.inn_en), v_base_norm),
                similarity(public._vademecum_norm(COALESCE(ing.dcb_pt, '')), v_base_norm)
            ) DESC
        LIMIT 1;
    END IF;

    IF v_row.id IS NULL THEN
        matched_id := NULL;
        inn_es := NULL;
        family_id := NULL;
        monograph_status := NULL;
        publication_status := NULL;
        resolution_state := 'not_in_vademecum';
        RETURN NEXT;
        RETURN;
    END IF;

    matched_id := v_row.id;
    inn_es := v_row.inn_es;
    family_id := v_row.family_id;
    monograph_status := v_row.monograph_status;
    publication_status := v_row.publication_status;

    IF v_row.publication_status <> 'approved_published' AND NOT p_allow_unapproved THEN
        resolution_state := 'pending_clinical_approval';
    ELSIF v_row.monograph_status <> 'validated_monograph' THEN
        resolution_state := 'stub_from_cross_reference';
    ELSE
        resolution_state := 'resolved_validated';
    END IF;
    RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public._vademecum_resolve_single_token(text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._vademecum_resolve_single_token(text, text, boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.evaluate_treatment_guardia(
    p_candidate_drugs     jsonb DEFAULT '[]'::jsonb,
    p_comedication_drugs  jsonb DEFAULT '[]'::jsonb,
    p_patient_context     jsonb DEFAULT '{}'::jsonb,
    p_include_unapproved  boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_allow_unapproved boolean := COALESCE(p_include_unapproved, false) AND (
        COALESCE((auth.jwt() ->> 'role') = 'service_role', false)
        OR public.is_platform_or_org_admin(auth.uid())
    );
    v_ctx jsonb := COALESCE(p_patient_context, '{}'::jsonb);
    v_age_years numeric := CASE
        WHEN COALESCE(trim(v_ctx ->> 'age_years'), '') ~ '^\d+(\.\d+)?$'
        THEN (trim(v_ctx ->> 'age_years'))::numeric
        ELSE NULL
    END;
    v_weight_kg numeric := CASE
        WHEN COALESCE(trim(v_ctx ->> 'weight_kg'), '') ~ '^\d+(\.\d+)?$'
        THEN (trim(v_ctx ->> 'weight_kg'))::numeric
        ELSE NULL
    END;
    v_egfr numeric := COALESCE(
        CASE WHEN COALESCE(trim(v_ctx ->> 'egfr_ml_min'), '') ~ '^\d+(\.\d+)?$' THEN (trim(v_ctx ->> 'egfr_ml_min'))::numeric END,
        CASE WHEN COALESCE(trim(v_ctx ->> 'crcl_ml_min'), '') ~ '^\d+(\.\d+)?$' THEN (trim(v_ctx ->> 'crcl_ml_min'))::numeric END
    );
    v_gest_weeks numeric := CASE
        WHEN COALESCE(trim(v_ctx ->> 'gestational_weeks'), '') ~ '^\d+(\.\d+)?$'
        THEN (trim(v_ctx ->> 'gestational_weeks'))::numeric
        ELSE NULL
    END;
    v_is_pregnant boolean := COALESCE((v_ctx ->> 'is_pregnant')::boolean, false) OR (v_gest_weeks IS NOT NULL);
    v_is_lactating boolean := COALESCE((v_ctx ->> 'is_lactating')::boolean, false);
    v_hepatic_stage text := lower(NULLIF(trim(COALESCE(v_ctx ->> 'hepatic_child_pugh', '')), ''));
    v_cie10_codes text[] := ARRAY(
        SELECT upper(trim(x))
        FROM jsonb_array_elements_text(COALESCE(v_ctx -> 'cie10_codes', '[]'::jsonb)) x
        WHERE trim(x) <> ''
    );
    v_allergy_classes text[] := ARRAY(
        SELECT lower(trim(x))
        FROM jsonb_array_elements_text(COALESCE(v_ctx -> 'allergy_classes', '[]'::jsonb)) x
        WHERE trim(x) <> ''
    );
    v_clinical_flags text[] := ARRAY(
        SELECT lower(trim(x))
        FROM jsonb_array_elements_text(COALESCE(v_ctx -> 'clinical_flags', '[]'::jsonb)) x
        WHERE trim(x) <> ''
    );
    v_condition_keys text[] := ARRAY(
        SELECT trim(x)
        FROM jsonb_array_elements_text(COALESCE(v_ctx -> 'condition_keys', '[]'::jsonb)) x
        WHERE trim(x) <> ''
    );

    v_resolved_regimen jsonb := '[]'::jsonb;
    v_unresolved_items jsonb := '[]'::jsonb;
    v_interactions jsonb := '[]'::jsonb;
    v_duplications jsonb := '[]'::jsonb;
    v_context_alerts jsonb := '[]'::jsonb;
    v_red_flag_adrs jsonb := '[]'::jsonb;
    v_alternatives jsonb := '[]'::jsonb;
    v_pending_approval_count int := 0;
    v_has_triple_whammy boolean := false;
    v_overall_decision text := 'clear';
    v_requires_override boolean := false;
BEGIN
    WITH raw_inputs AS (
        SELECT
            'candidate'::text AS regimen_role,
            ord::int AS slot_index,
            CASE
                WHEN jsonb_typeof(el) = 'string' THEN
                    CASE WHEN upper(trim(el #>> '{}')) LIKE 'DRG-%' THEN trim(el #>> '{}') ELSE NULL END
                ELSE NULLIF(trim(COALESCE(el ->> 'drug_id', '')), '')
            END AS explicit_drug_id,
            CASE
                WHEN jsonb_typeof(el) = 'string' THEN trim(el #>> '{}')
                ELSE trim(COALESCE(el ->> 'raw_name', el ->> 'medication_name', el ->> 'generic_name', el ->> 'drug_id', ''))
            END AS raw_name,
            CASE WHEN jsonb_typeof(el) = 'object' THEN COALESCE(el ->> 'source', 'prescription_item') ELSE 'prescription_item' END AS source_origin
        FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(p_candidate_drugs) = 'array' THEN p_candidate_drugs ELSE '[]'::jsonb END
        ) WITH ORDINALITY AS t(el, ord)

        UNION ALL

        SELECT
            'comedication'::text AS regimen_role,
            ord::int AS slot_index,
            CASE
                WHEN jsonb_typeof(el) = 'string' THEN
                    CASE WHEN upper(trim(el #>> '{}')) LIKE 'DRG-%' THEN trim(el #>> '{}') ELSE NULL END
                ELSE NULLIF(trim(COALESCE(el ->> 'drug_id', '')), '')
            END AS explicit_drug_id,
            CASE
                WHEN jsonb_typeof(el) = 'string' THEN trim(el #>> '{}')
                ELSE trim(COALESCE(el ->> 'raw_name', el ->> 'medication_name', el ->> 'generic_name', el ->> 'drug_id', ''))
            END AS raw_name,
            CASE WHEN jsonb_typeof(el) = 'object' THEN COALESCE(el ->> 'source', 'active_comedication') ELSE 'active_comedication' END AS source_origin
        FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(p_comedication_drugs) = 'array' THEN p_comedication_drugs ELSE '[]'::jsonb END
        ) WITH ORDINALITY AS t(el, ord)
    ),
    whole_resolution AS (
        SELECT
            ri.*,
            res.matched_id,
            res.inn_es,
            res.family_id,
            res.monograph_status,
            res.publication_status,
            res.resolution_state
        FROM raw_inputs ri
        CROSS JOIN LATERAL public._vademecum_resolve_single_token(
            ri.explicit_drug_id,
            ri.raw_name,
            v_allow_unapproved
        ) res
        WHERE ri.raw_name <> '' OR ri.explicit_drug_id IS NOT NULL
    ),
    expanded_tokens AS (
        -- Matched directly as whole item (including combination drugs with dedicated monographs)
        SELECT
            wr.regimen_role,
            wr.slot_index,
            wr.raw_name,
            wr.source_origin,
            wr.matched_id,
            wr.inn_es,
            wr.family_id,
            wr.monograph_status,
            wr.publication_status,
            wr.resolution_state
        FROM whole_resolution wr
        WHERE wr.matched_id IS NOT NULL
           OR wr.raw_name !~ '(\+|/)'

        UNION ALL

        -- Multi-drug fixed-dose combination fallback (split on '+' or '/' when whole monograph absent)
        SELECT
            wr.regimen_role,
            wr.slot_index,
            trim(part) AS raw_name,
            wr.source_origin,
            part_res.matched_id,
            part_res.inn_es,
            part_res.family_id,
            part_res.monograph_status,
            part_res.publication_status,
            part_res.resolution_state
        FROM whole_resolution wr
        CROSS JOIN LATERAL regexp_split_to_table(wr.raw_name, '\s*(\+|/)\s*') AS part
        CROSS JOIN LATERAL public._vademecum_resolve_single_token(
            NULL,
            trim(part),
            v_allow_unapproved
        ) part_res
        WHERE wr.matched_id IS NULL
          AND wr.raw_name ~ '(\+|/)'
          AND trim(part) <> ''
          AND trim(part) NOT IN ('+', '/')
    ),
    recursive_family_ancestors AS (
        WITH RECURSIVE tree AS (
            SELECT
                id AS root_family_id,
                id AS ancestor_family_id,
                parent_family_id
            FROM public.vademecum_drug_families
            WHERE publication_status = 'approved_published' OR v_allow_unapproved

            UNION ALL

            SELECT
                t.root_family_id,
                pf.id AS ancestor_family_id,
                pf.parent_family_id
            FROM tree t
            JOIN public.vademecum_drug_families pf ON pf.id = t.parent_family_id
            WHERE pf.publication_status = 'approved_published' OR v_allow_unapproved
        )
        SELECT
            root_family_id,
            array_agg(DISTINCT ancestor_family_id) AS ancestors
        FROM tree
        GROUP BY root_family_id
    ),
    regimen_eval AS (
        SELECT
            et.regimen_role || ':' || et.slot_index::text || ':' || COALESCE(et.matched_id, et.raw_name) AS slot_key,
            et.*,
            COALESCE(rfa.ancestors, '{}'::text[]) AS family_ancestors,
            ing.guardia_priority,
            ing.guardia_adult_dosing,
            ing.renal_adjustment_summary,
            ing.hepatic_adjustment_summary,
            ing.pregnancy_lactation_summary
        FROM expanded_tokens et
        LEFT JOIN recursive_family_ancestors rfa ON rfa.root_family_id = et.family_id
        LEFT JOIN public.vademecum_active_ingredients ing
               ON ing.id = et.matched_id
              AND (ing.publication_status = 'approved_published' OR v_allow_unapproved)
    ),
    active_approved_regimen AS (
        SELECT *
        FROM regimen_eval
        WHERE matched_id IS NOT NULL
          AND resolution_state <> 'pending_clinical_approval'
    )
    SELECT
        COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'regimen_role', r.regimen_role,
                'slot_index', r.slot_index,
                'raw_name', r.raw_name,
                'source_origin', r.source_origin,
                'drug_id', r.matched_id,
                'inn_es', r.inn_es,
                'family_id', r.family_id,
                'family_ancestors', r.family_ancestors,
                'monograph_status', r.monograph_status,
                'publication_status', r.publication_status,
                'resolution_state', r.resolution_state,
                'guardia_priority', r.guardia_priority,
                'guardia_adult_dosing', r.guardia_adult_dosing,
                'renal_adjustment_summary', r.renal_adjustment_summary,
                'hepatic_adjustment_summary', r.hepatic_adjustment_summary,
                'pregnancy_lactation_summary', r.pregnancy_lactation_summary
            ) ORDER BY (r.regimen_role = 'candidate') DESC, r.slot_index, r.inn_es)
            FROM active_approved_regimen r
        ), '[]'::jsonb),

        COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'regimen_role', r.regimen_role,
                'slot_index', r.slot_index,
                'raw_name', r.raw_name,
                'matched_drug_id', r.matched_id,
                'matched_inn_es', r.inn_es,
                'reason', r.resolution_state
            ) ORDER BY (r.regimen_role = 'candidate') DESC, r.slot_index)
            FROM regimen_eval r
            WHERE r.resolution_state <> 'resolved_validated'
        ), '[]'::jsonb),

        (
            SELECT count(*)::int
            FROM regimen_eval r
            WHERE r.resolution_state = 'pending_clinical_approval'
        ),

        -- Pairwise interactions across the ENTIRE treatment regimen (cand<->cand, cand<->comed, comed<->comed)
        COALESCE((
            SELECT jsonb_agg(row_to_json(int_hit) ORDER BY
                CASE int_hit.severity_tier
                    WHEN 'contraindicated' THEN 1
                    WHEN 'major_action_required' THEN 2
                    WHEN 'moderate_monitor' THEN 3
                    ELSE 4
                END,
                (int_hit.interaction_scope = 'candidate_vs_candidate') DESC,
                (int_hit.interaction_scope = 'candidate_vs_comedication') DESC,
                int_hit.interaction_id
            )
            FROM (
                SELECT DISTINCT ON (
                    i.id,
                    LEAST(r1.slot_key, r2.slot_key),
                    GREATEST(r1.slot_key, r2.slot_key)
                )
                    i.id AS interaction_id,
                    CASE
                        WHEN r1.regimen_role = 'candidate' AND r2.regimen_role = 'candidate' THEN 'candidate_vs_candidate'
                        WHEN r1.regimen_role = 'comedication' AND r2.regimen_role = 'comedication' THEN 'comedication_vs_comedication'
                        ELSE 'candidate_vs_comedication'
                    END AS interaction_scope,
                    r1.matched_id AS left_drug_id,
                    r1.inn_es AS left_inn_es,
                    r1.regimen_role AS left_role,
                    r2.matched_id AS right_drug_id,
                    r2.inn_es AS right_inn_es,
                    r2.regimen_role AS right_role,
                    i.interaction_type,
                    i.severity_tier,
                    i.clinical_consequence,
                    i.onset_window,
                    i.action_now,
                    i.monitoring_required,
                    i.mechanism,
                    i.aucr_or_magnitude,
                    i.evidence_level,
                    i.source_chapter_id,
                    i.source_pages,
                    i.justified_alternatives
                FROM active_approved_regimen r1
                JOIN active_approved_regimen r2
                  ON r1.slot_key < r2.slot_key
                 AND r1.matched_id <> r2.matched_id
                JOIN public.vademecum_drug_interactions i
                  ON (i.publication_status = 'approved_published' OR v_allow_unapproved)
                 AND (
                     (
                         i.drug_a_id = r1.matched_id AND (
                             i.target_drug_id = r2.matched_id
                             OR (i.target_family_id IS NOT NULL AND i.target_family_id = ANY(r2.family_ancestors))
                         )
                     )
                     OR (
                         i.drug_a_id = r2.matched_id AND (
                             i.target_drug_id = r1.matched_id
                             OR (i.target_family_id IS NOT NULL AND i.target_family_id = ANY(r1.family_ancestors))
                         )
                     )
                 )
            ) int_hit
        ), '[]'::jsonb),

        -- Therapeutic duplications & Triple Whammy across full treatment
        COALESCE((
            SELECT jsonb_agg(row_to_json(dup) ORDER BY dup.severity_tier, dup.duplication_type)
            FROM (
                -- Exact ingredient duplication
                SELECT DISTINCT
                    'exact_ingredient_duplicate'::text AS duplication_type,
                    'major_action_required'::text AS severity_tier,
                    r1.matched_id AS shared_code,
                    r1.inn_es AS shared_label,
                    r1.matched_id AS drug_a_id,
                    r1.inn_es AS drug_a_inn_es,
                    r1.regimen_role AS drug_a_role,
                    r2.matched_id AS drug_b_id,
                    r2.inn_es AS drug_b_inn_es,
                    r2.regimen_role AS drug_b_role,
                    format('Duplicación exacta del principio activo %s entre %s y %s.', r1.inn_es, r1.regimen_role, r2.regimen_role) AS clinical_message
                FROM active_approved_regimen r1
                JOIN active_approved_regimen r2
                  ON r1.slot_key < r2.slot_key
                 AND r1.matched_id = r2.matched_id

                UNION ALL

                -- Same clinical pharmacological class duplication (excludes generic PK classifier families)
                SELECT DISTINCT
                    'same_class_duplication'::text AS duplication_type,
                    CASE
                        WHEN fam.id IN ('FAM-NSAID', 'FAM-IECA', 'FAM-ARA2', 'FAM-ARNI', 'FAM-DOAC-ANTI-XA', 'FAM-DOAC-ANTI-IIA', 'FAM-ANTAGONISTAS-VITAMINA-K') THEN 'major_action_required'
                        ELSE 'moderate_monitor'
                    END AS severity_tier,
                    fam.id AS shared_code,
                    fam.name_es AS shared_label,
                    r1.matched_id AS drug_a_id,
                    r1.inn_es AS drug_a_inn_es,
                    r1.regimen_role AS drug_a_role,
                    r2.matched_id AS drug_b_id,
                    r2.inn_es AS drug_b_inn_es,
                    r2.regimen_role AS drug_b_role,
                    format('Posible duplicidad terapéutica en clase %s (%s + %s). Verificar indicación clínica antes de combinar.', fam.name_es, r1.inn_es, r2.inn_es) AS clinical_message
                FROM active_approved_regimen r1
                JOIN active_approved_regimen r2
                  ON r1.slot_key < r2.slot_key
                 AND r1.matched_id <> r2.matched_id
                CROSS JOIN LATERAL unnest(r1.family_ancestors) fa1
                CROSS JOIN LATERAL unnest(r2.family_ancestors) fa2
                JOIN public.vademecum_drug_families fam ON fam.id = fa1
                WHERE fa1 = fa2
                  AND fam.clinical_domain <> 'pk_classifier'
                  AND fam.id NOT IN ('FAM-INHIBIDORES-CYP3A4', 'FAM-INHIBIDORES-PGP', 'FAM-INDUCTORES-FUERTES-CYP')
            ) dup
        ), '[]'::jsonb),

        -- Triple Whammy triad check across full treatment (IECA/ARA2/ARNi + Diuretic + NSAID)
        (
            EXISTS (SELECT 1 FROM active_approved_regimen r WHERE r.family_ancestors && ARRAY['FAM-IECA', 'FAM-ARA2', 'FAM-ARNI']::text[])
            AND EXISTS (SELECT 1 FROM active_approved_regimen r WHERE r.family_ancestors && ARRAY['FAM-DIURETICOS-ASA-TIAZIDA', 'FAM-AHORRADORES-POTASIO']::text[])
            AND EXISTS (SELECT 1 FROM active_approved_regimen r WHERE r.family_ancestors && ARRAY['FAM-NSAID']::text[])
        ),

        -- Context alerts evaluated across ALL drugs in the full treatment (never triggered blindly on empty context!)
        COALESCE((
            SELECT jsonb_agg(row_to_json(ctx_hit) ORDER BY
                CASE ctx_hit.severity_tier
                    WHEN 'contraindicated' THEN 1
                    WHEN 'major_action_required' THEN 2
                    WHEN 'moderate_monitor' THEN 3
                    ELSE 4
                END,
                (ctx_hit.regimen_role = 'candidate') DESC,
                ctx_hit.rule_id
            )
            FROM (
                SELECT DISTINCT ON (r.id, reg.slot_key)
                    r.id AS rule_id,
                    reg.regimen_role,
                    reg.matched_id AS target_drug_id,
                    reg.inn_es AS target_inn_es,
                    r.context_domain,
                    r.condition_key,
                    r.condition_label_es,
                    r.threshold_spec,
                    r.severity_tier,
                    r.clinical_consequence,
                    r.dose_adjustment_rule,
                    r.action_now,
                    r.monitoring_required,
                    r.cross_reactivity_evidence,
                    r.cie10_codes,
                    r.evidence_level,
                    r.source_chapter_id,
                    r.source_pages
                FROM active_approved_regimen reg
                JOIN public.vademecum_patient_context_rules r
                  ON (r.publication_status = 'approved_published' OR v_allow_unapproved)
                 AND (
                     r.drug_id = reg.matched_id
                     OR (r.family_id IS NOT NULL AND r.family_id = ANY(reg.family_ancestors))
                 )
                WHERE
                    (cardinality(v_condition_keys) > 0 AND r.condition_key = ANY(v_condition_keys))
                    OR (cardinality(v_clinical_flags) > 0 AND r.match_clinical_flags && v_clinical_flags)
                    OR (cardinality(v_allergy_classes) > 0 AND r.match_allergy_classes && v_allergy_classes)
                    OR (
                        cardinality(v_cie10_codes) > 0
                        AND cardinality(r.cie10_codes) > 0
                        AND EXISTS (
                            SELECT 1
                            FROM unnest(r.cie10_codes) rc,
                                 unnest(v_cie10_codes) pc
                            WHERE pc LIKE upper(rc) || '%'
                        )
                    )
                    OR (r.context_domain = 'pregnancy' AND v_is_pregnant AND (
                        r.rule_metric IS DISTINCT FROM 'gestational_weeks'
                        OR (r.rule_operator = '>' AND v_gest_weeks IS NOT NULL AND v_gest_weeks > r.rule_min_value)
                        OR (r.rule_operator = '>=' AND v_gest_weeks IS NOT NULL AND v_gest_weeks >= r.rule_min_value)
                    ))
                    OR (r.context_domain = 'lactation' AND v_is_lactating)
                    OR (
                        r.rule_metric IN ('egfr_ml_min', 'crcl_ml_min')
                        AND v_egfr IS NOT NULL
                        AND (
                            (r.rule_operator = '<' AND v_egfr < r.rule_min_value)
                            OR (r.rule_operator = '<=' AND v_egfr <= r.rule_min_value)
                            OR (r.rule_operator = '>' AND v_egfr > r.rule_min_value)
                            OR (r.rule_operator = '>=' AND v_egfr >= r.rule_min_value)
                            OR (r.rule_operator = 'between' AND v_egfr BETWEEN r.rule_min_value AND r.rule_max_value)
                        )
                    )
                    OR (
                        r.rule_metric = 'age_years'
                        AND v_age_years IS NOT NULL
                        AND (
                            (r.rule_operator = '<' AND v_age_years < r.rule_min_value)
                            OR (r.rule_operator = '<=' AND v_age_years <= r.rule_min_value)
                            OR (r.rule_operator = '>' AND v_age_years > r.rule_min_value)
                            OR (r.rule_operator = '>=' AND v_age_years >= r.rule_min_value)
                            OR (r.rule_operator = 'between' AND v_age_years BETWEEN r.rule_min_value AND r.rule_max_value)
                        )
                    )
                    OR (
                        r.rule_metric = 'weight_kg'
                        AND v_weight_kg IS NOT NULL
                        AND (
                            (r.rule_operator = '<' AND v_weight_kg < r.rule_min_value)
                            OR (r.rule_operator = '<=' AND v_weight_kg <= r.rule_min_value)
                        )
                    )
                    OR (
                        r.rule_metric = 'hepatic_child_pugh'
                        AND v_hepatic_stage IS NOT NULL
                        AND v_hepatic_stage NOT IN ('none', 'normal')
                    )
            ) ctx_hit
        ), '[]'::jsonb),

        -- Red-flag & serious adverse reactions across ALL resolved drugs in regimen
        COALESCE((
            SELECT jsonb_agg(row_to_json(adr_hit) ORDER BY
                (adr_hit.guardia_alert_tier = 'red_flag_stop_immediately') DESC,
                (adr_hit.regimen_role = 'candidate') DESC,
                adr_hit.adr_id
            )
            FROM (
                SELECT DISTINCT ON (ar.id, reg.matched_id)
                    ar.id AS adr_id,
                    reg.regimen_role,
                    reg.matched_id AS target_drug_id,
                    reg.inn_es AS target_inn_es,
                    ar.organ_system,
                    ar.reaction_name_es,
                    ar.guardia_alert_tier,
                    ar.clinical_presentation,
                    ar.predisposing_factors,
                    ar.action_now,
                    ar.evidence_level,
                    ar.source_chapter_id,
                    ar.source_pages
                FROM active_approved_regimen reg
                JOIN public.vademecum_adverse_reactions ar
                  ON (ar.publication_status = 'approved_published' OR v_allow_unapproved)
                 AND (
                     ar.drug_id = reg.matched_id
                     OR (ar.family_id IS NOT NULL AND ar.family_id = ANY(reg.family_ancestors))
                 )
                WHERE ar.guardia_alert_tier IN ('red_flag_stop_immediately', 'serious_monitor')
            ) adr_hit
        ), '[]'::jsonb),

        -- Justified alternatives for all resolved drugs in the treatment
        COALESCE((
            SELECT jsonb_agg(row_to_json(alt_hit) ORDER BY alt_hit.problematic_drug_id, alt_hit.alternative_drug_id)
            FROM (
                SELECT DISTINCT ON (alt.id)
                    alt.id AS alternative_id,
                    alt.problematic_drug_id,
                    prob_ing.inn_es AS problematic_inn_es,
                    alt.blocking_scenario_key,
                    alt.blocking_scenario_es,
                    alt.alternative_drug_id,
                    alt_ing.inn_es AS alternative_inn_es,
                    alt.clinical_justification,
                    alt.metabolic_or_safety_advantage,
                    alt.cross_reactivity_status,
                    alt.residual_risks_and_limits,
                    alt.evidence_level,
                    alt.source_chapter_id,
                    alt.source_pages
                FROM active_approved_regimen reg
                JOIN public.vademecum_therapeutic_alternatives alt
                  ON alt.problematic_drug_id = reg.matched_id
                 AND (alt.publication_status = 'approved_published' OR v_allow_unapproved)
                JOIN public.vademecum_active_ingredients prob_ing ON prob_ing.id = alt.problematic_drug_id
                JOIN public.vademecum_active_ingredients alt_ing
                  ON alt_ing.id = alt.alternative_drug_id
                 AND (alt_ing.publication_status = 'approved_published' OR v_allow_unapproved)
            ) alt_hit
        ), '[]'::jsonb)
    INTO
        v_resolved_regimen,
        v_unresolved_items,
        v_pending_approval_count,
        v_interactions,
        v_duplications,
        v_has_triple_whammy,
        v_context_alerts,
        v_red_flag_adrs,
        v_alternatives;

    IF v_has_triple_whammy THEN
        v_duplications := v_duplications || jsonb_build_array(
            jsonb_build_object(
                'duplication_type', 'triple_whammy_nephrotoxic_triad',
                'severity_tier', 'major_action_required',
                'shared_code', 'TRIPLE_WHAMMY',
                'shared_label', 'Triple Whammy (IECA/ARA2/ARNi + Diurético + AINE)',
                'clinical_message', 'Combinación concomitante de inhibidor RAS + diurético + AINE en el tratamiento completo: riesgo agudo de lesión renal aguda prerrenal/hemodinámica e hiperpotasemia.'
            )
        );
    END IF;

    -- Overall Guardia decision hierarchy
    IF EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_interactions) x WHERE x ->> 'severity_tier' = 'contraindicated'
        UNION ALL
        SELECT 1 FROM jsonb_array_elements(v_context_alerts) x WHERE x ->> 'severity_tier' = 'contraindicated'
    ) THEN
        v_overall_decision := 'contraindicated';
        v_requires_override := true;
    ELSIF EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_interactions) x WHERE x ->> 'severity_tier' = 'major_action_required'
        UNION ALL
        SELECT 1 FROM jsonb_array_elements(v_context_alerts) x WHERE x ->> 'severity_tier' = 'major_action_required'
        UNION ALL
        SELECT 1 FROM jsonb_array_elements(v_duplications) x WHERE x ->> 'severity_tier' = 'major_action_required'
    ) THEN
        v_overall_decision := 'major_action_required';
        v_requires_override := true;
    ELSIF jsonb_array_length(v_interactions) > 0
       OR jsonb_array_length(v_context_alerts) > 0
       OR jsonb_array_length(v_duplications) > 0 THEN
        v_overall_decision := 'moderate_monitor';
    ELSIF v_pending_approval_count > 0 AND jsonb_array_length(v_resolved_regimen) = 0 THEN
        v_overall_decision := 'pending_clinical_approval';
    ELSIF jsonb_array_length(v_unresolved_items) > 0 THEN
        v_overall_decision := 'incomplete_coverage';
    ELSE
        v_overall_decision := 'clear';
    END IF;

    RETURN jsonb_build_object(
        'published_only', NOT v_allow_unapproved,
        'pending_approval_count', v_pending_approval_count,
        'overall_decision', v_overall_decision,
        'requires_override_reason', v_requires_override,
        'summary', jsonb_build_object(
            'resolved_count', jsonb_array_length(v_resolved_regimen),
            'unresolved_count', jsonb_array_length(v_unresolved_items),
            'interactions_count', jsonb_array_length(v_interactions),
            'duplications_count', jsonb_array_length(v_duplications),
            'context_alerts_count', jsonb_array_length(v_context_alerts),
            'red_flag_adrs_count', jsonb_array_length(v_red_flag_adrs),
            'alternatives_count', jsonb_array_length(v_alternatives)
        ),
        'resolved_regimen', v_resolved_regimen,
        'unresolved_items', v_unresolved_items,
        'interactions', v_interactions,
        'duplication_alerts', v_duplications,
        'patient_context_alerts', v_context_alerts,
        'guardia_red_flag_adrs', v_red_flag_adrs,
        'justified_alternatives', v_alternatives
    );
END;
$$;

REVOKE ALL ON FUNCTION public.evaluate_treatment_guardia(jsonb, jsonb, jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.evaluate_treatment_guardia(jsonb, jsonb, jsonb, boolean) TO authenticated, service_role;

-- Backwards-compatible wrapper for legacy single-candidate callers
DROP FUNCTION IF EXISTS public.evaluate_prescription_guardia(text, text[], text[]);
CREATE OR REPLACE FUNCTION public.evaluate_prescription_guardia(
    p_candidate_drug_id  text,
    p_comedication_ids   text[] DEFAULT '{}',
    p_context_keys       text[] DEFAULT '{}',
    p_include_unapproved boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_candidate jsonb := '[]'::jsonb;
    v_comeds jsonb := '[]'::jsonb;
    v_ctx jsonb := '{}'::jsonb;
    v_res jsonb;
    v_first_candidate jsonb;
BEGIN
    IF NULLIF(trim(COALESCE(p_candidate_drug_id, '')), '') IS NOT NULL THEN
        v_candidate := jsonb_build_array(jsonb_build_object('drug_id', trim(p_candidate_drug_id)));
    END IF;

    IF p_comedication_ids IS NOT NULL AND cardinality(p_comedication_ids) > 0 THEN
        v_comeds := (
            SELECT COALESCE(jsonb_agg(jsonb_build_object('drug_id', trim(x))), '[]'::jsonb)
            FROM unnest(p_comedication_ids) x
            WHERE trim(COALESCE(x, '')) <> ''
        );
    END IF;

    IF p_context_keys IS NOT NULL AND cardinality(p_context_keys) > 0 THEN
        v_ctx := jsonb_build_object('condition_keys', to_jsonb(p_context_keys));
    END IF;

    v_res := public.evaluate_treatment_guardia(v_candidate, v_comeds, v_ctx, p_include_unapproved);

    SELECT el INTO v_first_candidate
    FROM jsonb_array_elements(COALESCE(v_res -> 'resolved_regimen', '[]'::jsonb)) el
    WHERE el ->> 'regimen_role' = 'candidate'
    LIMIT 1;

    RETURN v_res || jsonb_build_object(
        'found', v_first_candidate IS NOT NULL,
        'candidate', v_first_candidate
    );
END;
$$;

REVOKE ALL ON FUNCTION public.evaluate_prescription_guardia(text, text[], text[], boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.evaluate_prescription_guardia(text, text[], text[], boolean) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 12. CROSS-DOCTOR PATIENT TREATMENT HYDRATION & GOVERNANCE RPCS
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_patient_active_treatment_context(
    p_patient_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_is_service_role boolean := COALESCE((auth.jwt() ->> 'role') = 'service_role', false);
    v_is_self_patient boolean := false;
    v_age_years integer;
    v_gender text;
    v_allergies text[] := '{}';
    v_chronic_conditions text[] := '{}';
    v_med_text text;
    v_active_rx jsonb := '[]'::jsonb;
    v_anamnesis_id uuid;
BEGIN
    IF p_patient_id IS NULL THEN
        RAISE EXCEPTION 'patient_id_required' USING ERRCODE = '22023';
    END IF;

    SELECT EXISTS (
        SELECT 1
        FROM public.patients p
        WHERE p.id = p_patient_id
          AND p.user_id = v_uid
    ) INTO v_is_self_patient;

    IF NOT v_is_service_role
       AND NOT public.is_platform_or_org_admin(v_uid)
       AND NOT v_is_self_patient
       AND NOT public.doctor_has_patient_access_by_id(p_patient_id) THEN
        RAISE EXCEPTION 'Not authorized to inspect this patient treatment context'
            USING ERRCODE = '42501';
    END IF;

    SELECT
        CASE WHEN p.birth_date IS NOT NULL THEN pg_catalog.date_part('year', pg_catalog.age(p.birth_date))::int ELSE NULL END,
        p.gender,
        COALESCE(
            ARRAY(
                SELECT pg_catalog.btrim(x)
                FROM pg_catalog.unnest(COALESCE(p.allergies, '{}'::text[])) x
                WHERE pg_catalog.btrim(x) <> ''
            ),
            '{}'::text[]
        )
    INTO v_age_years, v_gender, v_allergies
    FROM public.patients p
    WHERE p.id = p_patient_id
    LIMIT 1;

    SELECT a.id INTO v_anamnesis_id
    FROM public.anamnesis a
    WHERE a.patient_id = p_patient_id
    ORDER BY a.updated_at DESC
    LIMIT 1;

    IF v_anamnesis_id IS NOT NULL THEN
        SELECT
            NULLIF(pg_catalog.string_agg(DISTINCT meds_val, '; '), ''),
            COALESCE(array_agg(DISTINCT chronic_val) FILTER (WHERE chronic_val IS NOT NULL), '{}'::text[]),
            COALESCE(v_allergies || array_agg(DISTINCT allergy_val) FILTER (WHERE allergy_val IS NOT NULL), v_allergies)
        INTO v_med_text, v_chronic_conditions, v_allergies
        FROM (
            SELECT
                CASE
                    WHEN pg_catalog.lower(sec.section) LIKE '%medicamento%' OR pg_catalog.lower(sec.section) LIKE '%medication%'
                    THEN NULLIF(pg_catalog.btrim(kv.value #>> '{}'), '')
                END AS meds_val,
                CASE
                    WHEN pg_catalog.lower(sec.section) LIKE '%enfermedad%' OR pg_catalog.lower(sec.section) LIKE '%patolog%' OR pg_catalog.lower(sec.section) LIKE '%condition%'
                    THEN NULLIF(pg_catalog.btrim(kv.value #>> '{}'), '')
                END AS chronic_val,
                CASE
                    WHEN pg_catalog.lower(sec.section) LIKE '%alergia%'
                    THEN NULLIF(pg_catalog.btrim(kv.value #>> '{}'), '')
                END AS allergy_val
            FROM public.anamnesis_sections sec
            CROSS JOIN LATERAL jsonb_each(COALESCE(sec.data, '{}'::jsonb)) kv
            WHERE sec.anamnesis_id = v_anamnesis_id
              AND jsonb_typeof(kv.value) = 'string'
              AND pg_catalog.lower(kv.value #>> '{}') NOT LIKE '%niega%'
              AND pg_catalog.lower(kv.value #>> '{}') NOT LIKE '%no documentado%'
        ) extracted;
    END IF;

    -- Active prescriptions across ALL authorized prescribers for safety screening
    SELECT COALESCE(jsonb_agg(rx_row ORDER BY rx_row.created_at DESC), '[]'::jsonb)
    INTO v_active_rx
    FROM (
        SELECT
            pr.id AS prescription_id,
            pr.status,
            pr.created_at,
            COALESCE(pr.clinical_data -> 'items', '[]'::jsonb) AS items,
            pr.clinical_data ->> 'medication_name' AS primary_medication_name,
            pr.clinical_data ->> 'dosage' AS primary_dosage,
            pr.clinical_data ->> 'diagnosis' AS diagnosis
        FROM public.prescriptions pr
        WHERE pr.patient_id = p_patient_id
          AND pr.status IN ('signed', 'sent', 'dispensed_partial', 'dispensed_total', 'activa', 'active')
        ORDER BY pr.created_at DESC
        LIMIT 25
    ) rx_row;

    RETURN jsonb_build_object(
        'patient_id', p_patient_id,
        'age_years', v_age_years,
        'gender', v_gender,
        'allergies', to_jsonb(COALESCE(v_allergies, '{}'::text[])),
        'chronic_conditions', to_jsonb(COALESCE(v_chronic_conditions, '{}'::text[])),
        'anamnesis_medications_text', v_med_text,
        'active_prescriptions', v_active_rx
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_patient_active_treatment_context(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_patient_active_treatment_context(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.log_vademecum_regimen_evaluation(
    p_patient_id          uuid,
    p_overall_decision    text,
    p_candidate_drugs     jsonb,
    p_comedication_drugs  jsonb,
    p_patient_context     jsonb,
    p_evaluation_snapshot jsonb,
    p_override_reason     text DEFAULT NULL,
    p_prescription_id     uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_doctor_id uuid;
    v_doctor_country text;
    v_eval_id uuid;
BEGIN
    IF p_patient_id IS NULL THEN
        RAISE EXCEPTION 'patient_id_required' USING ERRCODE = '22023';
    END IF;

    SELECT d.id, d.care_country
    INTO v_doctor_id, v_doctor_country
    FROM public.doctors d
    WHERE d.user_id = v_uid
      AND d.active IS TRUE
    LIMIT 1;

    IF v_doctor_id IS NULL OR NOT public.doctor_has_patient_access_by_id(p_patient_id) THEN
        RAISE EXCEPTION 'Not authorized to record clinical vademecum evaluation for this patient'
            USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.vademecum_regimen_evaluations (
        doctor_id,
        patient_id,
        prescription_id,
        care_country,
        overall_decision,
        candidate_drugs,
        comedication_drugs,
        patient_context,
        evaluation_snapshot,
        override_reason,
        overridden_by_user_id
    ) VALUES (
        v_doctor_id,
        p_patient_id,
        p_prescription_id,
        v_doctor_country,
        p_overall_decision,
        COALESCE(p_candidate_drugs, '[]'::jsonb),
        COALESCE(p_comedication_drugs, '[]'::jsonb),
        COALESCE(p_patient_context, '{}'::jsonb),
        COALESCE(p_evaluation_snapshot, '{}'::jsonb),
        NULLIF(pg_catalog.btrim(COALESCE(p_override_reason, '')), ''),
        CASE WHEN NULLIF(pg_catalog.btrim(COALESCE(p_override_reason, '')), '') IS NOT NULL THEN v_uid ELSE NULL END
    )
    RETURNING id INTO v_eval_id;

    RETURN v_eval_id;
END;
$$;

REVOKE ALL ON FUNCTION public.log_vademecum_regimen_evaluation(uuid, text, jsonb, jsonb, jsonb, jsonb, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_vademecum_regimen_evaluation(uuid, text, jsonb, jsonb, jsonb, jsonb, text, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.approve_vademecum_publication(
    p_chapter_id                 text,
    p_target_status              text DEFAULT 'approved_published',
    p_reviewer_notes             text DEFAULT NULL,
    p_admin_approval_decision_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_is_service_role boolean := COALESCE((auth.jwt() ->> 'role') = 'service_role', false);
    v_action_type text;
    v_chapters_n int := 0;
    v_families_n int := 0;
    v_ingredients_n int := 0;
    v_interactions_n int := 0;
    v_context_n int := 0;
    v_adrs_n int := 0;
    v_alts_n int := 0;
BEGIN
    IF NOT v_is_service_role AND NOT public.is_platform_or_org_admin(v_uid) THEN
        RAISE EXCEPTION 'Only platform admins or service_role may publish clinical vademecum data'
            USING ERRCODE = '42501';
    END IF;

    IF p_target_status NOT IN ('approved_published', 'archived', 'pending_clinical_approval') THEN
        RAISE EXCEPTION 'Invalid target publication_status: %', p_target_status
            USING ERRCODE = '22023';
    END IF;

    v_action_type := CASE p_target_status
        WHEN 'approved_published' THEN 'records_approved_published'
        WHEN 'archived' THEN 'records_archived'
        ELSE 'chapter_submitted'
    END;

    -- Never publish incomplete/non-validated monographs or pending extractions
    IF p_target_status = 'approved_published' AND NOT EXISTS (
        SELECT 1 FROM public.vademecum_chapters c
        WHERE c.id = p_chapter_id AND c.status = 'completed_validated'
    ) THEN
        RAISE EXCEPTION 'Chapter % is not completed_validated and cannot be approved as published clinical content', p_chapter_id
            USING ERRCODE = '23514';
    END IF;

    UPDATE public.vademecum_chapters
    SET publication_status = p_target_status,
        approved_by = CASE WHEN p_target_status = 'approved_published' THEN v_uid ELSE approved_by END,
        approved_at = CASE WHEN p_target_status = 'approved_published' THEN pg_catalog.now() ELSE approved_at END,
        approval_notes = COALESCE(p_reviewer_notes, approval_notes)
    WHERE id = p_chapter_id;
    GET DIAGNOSTICS v_chapters_n = ROW_COUNT;

    UPDATE public.vademecum_drug_families
    SET publication_status = p_target_status,
        approved_by = CASE WHEN p_target_status = 'approved_published' THEN v_uid ELSE approved_by END,
        approved_at = CASE WHEN p_target_status = 'approved_published' THEN pg_catalog.now() ELSE approved_at END,
        approval_notes = COALESCE(p_reviewer_notes, approval_notes)
    WHERE source_chapter_id = p_chapter_id
      AND (p_target_status <> 'approved_published' OR validation_status = 'validated');
    GET DIAGNOSTICS v_families_n = ROW_COUNT;

    UPDATE public.vademecum_active_ingredients
    SET publication_status = p_target_status,
        approved_by = CASE WHEN p_target_status = 'approved_published' THEN v_uid ELSE approved_by END,
        approved_at = CASE WHEN p_target_status = 'approved_published' THEN pg_catalog.now() ELSE approved_at END,
        approval_notes = COALESCE(p_reviewer_notes, approval_notes)
    WHERE primary_chapter_id = p_chapter_id
      AND (p_target_status <> 'approved_published' OR (monograph_status = 'validated_monograph' AND validation_status = 'validated'));
    GET DIAGNOSTICS v_ingredients_n = ROW_COUNT;

    UPDATE public.vademecum_drug_interactions
    SET publication_status = p_target_status,
        approved_by = CASE WHEN p_target_status = 'approved_published' THEN v_uid ELSE approved_by END,
        approved_at = CASE WHEN p_target_status = 'approved_published' THEN pg_catalog.now() ELSE approved_at END,
        approval_notes = COALESCE(p_reviewer_notes, approval_notes)
    WHERE source_chapter_id = p_chapter_id
      AND (p_target_status <> 'approved_published' OR validation_status = 'validated');
    GET DIAGNOSTICS v_interactions_n = ROW_COUNT;

    UPDATE public.vademecum_patient_context_rules
    SET publication_status = p_target_status,
        approved_by = CASE WHEN p_target_status = 'approved_published' THEN v_uid ELSE approved_by END,
        approved_at = CASE WHEN p_target_status = 'approved_published' THEN pg_catalog.now() ELSE approved_at END,
        approval_notes = COALESCE(p_reviewer_notes, approval_notes)
    WHERE source_chapter_id = p_chapter_id
      AND (p_target_status <> 'approved_published' OR validation_status = 'validated');
    GET DIAGNOSTICS v_context_n = ROW_COUNT;

    UPDATE public.vademecum_adverse_reactions
    SET publication_status = p_target_status,
        approved_by = CASE WHEN p_target_status = 'approved_published' THEN v_uid ELSE approved_by END,
        approved_at = CASE WHEN p_target_status = 'approved_published' THEN pg_catalog.now() ELSE approved_at END,
        approval_notes = COALESCE(p_reviewer_notes, approval_notes)
    WHERE source_chapter_id = p_chapter_id
      AND (p_target_status <> 'approved_published' OR validation_status = 'validated');
    GET DIAGNOSTICS v_adrs_n = ROW_COUNT;

    UPDATE public.vademecum_therapeutic_alternatives
    SET publication_status = p_target_status,
        approved_by = CASE WHEN p_target_status = 'approved_published' THEN v_uid ELSE approved_by END,
        approved_at = CASE WHEN p_target_status = 'approved_published' THEN pg_catalog.now() ELSE approved_at END,
        approval_notes = COALESCE(p_reviewer_notes, approval_notes)
    WHERE source_chapter_id = p_chapter_id
      AND (p_target_status <> 'approved_published' OR validation_status = 'validated');
    GET DIAGNOSTICS v_alts_n = ROW_COUNT;

    INSERT INTO public.vademecum_publication_audits (
        actor_user_id,
        action_type,
        chapter_id,
        entity_table,
        affected_count,
        admin_approval_decision_id,
        notes
    ) VALUES (
        v_uid,
        v_action_type,
        p_chapter_id,
        'chapter_bundle',
        v_chapters_n + v_families_n + v_ingredients_n + v_interactions_n + v_context_n + v_adrs_n + v_alts_n,
        p_admin_approval_decision_id,
        p_reviewer_notes
    );

    RETURN jsonb_build_object(
        'chapter_id', p_chapter_id,
        'publication_status', p_target_status,
        'updated_counts', jsonb_build_object(
            'chapters', v_chapters_n,
            'families', v_families_n,
            'active_ingredients', v_ingredients_n,
            'interactions', v_interactions_n,
            'patient_context_rules', v_context_n,
            'adverse_reactions', v_adrs_n,
            'therapeutic_alternatives', v_alts_n
        )
    );
END;
$$;

REVOKE ALL ON FUNCTION public.approve_vademecum_publication(text, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_vademecum_publication(text, text, text, uuid) TO authenticated, service_role;

COMMENT ON TABLE public.vademecum_chapters IS 'Inventario maestro de capítulos/apéndices Goodman & Gilman 14e con control explícito de aprobación publicable.';
COMMENT ON TABLE public.vademecum_drug_interactions IS 'Interacciones fármaco-fármaco y fármaco-familia con capa de decisión en guardia y trazabilidad PK/PD.';
COMMENT ON TABLE public.vademecum_regimen_evaluations IS 'Auditoría inmutable de evaluaciones de tratamiento completo y justificaciones clínicas vinculadas a recetas y pacientes.';
COMMENT ON FUNCTION public.evaluate_treatment_guardia(jsonb, jsonb, jsonb, boolean) IS 'Motor de seguridad clínica de tratamiento completo: evalúa interacciones por pares, duplicidades, Triple Whammy, contexto del paciente, RAM y alternativas en todo el régimen.';
COMMENT ON FUNCTION public.approve_vademecum_publication(text, text, text, uuid) IS 'Puerta explícita de aprobación clínica: promueve contenido validado de pending_clinical_approval a approved_published con auditoría inmutable.';

COMMIT;
