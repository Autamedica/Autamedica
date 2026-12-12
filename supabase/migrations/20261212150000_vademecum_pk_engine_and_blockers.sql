-- ============================================================================
-- Migration: 20261212150000_vademecum_pk_engine_and_blockers.sql
-- Purpose (PR 1 — PK Engine + Blocker Unlock):
--   1A) Add pk_classifier_families text[] on vademecum_active_ingredients with GIN
--       index and populate verified strong CYP3A4 inhibitors, P-gp inhibitors,
--       and strong CYP inducers (Goodman 14e Appendix II pp. 2977-2980 & Cap. 20 p. 708).
--   1B) Add 'interaction_trigger' monograph_status for non-prescribable triggers
--       (DRG-ETANOL, DRG-JUGO-TORONJA) with strict NULL-dosing check so the numeric
--       adult dosing gate for validated_monograph drugs remains untouched.
--   1C) Populate verified adult dosing (openFDA / ANVISA bula) for 15 Top-315
--       blockers (DRG-FENITOINA, DRG-KETOCONAZOL, DRG-HIDROXIDO-AL-MG, DRG-ETORICOXIB,
--       DRG-FENOBARBITAL, DRG-VARDENAFIL, DRG-TADALAFILO, DRG-CLORURO-POTASIO,
--       DRG-PREGABALINA, DRG-AMLODIPINO, DRG-ENOXAPARINA, DRG-NISTATINA,
--       DRG-N-ACETILCISTEINA, DRG-FINASTERIDA, DRG-PRAMIPEXOL).
--   1D) Update _vademecum_resolve_single_token, search_vademecum_ingredients, and
--       evaluate_treatment_guardia to support pk_classifier_families and
--       interaction_trigger, publish the newly eligible cohort (282 -> 299),
--       recompute child publication, and enforce zero orphan target families.
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

-- 1) Add pk_classifier_families text[] column and GIN index.
ALTER TABLE public.vademecum_active_ingredients
    ADD COLUMN IF NOT EXISTS pk_classifier_families text[] NOT NULL DEFAULT '{}'::text[];

CREATE INDEX IF NOT EXISTS idx_vademecum_ingredients_pk_classifier_families
    ON public.vademecum_active_ingredients USING gin (pk_classifier_families);

-- 2) Widen monograph_status check to include 'interaction_trigger' and enforce NULL dosing on triggers.
DO $$
DECLARE
    con record;
BEGIN
    FOR con IN
        SELECT c.conname
        FROM pg_catalog.pg_constraint c
        WHERE c.conrelid = 'public.vademecum_active_ingredients'::regclass
          AND c.contype = 'c'
          AND pg_catalog.pg_get_constraintdef(c.oid) LIKE '%monograph_status%'
    LOOP
        EXECUTE format('ALTER TABLE public.vademecum_active_ingredients DROP CONSTRAINT %I', con.conname);
    END LOOP;
END $$;

ALTER TABLE public.vademecum_active_ingredients
    ADD CONSTRAINT chk_vademecum_active_ingredients_monograph_status
    CHECK (monograph_status IN ('validated_monograph', 'stub_from_cross_reference', 'interaction_trigger'));

ALTER TABLE public.vademecum_active_ingredients
    DROP CONSTRAINT IF EXISTS chk_vademecum_interaction_trigger_no_dosing;

ALTER TABLE public.vademecum_active_ingredients
    ADD CONSTRAINT chk_vademecum_interaction_trigger_no_dosing
    CHECK (
        monograph_status <> 'interaction_trigger'
        OR (NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL AND dosing_source IS NULL)
    );

-- 3) Assign verified pk_classifier_families (Goodman 14e Appendix II pp. 2977-2980 & Cap. 20 p. 708).
-- DRG-ITRACONAZOL | Goodman 14e Apendice II Cuadro AII-2 p. 2979 (CYP3A AUCR 10.8 midazolam · P-gp AUCR 6.9 dabigatran)
UPDATE public.vademecum_active_ingredients SET pk_classifier_families = ARRAY['FAM-INHIBIDORES-CYP3A4', 'FAM-INHIBIDORES-PGP']::text[], content_hash = 'db62b1a932b525e4', updated_at = now() WHERE id = 'DRG-ITRACONAZOL';
-- DRG-CLARITROMICINA | Goodman 14e Apendice II Cuadro AII-2 p. 2979 (CYP3A AUCR 8.4 midazolam)
UPDATE public.vademecum_active_ingredients SET pk_classifier_families = ARRAY['FAM-INHIBIDORES-CYP3A4']::text[], content_hash = 'a5b3377c5b5f0833', updated_at = now() WHERE id = 'DRG-CLARITROMICINA';
-- DRG-RITONAVIR | Goodman 14e Apendice II Cuadro AII-2 p. 2979 (CYP3A AUCR 26.4 midazolam)
UPDATE public.vademecum_active_ingredients SET pk_classifier_families = ARRAY['FAM-INHIBIDORES-CYP3A4']::text[], content_hash = '7ffba255a3e23696', updated_at = now() WHERE id = 'DRG-RITONAVIR';
-- DRG-VORICONAZOL | Goodman 14e Apendice II Cuadro AII-2 p. 2979 (CYP3A AUCR 9.6 midazolam)
UPDATE public.vademecum_active_ingredients SET pk_classifier_families = ARRAY['FAM-INHIBIDORES-CYP3A4']::text[], content_hash = '2d20658d3fdf598e', updated_at = now() WHERE id = 'DRG-VORICONAZOL';
-- DRG-POSACONAZOL | Goodman 14e Apendice II Cuadro AII-2 p. 2979 (CYP3A AUCR 6.2 midazolam)
UPDATE public.vademecum_active_ingredients SET pk_classifier_families = ARRAY['FAM-INHIBIDORES-CYP3A4']::text[], content_hash = '9672f22176cabd7b', updated_at = now() WHERE id = 'DRG-POSACONAZOL';
-- DRG-KETOCONAZOL | Goodman 14e Apendice II Cuadro AII-1 pp. 2977-2978 (CYP3A AUCR 5.9 eletriptan, 6.2 quetiapina, 7.9 venetoclax, 10.4 midostaurina, 10.9 sirolimus)
UPDATE public.vademecum_active_ingredients SET pk_classifier_families = ARRAY['FAM-INHIBIDORES-CYP3A4']::text[], content_hash = 'b146756738aad199', updated_at = now() WHERE id = 'DRG-KETOCONAZOL';
-- DRG-JUGO-TORONJA | Goodman 14e Apendice II Cuadro AII-1 p. 2978 (CYP3A AUCR 16.1 simvastatina, 200 mL c/8 h · interaction_trigger)
UPDATE public.vademecum_active_ingredients SET pk_classifier_families = ARRAY['FAM-INHIBIDORES-CYP3A4']::text[], content_hash = '44d66adcbd749fb5', updated_at = now() WHERE id = 'DRG-JUGO-TORONJA';
-- DRG-NELFINAVIR | Goodman 14e Apendice II Cuadro AII-2 p. 2979 (CYP3A AUCR 5.3 midazolam)
UPDATE public.vademecum_active_ingredients SET pk_classifier_families = ARRAY['FAM-INHIBIDORES-CYP3A4']::text[], content_hash = '52185c769fbc228c', updated_at = now() WHERE id = 'DRG-NELFINAVIR';
-- DRG-RIBOCICLIB | Goodman 14e Apendice II Cuadro AII-2 p. 2979 (CYP3A AUCR 5.2 midazolam)
UPDATE public.vademecum_active_ingredients SET pk_classifier_families = ARRAY['FAM-INHIBIDORES-CYP3A4']::text[], content_hash = 'fdf2e19a2f375392', updated_at = now() WHERE id = 'DRG-RIBOCICLIB';
-- DRG-TELITROMICINA | Goodman 14e Apendice II Cuadro AII-2 p. 2979 (CYP3A AUCR 6.2 midazolam)
UPDATE public.vademecum_active_ingredients SET pk_classifier_families = ARRAY['FAM-INHIBIDORES-CYP3A4']::text[], content_hash = '21d5f3dcb4414b99', updated_at = now() WHERE id = 'DRG-TELITROMICINA';
-- DRG-RIFAMPICINA | Goodman 14e Apendice II Cuadro AII-2 p. 2980 (CYP3A AUCR 0.003 budesonida · CYP2C19 AUCR 0.07 omeprazol)
UPDATE public.vademecum_active_ingredients SET pk_classifier_families = ARRAY['FAM-INDUCTORES-FUERTES-CYP']::text[], content_hash = 'cd14acffc66cc817', updated_at = now() WHERE id = 'DRG-RIFAMPICINA';
-- DRG-CARBAMAZEPINA | Goodman 14e Apendice II Cuadro AII-2 p. 2979 (CYP3A AUCR 0.13 quetiapina · CYP2B6 AUCR 0.10 bupropion)
UPDATE public.vademecum_active_ingredients SET pk_classifier_families = ARRAY['FAM-INDUCTORES-FUERTES-CYP']::text[], content_hash = 'fd598a0410ce6ace', updated_at = now() WHERE id = 'DRG-CARBAMAZEPINA';
-- DRG-FENITOINA | Goodman 14e Apendice II Cuadro AII-2 p. 2980 (CYP3A AUCR 0.10 nisoldipino) · Cap. 20 Cuadro 20-3 p. 708 (CYP2C9/3A4/1A2)
UPDATE public.vademecum_active_ingredients SET pk_classifier_families = ARRAY['FAM-INDUCTORES-FUERTES-CYP']::text[], content_hash = '644cf122736fd8c4', updated_at = now() WHERE id = 'DRG-FENITOINA';
-- DRG-FENOBARBITAL | Goodman 14e Cap. 20 Cuadro 20-3 p. 708 (inductor fuerte CYP2C9/3A4/1A2)
UPDATE public.vademecum_active_ingredients SET pk_classifier_families = ARRAY['FAM-INDUCTORES-FUERTES-CYP']::text[], content_hash = 'e678612534851063', updated_at = now() WHERE id = 'DRG-FENOBARBITAL';

-- 4) Promote DRG-ETANOL and DRG-JUGO-TORONJA as non-prescribable interaction_trigger rows.
UPDATE public.vademecum_active_ingredients SET monograph_status = 'interaction_trigger', validation_status = 'validated', guardia_adult_dosing = NULL, dosing_source = NULL, pk_classifier_families = '{}'::text[], approval_notes = 'Publicado como interaction_trigger no prescribible (sin posologia adulta ficticia): destraba 10 alertas de interaccion clinica (paracetamol, metformina, glibenclamida, cimetidina, teofilina, antihistaminicos H1 1ra gen, tizanidina, morfina, diazepam, warfarina) manteniendo la puerta numerica intacta para farmacos prescribibles.', content_hash = '3f09d870c602def7', updated_at = now() WHERE id = 'DRG-ETANOL';
UPDATE public.vademecum_active_ingredients SET monograph_status = 'interaction_trigger', validation_status = 'validated', guardia_adult_dosing = NULL, dosing_source = NULL, pk_classifier_families = ARRAY['FAM-INHIBIDORES-CYP3A4']::text[], approval_notes = 'Publicado como interaction_trigger no prescribible e integrante de FAM-INHIBIDORES-CYP3A4 (Goodman 14e Apendice II Cuadro AII-1 p. 2978, AUCR 16.1 simvastatina): destraba 4 alertas directas publicadas (simvastatina, budesonida, albendazol, ciclosporina) y cruces de clase CYP3A4 sin posologia ficticia.', content_hash = '44d66adcbd749fb5', updated_at = now() WHERE id = 'DRG-JUGO-TORONJA';

-- 5) Populate verified adult dosing for the 15 Top-315 blockers (never overwriting numeric doses).
-- DRG-FENITOINA | FDA label | setid=0f94c791-8b07-4b41-927e-c9f28bec5f60 | pub=2024-10-15
UPDATE public.vademecum_active_ingredients SET guardia_adult_dosing = 'Adultos (crisis focales/tonico-clonicas, VO): inicio 100 mg cada 8 h (fenitoina sodica de liberacion prolongada) · mantenimiento habitual 300 a 400 mg/dia en 3 a 4 tomas (o 300 mg una vez al dia tras estabilizar control · max. 600 mg/dia segun niveles sericos y cinetica no lineal) [FDA label: Phenytek (phenytoin sodium), setid 0f94c791-8b07-4b41-927e-c9f28bec5f60, pub. 2024-10-15].', dosing_source = 'FDA label', approval_notes = 'PR1 desbloqueo (12 interacciones): dosis adulta completada desde openFDA Phenytek (setid 0f94c791-8b07-4b41-927e-c9f28bec5f60, 2024-10-15) · Goodman 14e Cap. 20 sin esquema numerico.', content_hash = '644cf122736fd8c4', updated_at = now() WHERE id = 'DRG-FENITOINA' AND monograph_status = 'validated_monograph' AND validation_status = 'validated' AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL;
-- DRG-KETOCONAZOL | FDA label | setid=1d598696-c6f3-4b7c-ad73-949d2089df35 | pub=2026-08-10
UPDATE public.vademecum_active_ingredients SET guardia_adult_dosing = 'Micosis sistemicas graves refractarias en adultos (uso oral restringido por riesgo de hepatotoxicidad grave, insuficiencia suprarrenal e inhibicion potente de CYP3A4): inicio 200 mg VO cada 24 h · puede aumentarse hasta 400 mg VO cada 24 h si respuesta clinica insuficiente [FDA label: Ketoconazole oral tablets, setid 1d598696-c6f3-4b7c-ad73-949d2089df35, pub. 2026-08-10].', dosing_source = 'FDA label', approval_notes = 'PR1 desbloqueo (6 interacciones incl. INT-WIN-003 eplerenona): dosis adulta completada desde openFDA Ketoconazole (setid 1d598696-c6f3-4b7c-ad73-949d2089df35, 2026-08-10).', content_hash = 'b146756738aad199', updated_at = now() WHERE id = 'DRG-KETOCONAZOL' AND monograph_status = 'validated_monograph' AND validation_status = 'validated' AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL;
-- DRG-HIDROXIDO-AL-MG | FDA label | setid=03358bc7-8819-4a05-bc13-27fbf486bd26 | pub=2025-11-20
UPDATE public.vademecum_active_ingredients SET guardia_adult_dosing = 'Antiacido en adultos y >=12 anos (suspension oral 200 mg hidroxido de aluminio + 200 mg hidroxido de magnesio por cada 5 mL): 10 a 20 mL VO entre comidas y al acostarse (max. 80 mL en 24 h y no superar 2 semanas a dosis maxima · separar >=2 h de fluoroquinolonas, tetraciclinas y levotiroxina por quelacion) [FDA label: Aluminum Hydroxide / Magnesium Hydroxide oral suspension, setid 03358bc7-8819-4a05-bc13-27fbf486bd26, pub. 2025-11-20].', dosing_source = 'FDA label', approval_notes = 'PR1 desbloqueo (6 directas + 6 via FAM-CATIONES-ANTIACIDOS): dosis adulta completada desde openFDA Aluminum/Magnesium Hydroxide (setid 03358bc7-8819-4a05-bc13-27fbf486bd26, 2025-11-20).', content_hash = '5d28549a193a1b33', updated_at = now() WHERE id = 'DRG-HIDROXIDO-AL-MG' AND monograph_status = 'validated_monograph' AND validation_status = 'validated' AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL;
-- DRG-ETORICOXIB | ANVISA bula | setid=ANVISA-ARCOXIA-EMA-SMPC | pub=2025-01-01
UPDATE public.vademecum_active_ingredients SET guardia_adult_dosing = 'Adultos VO (menor dosis eficaz por la menor duracion posible por riesgo cardiovascular, Goodman 14e Cap. 42 p. 1549): artrosis 30 mg VO cada 24 h (max. 60 mg/dia) · artritis reumatoide y espondilitis anquilosante 60 a 90 mg VO cada 24 h · artritis gotosa aguda 120 mg VO cada 24 h por max. 8 dias · dolor agudo postoperatorio dental 90 mg VO cada 24 h por max. 3 dias [ANVISA Bula Profissional: Arcoxia (etoricoxibe 60/90/120 mg) · concordante con EMA SmPC Etoricoxib · openFDA 404 por no comercializacion en EE. UU.].', dosing_source = 'ANVISA bula', approval_notes = 'PR1 desbloqueo (4 interacciones): dosis numerica completada desde ANVISA Bula Profissional Arcoxia + EMA SmPC preservando advertencia CV de Goodman 14e Cap. 42 p. 1549 (texto previo sin cifra).', content_hash = '710c195602395194', updated_at = now() WHERE id = 'DRG-ETORICOXIB' AND monograph_status = 'validated_monograph' AND validation_status = 'validated' AND COALESCE(guardia_adult_dosing, '') !~* '[0-9]+([.,][0-9]+)?[[:space:]]*(mcg|µg|μg|ug|mg|g|kg|ml|l|ui|iu|u|meq|mmol|mui|inhalaciones|comprimidos|gotas?|tabletas|unidades)([^[:alpha:]]|$)';
-- DRG-FENOBARBITAL | FDA label | setid=057992c1-29a0-4229-9c30-d787cb632eac | pub=2025-09-22
UPDATE public.vademecum_active_ingredients SET guardia_adult_dosing = 'Adultos VO (individualizar por niveles sericos · reducir en adultos mayores, hepatopatia o insuficiencia renal): anticonvulsivo 60 a 200 mg/dia · sedacion diurna 30 a 120 mg/dia en 2 a 3 tomas · hipnotico 100 a 200 mg · max. 400 mg en 24 h [FDA label: Phenobarbital oral, setid 057992c1-29a0-4229-9c30-d787cb632eac, pub. 2025-09-22].', dosing_source = 'FDA label', approval_notes = 'PR1 desbloqueo (4 interacciones): dosis adulta completada desde openFDA Phenobarbital (setid 057992c1-29a0-4229-9c30-d787cb632eac, 2025-09-22).', content_hash = 'e678612534851063', updated_at = now() WHERE id = 'DRG-FENOBARBITAL' AND monograph_status = 'validated_monograph' AND validation_status = 'validated' AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL;
-- DRG-VARDENAFIL | FDA label | setid=083a3282-254f-4042-b0eb-70f76a279f10 | pub=2026-08-27
UPDATE public.vademecum_active_ingredients SET guardia_adult_dosing = 'Disfuncion erectil en adultos VO (~60 min antes de actividad sexual · max. 1 toma/dia): inicio 10 mg (ajustar a 5 mg o 20 mg segun eficacia y tolerancia · considerar inicio 5 mg en >=65 anos · contraindicado con nitratos · max. 2,5 mg cada 72 h con ritonavir) [FDA label: Vardenafil Hydrochloride, setid 083a3282-254f-4042-b0eb-70f76a279f10, pub. 2026-08-27].', dosing_source = 'FDA label', approval_notes = 'PR1 desbloqueo (3 interacciones incl. INT-WIN-008 nitroglicerina): dosis adulta completada desde openFDA Vardenafil (setid 083a3282-254f-4042-b0eb-70f76a279f10, 2026-08-27).', content_hash = '34752130d9f38e4e', updated_at = now() WHERE id = 'DRG-VARDENAFIL' AND monograph_status = 'validated_monograph' AND validation_status = 'validated' AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL;
-- DRG-TADALAFILO | FDA label | setid=00cbc656-768d-4995-bb6d-a0d4b32a248c | pub=2024-10-16
UPDATE public.vademecum_active_ingredients SET guardia_adult_dosing = 'Adultos VO (contraindicado con nitratos): disfuncion erectil a demanda inicio 10 mg (rango 5 a 20 mg · max. 1 toma/dia) · uso diario en DE 2,5 a 5 mg cada 24 h · hiperplasia prostatica benigna (HPB) o DE+HPB 5 mg cada 24 h [FDA label: Tadalafil oral, setid 00cbc656-768d-4995-bb6d-a0d4b32a248c, pub. 2024-10-16].', dosing_source = 'FDA label', approval_notes = 'PR1 desbloqueo (3 interacciones incl. INT-T181-A2-054 nitroglicerina): dosis adulta completada desde openFDA Tadalafil (setid 00cbc656-768d-4995-bb6d-a0d4b32a248c, 2024-10-16).', content_hash = 'ff723f3bc72850b2', updated_at = now() WHERE id = 'DRG-TADALAFILO' AND monograph_status = 'validated_monograph' AND validation_status = 'validated' AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL;
-- DRG-CLORURO-POTASIO | FDA label | setid=00615fad-ad3b-46e8-a89d-48290d937ae2 | pub=2025-09-23
UPDATE public.vademecum_active_ingredients SET guardia_adult_dosing = 'Adultos VO (con comidas y abundante agua · tragar entero · monitorear K+ serico): prevencion de hipopotasemia 20 mEq/dia · tratamiento de hipopotasemia 40 a 100 mEq/dia en dosis divididas (max. 40 mEq por toma · usar via IV si K+ <2,5 mEq/L) [FDA label: Potassium Chloride ER oral, setid 00615fad-ad3b-46e8-a89d-48290d937ae2, pub. 2025-09-23].', dosing_source = 'FDA label', approval_notes = 'PR1 desbloqueo (3 interacciones de hiperpotasemia): dosis adulta completada desde openFDA Potassium Chloride ER (setid 00615fad-ad3b-46e8-a89d-48290d937ae2, 2025-09-23).', content_hash = '81f01a14f3452b41', updated_at = now() WHERE id = 'DRG-CLORURO-POTASIO' AND monograph_status = 'validated_monograph' AND validation_status = 'validated' AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL;
-- DRG-PREGABALINA | FDA label | setid=0101cd1f-4a95-40e9-86a8-ccde8d656e3d | pub=2025-09-23
UPDATE public.vademecum_active_ingredients SET guardia_adult_dosing = 'Adultos VO (ajustar en ClCr <60 mL/min): inicio 150 mg/dia en 2 a 3 tomas · dolor neuropatico diabetico max. 300 mg/dia en 3 tomas · neuralgia posherpetica o adyuvante en crisis focales 150 a 300 mg/dia (max. 600 mg/dia en 2 a 3 tomas) · fibromialgia 300 a 450 mg/dia en 2 tomas [FDA label: Pregabalin oral, setid 0101cd1f-4a95-40e9-86a8-ccde8d656e3d, pub. 2025-09-23].', dosing_source = 'FDA label', approval_notes = 'PR1 desbloqueo (2 interacciones + demanda diaria): dosis adulta completada desde openFDA Pregabalin (setid 0101cd1f-4a95-40e9-86a8-ccde8d656e3d, 2025-09-23).', content_hash = '4aec228264e27598', updated_at = now() WHERE id = 'DRG-PREGABALINA' AND monograph_status = 'validated_monograph' AND validation_status = 'validated' AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL;
-- DRG-AMLODIPINO | FDA label | setid=003dd1ec-16f8-4f96-b6a8-c4689d35892a | pub=2026-04-20
UPDATE public.vademecum_active_ingredients SET guardia_adult_dosing = 'Hipertension arterial y angina en adultos VO: inicio 5 mg cada 24 h · max. 10 mg cada 24 h (iniciar con 2,5 mg cada 24 h en adultos mayores, pacientes fragiles o insuficiencia hepatica) [FDA label: Amlodipine Besylate oral, setid 003dd1ec-16f8-4f96-b6a8-c4689d35892a, pub. 2026-04-20].', dosing_source = 'FDA label', approval_notes = 'PR1 desbloqueo (INT-T181-A2-010 simvastatina + Top 5 AR/BR): dosis adulta completada desde openFDA Amlodipine Besylate (setid 003dd1ec-16f8-4f96-b6a8-c4689d35892a, 2026-04-20).', content_hash = '7a5940fc8df58cb3', updated_at = now() WHERE id = 'DRG-AMLODIPINO' AND monograph_status = 'validated_monograph' AND validation_status = 'validated' AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL;
-- DRG-ENOXAPARINA | FDA label | setid=3d263380-4f44-4fd8-aa2a-e69702ab258f | pub=2026-04-27
UPDATE public.vademecum_active_ingredients SET guardia_adult_dosing = 'Adultos SC (ajustar si ClCr <30 mL/min · en obesidad usar posologia basada en peso, Goodman 14e Cap. 36 pp. 1327, 1348): profilaxis TEV medica o cirugia abdominal 40 mg SC cada 24 h (cirugia cadera/rodilla 30 mg SC cada 12 h o 40 mg SC cada 24 h) · tratamiento TVP/TEP o SCA (con AAS) 1 mg/kg SC cada 12 h (o 1,5 mg/kg SC cada 24 h en TVP hospitalaria) [FDA label: Lovenox (enoxaparin sodium), setid 3d263380-4f44-4fd8-aa2a-e69702ab258f, pub. 2026-04-27].', dosing_source = 'FDA label', approval_notes = 'PR1 Top 315 HBPM estandar: dosis numerica completada desde openFDA Lovenox (setid 3d263380-4f44-4fd8-aa2a-e69702ab258f, 2026-04-27) preservando guia de peso/renal de Goodman 14e Cap. 36 pp. 1327, 1348.', content_hash = '5d791e83c5f19634', updated_at = now() WHERE id = 'DRG-ENOXAPARINA' AND monograph_status = 'validated_monograph' AND validation_status = 'validated' AND COALESCE(guardia_adult_dosing, '') !~* '[0-9]+([.,][0-9]+)?[[:space:]]*(mcg|µg|μg|ug|mg|g|kg|ml|l|ui|iu|u|meq|mmol|mui|inhalaciones|comprimidos|gotas?|tabletas|unidades)([^[:alpha:]]|$)';
-- DRG-NISTATINA | FDA label | setid=0b4dfd5e-641e-40e9-e063-6294a90a3fda | pub=2025-01-03
UPDATE public.vademecum_active_ingredients SET guardia_adult_dosing = 'Candidiasis orofaringea en adultos: suspension oral 400.000 a 600.000 unidades (4 a 6 mL) 4 veces al dia reteniendo en boca antes de tragar [FDA label: Nystatin Oral Suspension, setid 0b4dfd5e-641e-40e9-e063-6294a90a3fda, pub. 2025-01-03] · candidiasis intestinal 500.000 a 1.000.000 unidades VO cada 8 h (continuar al menos 48 h tras resolucion clinica) [FDA label: Nystatin Oral Tablets, setid 04d795f3-aad7-4b79-8ebc-43c500afe39b, pub. 2021-08-01].', dosing_source = 'FDA label', approval_notes = 'PR1 Top 315: dosis adulta completada desde openFDA Nystatin Oral Suspension (setid 0b4dfd5e-641e-40e9-e063-6294a90a3fda) y Oral Tablets (setid 04d795f3-aad7-4b79-8ebc-43c500afe39b).', content_hash = '2dae65b892225e6a', updated_at = now() WHERE id = 'DRG-NISTATINA' AND monograph_status = 'validated_monograph' AND validation_status = 'validated' AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL;
-- DRG-N-ACETILCISTEINA | FDA label | setid=472f158a-5ab9-4308-8e49-1116e6ea3d39 | pub=2025-04-30
UPDATE public.vademecum_active_ingredients SET guardia_adult_dosing = 'Intoxicacion aguda por paracetamol en adultos (>40 kg, regimen IV 3 bolsas en 21 h): carga 150 mg/kg IV en 1 h, luego 50 mg/kg IV en 4 h, luego 100 mg/kg IV en 16 h (tope >=100 kg: 15.000 mg + 5.000 mg + 10.000 mg · regimen alternativo 2 bolsas: 200 mg/kg en 4 h + 100 mg/kg en 16 h) [FDA label: Acetadote IV, setid 472f158a-5ab9-4308-8e49-1116e6ea3d39, pub. 2025-04-30] · mucolitico nebulizado: 3 a 5 mL de solucion al 20% (o 6 a 10 mL al 10%) cada 6 a 8 h [FDA label: Acetylcysteine solution, setid 5558a5f5-e821-473b-7d8a-5d33d09f0586, pub. 2026-05-22].', dosing_source = 'FDA label', approval_notes = 'PR1 Top 315 (antidoto paracetamol + mucolitico): dosis adulta completada desde openFDA Acetadote IV (setid 472f158a-5ab9-4308-8e49-1116e6ea3d39) y Acetylcysteine inhalatoria (setid 5558a5f5-e821-473b-7d8a-5d33d09f0586).', content_hash = '8362b5605a7c8656', updated_at = now() WHERE id = 'DRG-N-ACETILCISTEINA' AND monograph_status = 'validated_monograph' AND validation_status = 'validated' AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL;
-- DRG-FINASTERIDA | FDA label | setid=6f988153-fc74-4ca4-b29a-111f750c4a4b | pub=2026-03-18
UPDATE public.vademecum_active_ingredients SET guardia_adult_dosing = 'Adultos varones VO: hiperplasia prostatica benigna (HPB) 5 mg cada 24 h (monoterapia o combinada con alfabloqueante) [FDA label: Proscar 5 mg, setid 6f988153-fc74-4ca4-b29a-111f750c4a4b, pub. 2026-03-18] · alopecia androgenetica masculina 1 mg cada 24 h [FDA label: Finasteride 1 mg, setid 00e934bb-c15b-490a-a852-839689a1231a, pub. 2026-09-21].', dosing_source = 'FDA label', approval_notes = 'PR1 Top 315: dosis adulta completada desde openFDA Proscar 5 mg (setid 6f988153-fc74-4ca4-b29a-111f750c4a4b) y Finasteride 1 mg (setid 00e934bb-c15b-490a-a852-839689a1231a).', content_hash = '48bab28e92222754', updated_at = now() WHERE id = 'DRG-FINASTERIDA' AND monograph_status = 'validated_monograph' AND validation_status = 'validated' AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL;
-- DRG-PRAMIPEXOL | FDA label | setid=00699692-532a-68fd-8a51-3770a81b2208 | pub=2021-08-31
UPDATE public.vademecum_active_ingredients SET guardia_adult_dosing = 'Enfermedad de Parkinson en adultos VO (discontinuar gradualmente · ajustar en insuficiencia renal): inicio 0,375 mg/dia (0,125 mg LI cada 8 h o 0,375 mg LP cada 24 h) · titular cada 5 a 7 dias a 0,75 mg/dia y luego incrementos de 0,75 mg/dia hasta max. 4,5 mg/dia [FDA label: Pramipexole Dihydrochloride ER, setid 00699692-532a-68fd-8a51-3770a81b2208, pub. 2021-08-31].', dosing_source = 'FDA label', approval_notes = 'PR1 Top 315: dosis adulta completada desde openFDA Pramipexole ER (setid 00699692-532a-68fd-8a51-3770a81b2208, 2021-08-31).', content_hash = '8051757b47d2c3cd', updated_at = now() WHERE id = 'DRG-PRAMIPEXOL' AND monograph_status = 'validated_monograph' AND validation_status = 'validated' AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL;

-- 6) Update resolution, prescribable search, and Guardia evaluation RPCs.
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
        ORDER BY (ing.monograph_status = 'validated_monograph') DESC, (ing.monograph_status = 'interaction_trigger') DESC, ing.id ASC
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
            (ing.monograph_status = 'interaction_trigger') DESC,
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

    IF NOT public._vademecum_row_visible(v_row.publication_status, p_allow_unapproved) THEN
        resolution_state := 'pending_clinical_approval';
    ELSIF v_row.monograph_status NOT IN ('validated_monograph', 'interaction_trigger') THEN
        resolution_state := 'stub_from_cross_reference';
    ELSE
        resolution_state := 'resolved_validated';
    END IF;
    RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public._vademecum_resolve_single_token(text, text, boolean) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public._vademecum_resolve_single_token(text, text, boolean) TO authenticated, service_role;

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
    WHERE (public._vademecum_row_visible(ing.publication_status, v_allow_unapproved))
      AND ing.monograph_status <> 'interaction_trigger'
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
            WHERE public._vademecum_row_visible(publication_status, v_allow_unapproved)

            UNION ALL

            SELECT
                t.root_family_id,
                pf.id AS ancestor_family_id,
                pf.parent_family_id
            FROM tree t
            JOIN public.vademecum_drug_families pf ON pf.id = t.parent_family_id
            WHERE public._vademecum_row_visible(pf.publication_status, v_allow_unapproved)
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
            COALESCE((
                SELECT array_agg(DISTINCT anc)
                FROM (
                    SELECT unnest(rfa.ancestors) AS anc
                    FROM recursive_family_ancestors rfa
                    WHERE rfa.root_family_id = et.family_id
                    UNION
                    SELECT unnest(rfa_pk.ancestors) AS anc
                    FROM unnest(COALESCE(ing.pk_classifier_families, '{}'::text[])) AS pk_fid
                    JOIN recursive_family_ancestors rfa_pk
                      ON rfa_pk.root_family_id = pk_fid
                ) all_anc
            ), '{}'::text[]) AS family_ancestors,
            ing.guardia_priority,
            ing.guardia_adult_dosing,
            ing.renal_adjustment_summary,
            ing.hepatic_adjustment_summary,
            ing.pregnancy_lactation_summary
        FROM expanded_tokens et
        LEFT JOIN public.vademecum_active_ingredients ing
               ON ing.id = et.matched_id
              AND (public._vademecum_row_visible(ing.publication_status, v_allow_unapproved))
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
                  ON (public._vademecum_row_visible(i.publication_status, v_allow_unapproved))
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
                  ON (public._vademecum_row_visible(r.publication_status, v_allow_unapproved))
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
                  ON (public._vademecum_row_visible(ar.publication_status, v_allow_unapproved))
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
                 AND (public._vademecum_row_visible(alt.publication_status, v_allow_unapproved))
                JOIN public.vademecum_active_ingredients prob_ing ON prob_ing.id = alt.problematic_drug_id
                JOIN public.vademecum_active_ingredients alt_ing
                  ON alt_ing.id = alt.alternative_drug_id
                 AND (public._vademecum_row_visible(alt_ing.publication_status, v_allow_unapproved))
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

-- 7) Publish newly qualified validated monographs (numeric adult dose + unit) and interaction_trigger rows.
UPDATE public.vademecum_active_ingredients
SET publication_status = 'approved_published',
    curated_by = 'Eduardo Marques'
WHERE validation_status = 'validated'
  AND (
      (
          monograph_status = 'validated_monograph'
          AND guardia_adult_dosing ~* '[0-9]+([.,][0-9]+)?[[:space:]]*(mcg|µg|μg|ug|mg|g|kg|ml|l|ui|iu|u|meq|mmol|mui|inhalaciones|comprimidos|gotas?|tabletas|unidades)([^[:alpha:]]|$)'
      )
      OR (
          monograph_status = 'interaction_trigger'
          AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL
      )
  );

-- 8) Recompute child publication strictly from the approved ingredient cohort (including pk_classifier_families).
WITH RECURSIVE published_family_ids(id, parent_family_id) AS (
    SELECT f.id, f.parent_family_id
    FROM public.vademecum_drug_families f
    WHERE f.id IN (
        SELECT DISTINCT family_id FROM public.vademecum_active_ingredients
        WHERE publication_status = 'approved_published' AND family_id IS NOT NULL
        UNION
        SELECT DISTINCT unnest(COALESCE(pk_classifier_families, '{}'::text[]))
        FROM public.vademecum_active_ingredients
        WHERE publication_status = 'approved_published'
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
                  UNION
                  SELECT DISTINCT unnest(COALESCE(pk_classifier_families, '{}'::text[]))
                  FROM public.vademecum_active_ingredients
                  WHERE publication_status = 'approved_published'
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
                  UNION
                  SELECT DISTINCT unnest(COALESCE(pk_classifier_families, '{}'::text[]))
                  FROM public.vademecum_active_ingredients
                  WHERE publication_status = 'approved_published'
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
                  UNION
                  SELECT DISTINCT unnest(COALESCE(pk_classifier_families, '{}'::text[]))
                  FROM public.vademecum_active_ingredients
                  WHERE publication_status = 'approved_published'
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

-- 9) Safety net: assert post-PR1 cohort, strict numeric dose gate, triggers, and zero orphan target families.
DO $$
DECLARE
    v_total int;
    v_published int;
    v_published_drugs int;
    v_published_triggers int;
    v_pending int;
    v_curated int;
    v_pending_review int;
    v_new_blockers_ok int;
    v_orphan_target_fams int;
BEGIN
    SELECT
        count(*),
        count(*) FILTER (WHERE publication_status = 'approved_published'),
        count(*) FILTER (WHERE publication_status = 'approved_published' AND monograph_status = 'validated_monograph'),
        count(*) FILTER (WHERE publication_status = 'approved_published' AND monograph_status = 'interaction_trigger'),
        count(*) FILTER (WHERE publication_status = 'pending_clinical_approval'),
        count(*) FILTER (WHERE curated_by = 'Eduardo Marques'),
        count(*) FILTER (WHERE validation_status = 'extracted_pending_review')
    INTO v_total, v_published, v_published_drugs, v_published_triggers, v_pending, v_curated, v_pending_review
    FROM public.vademecum_active_ingredients;

    IF v_total <> 336 OR v_published <> 299 OR v_published_drugs <> 297 OR v_published_triggers <> 2
       OR v_pending <> 37 OR v_curated <> 299 OR v_pending_review <> 0 THEN
        RAISE EXCEPTION 'pr1_pk_engine: unexpected counts total/pub/drugs/triggers/pend/curated/review=%/%/%/%/%/%/%',
            v_total, v_published, v_published_drugs, v_published_triggers, v_pending, v_curated, v_pending_review;
    END IF;

    SELECT count(*) INTO v_new_blockers_ok
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-FENITOINA', 'DRG-KETOCONAZOL', 'DRG-HIDROXIDO-AL-MG', 'DRG-ETORICOXIB', 'DRG-FENOBARBITAL', 'DRG-VARDENAFIL', 'DRG-TADALAFILO', 'DRG-CLORURO-POTASIO', 'DRG-PREGABALINA', 'DRG-AMLODIPINO', 'DRG-ENOXAPARINA', 'DRG-NISTATINA', 'DRG-N-ACETILCISTEINA', 'DRG-FINASTERIDA', 'DRG-PRAMIPEXOL')
      AND monograph_status = 'validated_monograph'
      AND validation_status = 'validated'
      AND publication_status = 'approved_published'
      AND curated_by = 'Eduardo Marques';
    IF v_new_blockers_ok <> 15 THEN
        RAISE EXCEPTION 'pr1_pk_engine: expected all 15 Top-315 blockers published, got %', v_new_blockers_ok;
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.vademecum_active_ingredients
        WHERE publication_status = 'approved_published'
          AND monograph_status = 'validated_monograph'
          AND COALESCE(guardia_adult_dosing, '') !~* '[0-9]+([.,][0-9]+)?[[:space:]]*(mcg|µg|μg|ug|mg|g|kg|ml|l|ui|iu|u|meq|mmol|mui|inhalaciones|comprimidos|gotas?|tabletas|unidades)([^[:alpha:]]|$)'
    ) THEN
        RAISE EXCEPTION 'pr1_pk_engine: every published validated_monograph must have numeric adult dose and unit';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.vademecum_active_ingredients
        WHERE id IN ('DRG-PRIDOPIDINA', 'DRG-DASABUVIR', 'DRG-TELAPREVIR', 'DRG-ACIDO-SALICILICO', 'DRG-ANDEXANET-ALFA', 'DRG-ARGATROBAN', 'DRG-BIVALIRUDINA', 'DRG-DALTEPARINA', 'DRG-DESIRUDINA', 'DRG-DIPIRIDAMOL', 'DRG-ESTREPTOCINASA', 'DRG-LEPIRUDINA', 'DRG-PEGLOTICASA', 'DRG-RASBURICASA', 'DRG-RETEPLASA', 'DRG-TENECTEPLASA', 'DRG-TINZAPARINA', 'DRG-VORAPAXAR')
          AND publication_status <> 'pending_clinical_approval'
    ) THEN
        RAISE EXCEPTION 'pr1_pk_engine: appendix-only and remaining legacy non-numeric rows must stay pending';
    END IF;

    WITH RECURSIVE published_fams(id, parent_family_id) AS (
        SELECT f.id, f.parent_family_id
        FROM public.vademecum_drug_families f
        WHERE f.id IN (
            SELECT DISTINCT family_id FROM public.vademecum_active_ingredients
            WHERE publication_status = 'approved_published' AND family_id IS NOT NULL
            UNION
            SELECT DISTINCT unnest(COALESCE(pk_classifier_families, '{}'::text[]))
            FROM public.vademecum_active_ingredients
            WHERE publication_status = 'approved_published'
        )
        UNION
        SELECT parent.id, parent.parent_family_id
        FROM public.vademecum_drug_families parent
        JOIN published_fams child ON child.parent_family_id = parent.id
    )
    SELECT count(DISTINCT i.target_family_id) INTO v_orphan_target_fams
    FROM public.vademecum_drug_interactions i
    WHERE i.publication_status = 'approved_published'
      AND i.target_family_id IS NOT NULL
      AND i.target_family_id NOT IN (SELECT id FROM published_fams);

    IF v_orphan_target_fams <> 0 THEN
        RAISE EXCEPTION 'pr1_pk_engine: % published interaction target_family_id(s) have zero published members', v_orphan_target_fams;
    END IF;

    IF EXISTS (SELECT 1 FROM public.vademecum_patient_faq WHERE publication_status <> 'pending_clinical_approval')
       OR EXISTS (SELECT 1 FROM public.vademecum_presentations WHERE publication_status <> 'pending_clinical_approval') THEN
        RAISE EXCEPTION 'pr1_pk_engine: patient FAQ and presentations must remain pending';
    END IF;
END $$;

COMMIT;
