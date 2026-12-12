"""
Curated clinical data for Fase A triage closure (8 huecos + Dipirona) and
resolution of the 4 extracted_pending_review cardiovascular monographs.

Sources:
- Goodman & Gilman: Las bases farmacologicas de la terapeutica, 14a ed.
- openFDA drug labels (api.fda.gov/drug/label.json)
- ANVISA Bulas Profissionais (Novalgina, Targocid, Norfloxacino/Floxacin, Nebacetin)
- ANMAT prospectos (Novemina IF-2026-53815523-APN-DERM#ANMAT, Norfloxacina 400 mg)
- EMA SmPC (Targocid EMEA/CHMP/269452/2008 ? Acido nalidixico suspension EMA/175398/2019)
"""

from __future__ import annotations

DIPIRONA_INGREDIENT: dict = {
    "id": "DRG-DIPIRONA",
    "inn_es": "Dipirona (metamizol)",
    "inn_en": "Metamizole",
    "dcb_pt": "Dipirona",
    "synonyms": [
        "Metamizol",
        "Metamizol sódico",
        "Dipirona sódica",
        "Dipirona monoidratada",
        "Novalgina",
        "Novemina",
    ],
    "family_id": None,
    "category": "Analgésico antipirético pirazolónico (no opioide)",
    "primary_chapter_id": "CH-42",
    "source_pages": "ANVISA Bula Profissional Novalgina (500 mg/1 g VO, 500 mg/mL gotas/IV) ? ANMAT Novemina IF-2026-53815523-APN-DERM#ANMAT (ausente en Goodman 14e por texto EE. UU.)",
    "monograph_status": "validated_monograph",
    "guardia_priority": "critical",
    "guardia_clinical_indications": [
        "Dolor agudo moderado a intenso (incluyendo cólico renal/biliar y dolor postoperatorio)",
        "Fiebre alta que no responde a otras medidas terapéuticas",
    ],
    "mechanism_of_action": (
        "Derivado pirazolónico profármaco hidrolizado a 4-MAA (4-metilaminoantipirina) que inhibe "
        "la síntesis central y periférica de prostaglandinas (COX-1/COX-2) con efecto analgésico, "
        "antipirético y espasmolítico, y mínima actividad antiinflamatoria (ANVISA Bula Novalgina ? ANMAT Novemina)."
    ),
    "atc_code": "N02BB02",
    "pk_oral_bioavailability": "Absorción oral rápida y casi completa con hidrólisis a 4-MAA (~85% biodisponibilidad del metabolito activo 4-MAA ? Tmax 1 a 1,5 h ? ANVISA Bula Novalgina).",
    "pk_half_life": "4-MAA: ~2,6 a 3,7 h (prolongada en adultos mayores y hepatopatía ? metabolitos secundarios 4-AA y 4-FAA hasta 10 h ? ANVISA Bula Novalgina).",
    "pk_protein_binding": "4-MAA ~58% ? 4-AA ~48% ? 4-FAA ~18% (ANVISA Bula Novalgina).",
    "metabolism_pathway": "Hidrólisis no enzimática a 4-MAA y metabolismo hepático posterior a 4-FAA, 4-AA y 4-AAA (acetilación NAT2 y CYP) ? inductor de CYP2B6 y CYP3A4 (ANVISA Bula Novalgina ? ANMAT Novemina).",
    "elimination_route": "Excreción predominantemente renal (>90% de la dosis eliminada en orina como metabolitos en 7 días ? ANVISA Bula Novalgina).",
    "guardia_adult_dosing": (
        "Adultos y adolescentes >=15 años: VO 500 mg a 1 g hasta 4 veces al día (máx. 4 g/día ? "
        "solución gotas 500 mg/mL: 20 a 40 gotas hasta 4 veces/día) | IV lenta (máx. 500 mg [1 mL]/min "
        "con paciente en decúbito) o IM profunda: 1 a 2,5 g (2 a 5 mL) dosis única, máx. 5 g/día (10 mL) "
        "[ANVISA Bula Profissional: Novalgina (dipirona monoidratada 500 mg/1 g VO, 500 mg/mL gotas e injetável) ? "
        "concordante con ANMAT Novemina 500 mg, IF-2026-53815523-APN-DERM#ANMAT]."
    ),
    "dosing_source": "ANVISA bula",
    "renal_adjustment_summary": "Evitar dosis altas repetidas en insuficiencia renal por reducción de eliminación de metabolitos ? en tratamientos breves a dosis habituales no suele requerirse reducción (ANVISA Bula Novalgina).",
    "hepatic_adjustment_summary": "Evitar dosis altas repetidas en insuficiencia hepática por prolongación de t1/2 de 4-MAA y riesgo raro de lesión hepática inducida por fármacos (DILI) ? suspender ante ictericia o elevación de transaminasas (ANVISA Bula Novalgina ? ANMAT Novemina).",
    "pregnancy_lactation_summary": "Evitar en 1.er y 2.o trimestre salvo estricta necesidad ? contraindicada en el 3.er trimestre (cierre prematuro del conducto arterioso y disfunción renal fetal). Evitar lactancia hasta 48 h tras su administración (ANVISA Bula Novalgina ? ANMAT Novemina).",
    "evidence_level": "clinical",
    "bibliographic_ref": "ANVISA Bula Profissional Novalgina (dipirona monoidratada 500 mg/1 g VO, 500 mg/mL gotas e solução injetável) ? ANMAT Prospecto Novemina 500 mg (IF-2026-53815523-APN-DERM#ANMAT).",
    "validation_status": "validated",
}

DIPIRONA_INTERACTIONS: list[dict] = [
    {
        "id": "INT-FASEA-DIP-001",
        "source_chapter_id": "CH-42",
        "source_pages": "ANVISA Bula Profissional Novalgina (Interações medicamentosas) ? ANMAT Novemina IF-2026-53815523-APN-DERM#ANMAT",
        "source_section": "Dipirona + ácido acetilsalicílico en bajas dosis cardioprotectoras",
        "drug_a_id": "DRG-DIPIRONA",
        "target_type": "drug",
        "target_drug_id": "DRG-ACIDO-ACETILSALICILICO",
        "target_family_id": None,
        "interaction_type": "pharmacodynamic",
        "severity_tier": "moderate_monitor",
        "clinical_consequence": "Dipirona puede atenuar el efecto antiagregante plaquetario del ácido acetilsalicílico en dosis bajas cuando se administran de manera concomitante.",
        "onset_window": "hours",
        "action_now": "Usar con precaución en pacientes con AAS en dosis bajas cardioprotectoras ? administrar AAS al menos 30 min antes o considerar paracetamol si requiere uso repetido.",
        "monitoring_required": "Evaluar necesidad de analgesia alternativa en prevención cardiovascular secundaria.",
        "patient_risk_modifiers": ["Cardiopatía isquémica", "Prevención cardiovascular secundaria con AAS"],
        "mechanism": "Competencia reversible en el sitio activo de la COX-1 plaquetaria que impide la acetilación irreversible por AAS.",
        "aucr_or_magnitude": None,
        "evidence_level": "clinical",
        "justified_alternatives": [],
        "bibliographic_ref": "ANVISA Bula Profissional Novalgina (Interações medicamentosas) ? ANMAT Prospecto Novemina (IF-2026-53815523-APN-DERM#ANMAT).",
        "validation_status": "validated",
    },
    {
        "id": "INT-FASEA-DIP-002",
        "source_chapter_id": "CH-42",
        "source_pages": "ANVISA Bula Profissional Novalgina (Interações medicamentosas) ? ANMAT Novemina IF-2026-53815523-APN-DERM#ANMAT",
        "source_section": "Dipirona + ciclosporina (inducción CYP2B6/CYP3A4)",
        "drug_a_id": "DRG-DIPIRONA",
        "target_type": "drug",
        "target_drug_id": "DRG-CICLOSPORINA",
        "target_family_id": None,
        "interaction_type": "pharmacokinetic",
        "severity_tier": "major_action_required",
        "clinical_consequence": "Reducción clínicamente significativa de las concentraciones plasmáticas de ciclosporina con riesgo de eficacia inmunosupresora insuficiente o rechazo.",
        "onset_window": "days_weeks",
        "action_now": "Evitar uso repetido de dipirona en pacientes con ciclosporina o monitorear concentraciones valle de ciclosporina.",
        "monitoring_required": "Niveles séricos de ciclosporina durante y tras suspender dipirona.",
        "patient_risk_modifiers": ["Trasplante de órgano sólido", "Uso prolongado de dipirona"],
        "mechanism": "Inducción de enzimas metabolizadoras CYP2B6 y CYP3A4 por dipirona.",
        "aucr_or_magnitude": None,
        "evidence_level": "clinical",
        "justified_alternatives": [],
        "bibliographic_ref": "ANVISA Bula Profissional Novalgina (Interações medicamentosas) ? ANMAT Prospecto Novemina (IF-2026-53815523-APN-DERM#ANMAT).",
        "validation_status": "validated",
    },
    {
        "id": "INT-FASEA-DIP-003",
        "source_chapter_id": "CH-42",
        "source_pages": "ANVISA Bula Profissional Novalgina (Interações medicamentosas) ? ANMAT Novemina IF-2026-53815523-APN-DERM#ANMAT",
        "source_section": "Dipirona + metotrexato (riesgo de hematotoxicidad)",
        "drug_a_id": "DRG-DIPIRONA",
        "target_type": "drug",
        "target_drug_id": "DRG-METOTREXATO",
        "target_family_id": None,
        "interaction_type": "pharmacodynamic",
        "severity_tier": "major_action_required",
        "clinical_consequence": "Incremento de la hematotoxicidad de metotrexato (citopenias/agranulocitosis), especialmente en pacientes de edad avanzada.",
        "onset_window": "days_weeks",
        "action_now": "Evitar la administración concomitante de dipirona con metotrexato.",
        "monitoring_required": "Hemograma completo y vigilancia clínica de fiebre, odinofagia o mucositis.",
        "patient_risk_modifiers": ["Edad avanzada", "Insuficiencia renal", "Dosis altas de metotrexato"],
        "mechanism": "Efecto mielotóxico aditivo y posible reducción del aclaramiento de metotrexato.",
        "aucr_or_magnitude": None,
        "evidence_level": "clinical",
        "justified_alternatives": [],
        "bibliographic_ref": "ANVISA Bula Profissional Novalgina (Interações medicamentosas) ? ANMAT Prospecto Novemina (IF-2026-53815523-APN-DERM#ANMAT).",
        "validation_status": "validated",
    },
]

DIPIRONA_CONTEXT_RULES: list[dict] = [
    {
        "id": "CTX-FASEA-DIP-001",
        "source_chapter_id": "CH-42",
        "source_pages": "ANVISA Bula Profissional Novalgina (Gravidez e lactação) ? ANMAT Novemina IF-2026-53815523-APN-DERM#ANMAT",
        "source_section": "Dipirona en tercer trimestre de embarazo",
        "applies_to_type": "drug",
        "drug_id": "DRG-DIPIRONA",
        "family_id": None,
        "context_domain": "pregnancy",
        "condition_key": "third_trimester_ge_28w",
        "condition_label_es": "Embarazo en tercer trimestre (>=28 semanas, contraindicación de dipirona)",
        "threshold_spec": "Tercer trimestre de gestación (>=28 semanas)",
        "severity_tier": "contraindicated",
        "clinical_consequence": "Riesgo de cierre prematuro del conducto arterioso fetal, disfunción renal fetal y oligohidramnios.",
        "mechanism": "Inhibición de la síntesis fetal de prostaglandinas vasodilatadoras por el metabolito activo 4-MAA.",
        "dose_adjustment_rule": "CONTRAINDICADA en el tercer trimestre del embarazo ? evitar también en 1.er y 2.o trimestre salvo estricta indicación médica.",
        "action_now": "No prescribir dipirona en el tercer trimestre ? seleccionar paracetamol como alternativa analgésica/antipirética.",
        "monitoring_required": "Confirmar edad gestacional antes de prescribir.",
        "cross_reactivity_evidence": None,
        "justified_alternatives": [
            {
                "drug_id": "DRG-PARACETAMOL",
                "inn_es": "Paracetamol",
                "rationale": "Analgésico/antipirético de elección durante la gestación sin riesgo de cierre prematuro del conducto arterioso.",
            }
        ],
        "evidence_level": "clinical",
        "bibliographic_ref": "ANVISA Bula Profissional Novalgina ? ANMAT Prospecto Novemina (IF-2026-53815523-APN-DERM#ANMAT).",
        "validation_status": "validated",
    },
    {
        "id": "CTX-FASEA-DIP-002",
        "source_chapter_id": "CH-42",
        "source_pages": "ANVISA Bula Profissional Novalgina (Contraindicações) ? ANMAT Novemina IF-2026-53815523-APN-DERM#ANMAT",
        "source_section": "Hipersensibilidad a pirazolonas o asma inducida por analgésicos/AINEs",
        "applies_to_type": "drug",
        "drug_id": "DRG-DIPIRONA",
        "family_id": None,
        "context_domain": "allergy_cross_reactivity",
        "condition_key": "salicylate_or_nsaid_hypersensitivity",
        "condition_label_es": "Alergia a pirazolonas o broncoespasmo/urticaria/angioedema por AINEs o salicilatos",
        "threshold_spec": "Antecedente de hipersensibilidad a dipirona/pirazolonas o intolerancia a analgésicos/AINEs",
        "severity_tier": "contraindicated",
        "clinical_consequence": "Riesgo elevado de broncoespasmo grave, angioedema o shock anafiláctico potencialmente mortal.",
        "mechanism": "Hipersensibilidad cruzada por inhibición de COX-1 o sensibilización IgE específica a pirazolonas.",
        "dose_adjustment_rule": "CONTRAINDICADA en hipersensibilidad previa a pirazolonas o síndrome de asma/angioedema por analgésicos.",
        "action_now": "Evitar dipirona y AINEs de reactividad cruzada ? evaluar alternativa no pirazolónica segura según antecedente.",
        "monitoring_required": "Interrogar alergias a pirazolonas, AAS y AINEs antes de administrar, especialmente por vía parenteral.",
        "cross_reactivity_evidence": "Las bulas oficiales ANVISA (Novalgina) y ANMAT (Novemina) contraindican dipirona ante alergia a pirazolonas/pirazolidinas o antecedentes de broncoespasmo/anafilaxia con salicilatos, paracetamol o AINEs.",
        "justified_alternatives": [],
        "evidence_level": "clinical",
        "bibliographic_ref": "ANVISA Bula Profissional Novalgina ? ANMAT Prospecto Novemina (IF-2026-53815523-APN-DERM#ANMAT).",
        "validation_status": "validated",
    },
]

DIPIRONA_ADRS: list[dict] = [
    {
        "id": "ADR-FASEA-DIP-001",
        "source_chapter_id": "CH-42",
        "source_pages": "ANVISA Bula Profissional Novalgina (Advertências e precauções) ? ANMAT Novemina IF-2026-53815523-APN-DERM#ANMAT",
        "applies_to_type": "drug",
        "drug_id": "DRG-DIPIRONA",
        "family_id": None,
        "organ_system": "Hematológico",
        "reaction_name_es": "Agranulocitosis y pancitopenia inducida por dipirona",
        "guardia_alert_tier": "red_flag_stop_immediately",
        "clinical_presentation": "Fiebre persistente o de nueva aparición, escalofríos, odinofagia, úlceras orofaríngeas o infecciones graves con neutropenia profunda (<500/mm3), independiente de la dosis o duración.",
        "mechanism": "Reacción inmunoalérgica idiosincrática contra granulocitos y precursores medulares.",
        "predisposing_factors": ["Antecedente de agranulocitosis por pirazolonas", "Alteración previa de médula ósea", "Uso concomitante con metotrexato"],
        "action_now": "Suspender dipirona de inmediato y solicitar hemograma con fórmula leucocitaria urgente sin esperar resultados para interrumpir el fármaco.",
        "evidence_level": "clinical",
        "bibliographic_ref": "ANVISA Bula Profissional Novalgina ? ANMAT Prospecto Novemina (IF-2026-53815523-APN-DERM#ANMAT).",
        "validation_status": "validated",
    },
    {
        "id": "ADR-FASEA-DIP-002",
        "source_chapter_id": "CH-42",
        "source_pages": "ANVISA Bula Profissional Novalgina (Advertências e precauções) ? ANMAT Novemina IF-2026-53815523-APN-DERM#ANMAT",
        "applies_to_type": "drug",
        "drug_id": "DRG-DIPIRONA",
        "family_id": None,
        "organ_system": "Cardiovascular / Inmunológico",
        "reaction_name_es": "Hipotensión grave y shock anafiláctico (mayor riesgo en vía IV rápida)",
        "guardia_alert_tier": "red_flag_stop_immediately",
        "clinical_presentation": "Caída brusca de presión arterial, disnea, urticaria generalizada, broncoespasmo o colapso circulatorio durante o poco después de la administración.",
        "mechanism": "Reacción anafiláctica/anafilactoide y efecto vasodilatador dependiente de velocidad de inyección IV.",
        "predisposing_factors": ["Infusión IV >1 mL (500 mg)/min", "Hipotensión previa o hipovolemia", "Asma o atopia grave"],
        "action_now": "Interrumpir administración de inmediato, colocar en decúbito, expandir volumen y aplicar protocolo de anafilaxia (adrenalina IM) si hay compromiso respiratorio o shock.",
        "evidence_level": "clinical",
        "bibliographic_ref": "ANVISA Bula Profissional Novalgina ? ANMAT Prospecto Novemina (IF-2026-53815523-APN-DERM#ANMAT).",
        "validation_status": "validated",
    },
]

FASE_A_DOSING_UPDATES: list[dict] = [
    {
        "drug_id": "DRG-TEICOPLANINA",
        "dosing_source": "ANVISA bula",
        "guardia_adult_dosing": (
            "Adultos (IV o IM): infecciones moderadas por grampositivos: carga 400 mg (6 mg/kg) IV cada 12 h "
            "por 3 dosis, luego mantenimiento 400 mg (6 mg/kg) IV/IM cada 24 h | infecciones graves "
            "(endocarditis, osteoarticulares, sepsis): carga 12 mg/kg IV cada 12 h por 3 a 5 dosis, luego "
            "12 mg/kg IV cada 24 h | profilaxis quirúrgica: 400 mg (6 mg/kg si >85 kg) IV dosis única | "
            "colitis por C. difficile: 100 a 200 mg VO cada 12 h por 7 a 14 días (ajustar intervalo en "
            "insuficiencia renal a partir del día 4) [ANVISA Bula Profissional: Targocid 400 mg, 02/09/2021 ? "
            "concordante con EMA SmPC Targocid EMEA/CHMP/269452/2008 y PK Goodman 14e Cap. 58 p. 2169]."
        ),
        "approval_notes": "Cerrado Fase A (uso real): dosis adulta completada con ANVISA Bula Profissional Targocid (02/09/2021) + EMA SmPC (EMEA/CHMP/269452/2008) ? openFDA/DailyMed sin registro en EE. UU.",
    },
    {
        "drug_id": "DRG-NORFLOXACINA",
        "dosing_source": "ANVISA bula",
        "guardia_adult_dosing": (
            "Adultos VO (1 h antes o 2 h después de comidas/lácteos): cistitis no complicada 400 mg VO cada 12 h "
            "por 3 días (hasta 7 días según cuadro) | ITU complicada 400 mg VO cada 12 h por 7 a 10 días | "
            "prostatitis bacteriana crónica 400 mg VO cada 12 h por 4 a 6 semanas | gastroenteritis bacteriana "
            "/ diarrea del viajero 400 mg VO cada 12 h por 1 a 3 días (hasta 5 días en bula ANVISA) ? "
            "ajustar en CrCl <=30 mL/min a 400 mg cada 24 h [ANVISA Bula Profissional: Norfloxacino / Floxacin "
            "400 mg ? concordante con ANMAT Norfloxacina 400 mg y duraciones Goodman 14e Cap. 57 pp. 2136-2137]."
        ),
        "approval_notes": "Cerrado Fase A (uso real): dosis adulta completada con ANVISA Bula Profissional Norfloxacino/Floxacin 400 mg + ANMAT Norfloxacina 400 mg + duraciones Goodman 14e Cap. 57 pp. 2136-2137 ? openFDA/DailyMed sin etiquetas activas.",
    },
]

FASE_A_CLOSED_WITHOUT_DOSING: list[dict] = [
    {
        "drug_id": "DRG-SULFAMETOXAZOL",
        "category_triage": "1_no_aplica",
        "source_checked": "Goodman 14e Cap. 57 pp. 2127-2129, 2131-2134 ? openFDA/DailyMed",
        "approval_notes": "Cerrado Fase A (no aplica monoterapia): sin uso clínico vigente como monoterapia ? el uso real corresponde a la combinación fija trimetoprima-sulfametoxazol ya publicada y completa en DRG-COTRIMOXAZOL (dosis adulta Goodman 14e pp. 2132-2133, 2139 + 7 interacciones validadas).",
    },
    {
        "drug_id": "DRG-CLOXACILINA",
        "category_triage": "1_no_aplica",
        "source_checked": "Goodman 14e Cap. 58 pp. 2148-2149, 2153 ? DailyMed ? ANVISA",
        "approval_notes": "Cerrado Fase A (no aplica / veterinaria en fuentes consultadas): no comercializada en EE. UU. (Goodman 14e p. 2153) ? DailyMed solo retorna suspensiones intramamarias veterinarias bovinas (ORBENIN-DC / DRY-CLOX) y ANVISA solo límites de residuos veterinarios. Cobertura antiestafilocócica vigente en DRG-DICLOXACILINA, DRG-OXACILINA y DRG-CEFAZOLINA.",
    },
    {
        "drug_id": "DRG-ACIDO-NALIDIXICO",
        "category_triage": "2_uso_real_retirado_regulatorio",
        "source_checked": "Goodman 14e Cap. 57 p. 2134 ? openFDA (404) ? DailyMed API powder (6de887f9-a7e8-4062-abd1-5ba77960c0f8) ? ANVISA cancelamiento 27/12/2017 ? EMA/175398/2019",
        "approval_notes": "Cerrado Fase A (fuera de publicación por retiro regulatorio): registro cancelado definitivamente por ANVISA (27/12/2017, Wintomylon) y suspendido en la UE por EMA (EMA/175398/2019, 11/03/2019) por RAM incapacitantes/permanentes ? reemplazado por fluoroquinolonas. Sin etiqueta clínica activa en FDA/DailyMed.",
    },
    {
        "drug_id": "DRG-BETRIXABAN",
        "category_triage": "3_nicho_hospitalario",
        "source_checked": "Goodman 14e Cap. 36 p. 1334 ? openFDA (404) ? DailyMed (0)",
        "approval_notes": "Cerrado Fase A (nicho hospitalario / discontinuado): fabricación detenida en 2020 (Goodman 14e Cap. 36 p. 1334), Bevyxxa retirado del índice SPL activo en openFDA/DailyMed y sin registro comercial AR/BR. No expuesto a prescripción.",
    },
    {
        "drug_id": "DRG-CIRAPARANTAG",
        "category_triage": "3_nicho_hospitalario",
        "source_checked": "Goodman 14e Cap. 36 pp. 1337, 1350 ? openFDA (404) ? DailyMed (0)",
        "approval_notes": "Cerrado Fase A (nicho hospitalario / investigacional): agente reversor en ensayos clínicos fase III (Goodman 14e Cap. 36 pp. 1337, 1350), sin aprobación regulatoria ni posología clínica autorizada en FDA/EMA/ANVISA/ANMAT.",
    },
    {
        "drug_id": "DRG-BACITRACINA",
        "category_triage": "4_topico_menor",
        "source_checked": "Goodman 14e Cap. 58 pp. 2143, 2172 ? openFDA OTC pomada 500 U/g (setid 00747e3a-389c-46bc-b6b9-9b3d1d98dbcf) y oftálmica combinada (setid 19b4cfab-5927-47c5-a032-58ab2998d9c7) ? ANVISA Nebacetin",
        "approval_notes": "Cerrado Fase A (tópico menor fuera de publicación): uso tópico exclusivo (parenteral contraindicado por nefrotoxicidad, Goodman 14e p. 2172). Etiquetas vigentes OTC/ANVISA (pomada 500 U/g y asociación neomicina 5 mg/g + bacitracina zíncica 250 UI/g) indican aplicación cualitativa ('pequeña cantidad / fina camada 1-3 veces/día') sin dosis numérica por aplicación ? queda fuera para no aflojar la puerta de dosis.",
    },
]

REVIEW_CLOSURE_INGREDIENTS: list[dict] = [
    {
        "id": "DRG-CARVEDILOL",
        "source_pages": "Cap. 14 pp. 490-495 ? Cap. 32 p. 1176 ? Cap. 33 pp. 1212-1214 ? Apéndice I p. 2892",
        "guardia_clinical_indications": [
            "Insuficiencia cardíaca con fracción de eyección reducida (HFrEF)",
            "Disfunción ventricular izquierda post-infarto agudo de miocardio",
            "Hipertensión arterial",
        ],
        "mechanism_of_action": (
            "Betabloqueador adrenérgico no selectivo (beta-1/beta-2) de tercera generación con bloqueo "
            "alfa-1 adrenérgico vasodilatador (enantiómero S(-) media bloqueo beta-1 y ambos enantiómeros "
            "bloquean alfa-1) y actividad antioxidante (Cap. 14 pp. 490-493 ? Cap. 33 p. 1212 ? Apéndice I p. 2892)."
        ),
        "pk_oral_bioavailability": "Absorción >90% ? biodisponibilidad oral ~25-30% por extenso primer paso hepático (S(-): 15%, R(+): 31%) ? administrar con alimentos para reducir hipotensión ortostática (Cap. 14 Cuadro 14-10 p. 491 ? Apéndice I p. 2892).",
        "pk_half_life": "6 a 10 h (disociación lenta del receptor beta prolonga el efecto clínico ? Cap. 14 p. 491 ? Cap. 33 p. 1213).",
        "pk_protein_binding": "95 a 98% unido a proteínas plasmáticas (Cap. 14 p. 491 ? Apéndice I p. 2892).",
        "metabolism_pathway": "Metabolismo hepático extenso dependiente de CYP2D6 (además de CYP2C9 y glucuronidación) ? menor dependencia clínica de CYP2D6 que metoprolol (Cap. 33 p. 1213 ? Apéndice I p. 2892).",
        "elimination_route": "Eliminación predominantemente hepática/biliar ? <2% excretado sin cambios en orina (Apéndice I p. 2892).",
        "guardia_adult_dosing": (
            "HFrEF (adultos, titulación individual supervisada con alimentos): inicio 3,125 mg VO cada 12 h ? "
            "escalar a 6,25 mg, 12,5 mg y objetivo 25 mg VO cada 12 h en intervalos >=2 semanas según tolerancia "
            "(Goodman 14e Cap. 33 Cuadro 33-3 p. 1213 ? concordante con FDA label Coreg setid 07c619c6-4a0c-445e-94fa-664a54f68a39: "
            "HTA/disfunción VI post-IAM inicio 6,25 mg VO c/12 h hasta 25 mg c/12 h)."
        ),
        "dosing_source": "Goodman 14e",
        "renal_adjustment_summary": "No requiere ajuste específico por depuración renal (<2% excreción urinaria inalterada) ? vigilar retención de líquidos, hipotensión y función renal durante la titulación en HFrEF (Cap. 33 p. 1214 ? Apéndice I p. 2892).",
        "hepatic_adjustment_summary": "La hepatopatía reduce el aclaramiento y eleva significativamente la biodisponibilidad plasmática ? contraindicado en insuficiencia hepática grave/clínicamente manifiesta (Apéndice I p. 2892 ? FDA label Coreg).",
        "pregnancy_lactation_summary": "Betabloqueadores cruzan placenta con riesgo de bradicardia, hipoglucemia neonatal y restricción del crecimiento fetal ? usar en embarazo solo si el beneficio supera el riesgo y vigilar/evitar en lactancia (Cap. 14 ? FDA label Coreg).",
        "bibliographic_ref": "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., Cap. 14 pp. 490-495, Cap. 32 p. 1176, Cap. 33 pp. 1212-1214 y Apéndice I p. 2892 ? FDA label Coreg (setid 07c619c6-4a0c-445e-94fa-664a54f68a39).",
        "validation_status": "validated",
        "approval_notes": "Resuelto desde extracted_pending_review: PK, ajustes y dosis validados contra Goodman 14e Cap. 14/32/33 + Apéndice I p. 2892 y concordancia FDA label Coreg.",
    },
    {
        "id": "DRG-DILTIAZEM",
        "source_pages": "Cap. 31 pp. 1136-1143 ? Cap. 32 p. 1194 ? Cap. 34 p. 1272 ? Apéndice I p. 2903",
        "guardia_clinical_indications": [
            "Angina estable y angina variante (vasoespástica)",
            "Hipertensión arterial (cuando se busca control simultáneo de frecuencia cardíaca)",
            "Control de frecuencia ventricular en fibrilación auricular / taquiarritmias supraventriculares",
        ],
        "mechanism_of_action": (
            "Antagonista benzotiazepínico de los canales de Ca2+ tipo L (unión al puente citoplásmico IIIS-IVS) ? "
            "produce vasodilatación arterial, deprime automatismo del nodo SA y conducción del nodo AV con efecto "
            "dependiente de frecuencia ? inhibe CYP3A4 y P-glicoproteína (Cap. 31 pp. 1136-1140 ? Cap. 32 p. 1194 ? Cap. 34 p. 1272)."
        ),
        "pk_oral_bioavailability": "38 ± 11% por metabolismo de primer paso hepático (aumenta con dosis múltiples por autoinhibición ? Apéndice I p. 2903).",
        "pk_half_life": "4,4 ± 1,3 h IV ? 5 a 6 h dosis oral (metabolitos activos desacetildiltiazem 9 ± 2 h y N-desmetildiltiazem 7,5 ± 1 h ? Apéndice I p. 2903).",
        "pk_protein_binding": "78 ± 3% unido a proteínas plasmáticas (Apéndice I p. 2903).",
        "metabolism_pathway": "Metabolismo hepático extenso catalizado principalmente por CYP3A4 hacia metabolitos activos (N-desmetildiltiazem y desacetildiltiazem) ? inhibidor de CYP3A4 y P-gp (Cap. 32 p. 1194 ? Cap. 34 p. 1272 ? Apéndice I p. 2903).",
        "elimination_route": "Eliminación predominantemente metabólica hepática/biliar ? <4% excretado sin cambios en orina (Apéndice I p. 2903).",
        "guardia_adult_dosing": (
            "Adultos VO liberación prolongada: HTA inicio 180 a 240 mg VO cada 24 h (rango habitual 240-360 mg/día, "
            "máx. 480-540 mg/día ? considerar 120 mg en >=60 años) | angina inicio 180 mg VO cada 24 h (máx. 360 mg/día) "
            "[FDA label: Cardizem LA setid 3e180dc7-c871-4efc-8755-cae882976c8d, pub. 2025-11-11 ? Cardizem CD "
            "setid 1042fa13-e6af-46b9-8008-6c941f0978b1, pub. 2025-12-10] | IV control agudo de frecuencia en FA/aleteo: "
            "bolo 0,25 mg/kg (~20 mg) IV en 2 min ? si respuesta insuficiente a 15 min, 2.º bolo 0,35 mg/kg (~25 mg) IV "
            "en 2 min [FDA label: Diltiazem Hydrochloride Injection setid 3f2942d7-f4d0-2d77-e063-6294a90a74ad, pub. 2025-09-18]."
        ),
        "dosing_source": "FDA label",
        "renal_adjustment_summary": "Excreción renal inalterada <4% (sin ajuste fijo por FG) ? usar con precaución y titulación cuidadosa en insuficiencia renal avanzada vigilando hipotensión y conducción AV (Cap. 31 p. 1142 ? Apéndice I p. 2903).",
        "hepatic_adjustment_summary": "Metabolismo hepático principal por CYP3A4 ? iniciar con dosis bajas y titular gradualmente en insuficiencia hepática por riesgo de acumulación, bradicardia y bloqueo AV (Apéndice I p. 2903 ? FDA label Cardizem).",
        "pregnancy_lactation_summary": "Usar en embarazo solo si el beneficio justifica el riesgo potencial ? se excreta en leche humana, valorar alternativa o suspensión de lactancia (FDA label Cardizem).",
        "bibliographic_ref": "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., Cap. 31 pp. 1136-1143, Cap. 32 p. 1194, Cap. 34 p. 1272 y Apéndice I p. 2903 ? FDA labels Cardizem LA/CD y Diltiazem IV.",
        "validation_status": "validated",
        "approval_notes": "Resuelto desde extracted_pending_review: PK y seguridad validados contra Goodman 14e Cap. 31/32/34 + Apéndice I p. 2903 ? dosis adulta completada desde openFDA (Cardizem LA/CD y Diltiazem IV).",
    },
    {
        "id": "DRG-EPLERENONA",
        "source_pages": "Cap. 29 pp. 1050-1053 ? Cap. 33 p. 1214 ? Apéndice I p. 2908",
        "guardia_clinical_indications": [
            "Insuficiencia cardíaca con fracción de eyección reducida (HFrEF) sintomática y post-infarto agudo de miocardio",
            "Hipertensión arterial",
        ],
        "mechanism_of_action": (
            "Antagonista esteroideo selectivo del receptor de mineralocorticoides (MR) en túbulo distal final y "
            "túbulo colector cortical ? su grupo 9,11-epóxido le confiere afinidad mínima por receptores de progesterona "
            "(<1%) y andrógenos (<0,1%), evitando la ginecomastia de espironolactona (Cap. 29 pp. 1050-1052 ? Cap. 33 p. 1214)."
        ),
        "pk_oral_bioavailability": "69% por vía oral (Cap. 29 Cuadro 29-7 p. 1050).",
        "pk_half_life": "4 a 6 h (aprox. 5 h ? Cap. 29 pp. 1050, 1052 ? Apéndice I p. 2908).",
        "pk_protein_binding": "33 a 60% unido a proteínas plasmáticas (dependiente de concentración ? Apéndice I p. 2908).",
        "metabolism_pathway": "Metabolismo irreversible catalizado predominantemente por CYP3A4 hacia metabolitos inactivos ? conversión reversible a hidroxiácido de anillo abierto inactivo (Cap. 29 p. 1052 ? Apéndice I p. 2908).",
        "elimination_route": "Eliminación predominantemente metabólica hepática (CYP3A4) ? ~7% recuperado en orina como fármaco/hidroxiácido (Cap. 29 p. 1050 ? Apéndice I p. 2908).",
        "guardia_adult_dosing": (
            "HFrEF post-IAM en adultos: inicio 25 mg VO cada 24 h y titular hasta máximo 50 mg VO cada 24 h en 4 semanas "
            "según tolerancia y potasio sérico (<5,0 mEq/L subir ? 5,0-5,4 mantener ? 5,5-5,9 reducir ? >=6,0 suspender) | "
            "HTA en adultos: inicio 50 mg VO cada 24 h (máx. 50 mg VO cada 12 h) "
            "[FDA label: Inspra (eplerenone), setid 1a52bedc-8e2c-4116-a296-a87770676b4a, pub. 2025-06-23]."
        ),
        "dosing_source": "FDA label",
        "renal_adjustment_summary": "Contraindicada en depuración de creatinina <=30 mL/min y en hiperpotasemia (K+ >5,5 mEq/L al inicio ? en HTA también contraindicada si ClCr <50 mL/min o DM2 con microalbuminuria según FDA label) ? monitorear K+ y creatinina seriados (Cap. 29 p. 1053 ? FDA label Inspra).",
        "hepatic_adjustment_summary": "Depuración reducida en hepatopatía (Apéndice I p. 2908) ? evitar en insuficiencia hepática grave (Child-Pugh C) y vigilar riesgo de acidosis metabólica en cirrosis (Cap. 29 p. 1053 ? FDA label Inspra).",
        "pregnancy_lactation_summary": "Datos humanos limitados en embarazo y lactancia ? valorar riesgo-beneficio y evitar durante la lactancia o suspenderla según criterio clínico (FDA label Inspra).",
        "bibliographic_ref": "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., Cap. 29 pp. 1050-1053, Cap. 33 p. 1214 y Apéndice I p. 2908 ? FDA label Inspra (setid 1a52bedc-8e2c-4116-a296-a87770676b4a).",
        "validation_status": "validated",
        "approval_notes": "Resuelto desde extracted_pending_review: PK y umbrales renales/K+ validados contra Goodman 14e Cap. 29/33 + Apéndice I p. 2908 ? dosis adulta completada desde openFDA (Inspra).",
    },
    {
        "id": "DRG-NITROGLICERINA",
        "source_pages": "Cap. 31 pp. 1128-1136 ? Apéndice I p. 2938",
        "guardia_clinical_indications": [
            "Alivio rápido y profilaxis a corto plazo de angina de pecho",
            "Control hemodinámico IV en isquemia miocárdica aguda, edema agudo de pulmón o crisis hipertensiva (ámbito hospitalario)",
        ],
        "mechanism_of_action": (
            "Nitrato orgánico donante de óxido nítrico (NO) tras bioactivación mitocondrial dependiente de ALDH2 ? "
            "activa guanilil ciclasa soluble, eleva cGMP y produce venodilatación predominante (reducción de precarga y "
            "demanda miocárdica de O2) más dilatación coronaria epicárdica (Cap. 31 pp. 1130-1133)."
        ),
        "pk_oral_bioavailability": "Oral <1% (primer paso hepático casi total) ? sublingual 38 ± 26% ? transdérmica 72 ± 20% (Apéndice I p. 2938).",
        "pk_half_life": "2,3 ± 0,6 min (fármaco original IV ? metabolitos dinitrato ~40 min con actividad <10% ? Apéndice I p. 2938).",
        "pk_protein_binding": "No especificado en Apéndice I (aclaramiento vascular y hepático ultrarrápido ? Apéndice I p. 2938).",
        "metabolism_pathway": "Desnitración vascular/hepática y bioactivación dependiente de ALDH2 (aldehído deshidrogenasa mitocondrial) con formación de metabolitos dinitrato de baja actividad (<10% ? Cap. 31 p. 1130 ? Apéndice I p. 2938).",
        "elimination_route": "Aclaramiento hepático y vascular muy rápido ? <1% excretado sin cambios en orina (Apéndice I p. 2938).",
        "guardia_adult_dosing": (
            "Angina aguda (sublingual, paciente sentado): comprimido sublingual 0,3 a 0,6 mg PRN (inicio 1-2 min ? "
            "repetir cada 5 min hasta máx. 3 dosis en 15 min) o aerosol lingual 0,4 mg PRN | parche transdérmico "
            "2,5 a 15 mg por 12-16 h/día (con intervalo libre de nitratos) | IV hospitalario: 10 a 20 mcg/min, "
            "incrementar 10 mcg/min hasta máx. 400 mcg/min (Goodman 14e Cap. 31 Cuadro 31-1 p. 1130 y p. 1135 ? "
            "concordante con FDA label Nitrostat setid 5265648f-3062-48a2-a4e3-fea1207807a8)."
        ),
        "dosing_source": "Goodman 14e",
        "renal_adjustment_summary": "No requiere ajuste de dosis en insuficiencia renal (<1% excreción urinaria inalterada) ? vigilar hipotensión postural y síncope (Apéndice I p. 2938 ? FDA label Nitrostat).",
        "hepatic_adjustment_summary": "Aclaramiento hepático extenso ? usar con precaución y control de presión arterial en insuficiencia hepática grave (Cap. 31 p. 1130 ? Apéndice I p. 2938).",
        "pregnancy_lactation_summary": "Usar en embarazo solo si está claramente indicado ? excreción en leche humana desconocida, evaluar riesgo-beneficio en lactancia (FDA label Nitrostat).",
        "bibliographic_ref": "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., Cap. 31 pp. 1128-1136 y Apéndice I p. 2938 ? FDA label Nitrostat (setid 5265648f-3062-48a2-a4e3-fea1207807a8).",
        "validation_status": "validated",
        "approval_notes": "Resuelto desde extracted_pending_review: PK, ajustes y dosis validados contra Goodman 14e Cap. 31 Cuadro 31-1 + Apéndice I p. 2938 y concordancia FDA label Nitrostat.",
    },
]

CTX_WIN_001_OVERRIDES: dict = {
    "threshold_spec": "Depuración de creatinina <=30 mL/min o hiperpotasemia (K+ >5,5 mEq/L ? Cap. 29 p. 1053)",
    "dose_adjustment_rule": "CONTRAINDICADA con ClCr <=30 mL/min o K+ >5,5 mEq/L al inicio (en HTA también contraindicada si ClCr <50 mL/min) ? ajustar según tabla de potasio sérico en HFrEF (Cap. 29 p. 1053 ? FDA label Inspra).",
    "action_now": "Controlar K+ sérico y ClCr antes de iniciar y periódicamente ? suspender si K+ >=6,0 mEq/L o ClCr <=30 mL/min.",
}
