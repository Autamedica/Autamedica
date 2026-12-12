-- ============================================================================
-- Migration: 20261212120000_vademecum_fase_a_triage_and_review_closure.sql
-- Purpose:
--   1) Widen dosing_source check constraint with regulatory Latin-American/EU labels
--      ('ANVISA bula', 'ANMAT prospecto', 'EMA SmPC') aligned with patient FAQ sources.
--   2) Add DRG-DIPIRONA (ANVISA bula / ANMAT prospecto) with interactions, context rules,
--      and critical ADRs under CH-42.
--   3) Close all 8 Fase A NULL-dosing huecos with explicit clinical triage:
--      - Completed & published (2): DRG-TEICOPLANINA, DRG-NORFLOXACINA (ANVISA bula).
--      - Closed without dosing & documented in approval_notes (6):
--        DRG-SULFAMETOXAZOL (monoterapia -> DRG-COTRIMOXAZOL), DRG-CLOXACILINA (vet),
--        DRG-ACIDO-NALIDIXICO (ANVISA 2017 / EMA 2019 withdrawal), DRG-BETRIXABAN
--        (discontinued 2020), DRG-CIRAPARANTAG (phase III investigational),
--        DRG-BACITRACINA (qualitative topical OTC; dose gate preserved).
--   4) Resolve and validate the 4 extracted_pending_review cardiovascular monographs
--      (DRG-CARVEDILOL, DRG-DILTIAZEM, DRG-EPLERENONA, DRG-NITROGLICERINA) and their
--      14 child rows (INT-WIN-001..008, CTX-WIN-001..003, ADR-WIN-001..003).
--   5) Publish the 7 newly dose-qualified validated monographs (275 -> 282) and
--      recompute child publication strictly for validated rows linked to published drugs.
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

-- 1) Widen chk_vademecum_dosing_source without loosening the adult numeric dose gate.
ALTER TABLE public.vademecum_active_ingredients
    DROP CONSTRAINT IF EXISTS chk_vademecum_dosing_source;

ALTER TABLE public.vademecum_active_ingredients
    ADD CONSTRAINT chk_vademecum_dosing_source
    CHECK (dosing_source IS NULL OR dosing_source IN (
        'Goodman 14e', 'FDA label', 'DailyMed', 'ANVISA bula', 'ANMAT prospecto', 'EMA SmPC'
    ));

-- 2) Upsert DRG-DIPIRONA (CH-42) and its validated clinical child rows.
INSERT INTO public.vademecum_active_ingredients (id, inn_es, inn_en, dcb_pt, synonyms, family_id, category, primary_chapter_id, source_pages, monograph_status, guardia_priority, guardia_clinical_indications, mechanism_of_action, atc_code, pk_oral_bioavailability, pk_half_life, pk_protein_binding, metabolism_pathway, elimination_route, guardia_adult_dosing, dosing_source, renal_adjustment_summary, hepatic_adjustment_summary, pregnancy_lactation_summary, evidence_level, bibliographic_ref, validation_status, publication_status, approval_notes, content_hash) VALUES ('DRG-DIPIRONA', 'Dipirona (metamizol)', 'Metamizole', 'Dipirona', ARRAY['Metamizol', 'Metamizol sódico', 'Dipirona sódica', 'Dipirona monoidratada', 'Novalgina', 'Novemina']::text[], NULL, 'Analgésico antipirético pirazolónico (no opioide)', 'CH-42', 'ANVISA Bula Profissional Novalgina (500 mg/1 g VO, 500 mg/mL gotas/IV) ? ANMAT Novemina IF-2026-53815523-APN-DERM#ANMAT (ausente en Goodman 14e por texto EE. UU.)', 'validated_monograph', 'critical', ARRAY['Dolor agudo moderado a intenso (incluyendo cólico renal/biliar y dolor postoperatorio)', 'Fiebre alta que no responde a otras medidas terapéuticas']::text[], 'Derivado pirazolónico profármaco hidrolizado a 4-MAA (4-metilaminoantipirina) que inhibe la síntesis central y periférica de prostaglandinas (COX-1/COX-2) con efecto analgésico, antipirético y espasmolítico, y mínima actividad antiinflamatoria (ANVISA Bula Novalgina ? ANMAT Novemina).', 'N02BB02', 'Absorción oral rápida y casi completa con hidrólisis a 4-MAA (~85% biodisponibilidad del metabolito activo 4-MAA ? Tmax 1 a 1,5 h ? ANVISA Bula Novalgina).', '4-MAA: ~2,6 a 3,7 h (prolongada en adultos mayores y hepatopatía ? metabolitos secundarios 4-AA y 4-FAA hasta 10 h ? ANVISA Bula Novalgina).', '4-MAA ~58% ? 4-AA ~48% ? 4-FAA ~18% (ANVISA Bula Novalgina).', 'Hidrólisis no enzimática a 4-MAA y metabolismo hepático posterior a 4-FAA, 4-AA y 4-AAA (acetilación NAT2 y CYP) ? inductor de CYP2B6 y CYP3A4 (ANVISA Bula Novalgina ? ANMAT Novemina).', 'Excreción predominantemente renal (>90% de la dosis eliminada en orina como metabolitos en 7 días ? ANVISA Bula Novalgina).', 'Adultos y adolescentes >=15 años: VO 500 mg a 1 g hasta 4 veces al día (máx. 4 g/día ? solución gotas 500 mg/mL: 20 a 40 gotas hasta 4 veces/día) | IV lenta (máx. 500 mg [1 mL]/min con paciente en decúbito) o IM profunda: 1 a 2,5 g (2 a 5 mL) dosis única, máx. 5 g/día (10 mL) [ANVISA Bula Profissional: Novalgina (dipirona monoidratada 500 mg/1 g VO, 500 mg/mL gotas e injetável) ? concordante con ANMAT Novemina 500 mg, IF-2026-53815523-APN-DERM#ANMAT].', 'ANVISA bula', 'Evitar dosis altas repetidas en insuficiencia renal por reducción de eliminación de metabolitos ? en tratamientos breves a dosis habituales no suele requerirse reducción (ANVISA Bula Novalgina).', 'Evitar dosis altas repetidas en insuficiencia hepática por prolongación de t1/2 de 4-MAA y riesgo raro de lesión hepática inducida por fármacos (DILI) ? suspender ante ictericia o elevación de transaminasas (ANVISA Bula Novalgina ? ANMAT Novemina).', 'Evitar en 1.er y 2.o trimestre salvo estricta necesidad ? contraindicada en el 3.er trimestre (cierre prematuro del conducto arterioso y disfunción renal fetal). Evitar lactancia hasta 48 h tras su administración (ANVISA Bula Novalgina ? ANMAT Novemina).', 'clinical', 'ANVISA Bula Profissional Novalgina (dipirona monoidratada 500 mg/1 g VO, 500 mg/mL gotas e solução injetável) ? ANMAT Prospecto Novemina 500 mg (IF-2026-53815523-APN-DERM#ANMAT).', 'validated', 'pending_clinical_approval', 'Alta Fase A (uso real AR/BR): ausente en Goodman 14e por ser texto EE. UU. ? monografia y dosis adulta desde ANVISA Bula Profissional Novalgina + ANMAT Novemina IF-2026-53815523-APN-DERM#ANMAT.', '753ab329cc55b1d7') ON CONFLICT (id) DO UPDATE SET inn_es = EXCLUDED.inn_es, inn_en = EXCLUDED.inn_en, dcb_pt = EXCLUDED.dcb_pt, synonyms = EXCLUDED.synonyms, category = EXCLUDED.category, source_pages = EXCLUDED.source_pages, guardia_priority = EXCLUDED.guardia_priority, guardia_clinical_indications = EXCLUDED.guardia_clinical_indications, mechanism_of_action = EXCLUDED.mechanism_of_action, atc_code = EXCLUDED.atc_code, pk_oral_bioavailability = EXCLUDED.pk_oral_bioavailability, pk_half_life = EXCLUDED.pk_half_life, pk_protein_binding = EXCLUDED.pk_protein_binding, metabolism_pathway = EXCLUDED.metabolism_pathway, elimination_route = EXCLUDED.elimination_route, guardia_adult_dosing = EXCLUDED.guardia_adult_dosing, dosing_source = EXCLUDED.dosing_source, renal_adjustment_summary = EXCLUDED.renal_adjustment_summary, hepatic_adjustment_summary = EXCLUDED.hepatic_adjustment_summary, pregnancy_lactation_summary = EXCLUDED.pregnancy_lactation_summary, evidence_level = EXCLUDED.evidence_level, bibliographic_ref = EXCLUDED.bibliographic_ref, validation_status = 'validated', approval_notes = EXCLUDED.approval_notes, content_hash = EXCLUDED.content_hash, updated_at = now();
INSERT INTO public.vademecum_drug_interactions (id, source_chapter_id, source_pages, source_section, drug_a_id, target_type, target_drug_id, target_family_id, interaction_type, severity_tier, clinical_consequence, onset_window, action_now, monitoring_required, patient_risk_modifiers, mechanism, aucr_or_magnitude, evidence_level, justified_alternatives, bibliographic_ref, validation_status, publication_status, content_hash) VALUES ('INT-FASEA-DIP-001', 'CH-42', 'ANVISA Bula Profissional Novalgina (Interações medicamentosas) ? ANMAT Novemina IF-2026-53815523-APN-DERM#ANMAT', 'Dipirona + ácido acetilsalicílico en bajas dosis cardioprotectoras', 'DRG-DIPIRONA', 'drug', 'DRG-ACIDO-ACETILSALICILICO', NULL, 'pharmacodynamic', 'moderate_monitor', 'Dipirona puede atenuar el efecto antiagregante plaquetario del ácido acetilsalicílico en dosis bajas cuando se administran de manera concomitante.', 'hours', 'Usar con precaución en pacientes con AAS en dosis bajas cardioprotectoras ? administrar AAS al menos 30 min antes o considerar paracetamol si requiere uso repetido.', 'Evaluar necesidad de analgesia alternativa en prevención cardiovascular secundaria.', ARRAY['Cardiopatía isquémica', 'Prevención cardiovascular secundaria con AAS']::text[], 'Competencia reversible en el sitio activo de la COX-1 plaquetaria que impide la acetilación irreversible por AAS.', NULL, 'clinical', '[]'::jsonb, 'ANVISA Bula Profissional Novalgina (Interações medicamentosas) ? ANMAT Prospecto Novemina (IF-2026-53815523-APN-DERM#ANMAT).', 'validated', 'pending_clinical_approval', '15c7407e268164f3') ON CONFLICT (id) DO UPDATE SET severity_tier = EXCLUDED.severity_tier, clinical_consequence = EXCLUDED.clinical_consequence, action_now = EXCLUDED.action_now, monitoring_required = EXCLUDED.monitoring_required, mechanism = EXCLUDED.mechanism, bibliographic_ref = EXCLUDED.bibliographic_ref, validation_status = 'validated', content_hash = EXCLUDED.content_hash, updated_at = now();
INSERT INTO public.vademecum_drug_interactions (id, source_chapter_id, source_pages, source_section, drug_a_id, target_type, target_drug_id, target_family_id, interaction_type, severity_tier, clinical_consequence, onset_window, action_now, monitoring_required, patient_risk_modifiers, mechanism, aucr_or_magnitude, evidence_level, justified_alternatives, bibliographic_ref, validation_status, publication_status, content_hash) VALUES ('INT-FASEA-DIP-002', 'CH-42', 'ANVISA Bula Profissional Novalgina (Interações medicamentosas) ? ANMAT Novemina IF-2026-53815523-APN-DERM#ANMAT', 'Dipirona + ciclosporina (inducción CYP2B6/CYP3A4)', 'DRG-DIPIRONA', 'drug', 'DRG-CICLOSPORINA', NULL, 'pharmacokinetic', 'major_action_required', 'Reducción clínicamente significativa de las concentraciones plasmáticas de ciclosporina con riesgo de eficacia inmunosupresora insuficiente o rechazo.', 'days_weeks', 'Evitar uso repetido de dipirona en pacientes con ciclosporina o monitorear concentraciones valle de ciclosporina.', 'Niveles séricos de ciclosporina durante y tras suspender dipirona.', ARRAY['Trasplante de órgano sólido', 'Uso prolongado de dipirona']::text[], 'Inducción de enzimas metabolizadoras CYP2B6 y CYP3A4 por dipirona.', NULL, 'clinical', '[]'::jsonb, 'ANVISA Bula Profissional Novalgina (Interações medicamentosas) ? ANMAT Prospecto Novemina (IF-2026-53815523-APN-DERM#ANMAT).', 'validated', 'pending_clinical_approval', 'cd44ff222c2f6141') ON CONFLICT (id) DO UPDATE SET severity_tier = EXCLUDED.severity_tier, clinical_consequence = EXCLUDED.clinical_consequence, action_now = EXCLUDED.action_now, monitoring_required = EXCLUDED.monitoring_required, mechanism = EXCLUDED.mechanism, bibliographic_ref = EXCLUDED.bibliographic_ref, validation_status = 'validated', content_hash = EXCLUDED.content_hash, updated_at = now();
INSERT INTO public.vademecum_drug_interactions (id, source_chapter_id, source_pages, source_section, drug_a_id, target_type, target_drug_id, target_family_id, interaction_type, severity_tier, clinical_consequence, onset_window, action_now, monitoring_required, patient_risk_modifiers, mechanism, aucr_or_magnitude, evidence_level, justified_alternatives, bibliographic_ref, validation_status, publication_status, content_hash) VALUES ('INT-FASEA-DIP-003', 'CH-42', 'ANVISA Bula Profissional Novalgina (Interações medicamentosas) ? ANMAT Novemina IF-2026-53815523-APN-DERM#ANMAT', 'Dipirona + metotrexato (riesgo de hematotoxicidad)', 'DRG-DIPIRONA', 'drug', 'DRG-METOTREXATO', NULL, 'pharmacodynamic', 'major_action_required', 'Incremento de la hematotoxicidad de metotrexato (citopenias/agranulocitosis), especialmente en pacientes de edad avanzada.', 'days_weeks', 'Evitar la administración concomitante de dipirona con metotrexato.', 'Hemograma completo y vigilancia clínica de fiebre, odinofagia o mucositis.', ARRAY['Edad avanzada', 'Insuficiencia renal', 'Dosis altas de metotrexato']::text[], 'Efecto mielotóxico aditivo y posible reducción del aclaramiento de metotrexato.', NULL, 'clinical', '[]'::jsonb, 'ANVISA Bula Profissional Novalgina (Interações medicamentosas) ? ANMAT Prospecto Novemina (IF-2026-53815523-APN-DERM#ANMAT).', 'validated', 'pending_clinical_approval', '05b918f1a0676067') ON CONFLICT (id) DO UPDATE SET severity_tier = EXCLUDED.severity_tier, clinical_consequence = EXCLUDED.clinical_consequence, action_now = EXCLUDED.action_now, monitoring_required = EXCLUDED.monitoring_required, mechanism = EXCLUDED.mechanism, bibliographic_ref = EXCLUDED.bibliographic_ref, validation_status = 'validated', content_hash = EXCLUDED.content_hash, updated_at = now();
INSERT INTO public.vademecum_patient_context_rules (id, source_chapter_id, source_pages, source_section, applies_to_type, drug_id, family_id, context_domain, condition_key, condition_label_es, threshold_spec, rule_metric, rule_operator, rule_min_value, rule_max_value, match_clinical_flags, match_allergy_classes, cie10_codes, snomed_concept_ids, severity_tier, clinical_consequence, mechanism, dose_adjustment_rule, action_now, monitoring_required, cross_reactivity_evidence, justified_alternatives, evidence_level, bibliographic_ref, validation_status, publication_status, content_hash) VALUES ('CTX-FASEA-DIP-001', 'CH-42', 'ANVISA Bula Profissional Novalgina (Gravidez e lactação) ? ANMAT Novemina IF-2026-53815523-APN-DERM#ANMAT', 'Dipirona en tercer trimestre de embarazo', 'drug', 'DRG-DIPIRONA', NULL, 'pregnancy', 'third_trimester_ge_28w', 'Embarazo en tercer trimestre (>=28 semanas, contraindicación de dipirona)', 'Tercer trimestre de gestación (>=28 semanas)', 'gestational_weeks', '>=', 28.0, NULL, ARRAY['third_trimester_pregnancy']::text[], '{}'::text[], ARRAY['O09', 'Z34']::text[], '{}'::text[], 'contraindicated', 'Riesgo de cierre prematuro del conducto arterioso fetal, disfunción renal fetal y oligohidramnios.', 'Inhibición de la síntesis fetal de prostaglandinas vasodilatadoras por el metabolito activo 4-MAA.', 'CONTRAINDICADA en el tercer trimestre del embarazo ? evitar también en 1.er y 2.o trimestre salvo estricta indicación médica.', 'No prescribir dipirona en el tercer trimestre ? seleccionar paracetamol como alternativa analgésica/antipirética.', 'Confirmar edad gestacional antes de prescribir.', NULL, '[{"drug_id": "DRG-PARACETAMOL", "inn_es": "Paracetamol", "rationale": "Analgésico/antipirético de elección durante la gestación sin riesgo de cierre prematuro del conducto arterioso."}]'::jsonb, 'clinical', 'ANVISA Bula Profissional Novalgina ? ANMAT Prospecto Novemina (IF-2026-53815523-APN-DERM#ANMAT).', 'validated', 'pending_clinical_approval', 'd2037269f3c7b5a8') ON CONFLICT (id) DO UPDATE SET condition_key = EXCLUDED.condition_key, condition_label_es = EXCLUDED.condition_label_es, rule_metric = EXCLUDED.rule_metric, rule_operator = EXCLUDED.rule_operator, rule_min_value = EXCLUDED.rule_min_value, rule_max_value = EXCLUDED.rule_max_value, match_clinical_flags = EXCLUDED.match_clinical_flags, match_allergy_classes = EXCLUDED.match_allergy_classes, cie10_codes = EXCLUDED.cie10_codes, severity_tier = EXCLUDED.severity_tier, threshold_spec = EXCLUDED.threshold_spec, dose_adjustment_rule = EXCLUDED.dose_adjustment_rule, action_now = EXCLUDED.action_now, bibliographic_ref = EXCLUDED.bibliographic_ref, validation_status = 'validated', content_hash = EXCLUDED.content_hash, updated_at = now();
INSERT INTO public.vademecum_patient_context_rules (id, source_chapter_id, source_pages, source_section, applies_to_type, drug_id, family_id, context_domain, condition_key, condition_label_es, threshold_spec, rule_metric, rule_operator, rule_min_value, rule_max_value, match_clinical_flags, match_allergy_classes, cie10_codes, snomed_concept_ids, severity_tier, clinical_consequence, mechanism, dose_adjustment_rule, action_now, monitoring_required, cross_reactivity_evidence, justified_alternatives, evidence_level, bibliographic_ref, validation_status, publication_status, content_hash) VALUES ('CTX-FASEA-DIP-002', 'CH-42', 'ANVISA Bula Profissional Novalgina (Contraindicações) ? ANMAT Novemina IF-2026-53815523-APN-DERM#ANMAT', 'Hipersensibilidad a pirazolonas o asma inducida por analgésicos/AINEs', 'drug', 'DRG-DIPIRONA', NULL, 'allergy_cross_reactivity', 'salicylate_or_nsaid_hypersensitivity', 'Alergia a pirazolonas o broncoespasmo/urticaria/angioedema por AINEs o salicilatos', 'Antecedente de hipersensibilidad a dipirona/pirazolonas o intolerancia a analgésicos/AINEs', 'allergy_class', 'any_match', NULL, NULL, ARRAY['nsaid_hypersensitivity']::text[], ARRAY['nsaid', 'salicylate', 'aspirin', 'paracetamol', 'aine']::text[], '{}'::text[], '{}'::text[], 'contraindicated', 'Riesgo elevado de broncoespasmo grave, angioedema o shock anafiláctico potencialmente mortal.', 'Hipersensibilidad cruzada por inhibición de COX-1 o sensibilización IgE específica a pirazolonas.', 'CONTRAINDICADA en hipersensibilidad previa a pirazolonas o síndrome de asma/angioedema por analgésicos.', 'Evitar dipirona y AINEs de reactividad cruzada ? evaluar alternativa no pirazolónica segura según antecedente.', 'Interrogar alergias a pirazolonas, AAS y AINEs antes de administrar, especialmente por vía parenteral.', 'Las bulas oficiales ANVISA (Novalgina) y ANMAT (Novemina) contraindican dipirona ante alergia a pirazolonas/pirazolidinas o antecedentes de broncoespasmo/anafilaxia con salicilatos, paracetamol o AINEs.', '[]'::jsonb, 'clinical', 'ANVISA Bula Profissional Novalgina ? ANMAT Prospecto Novemina (IF-2026-53815523-APN-DERM#ANMAT).', 'validated', 'pending_clinical_approval', '3e976dbbdc7f7159') ON CONFLICT (id) DO UPDATE SET condition_key = EXCLUDED.condition_key, condition_label_es = EXCLUDED.condition_label_es, rule_metric = EXCLUDED.rule_metric, rule_operator = EXCLUDED.rule_operator, rule_min_value = EXCLUDED.rule_min_value, rule_max_value = EXCLUDED.rule_max_value, match_clinical_flags = EXCLUDED.match_clinical_flags, match_allergy_classes = EXCLUDED.match_allergy_classes, cie10_codes = EXCLUDED.cie10_codes, severity_tier = EXCLUDED.severity_tier, threshold_spec = EXCLUDED.threshold_spec, dose_adjustment_rule = EXCLUDED.dose_adjustment_rule, action_now = EXCLUDED.action_now, bibliographic_ref = EXCLUDED.bibliographic_ref, validation_status = 'validated', content_hash = EXCLUDED.content_hash, updated_at = now();
INSERT INTO public.vademecum_adverse_reactions (id, source_chapter_id, source_pages, applies_to_type, drug_id, family_id, organ_system, reaction_name_es, guardia_alert_tier, clinical_presentation, mechanism, predisposing_factors, action_now, evidence_level, bibliographic_ref, validation_status, publication_status, content_hash) VALUES ('ADR-FASEA-DIP-001', 'CH-42', 'ANVISA Bula Profissional Novalgina (Advertências e precauções) ? ANMAT Novemina IF-2026-53815523-APN-DERM#ANMAT', 'drug', 'DRG-DIPIRONA', NULL, 'Hematológico', 'Agranulocitosis y pancitopenia inducida por dipirona', 'red_flag_stop_immediately', 'Fiebre persistente o de nueva aparición, escalofríos, odinofagia, úlceras orofaríngeas o infecciones graves con neutropenia profunda (<500/mm3), independiente de la dosis o duración.', 'Reacción inmunoalérgica idiosincrática contra granulocitos y precursores medulares.', ARRAY['Antecedente de agranulocitosis por pirazolonas', 'Alteración previa de médula ósea', 'Uso concomitante con metotrexato']::text[], 'Suspender dipirona de inmediato y solicitar hemograma con fórmula leucocitaria urgente sin esperar resultados para interrumpir el fármaco.', 'clinical', 'ANVISA Bula Profissional Novalgina ? ANMAT Prospecto Novemina (IF-2026-53815523-APN-DERM#ANMAT).', 'validated', 'pending_clinical_approval', 'a3fcdbc10909fa00') ON CONFLICT (id) DO UPDATE SET guardia_alert_tier = EXCLUDED.guardia_alert_tier, action_now = EXCLUDED.action_now, bibliographic_ref = EXCLUDED.bibliographic_ref, validation_status = 'validated', content_hash = EXCLUDED.content_hash, updated_at = now();
INSERT INTO public.vademecum_adverse_reactions (id, source_chapter_id, source_pages, applies_to_type, drug_id, family_id, organ_system, reaction_name_es, guardia_alert_tier, clinical_presentation, mechanism, predisposing_factors, action_now, evidence_level, bibliographic_ref, validation_status, publication_status, content_hash) VALUES ('ADR-FASEA-DIP-002', 'CH-42', 'ANVISA Bula Profissional Novalgina (Advertências e precauções) ? ANMAT Novemina IF-2026-53815523-APN-DERM#ANMAT', 'drug', 'DRG-DIPIRONA', NULL, 'Cardiovascular / Inmunológico', 'Hipotensión grave y shock anafiláctico (mayor riesgo en vía IV rápida)', 'red_flag_stop_immediately', 'Caída brusca de presión arterial, disnea, urticaria generalizada, broncoespasmo o colapso circulatorio durante o poco después de la administración.', 'Reacción anafiláctica/anafilactoide y efecto vasodilatador dependiente de velocidad de inyección IV.', ARRAY['Infusión IV >1 mL (500 mg)/min', 'Hipotensión previa o hipovolemia', 'Asma o atopia grave']::text[], 'Interrumpir administración de inmediato, colocar en decúbito, expandir volumen y aplicar protocolo de anafilaxia (adrenalina IM) si hay compromiso respiratorio o shock.', 'clinical', 'ANVISA Bula Profissional Novalgina ? ANMAT Prospecto Novemina (IF-2026-53815523-APN-DERM#ANMAT).', 'validated', 'pending_clinical_approval', '225d978745717723') ON CONFLICT (id) DO UPDATE SET guardia_alert_tier = EXCLUDED.guardia_alert_tier, action_now = EXCLUDED.action_now, bibliographic_ref = EXCLUDED.bibliographic_ref, validation_status = 'validated', content_hash = EXCLUDED.content_hash, updated_at = now();

UPDATE public.vademecum_chapters SET drugs_extracted = 34, interactions_count = 77, context_rules_count = 44, adverse_rx_count = 22, updated_at = now() WHERE id = 'CH-42';

-- 3) Complete adult dosing for Teicoplanina & Norfloxacina (strictly where NULL).
UPDATE public.vademecum_active_ingredients SET guardia_adult_dosing = 'Adultos (IV o IM): infecciones moderadas por grampositivos: carga 400 mg (6 mg/kg) IV cada 12 h por 3 dosis, luego mantenimiento 400 mg (6 mg/kg) IV/IM cada 24 h | infecciones graves (endocarditis, osteoarticulares, sepsis): carga 12 mg/kg IV cada 12 h por 3 a 5 dosis, luego 12 mg/kg IV cada 24 h | profilaxis quirúrgica: 400 mg (6 mg/kg si >85 kg) IV dosis única | colitis por C. difficile: 100 a 200 mg VO cada 12 h por 7 a 14 días (ajustar intervalo en insuficiencia renal a partir del día 4) [ANVISA Bula Profissional: Targocid 400 mg, 02/09/2021 ? concordante con EMA SmPC Targocid EMEA/CHMP/269452/2008 y PK Goodman 14e Cap. 58 p. 2169].', dosing_source = 'ANVISA bula', approval_notes = 'Cerrado Fase A (uso real): dosis adulta completada con ANVISA Bula Profissional Targocid (02/09/2021) + EMA SmPC (EMEA/CHMP/269452/2008) ? openFDA/DailyMed sin registro en EE. UU.', content_hash = 'f64664e2f7770f28', updated_at = now() WHERE id = 'DRG-TEICOPLANINA' AND monograph_status = 'validated_monograph' AND validation_status = 'validated' AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL;
UPDATE public.vademecum_active_ingredients SET guardia_adult_dosing = 'Adultos VO (1 h antes o 2 h después de comidas/lácteos): cistitis no complicada 400 mg VO cada 12 h por 3 días (hasta 7 días según cuadro) | ITU complicada 400 mg VO cada 12 h por 7 a 10 días | prostatitis bacteriana crónica 400 mg VO cada 12 h por 4 a 6 semanas | gastroenteritis bacteriana / diarrea del viajero 400 mg VO cada 12 h por 1 a 3 días (hasta 5 días en bula ANVISA) ? ajustar en CrCl <=30 mL/min a 400 mg cada 24 h [ANVISA Bula Profissional: Norfloxacino / Floxacin 400 mg ? concordante con ANMAT Norfloxacina 400 mg y duraciones Goodman 14e Cap. 57 pp. 2136-2137].', dosing_source = 'ANVISA bula', approval_notes = 'Cerrado Fase A (uso real): dosis adulta completada con ANVISA Bula Profissional Norfloxacino/Floxacin 400 mg + ANMAT Norfloxacina 400 mg + duraciones Goodman 14e Cap. 57 pp. 2136-2137 ? openFDA/DailyMed sin etiquetas activas.', content_hash = 'a49bc4e3161bd1ea', updated_at = now() WHERE id = 'DRG-NORFLOXACINA' AND monograph_status = 'validated_monograph' AND validation_status = 'validated' AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL;

-- 4) Document explicit closure reasons for the 6 Fase A huecos kept outside publication.
UPDATE public.vademecum_active_ingredients SET approval_notes = 'Cerrado Fase A (no aplica monoterapia): sin uso clínico vigente como monoterapia ? el uso real corresponde a la combinación fija trimetoprima-sulfametoxazol ya publicada y completa en DRG-COTRIMOXAZOL (dosis adulta Goodman 14e pp. 2132-2133, 2139 + 7 interacciones validadas).', updated_at = now() WHERE id = 'DRG-SULFAMETOXAZOL' AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL AND publication_status = 'pending_clinical_approval';
UPDATE public.vademecum_active_ingredients SET approval_notes = 'Cerrado Fase A (no aplica / veterinaria en fuentes consultadas): no comercializada en EE. UU. (Goodman 14e p. 2153) ? DailyMed solo retorna suspensiones intramamarias veterinarias bovinas (ORBENIN-DC / DRY-CLOX) y ANVISA solo límites de residuos veterinarios. Cobertura antiestafilocócica vigente en DRG-DICLOXACILINA, DRG-OXACILINA y DRG-CEFAZOLINA.', updated_at = now() WHERE id = 'DRG-CLOXACILINA' AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL AND publication_status = 'pending_clinical_approval';
UPDATE public.vademecum_active_ingredients SET approval_notes = 'Cerrado Fase A (fuera de publicación por retiro regulatorio): registro cancelado definitivamente por ANVISA (27/12/2017, Wintomylon) y suspendido en la UE por EMA (EMA/175398/2019, 11/03/2019) por RAM incapacitantes/permanentes ? reemplazado por fluoroquinolonas. Sin etiqueta clínica activa en FDA/DailyMed.', updated_at = now() WHERE id = 'DRG-ACIDO-NALIDIXICO' AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL AND publication_status = 'pending_clinical_approval';
UPDATE public.vademecum_active_ingredients SET approval_notes = 'Cerrado Fase A (nicho hospitalario / discontinuado): fabricación detenida en 2020 (Goodman 14e Cap. 36 p. 1334), Bevyxxa retirado del índice SPL activo en openFDA/DailyMed y sin registro comercial AR/BR. No expuesto a prescripción.', updated_at = now() WHERE id = 'DRG-BETRIXABAN' AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL AND publication_status = 'pending_clinical_approval';
UPDATE public.vademecum_active_ingredients SET approval_notes = 'Cerrado Fase A (nicho hospitalario / investigacional): agente reversor en ensayos clínicos fase III (Goodman 14e Cap. 36 pp. 1337, 1350), sin aprobación regulatoria ni posología clínica autorizada en FDA/EMA/ANVISA/ANMAT.', updated_at = now() WHERE id = 'DRG-CIRAPARANTAG' AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL AND publication_status = 'pending_clinical_approval';
UPDATE public.vademecum_active_ingredients SET approval_notes = 'Cerrado Fase A (tópico menor fuera de publicación): uso tópico exclusivo (parenteral contraindicado por nefrotoxicidad, Goodman 14e p. 2172). Etiquetas vigentes OTC/ANVISA (pomada 500 U/g y asociación neomicina 5 mg/g + bacitracina zíncica 250 UI/g) indican aplicación cualitativa (''pequeña cantidad / fina camada 1-3 veces/día'') sin dosis numérica por aplicación ? queda fuera para no aflojar la puerta de dosis.', updated_at = now() WHERE id = 'DRG-BACITRACINA' AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL AND publication_status = 'pending_clinical_approval';

-- 5) Resolve and validate the 4 extracted_pending_review cardiovascular monographs.
UPDATE public.vademecum_active_ingredients SET source_pages = 'Cap. 14 pp. 490-495 ? Cap. 32 p. 1176 ? Cap. 33 pp. 1212-1214 ? Apéndice I p. 2892', guardia_clinical_indications = ARRAY['Insuficiencia cardíaca con fracción de eyección reducida (HFrEF)', 'Disfunción ventricular izquierda post-infarto agudo de miocardio', 'Hipertensión arterial']::text[], mechanism_of_action = 'Betabloqueador adrenérgico no selectivo (beta-1/beta-2) de tercera generación con bloqueo alfa-1 adrenérgico vasodilatador (enantiómero S(-) media bloqueo beta-1 y ambos enantiómeros bloquean alfa-1) y actividad antioxidante (Cap. 14 pp. 490-493 ? Cap. 33 p. 1212 ? Apéndice I p. 2892).', pk_oral_bioavailability = 'Absorción >90% ? biodisponibilidad oral ~25-30% por extenso primer paso hepático (S(-): 15%, R(+): 31%) ? administrar con alimentos para reducir hipotensión ortostática (Cap. 14 Cuadro 14-10 p. 491 ? Apéndice I p. 2892).', pk_half_life = '6 a 10 h (disociación lenta del receptor beta prolonga el efecto clínico ? Cap. 14 p. 491 ? Cap. 33 p. 1213).', pk_protein_binding = '95 a 98% unido a proteínas plasmáticas (Cap. 14 p. 491 ? Apéndice I p. 2892).', metabolism_pathway = 'Metabolismo hepático extenso dependiente de CYP2D6 (además de CYP2C9 y glucuronidación) ? menor dependencia clínica de CYP2D6 que metoprolol (Cap. 33 p. 1213 ? Apéndice I p. 2892).', elimination_route = 'Eliminación predominantemente hepática/biliar ? <2% excretado sin cambios en orina (Apéndice I p. 2892).', guardia_adult_dosing = 'HFrEF (adultos, titulación individual supervisada con alimentos): inicio 3,125 mg VO cada 12 h ? escalar a 6,25 mg, 12,5 mg y objetivo 25 mg VO cada 12 h en intervalos >=2 semanas según tolerancia (Goodman 14e Cap. 33 Cuadro 33-3 p. 1213 ? concordante con FDA label Coreg setid 07c619c6-4a0c-445e-94fa-664a54f68a39: HTA/disfunción VI post-IAM inicio 6,25 mg VO c/12 h hasta 25 mg c/12 h).', dosing_source = 'Goodman 14e', renal_adjustment_summary = 'No requiere ajuste específico por depuración renal (<2% excreción urinaria inalterada) ? vigilar retención de líquidos, hipotensión y función renal durante la titulación en HFrEF (Cap. 33 p. 1214 ? Apéndice I p. 2892).', hepatic_adjustment_summary = 'La hepatopatía reduce el aclaramiento y eleva significativamente la biodisponibilidad plasmática ? contraindicado en insuficiencia hepática grave/clínicamente manifiesta (Apéndice I p. 2892 ? FDA label Coreg).', pregnancy_lactation_summary = 'Betabloqueadores cruzan placenta con riesgo de bradicardia, hipoglucemia neonatal y restricción del crecimiento fetal ? usar en embarazo solo si el beneficio supera el riesgo y vigilar/evitar en lactancia (Cap. 14 ? FDA label Coreg).', bibliographic_ref = 'Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., Cap. 14 pp. 490-495, Cap. 32 p. 1176, Cap. 33 pp. 1212-1214 y Apéndice I p. 2892 ? FDA label Coreg (setid 07c619c6-4a0c-445e-94fa-664a54f68a39).', validation_status = 'validated', approval_notes = 'Resuelto desde extracted_pending_review: PK, ajustes y dosis validados contra Goodman 14e Cap. 14/32/33 + Apéndice I p. 2892 y concordancia FDA label Coreg.', content_hash = '019aec5f1e6f64ba', updated_at = now() WHERE id = 'DRG-CARVEDILOL';
UPDATE public.vademecum_active_ingredients SET source_pages = 'Cap. 31 pp. 1136-1143 ? Cap. 32 p. 1194 ? Cap. 34 p. 1272 ? Apéndice I p. 2903', guardia_clinical_indications = ARRAY['Angina estable y angina variante (vasoespástica)', 'Hipertensión arterial (cuando se busca control simultáneo de frecuencia cardíaca)', 'Control de frecuencia ventricular en fibrilación auricular / taquiarritmias supraventriculares']::text[], mechanism_of_action = 'Antagonista benzotiazepínico de los canales de Ca2+ tipo L (unión al puente citoplásmico IIIS-IVS) ? produce vasodilatación arterial, deprime automatismo del nodo SA y conducción del nodo AV con efecto dependiente de frecuencia ? inhibe CYP3A4 y P-glicoproteína (Cap. 31 pp. 1136-1140 ? Cap. 32 p. 1194 ? Cap. 34 p. 1272).', pk_oral_bioavailability = '38 ± 11% por metabolismo de primer paso hepático (aumenta con dosis múltiples por autoinhibición ? Apéndice I p. 2903).', pk_half_life = '4,4 ± 1,3 h IV ? 5 a 6 h dosis oral (metabolitos activos desacetildiltiazem 9 ± 2 h y N-desmetildiltiazem 7,5 ± 1 h ? Apéndice I p. 2903).', pk_protein_binding = '78 ± 3% unido a proteínas plasmáticas (Apéndice I p. 2903).', metabolism_pathway = 'Metabolismo hepático extenso catalizado principalmente por CYP3A4 hacia metabolitos activos (N-desmetildiltiazem y desacetildiltiazem) ? inhibidor de CYP3A4 y P-gp (Cap. 32 p. 1194 ? Cap. 34 p. 1272 ? Apéndice I p. 2903).', elimination_route = 'Eliminación predominantemente metabólica hepática/biliar ? <4% excretado sin cambios en orina (Apéndice I p. 2903).', guardia_adult_dosing = 'Adultos VO liberación prolongada: HTA inicio 180 a 240 mg VO cada 24 h (rango habitual 240-360 mg/día, máx. 480-540 mg/día ? considerar 120 mg en >=60 años) | angina inicio 180 mg VO cada 24 h (máx. 360 mg/día) [FDA label: Cardizem LA setid 3e180dc7-c871-4efc-8755-cae882976c8d, pub. 2025-11-11 ? Cardizem CD setid 1042fa13-e6af-46b9-8008-6c941f0978b1, pub. 2025-12-10] | IV control agudo de frecuencia en FA/aleteo: bolo 0,25 mg/kg (~20 mg) IV en 2 min ? si respuesta insuficiente a 15 min, 2.º bolo 0,35 mg/kg (~25 mg) IV en 2 min [FDA label: Diltiazem Hydrochloride Injection setid 3f2942d7-f4d0-2d77-e063-6294a90a74ad, pub. 2025-09-18].', dosing_source = 'FDA label', renal_adjustment_summary = 'Excreción renal inalterada <4% (sin ajuste fijo por FG) ? usar con precaución y titulación cuidadosa en insuficiencia renal avanzada vigilando hipotensión y conducción AV (Cap. 31 p. 1142 ? Apéndice I p. 2903).', hepatic_adjustment_summary = 'Metabolismo hepático principal por CYP3A4 ? iniciar con dosis bajas y titular gradualmente en insuficiencia hepática por riesgo de acumulación, bradicardia y bloqueo AV (Apéndice I p. 2903 ? FDA label Cardizem).', pregnancy_lactation_summary = 'Usar en embarazo solo si el beneficio justifica el riesgo potencial ? se excreta en leche humana, valorar alternativa o suspensión de lactancia (FDA label Cardizem).', bibliographic_ref = 'Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., Cap. 31 pp. 1136-1143, Cap. 32 p. 1194, Cap. 34 p. 1272 y Apéndice I p. 2903 ? FDA labels Cardizem LA/CD y Diltiazem IV.', validation_status = 'validated', approval_notes = 'Resuelto desde extracted_pending_review: PK y seguridad validados contra Goodman 14e Cap. 31/32/34 + Apéndice I p. 2903 ? dosis adulta completada desde openFDA (Cardizem LA/CD y Diltiazem IV).', content_hash = '7a578ee553e7448c', updated_at = now() WHERE id = 'DRG-DILTIAZEM';
UPDATE public.vademecum_active_ingredients SET source_pages = 'Cap. 29 pp. 1050-1053 ? Cap. 33 p. 1214 ? Apéndice I p. 2908', guardia_clinical_indications = ARRAY['Insuficiencia cardíaca con fracción de eyección reducida (HFrEF) sintomática y post-infarto agudo de miocardio', 'Hipertensión arterial']::text[], mechanism_of_action = 'Antagonista esteroideo selectivo del receptor de mineralocorticoides (MR) en túbulo distal final y túbulo colector cortical ? su grupo 9,11-epóxido le confiere afinidad mínima por receptores de progesterona (<1%) y andrógenos (<0,1%), evitando la ginecomastia de espironolactona (Cap. 29 pp. 1050-1052 ? Cap. 33 p. 1214).', pk_oral_bioavailability = '69% por vía oral (Cap. 29 Cuadro 29-7 p. 1050).', pk_half_life = '4 a 6 h (aprox. 5 h ? Cap. 29 pp. 1050, 1052 ? Apéndice I p. 2908).', pk_protein_binding = '33 a 60% unido a proteínas plasmáticas (dependiente de concentración ? Apéndice I p. 2908).', metabolism_pathway = 'Metabolismo irreversible catalizado predominantemente por CYP3A4 hacia metabolitos inactivos ? conversión reversible a hidroxiácido de anillo abierto inactivo (Cap. 29 p. 1052 ? Apéndice I p. 2908).', elimination_route = 'Eliminación predominantemente metabólica hepática (CYP3A4) ? ~7% recuperado en orina como fármaco/hidroxiácido (Cap. 29 p. 1050 ? Apéndice I p. 2908).', guardia_adult_dosing = 'HFrEF post-IAM en adultos: inicio 25 mg VO cada 24 h y titular hasta máximo 50 mg VO cada 24 h en 4 semanas según tolerancia y potasio sérico (<5,0 mEq/L subir ? 5,0-5,4 mantener ? 5,5-5,9 reducir ? >=6,0 suspender) | HTA en adultos: inicio 50 mg VO cada 24 h (máx. 50 mg VO cada 12 h) [FDA label: Inspra (eplerenone), setid 1a52bedc-8e2c-4116-a296-a87770676b4a, pub. 2025-06-23].', dosing_source = 'FDA label', renal_adjustment_summary = 'Contraindicada en depuración de creatinina <=30 mL/min y en hiperpotasemia (K+ >5,5 mEq/L al inicio ? en HTA también contraindicada si ClCr <50 mL/min o DM2 con microalbuminuria según FDA label) ? monitorear K+ y creatinina seriados (Cap. 29 p. 1053 ? FDA label Inspra).', hepatic_adjustment_summary = 'Depuración reducida en hepatopatía (Apéndice I p. 2908) ? evitar en insuficiencia hepática grave (Child-Pugh C) y vigilar riesgo de acidosis metabólica en cirrosis (Cap. 29 p. 1053 ? FDA label Inspra).', pregnancy_lactation_summary = 'Datos humanos limitados en embarazo y lactancia ? valorar riesgo-beneficio y evitar durante la lactancia o suspenderla según criterio clínico (FDA label Inspra).', bibliographic_ref = 'Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., Cap. 29 pp. 1050-1053, Cap. 33 p. 1214 y Apéndice I p. 2908 ? FDA label Inspra (setid 1a52bedc-8e2c-4116-a296-a87770676b4a).', validation_status = 'validated', approval_notes = 'Resuelto desde extracted_pending_review: PK y umbrales renales/K+ validados contra Goodman 14e Cap. 29/33 + Apéndice I p. 2908 ? dosis adulta completada desde openFDA (Inspra).', content_hash = '91bb3b3d618ff244', updated_at = now() WHERE id = 'DRG-EPLERENONA';
UPDATE public.vademecum_active_ingredients SET source_pages = 'Cap. 31 pp. 1128-1136 ? Apéndice I p. 2938', guardia_clinical_indications = ARRAY['Alivio rápido y profilaxis a corto plazo de angina de pecho', 'Control hemodinámico IV en isquemia miocárdica aguda, edema agudo de pulmón o crisis hipertensiva (ámbito hospitalario)']::text[], mechanism_of_action = 'Nitrato orgánico donante de óxido nítrico (NO) tras bioactivación mitocondrial dependiente de ALDH2 ? activa guanilil ciclasa soluble, eleva cGMP y produce venodilatación predominante (reducción de precarga y demanda miocárdica de O2) más dilatación coronaria epicárdica (Cap. 31 pp. 1130-1133).', pk_oral_bioavailability = 'Oral <1% (primer paso hepático casi total) ? sublingual 38 ± 26% ? transdérmica 72 ± 20% (Apéndice I p. 2938).', pk_half_life = '2,3 ± 0,6 min (fármaco original IV ? metabolitos dinitrato ~40 min con actividad <10% ? Apéndice I p. 2938).', pk_protein_binding = 'No especificado en Apéndice I (aclaramiento vascular y hepático ultrarrápido ? Apéndice I p. 2938).', metabolism_pathway = 'Desnitración vascular/hepática y bioactivación dependiente de ALDH2 (aldehído deshidrogenasa mitocondrial) con formación de metabolitos dinitrato de baja actividad (<10% ? Cap. 31 p. 1130 ? Apéndice I p. 2938).', elimination_route = 'Aclaramiento hepático y vascular muy rápido ? <1% excretado sin cambios en orina (Apéndice I p. 2938).', guardia_adult_dosing = 'Angina aguda (sublingual, paciente sentado): comprimido sublingual 0,3 a 0,6 mg PRN (inicio 1-2 min ? repetir cada 5 min hasta máx. 3 dosis en 15 min) o aerosol lingual 0,4 mg PRN | parche transdérmico 2,5 a 15 mg por 12-16 h/día (con intervalo libre de nitratos) | IV hospitalario: 10 a 20 mcg/min, incrementar 10 mcg/min hasta máx. 400 mcg/min (Goodman 14e Cap. 31 Cuadro 31-1 p. 1130 y p. 1135 ? concordante con FDA label Nitrostat setid 5265648f-3062-48a2-a4e3-fea1207807a8).', dosing_source = 'Goodman 14e', renal_adjustment_summary = 'No requiere ajuste de dosis en insuficiencia renal (<1% excreción urinaria inalterada) ? vigilar hipotensión postural y síncope (Apéndice I p. 2938 ? FDA label Nitrostat).', hepatic_adjustment_summary = 'Aclaramiento hepático extenso ? usar con precaución y control de presión arterial en insuficiencia hepática grave (Cap. 31 p. 1130 ? Apéndice I p. 2938).', pregnancy_lactation_summary = 'Usar en embarazo solo si está claramente indicado ? excreción en leche humana desconocida, evaluar riesgo-beneficio en lactancia (FDA label Nitrostat).', bibliographic_ref = 'Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., Cap. 31 pp. 1128-1136 y Apéndice I p. 2938 ? FDA label Nitrostat (setid 5265648f-3062-48a2-a4e3-fea1207807a8).', validation_status = 'validated', approval_notes = 'Resuelto desde extracted_pending_review: PK, ajustes y dosis validados contra Goodman 14e Cap. 31 Cuadro 31-1 + Apéndice I p. 2938 y concordancia FDA label Nitrostat.', content_hash = '6e7ec99199ab62ac', updated_at = now() WHERE id = 'DRG-NITROGLICERINA';

-- 6) Validate the 14 resolved child rows (INT-WIN-*, CTX-WIN-*, ADR-WIN-*).
UPDATE public.vademecum_drug_interactions SET bibliographic_ref = 'Goodman & Gilman 14ª ed., Cap. 29 p. 1053 (E015) y Cap. 33 p. 1210 (E028).', validation_status = 'validated', content_hash = 'de47a69aa4e9fc69', updated_at = now() WHERE id = 'INT-WIN-001';
UPDATE public.vademecum_drug_interactions SET bibliographic_ref = 'Goodman & Gilman 14ª ed., Cap. 29 pp. 1052–1053 (E014, E017).', validation_status = 'validated', content_hash = '16bae33ef3e9f827', updated_at = now() WHERE id = 'INT-WIN-002';
UPDATE public.vademecum_drug_interactions SET bibliographic_ref = 'Goodman & Gilman 14ª ed., Cap. 29 p. 1053 (GG14-CH29-PDF1053-E017).', validation_status = 'validated', content_hash = '25381bb1acebca74', updated_at = now() WHERE id = 'INT-WIN-003';
UPDATE public.vademecum_drug_interactions SET bibliographic_ref = 'Goodman & Gilman 14ª ed., Cap. 29 p. 1053 (GG14-CH29-PDF1053-E017).', validation_status = 'validated', content_hash = '7e00bcfff8ad2dc1', updated_at = now() WHERE id = 'INT-WIN-004';
UPDATE public.vademecum_drug_interactions SET bibliographic_ref = 'Goodman & Gilman 14ª ed., Cap. 32 p. 1194 (GG14-CH32-PDF1194-E064).', validation_status = 'validated', content_hash = 'e615268257defa02', updated_at = now() WHERE id = 'INT-WIN-005';
UPDATE public.vademecum_drug_interactions SET bibliographic_ref = 'Goodman & Gilman 14ª ed., Cap. 34 p. 1272 (GG14-CH34-PDF1272-E069).', validation_status = 'validated', content_hash = 'fc7e38d55f038d62', updated_at = now() WHERE id = 'INT-WIN-006';
UPDATE public.vademecum_drug_interactions SET bibliographic_ref = 'Goodman & Gilman 14ª ed., Cap. 31 p. 1135 (GG14-CH31-PDF1135-E085).', validation_status = 'validated', content_hash = 'da6083e0021b7ac5', updated_at = now() WHERE id = 'INT-WIN-007';
UPDATE public.vademecum_drug_interactions SET bibliographic_ref = 'Goodman & Gilman 14ª ed., Cap. 31 p. 1135 (GG14-CH31-PDF1135-E085).', validation_status = 'validated', content_hash = 'c25189d868fd38eb', updated_at = now() WHERE id = 'INT-WIN-008';
UPDATE public.vademecum_patient_context_rules SET threshold_spec = 'Depuración de creatinina <=30 mL/min o hiperpotasemia (K+ >5,5 mEq/L ? Cap. 29 p. 1053)', dose_adjustment_rule = 'CONTRAINDICADA con ClCr <=30 mL/min o K+ >5,5 mEq/L al inicio (en HTA también contraindicada si ClCr <50 mL/min) ? ajustar según tabla de potasio sérico en HFrEF (Cap. 29 p. 1053 ? FDA label Inspra).', action_now = 'Controlar K+ sérico y ClCr antes de iniciar y periódicamente ? suspender si K+ >=6,0 mEq/L o ClCr <=30 mL/min.', bibliographic_ref = 'Goodman & Gilman 14ª ed., Cap. 29 p. 1053 (E015, E016).', validation_status = 'validated', content_hash = 'a374cf1f9d85e8f5', updated_at = now() WHERE id = 'CTX-WIN-001';
UPDATE public.vademecum_patient_context_rules SET bibliographic_ref = 'Goodman & Gilman 14ª ed., Cap. 31 p. 1142 (GG14-CH31-PDF1142-E060).', validation_status = 'validated', content_hash = 'fd1ff8ae5191b0b3', updated_at = now() WHERE id = 'CTX-WIN-002';
UPDATE public.vademecum_patient_context_rules SET bibliographic_ref = 'Goodman & Gilman 14ª ed., Cap. 31 p. 1143 (GG14-CH31-PDF1143-E062).', validation_status = 'validated', content_hash = '66c285cde3c30f3e', updated_at = now() WHERE id = 'CTX-WIN-003';
UPDATE public.vademecum_adverse_reactions SET bibliographic_ref = 'Goodman & Gilman 14ª ed., Cap. 29 p. 1053 (GG14-CH29-PDF1053-E015).', validation_status = 'validated', content_hash = '74a0f361df6b0eaa', updated_at = now() WHERE id = 'ADR-WIN-001';
UPDATE public.vademecum_adverse_reactions SET bibliographic_ref = 'Goodman & Gilman 14ª ed., Cap. 33 p. 1214 (GG14-CH33-PDF1214-E032).', validation_status = 'validated', content_hash = '2cf2e4d81eaad220', updated_at = now() WHERE id = 'ADR-WIN-002';
UPDATE public.vademecum_adverse_reactions SET bibliographic_ref = 'Goodman & Gilman 14ª ed., Cap. 31 p. 1134 (GG14-CH31-PDF1134-E084).', validation_status = 'validated', content_hash = '6d43a53991f4353a', updated_at = now() WHERE id = 'ADR-WIN-003';

-- 7) Publish newly qualified monographs meeting the strict adult numeric dose gate.
UPDATE public.vademecum_active_ingredients
SET publication_status = 'approved_published',
    curated_by = 'Eduardo Marques'
WHERE validation_status = 'validated'
  AND monograph_status = 'validated_monograph'
  AND guardia_adult_dosing ~* '[0-9]+([.,][0-9]+)?[[:space:]]*(mcg|µg|μg|ug|mg|g|kg|ml|l|ui|iu|u|meq|mmol|mui|inhalaciones|comprimidos|gotas?|tabletas|unidades)([^[:alpha:]]|$)';

-- 8) Recompute child publication strictly from the approved monograph cohort.
WITH RECURSIVE published_family_ids(id, parent_family_id) AS (
    SELECT f.id, f.parent_family_id
    FROM public.vademecum_drug_families f
    WHERE f.id IN (
        SELECT DISTINCT family_id FROM public.vademecum_active_ingredients
        WHERE publication_status = 'approved_published' AND family_id IS NOT NULL
    )
    UNION
    SELECT parent.id, parent.parent_family_id
    FROM public.vademecum_drug_families parent
    JOIN published_family_ids child ON child.parent_family_id = parent.id
)
UPDATE public.vademecum_drug_families f
SET publication_status = 'approved_published'
WHERE f.publication_status = 'pending_clinical_approval'
  AND f.validation_status = 'validated'
  AND f.id IN (SELECT id FROM published_family_ids);

UPDATE public.vademecum_drug_interactions
SET publication_status = 'approved_published'
WHERE publication_status = 'pending_clinical_approval'
  AND validation_status = 'validated'
  AND drug_a_id IN (SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published')
  AND (
      target_drug_id IN (SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published')
      OR target_family_id IN (
          WITH RECURSIVE family_ids(id, parent_family_id) AS (
              SELECT f.id, f.parent_family_id
              FROM public.vademecum_drug_families f
              WHERE f.id IN (
                  SELECT DISTINCT family_id FROM public.vademecum_active_ingredients
                  WHERE publication_status = 'approved_published' AND family_id IS NOT NULL
              )
              UNION
              SELECT parent.id, parent.parent_family_id
              FROM public.vademecum_drug_families parent
              JOIN family_ids child ON child.parent_family_id = parent.id
          )
          SELECT id FROM family_ids
      )
  );

UPDATE public.vademecum_patient_context_rules
SET publication_status = 'approved_published'
WHERE publication_status = 'pending_clinical_approval'
  AND validation_status = 'validated'
  AND (
      drug_id IN (SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published')
      OR family_id IN (
          WITH RECURSIVE family_ids(id, parent_family_id) AS (
              SELECT f.id, f.parent_family_id
              FROM public.vademecum_drug_families f
              WHERE f.id IN (
                  SELECT DISTINCT family_id FROM public.vademecum_active_ingredients
                  WHERE publication_status = 'approved_published' AND family_id IS NOT NULL
              )
              UNION
              SELECT parent.id, parent.parent_family_id
              FROM public.vademecum_drug_families parent
              JOIN family_ids child ON child.parent_family_id = parent.id
          )
          SELECT id FROM family_ids
      )
  );

UPDATE public.vademecum_adverse_reactions
SET publication_status = 'approved_published'
WHERE publication_status = 'pending_clinical_approval'
  AND validation_status = 'validated'
  AND (
      drug_id IN (SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published')
      OR family_id IN (
          WITH RECURSIVE family_ids(id, parent_family_id) AS (
              SELECT f.id, f.parent_family_id
              FROM public.vademecum_drug_families f
              WHERE f.id IN (
                  SELECT DISTINCT family_id FROM public.vademecum_active_ingredients
                  WHERE publication_status = 'approved_published' AND family_id IS NOT NULL
              )
              UNION
              SELECT parent.id, parent.parent_family_id
              FROM public.vademecum_drug_families parent
              JOIN family_ids child ON child.parent_family_id = parent.id
          )
          SELECT id FROM family_ids
      )
  );

UPDATE public.vademecum_therapeutic_alternatives
SET publication_status = 'approved_published'
WHERE publication_status = 'pending_clinical_approval'
  AND validation_status = 'validated'
  AND problematic_drug_id IN (SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published')
  AND alternative_drug_id IN (SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published');

-- 9) Safety net: assert exact post-closure cohort, zero pending review, and strict dose gate.
DO $$
DECLARE
    v_total int;
    v_published int;
    v_pending int;
    v_curated int;
    v_pending_review int;
    v_closed_ok int;
    v_new_pub_ok int;
BEGIN
    SELECT
        count(*),
        count(*) FILTER (WHERE publication_status = 'approved_published'),
        count(*) FILTER (WHERE publication_status = 'pending_clinical_approval'),
        count(*) FILTER (WHERE curated_by = 'Eduardo Marques'),
        count(*) FILTER (WHERE validation_status = 'extracted_pending_review')
    INTO v_total, v_published, v_pending, v_curated, v_pending_review
    FROM public.vademecum_active_ingredients
    WHERE monograph_status = 'validated_monograph';

    IF v_total <> 336 OR v_published <> 282 OR v_pending <> 54 OR v_curated <> 282 OR v_pending_review <> 0 THEN
        RAISE EXCEPTION 'fase_a_triage_closure: expected total/published/pending/curated/review=336/282/54/282/0, found %/%/%/%/%',
            v_total, v_published, v_pending, v_curated, v_pending_review;
    END IF;

    SELECT count(*) INTO v_new_pub_ok
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-DIPIRONA', 'DRG-TEICOPLANINA', 'DRG-NORFLOXACINA', 'DRG-CARVEDILOL', 'DRG-DILTIAZEM', 'DRG-EPLERENONA', 'DRG-NITROGLICERINA')
      AND validation_status = 'validated'
      AND publication_status = 'approved_published'
      AND curated_by = 'Eduardo Marques';
    IF v_new_pub_ok <> 7 THEN
        RAISE EXCEPTION 'fase_a_triage_closure: expected all 7 resolved drugs published, got %', v_new_pub_ok;
    END IF;

    SELECT count(*) INTO v_closed_ok
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-SULFAMETOXAZOL', 'DRG-CLOXACILINA', 'DRG-ACIDO-NALIDIXICO', 'DRG-BETRIXABAN', 'DRG-CIRAPARANTAG', 'DRG-BACITRACINA')
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL
      AND NULLIF(pg_catalog.btrim(approval_notes), '') IS NOT NULL;
    IF v_closed_ok <> 6 THEN
        RAISE EXCEPTION 'fase_a_triage_closure: expected all 6 closed Fase A huecos pending with notes, got %', v_closed_ok;
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.vademecum_active_ingredients
        WHERE id IN ('DRG-PRIDOPIDINA', 'DRG-DASABUVIR', 'DRG-TELAPREVIR', 'DRG-ACIDO-SALICILICO', 'DRG-ANDEXANET-ALFA', 'DRG-ARGATROBAN', 'DRG-BIVALIRUDINA', 'DRG-DALTEPARINA', 'DRG-DESIRUDINA', 'DRG-DIPIRIDAMOL', 'DRG-ENOXAPARINA', 'DRG-ESTREPTOCINASA', 'DRG-ETORICOXIB', 'DRG-LEPIRUDINA', 'DRG-PEGLOTICASA', 'DRG-RASBURICASA', 'DRG-RETEPLASA', 'DRG-TENECTEPLASA', 'DRG-TINZAPARINA', 'DRG-VORAPAXAR')
          AND publication_status <> 'pending_clinical_approval'
    ) THEN
        RAISE EXCEPTION 'fase_a_triage_closure: appendix-only and legacy non-numeric rows must remain pending';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.vademecum_active_ingredients
        WHERE publication_status = 'approved_published'
          AND COALESCE(guardia_adult_dosing, '') !~* '[0-9]+([.,][0-9]+)?[[:space:]]*(mcg|µg|μg|ug|mg|g|kg|ml|l|ui|iu|u|meq|mmol|mui|inhalaciones|comprimidos|gotas?|tabletas|unidades)([^[:alpha:]]|$)'
    ) THEN
        RAISE EXCEPTION 'fase_a_triage_closure: every published drug must have numeric adult dose and unit';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.vademecum_patient_context_rules
        WHERE id = 'CTX-FASEA-DIP-001'
          AND drug_id = 'DRG-DIPIRONA'
          AND condition_key = 'third_trimester_ge_28w'
          AND rule_metric = 'gestational_weeks'
          AND rule_operator = '>='
          AND rule_min_value = 28.0
          AND publication_status = 'approved_published'
    ) THEN
        RAISE EXCEPTION 'fase_a_triage_closure: CTX-FASEA-DIP-001 must enforce gestational_weeks >= 28.0 and be approved_published';
    END IF;

    IF EXISTS (SELECT 1 FROM public.vademecum_patient_faq WHERE publication_status <> 'pending_clinical_approval')
       OR EXISTS (SELECT 1 FROM public.vademecum_presentations WHERE publication_status <> 'pending_clinical_approval') THEN
        RAISE EXCEPTION 'fase_a_triage_closure: patient FAQ and presentations must remain pending';
    END IF;
END $$;

COMMIT;
