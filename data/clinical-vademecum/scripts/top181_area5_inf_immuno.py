# -*- coding: utf-8 -*-
"""
Área 5 (Infecciosas, Inmunosupresión, Hematología/Oncología básica y Obstetricia/Toxicología):
50 principios activos (32 stubs actualizados + 18 nuevos) y 18 familias (4 stubs actualizados + 14 nuevas)
extraídos estrictamente de Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14e
(Capítulos 05, 09, 39, 42, 44, 45, 46, 48, 55, 59, 60, 61, 62, 63, 64, 65, 67, 68, 70, 71, 76,
Apéndice I y Apéndice II).

Reglas estrictas aplicadas:
- CERO datos ni dosis inventadas; toda posología adulta en guardia_adult_dosing procede explícitamente
  de Goodman 14e (de lo contrario None y dosing_source=None).
- DRG-DASABUVIR y DRG-TELAPREVIR mantienen primary_chapter_id="CH-63" con monografía honesta
  basada en el Apéndice II (pp. 2978-2982) y nota explícita de que el Cap. 63 omite sus monografías.
- DRG-AZATIOPRINA actualiza primary_chapter_id de CH-70 a CH-39 (citando caps. 39, 55 y 70).
- DRG-VENETOCLAX actualiza primary_chapter_id de CH-70 a CH-71 (pp. 2639-2647).
- Prefijos clínicos exclusivos: INT-T181-A5-xxx, CTX-T181-A5-xxx, ADR-T181-A5-xxx, ALT-T181-A5-xxx.
"""


def _fam(
    id,
    name_es,
    clinical_domain,
    source_chapter_id,
    source_pages,
    category,
    mechanism_of_action,
    class_guardia_alerts,
    cross_reactivity_notes,
    bibliographic_ref,
    parent_family_id=None,
    evidence_level="clinical",
):
    return {
        "id": id,
        "name_es": name_es,
        "clinical_domain": clinical_domain,
        "parent_family_id": parent_family_id,
        "source_chapter_id": source_chapter_id,
        "source_pages": source_pages,
        "category": category,
        "mechanism_of_action": mechanism_of_action,
        "class_guardia_alerts": class_guardia_alerts,
        "cross_reactivity_notes": cross_reactivity_notes,
        "evidence_level": evidence_level,
        "bibliographic_ref": bibliographic_ref,
        "validation_status": "validated",
    }


def _drug(
    id,
    inn_es,
    inn_en,
    dcb_pt,
    synonyms,
    family_id,
    category,
    primary_chapter_id,
    source_pages,
    guardia_priority,
    guardia_clinical_indications,
    mechanism_of_action,
    pk_oral_bioavailability,
    pk_half_life,
    pk_protein_binding,
    metabolism_pathway,
    elimination_route,
    guardia_adult_dosing,
    renal_adjustment_summary,
    hepatic_adjustment_summary,
    pregnancy_lactation_summary,
    bibliographic_ref,
    evidence_level="clinical",
):
    return {
        "id": id,
        "inn_es": inn_es,
        "inn_en": inn_en,
        "dcb_pt": dcb_pt,
        "synonyms": synonyms,
        "family_id": family_id,
        "category": category,
        "primary_chapter_id": primary_chapter_id,
        "source_pages": source_pages,
        "monograph_status": "validated_monograph",
        "guardia_priority": guardia_priority,
        "guardia_clinical_indications": guardia_clinical_indications,
        "mechanism_of_action": mechanism_of_action,
        "pk_oral_bioavailability": pk_oral_bioavailability,
        "pk_half_life": pk_half_life,
        "pk_protein_binding": pk_protein_binding,
        "metabolism_pathway": metabolism_pathway,
        "elimination_route": elimination_route,
        "guardia_adult_dosing": guardia_adult_dosing,
        "renal_adjustment_summary": renal_adjustment_summary,
        "hepatic_adjustment_summary": hepatic_adjustment_summary,
        "pregnancy_lactation_summary": pregnancy_lactation_summary,
        "evidence_level": evidence_level,
        "bibliographic_ref": bibliographic_ref,
        "validation_status": "validated",
        "dosing_source": "Goodman 14e" if guardia_adult_dosing else None,
    }


def _int(
    id,
    source_chapter_id,
    source_pages,
    source_section,
    drug_a_id,
    target_id,
    target_type,
    interaction_type,
    severity_tier,
    clinical_consequence,
    onset_window,
    action_now,
    monitoring_required,
    patient_risk_modifiers,
    mechanism,
    aucr_or_magnitude,
    justified_alternatives,
    bibliographic_ref,
    evidence_level="clinical",
):
    return {
        "id": id,
        "source_chapter_id": source_chapter_id,
        "source_pages": source_pages,
        "source_section": source_section,
        "drug_a_id": drug_a_id,
        "target_type": target_type,
        "target_drug_id": target_id if target_type == "drug" else None,
        "target_family_id": target_id if target_type == "family" else None,
        "interaction_type": interaction_type,
        "severity_tier": severity_tier,
        "clinical_consequence": clinical_consequence,
        "onset_window": onset_window,
        "action_now": action_now,
        "monitoring_required": monitoring_required,
        "patient_risk_modifiers": patient_risk_modifiers,
        "mechanism": mechanism,
        "aucr_or_magnitude": aucr_or_magnitude,
        "evidence_level": evidence_level,
        "justified_alternatives": justified_alternatives,
        "bibliographic_ref": bibliographic_ref,
        "validation_status": "validated",
    }


def _ctx(
    id,
    source_chapter_id,
    source_pages,
    source_section,
    target_id,
    applies_to_type,
    context_domain,
    condition_key,
    condition_label_es,
    threshold_spec,
    severity_tier,
    clinical_consequence,
    mechanism,
    dose_adjustment_rule,
    action_now,
    monitoring_required,
    justified_alternatives,
    bibliographic_ref,
    cross_reactivity_evidence="not_applicable_non_allergic",
    evidence_level="clinical",
):
    return {
        "id": id,
        "source_chapter_id": source_chapter_id,
        "source_pages": source_pages,
        "source_section": source_section,
        "applies_to_type": applies_to_type,
        "family_id": target_id if applies_to_type == "family" else None,
        "drug_id": target_id if applies_to_type == "drug" else None,
        "context_domain": context_domain,
        "condition_key": condition_key,
        "condition_label_es": condition_label_es,
        "threshold_spec": threshold_spec,
        "severity_tier": severity_tier,
        "clinical_consequence": clinical_consequence,
        "mechanism": mechanism,
        "dose_adjustment_rule": dose_adjustment_rule,
        "action_now": action_now,
        "monitoring_required": monitoring_required,
        "cross_reactivity_evidence": cross_reactivity_evidence,
        "justified_alternatives": justified_alternatives,
        "evidence_level": evidence_level,
        "bibliographic_ref": bibliographic_ref,
        "validation_status": "validated",
    }


def _adr(
    id,
    source_chapter_id,
    source_pages,
    target_id,
    applies_to_type,
    organ_system,
    reaction_name_es,
    guardia_alert_tier,
    clinical_presentation,
    mechanism,
    predisposing_factors,
    action_now,
    bibliographic_ref,
    evidence_level="clinical",
):
    return {
        "id": id,
        "source_chapter_id": source_chapter_id,
        "source_pages": source_pages,
        "applies_to_type": applies_to_type,
        "drug_id": target_id if applies_to_type == "drug" else None,
        "family_id": target_id if applies_to_type == "family" else None,
        "organ_system": organ_system,
        "reaction_name_es": reaction_name_es,
        "guardia_alert_tier": guardia_alert_tier,
        "clinical_presentation": clinical_presentation,
        "mechanism": mechanism,
        "predisposing_factors": predisposing_factors,
        "action_now": action_now,
        "evidence_level": evidence_level,
        "bibliographic_ref": bibliographic_ref,
        "validation_status": "validated",
    }


def _alt(
    id,
    source_chapter_id,
    source_pages,
    problematic_drug_id,
    blocking_scenario_key,
    blocking_scenario_es,
    alternative_drug_id,
    clinical_justification,
    metabolic_or_safety_advantage,
    cross_reactivity_status,
    residual_risks_and_limits,
    bibliographic_ref,
    evidence_level="clinical",
):
    return {
        "id": id,
        "source_chapter_id": source_chapter_id,
        "source_pages": source_pages,
        "problematic_drug_id": problematic_drug_id,
        "blocking_scenario_key": blocking_scenario_key,
        "blocking_scenario_es": blocking_scenario_es,
        "alternative_drug_id": alternative_drug_id,
        "clinical_justification": clinical_justification,
        "metabolic_or_safety_advantage": metabolic_or_safety_advantage,
        "cross_reactivity_status": cross_reactivity_status,
        "residual_risks_and_limits": residual_risks_and_limits,
        "evidence_level": evidence_level,
        "bibliographic_ref": bibliographic_ref,
        "validation_status": "validated",
    }


# ==============================================================================
# FAMILIES (4 stubs actualizados + 14 nuevas = 18 familias)
# ==============================================================================
FAMILIES = [
    # --- 4 stubs actualizados ---
    _fam(
        id="FAM-AMINOGLUCOSIDOS",
        name_es="Aminoglucósidos",
        clinical_domain="infectious_disease",
        source_chapter_id="CH-59",
        source_pages="2180-2190, 2197",
        category="Antibacteriano bactericida aminoglucósido",
        mechanism_of_action=(
            "Inhibidores bactericidas dependientes de la concentración que se unen a la subunidad ribosómica 30S "
            "(y 16S rRNA), interfiriendo con la iniciación del complejo peptídico, provocando lectura errónea del mRNA "
            "e incorporación de aminoácidos incorrectos; requieren transporte activo dependiente de O2 y presentan efecto "
            "posantibiótico prolongado (pp. 2180-2184)."
        ),
        class_guardia_alerts=(
            "Nefrotoxicidad proximal reversible (8%-26% de cursos prolongados) y ototoxicidad vestibular/coclear "
            "a menudo irreversible (hasta 25%); bloqueo neuromuscular grave en miastenia grave o con anestésicos. "
            "Excreción >90% por filtración glomerular: ajustar estrictamente según CLcr y vigilar concentraciones "
            "plasmáticas (pp. 2184-2189)."
        ),
        cross_reactivity_notes=(
            "Toxicidad acumulativa y compartida entre gentamicina, tobramicina, amikacina y estreptomicina; "
            "sinergia bactericida in vitro con betalactámicos/glucopéptidos contra enterococos y S. aureus, pero "
            "incompatibles en la misma jeringa o frasco IV (pp. 2184, 2189)."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 59 pp. 2180-2190, 2197",
    ),
    _fam(
        id="FAM-AZOLES",
        name_es="Antimicóticos azólicos sistémicos",
        clinical_domain="infectious_disease",
        source_chapter_id="CH-61",
        source_pages="2237-2247, 2259",
        category="Antimicótico inhibidor de lanosterol 14α-desmetilasa (CYP51)",
        mechanism_of_action=(
            "Inhiben la 14α-desmetilasa de lanosterol (CYP51) fúngica bloqueando la síntesis de ergosterol en la "
            "membrana celular micótica con acumulación de 14α-metilesteroles tóxicos (pp. 2237-2238)."
        ),
        class_guardia_alerts=(
            "Interacciones extensas por inhibición y metabolismo vía CYP3A4, CYP2C9 y CYP2C19 además de P-gp "
            "(cuadros 61-3 a 61-6 pp. 2238-2241). Riesgo de prolongación del intervalo QTc, hepatotoxicidad "
            "y teratogenicidad (evitar en embarazo; pp. 2241-2246)."
        ),
        cross_reactivity_notes=(
            "Resistencia cruzada frecuente entre triazoles mediada por mutaciones ERG11 o bombas de expulsión "
            "MDR/CDR; difieren ampliamente en absorción dependiente de pH gástrico (itraconazol cápsulas/posaconazol "
            "suspensión requieren medio ácido) y excreción renal (fluconazol >75%; p. 2238, 2242-2246)."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 pp. 2237-2247, 2259",
    ),
    _fam(
        id="FAM-ANTIRRETROVIRALES-IP",
        name_es="Inhibidores de la proteasa del VIH",
        clinical_domain="infectious_disease",
        source_chapter_id="CH-64",
        source_pages="2350-2356, 2367-2368",
        category="Antirretroviral inhibidor de proteasa viral VIH-1/VIH-2",
        mechanism_of_action=(
            "Inhibidores peptidomiméticos o no peptídicos reversibles que bloquean el sitio catalítico de la proteasa "
            "del VIH, impidiendo la escisión de las poliproteínas precursoras gag y gag-pol y generando viriones "
            "inmaduros no infecciosos (pp. 2350-2353)."
        ),
        class_guardia_alerts=(
            "Sustratos e inhibidores del CYP3A4 y sustratos de P-gp (el ritonavir es inhibidor mixto/irreversible "
            "potente usado como reforzador farmacocinético; efectos persisten 2-3 días tras suspender). Contraindicados "
            "con inductores fuertes de CYP3A4 (rifampicina) y con sustratos CYP3A4 de índice estrecho. Dislipidemia "
            "(hipertrigliceridemia/colesterol) y lipodistrofia; soluciones líquidas con etanol incompatibles con "
            "metronidazol/disulfiram (pp. 2351-2356)."
        ),
        cross_reactivity_notes=(
            "La acumulación de mutaciones secundarias en la proteasa viral confiere resistencia cruzada de clase "
            "(p. 2353). Atazanavir inhibe UGT1A1 generando hiperbilirrubinemia no conjugada benigna."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 64 pp. 2350-2356, 2367-2368",
    ),
    _fam(
        id="FAM-INMUNOSUPRESORES-CNI-MTOR",
        name_es="Inmunosupresores inhibidores de calcineurina y mTOR",
        clinical_domain="immunology",
        source_chapter_id="CH-39",
        source_pages="1426, 1430-1435, 1457-1458",
        category="Inmunodepresor inhibidor de calcineurina (CNI) o mTOR",
        mechanism_of_action=(
            "Se unen a inmunofilinas intracelulares (ciclofilina para ciclosporina; FKBP-12 para tacrolimús, sirolimús "
            "y everolimús). Los CNI bloquean la fosfatasa calcineurina impidiendo la translocación nuclear de NFAT y la "
            "transcripción de IL-2; los inhibidores de mTOR bloquean mTOR deteniendo el ciclo celular G1->S (pp. 1430-1435)."
        ),
        class_guardia_alerts=(
            "Índice terapéutico estrecho con requerimiento obligatorio de monitorización terapéutica (sangre entera). "
            "Metabolismo extenso por CYP3A4/5 y transporte por P-gp: altamente sensibles a inhibidores fuertes (azoles, "
            "macrólidos, IP/ritonavir, telaprevir, jugo de toronja) e inductores (rifampicina, anticonvulsivos). "
            "Nefrotoxicidad sinergizada entre CNI y mTOR; hipertensión, hiperpotasemia, dislipidemia/diabetes "
            "postrasplante e infecciones oportunistas (pp. 1431-1435)."
        ),
        cross_reactivity_notes=(
            "Tacrolimús y ciclosporina jamás deben combinarse (nefrotoxicidad sinérgica; esperar >=24 h al rotar, p. 1431). "
            "Formulaciones de ciclosporina (Neoral vs Sandimmune) e IR/ER de tacrolimús no son intercambiables sin monitoreo."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 39 pp. 1426, 1430-1435, 1457-1458",
    ),
    # --- 14 nuevas familias ---
    _fam(
        id="FAM-ANTISEPTICOS-URINARIOS",
        name_es="Antisépticos urinarios",
        clinical_domain="infectious_disease",
        source_chapter_id="CH-59",
        source_pages="2192-2193, 2198",
        category="Antibacteriano exclusivo de vías urinarias bajas",
        mechanism_of_action=(
            "Fármacos que alcanzan concentraciones antibacterianas útiles únicamente en la orina sin niveles "
            "plasmáticos sistémicos terapéuticos: nitrofurantoína genera intermediarios reactivos que dañan DNA/enzimas "
            "bacterianas; fosfomicina inhibe irreversiblemente la enolpiruvil transferasa (MurA) bloqueando la pared celular (pp. 2192-2193)."
        ),
        class_guardia_alerts=(
            "NO indicados para pielonefritis, prostatitis ni infecciones sistémicas ni bacteriemia. Nitrofurantoína "
            "pierde eficacia y se vuelve neurotóxica si hay disfunción glomerular (CrCl <30 mL/min) y se contraindica en "
            "deficiencia de G6PD, lactantes <1 mes y embarazo (pp. 2192-2193)."
        ),
        cross_reactivity_notes=(
            "Sin resistencia cruzada estructural ni alergénica cruzada entre nitrofurantoína (nitrofurano) y "
            "fosfomicina (derivado de ácido fosfónico; pp. 2192-2193)."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 59 pp. 2192-2193, 2198",
    ),
    _fam(
        id="FAM-MACROLIDOS",
        name_es="Macrólidos y cetólidos",
        clinical_domain="infectious_disease",
        source_chapter_id="CH-60",
        source_pages="2207-2212, 2222-2223",
        category="Antibacteriano inhibidor de síntesis proteica ribosómica 50S",
        mechanism_of_action=(
            "Antibióticos bacteriostáticos (bactericidas a altas concentraciones) que se unen reversiblemente al rRNA 23S "
            "de la subunidad ribosómica 50S bloqueando la translocación peptidílica y la salida del péptido naciente "
            "(eritromicina, claritromicina, azitromicina y el cetólido telitromicina; pp. 2207-2208)."
        ),
        class_guardia_alerts=(
            "Prolongación del intervalo QTc y riesgo de taquicardia ventricular polimorfa/muerte súbita. Eritromicina, "
            "claritromicina y telitromicina son inhibidores potentes de CYP3A4 y P-gp (a diferencia de azitromicina, que "
            "no inhibe CYP de forma relevante). Telitromicina retirada en EE. UU. por hepatotoxicidad letal y exacerbación "
            "de miastenia grave (pp. 2208-2212)."
        ),
        cross_reactivity_notes=(
            "Resistencia cruzada completa entre macrólidos por metilación erm(B) del rRNA 23S (fenotipo MLSB compartiendo "
            "resistencia con clindamicina y estreptograminas B); las bombas de expulsión mef preservan actividad de "
            "clindamicina y cetólidos (pp. 2208-2209)."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 pp. 2207-2212, 2222-2223",
    ),
    _fam(
        id="FAM-TETRACICLINAS",
        name_es="Tetraciclinas",
        clinical_domain="infectious_disease",
        source_chapter_id="CH-60",
        source_pages="2201-2207, 2222",
        category="Antibacteriano de amplio espectro inhibidor 30S",
        mechanism_of_action=(
            "Antibióticos bacteriostáticos de amplio espectro que se unen reversiblemente a la subunidad ribosómica 30S "
            "bacteriana bloqueando la unión del aminoacil-tRNA al sitio aceptor (A) e impidiendo la elongación peptídica "
            "(pp. 2201-2202)."
        ),
        class_guardia_alerts=(
            "Evitar en embarazo y menores de 8 años (pigmentación dental permanente, hipoplasia del esmalte e inhibición "
            "del crecimiento óseo; excepción rickettsiosis letales). Esofagitis/úlcera esofágica si se ingieren sin agua "
            "o al acostarse; fotosensibilidad. Quelación intestinal por cationes Ca2+, Mg2+, Al3+, Fe2+/3+ y Zn2+ "
            "(doxiciclina tolera mejor alimentos/lácteos pero los cationes y antiácidos reducen absorción de la clase; pp. 2204-2207)."
        ),
        cross_reactivity_notes=(
            "Resistencia cruzada frecuente mediada por bombas de expulsión tet o protección ribosómica; doxiciclina se "
            "elimina por vía no renal (biliar/intestinal) y NO requiere ajuste en insuficiencia renal (pp. 2204-2205)."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 pp. 2201-2207, 2222",
    ),
    _fam(
        id="FAM-LINCOSAMIDAS",
        name_es="Lincosamidas",
        clinical_domain="infectious_disease",
        source_chapter_id="CH-60",
        source_pages="2212-2214, 2223",
        category="Antibacteriano lincosamida anti-anaerobio y cocos grampositivos",
        mechanism_of_action=(
            "Se unen exclusivamente a la subunidad ribosómica 50S (rRNA 23S) en un sitio superpuesto al de macrólidos "
            "y cloranfenicol, inhibiendo la reacción de peptidiltransferasa y la síntesis proteica bacteriana (p. 2212)."
        ),
        class_guardia_alerts=(
            "Advertencia de recuadro negro de la FDA por diarrea grave y colitis seudomembranosa asociada a Clostridioides "
            "difficile (riesgo relativo muy elevado, OR ~16). Ajuste de dosis solo en disfunción hepática grave; "
            "potencia el bloqueo neuromuscular (pp. 2213-2214)."
        ),
        cross_reactivity_notes=(
            "Resistencia cruzada constitutiva o inducible con macrólidos (fenotipo MLSB por metilación ribosómica erm; "
            "pp. 2209, 2212)."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 pp. 2212-2214, 2223",
    ),
    _fam(
        id="FAM-ANTIFUNGICOS-POLIENOS-ALILAMINAS",
        name_es="Antifúngicos polienos y alilaminas",
        clinical_domain="infectious_disease",
        source_chapter_id="CH-61",
        source_pages="2233-2235, 2252, 2257, 2262",
        category="Antimicótico disruptor de membrana / inhibidor de escualeno epoxidasa",
        mechanism_of_action=(
            "Los polienos (nistatina, anfotericina B) se unen al ergosterol formando poros que alteran la permeabilidad "
            "celular; las alilaminas (terbinafina) inhiben la escualeno 2,3-epoxidasa bloqueando la biosíntesis de "
            "ergosterol y acumulando escualeno tóxico (pp. 2233-2235, 2252, 2257)."
        ),
        class_guardia_alerts=(
            "Nistatina no se absorbe por vía oral/tópica/vaginal y solo es útil para candidosis mucocutánea (enjuagar "
            "y deglutir en candidosis oral). Terbinafina oral se acumula en uña/tejido adiposo (t1/2 terminal 200-400 h), "
            "no se recomienda en hiperazoemia marcada o hepatopatía, puede causar hepatotoxicidad letal/neutropenia/SSJ "
            "muy raros y debe posponerse durante el embarazo en onicomicosis (pp. 2252, 2257)."
        ),
        cross_reactivity_notes=(
            "Mecanismos distintos a los azoles; terbinafina presenta eficacia superior contra dermatofitos (onicomicosis) "
            "y escasa actividad frente a levaduras Candida, mientras nistatina actúa solo sobre Candida (pp. 2252, 2257)."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 pp. 2233-2235, 2252, 2257",
    ),
    _fam(
        id="FAM-ANTIVIRALES-HERPES",
        name_es="Antivirales análogos de nucleósidos antiherpéticos",
        clinical_domain="infectious_disease",
        source_chapter_id="CH-62",
        source_pages="2271-2274, 2291",
        category="Antiviral inhibidor de DNA polimerasa herpética",
        mechanism_of_action=(
            "Análogos acíclicos de guanosina fosforilados selectivamente primero por la timidina cinasa (TK) viral "
            "(afinidad ~200x mayor que la humana) y luego por cinasas del hospedador hasta trifosfato, inhibiendo de "
            "forma competitiva e irreversible la DNA polimerasa viral y terminando la cadena del DNA viral (pp. 2271-2272)."
        ),
        class_guardia_alerts=(
            "Eliminación renal predominante por filtración glomerular y secreción tubular: requieren hidratación adecuada "
            "y ajuste obligatorio en insuficiencia renal para evitar nefropatía cristalina y neurotoxicidad del SNC "
            "(confusión, alucinaciones). Síndromes trombocitopénicos graves infrecuentes en inmunodeprimidos (pp. 2273-2274)."
        ),
        cross_reactivity_notes=(
            "Valaciclovir es el profármaco L-valílico de aciclovir con biodisponibilidad oral mucho mayor (55%-70% vs "
            "10%-30%); las cepas de HSV/VZV deficientes en TK resistentes a aciclovir muestran resistencia cruzada con "
            "valaciclovir y famciclovir/penciclovir (requieren foscarnet o cidofovir; pp. 2272-2276)."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 62 pp. 2271-2276, 2291",
    ),
    _fam(
        id="FAM-INHIBIDORES-NEURAMINIDASA",
        name_es="Inhibidores de la neuraminidasa viral (influenza)",
        clinical_domain="infectious_disease",
        source_chapter_id="CH-62",
        source_pages="2282-2285, 2292",
        category="Antiviral antigripal inhibidor de neuraminidasa",
        mechanism_of_action=(
            "Análogos en estado de transición del ácido siálico que inhiben selectivamente las neuraminidasas de los "
            "virus influenza A y B, bloqueando la escisión de residuos de ácido siálico terminal y provocando agregación "
            "viral que impide la liberación y diseminación respiratoria de la progenie viral (p. 2284)."
        ),
        class_guardia_alerts=(
            "Iniciar preferentemente dentro de las primeras 48 h del inicio de síntomas. Excreción renal >90% del "
            "carboxilato activo: oseltamivir exige ajuste de dosis cuando CLcr <=30 mL/min y probenecid duplica su t1/2. "
            "Sin interacciones significativas sobre CYP450 (pp. 2283-2285)."
        ),
        cross_reactivity_notes=(
            "Activos contra cepas A resistentes a adamantanos; cepas estacionales H1N1 antiguas adquirieron resistencia "
            "a oseltamivir reteniendo sensibilidad frecuente a zanamivir (pp. 2284-2285)."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 62 pp. 2282-2285, 2292",
    ),
    _fam(
        id="FAM-ANTITUBERCULOSOS",
        name_es="Antituberculosos de primera línea",
        clinical_domain="infectious_disease",
        source_chapter_id="CH-65",
        source_pages="2376-2389, 2401-2409",
        category="Antimicobacteriano de primera línea",
        mechanism_of_action=(
            "Fármacos combinados para evitar resistencia micobacteriana (~10^-6 mutantes por bacilo): rifampicina inhibe "
            "la RNA polimerasa dependiente de DNA (rpoB); isoniazida activada por KatG bloquea síntesis de ácidos "
            "micólicos (InhA/KasA); pirazinamida en pH ácido inhibe síntesis de CoA/transtraducción (PanD/RpsA); "
            "etambutol inhibe arabinosiltransferasa III (EmbB) bloqueando el arabinogalactano de la pared (pp. 2376-2389)."
        ),
        class_guardia_alerts=(
            "Hepatotoxicidad aditiva grave (isoniazida + rifampicina + pirazinamida): vigilar transaminasas basales y "
            "suspender ante lesión significativa. Rifampicina es inductor extremadamente potente de CYP, UGT y P-gp "
            "(revisar TODA la medicación y anticonceptivos antes de iniciar). Isoniazida requiere piridoxina (vitamina "
            "B6) en riesgo de neuropatía; etambutol exige tamizaje visual/rojo-verde por neuritis óptica y ajuste renal "
            "(al igual que pirazinamida; pp. 2381-2389, 2402-2409)."
        ),
        cross_reactivity_notes=(
            "La resistencia cruzada a rifampicina afecta a rifapentina y parcialmente rifabutina; mutaciones en inhA "
            "confieren resistencia cruzada entre isoniazida y etionamida (pp. 2385, 2408-2409)."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 65 pp. 2376-2389, 2401-2409",
    ),
    _fam(
        id="FAM-ANTIHELMINTICOS",
        name_es="Antihelmínticos benzimidazoles y lactonas macrocíclicas",
        clinical_domain="infectious_disease",
        source_chapter_id="CH-68",
        source_pages="2485-2491, 2497-2498",
        category="Antiparasitario antihelmíntico nematocida/cestocida",
        mechanism_of_action=(
            "Los benzimidazoles (albendazol, mebendazol) inhiben selectivamente la polimerización de la β-tubulina "
            "parasitaria bloqueando la captación de glucosa y microtúbulos; ivermectina activa conductos de Cl- "
            "activados por glutamato exclusivos de invertebrados causando hiperpolarización y parálisis tónica (pp. 2485-2490)."
        ),
        class_guardia_alerts=(
            "Evitar benzimidazoles en el primer trimestre del embarazo (OMS avala 2.º-3.º trimestre para anquilostomiasis). "
            "Albendazol prolongado exige control de PFH y biometría hemática (contraindicado en cirrosis) y cobertura con "
            "corticoides/anticonvulsivos en neurocisticercosis. Ivermectina contraindicada en hiperinfección/carga alta de "
            "Loa loa (>=30 000 microfilarias/mL por encefalopatía grave) y uso incierto en embarazo o niños <15 kg (pp. 2486-2491, 2498)."
        ),
        cross_reactivity_notes=(
            "Albendazol supera ampliamente a mebendazol en helmintiasis tisulares gracias a su metabolito activo "
            "sulfóxido de albendazol; ivermectina carece de eficacia en cestodos y trematodos (pp. 2485, 2490)."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 68 pp. 2485-2491, 2497-2498",
    ),
    _fam(
        id="FAM-INHIBIDORES-CINASA-ONCO",
        name_es="Inhibidores de proteínas cinasas antineoplásicos",
        clinical_domain="general",
        source_chapter_id="CH-71",
        source_pages="2592-2593, 2612-2614, 2624, 2642-2644",
        category="Antineoplásico dirigido inhibidor de cinasas (CDK4/6, FLT3/multicinasa)",
        mechanism_of_action=(
            "Moléculas pequeñas orales que inhiben selectivamente dominios cinasa de señalización proliferativa: "
            "ribociclib inhibe las cinasas dependientes de ciclina CDK4/6 bloqueando la fosforilación de Rb y deteniendo "
            "el ciclo en G1; midostaurina inhibe múltiples cinasas incluyendo FLT3 mutante, KIT, PDGFR y PKC (pp. 2612-2614, 2624)."
        ),
        class_guardia_alerts=(
            "Mielosupresión frecuente (neutropenia/leucopenia/trombocitopenia graves), prolongación del intervalo QTc "
            "dependiente de concentración (vigilar ECG y electrolitos), neumonitis intersticial (ribociclib) y toxicidad "
            "cutánea grave (SSJ/NET). Metabolizados extensamente por CYP3A: evitar inhibidores e inductores fuertes de "
            "CYP3A y jugo de toronja; ribociclib también inhibe CYP3A (pp. 2613-2614, 2624)."
        ),
        cross_reactivity_notes=(
            "Comparten metabolismo CYP3A4 e inhibición/interacciones con sustratos de índice estrecho; toxicidad fetal "
            "y contraindicación de lactancia durante el tratamiento (pp. 2613-2614)."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 71 pp. 2592-2593, 2612-2614, 2624",
    ),
    _fam(
        id="FAM-ANTIMETABOLITOS-ONCO",
        name_es="Antimetabolitos (antifolatos y análogos de tiopurinas)",
        clinical_domain="general",
        source_chapter_id="CH-70",
        source_pages="2538-2540, 2548-2550, 2577-2578",
        category="Antimetabolito citotóxico e inmunomodulador",
        mechanism_of_action=(
            "Análogos estructurales de folato (metotrexato: inhibe DHFR y timidilato sintasa) y de purinas (azatioprina "
            "y 6-mercaptopurina: profármacos convertidos en nucleótidos 6-tioguanina vía HGPRT) que bloquean la síntesis "
            "de novo de purinas/pirimidinas y se incorporan al DNA/RNA deteniendo la proliferación celular (pp. 2538, 2548; "
            "cap. 39 p. 1435; cap. 55 pp. 2092-2094)."
        ),
        class_guardia_alerts=(
            "Mielosupresión potencialmente fatal, hepatotoxicidad y mucositis/toxicidad GI; altamente teratógenos y "
            "abortivos (evitar en embarazo). Metotrexato exige ajuste proporcional a CLcr, vigilancia de terceros espacios "
            "(ascitis/derrame pleural) e hidratación/alcalinización + rescate con ácido folínico en dosis altas; evitar "
            "AINEs, penicilinas, TMP-SMX e IBP que bloquean su eliminación renal. Tiopurinas exigen reducción del 75% "
            "(o evitación) con alopurinol (inhibición XO) y tamizaje de TPMT (pp. 2538-2540, 2549; cap. 55 pp. 2093-2094)."
        ),
        cross_reactivity_notes=(
            "Azatioprina se escinde in vivo a 6-mercaptopurina por nucleófilos (glutatión), compartiendo exactamente el "
            "metabolismo por TPMT y xantina oxidasa y sus toxicidades hematológicas/hepáticas (cap. 39 p. 1435; cap. 55 p. 2092)."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 70 pp. 2538-2540, 2548-2550; Cap. 39 p. 1435; Cap. 55 pp. 2092-2094",
    ),
    _fam(
        id="FAM-ALQUILANTES-ONCO",
        name_es="Alquilantes mostazas nitrogenadas",
        clinical_domain="general",
        source_chapter_id="CH-70",
        source_pages="2519-2526, 2574-2575",
        category="Antineoplásico e inmunodepresor alquilante bifuncional",
        mechanism_of_action=(
            "Profármacos oxazafosforina activados en el hígado por CYP2C9/CYP hacia 4-hidroxiintermedios y mostaza "
            "fosforamida bifuncional, formando enlaces cruzados covalentes con guanina N7 del DNA que bloquean la "
            "replicación y desencadenan apoptosis (pp. 2519-2525)."
        ),
        class_guardia_alerts=(
            "Mielosupresión limitante de la dosis (nadir leucocitario ~14 días), liberación de acroleína urotóxica que "
            "causa cistitis hemorrágica grave (prevenir con hidratación intensa y MESNA en dosis altas), SIADH e "
            "intoxicación hídrica (>50 mg/kg), cardiotoxicidad/VOD hepática (>200 mg/kg), fibrosis pulmonar, "
            "teratogenicidad, infertilidad/amenorrea prematura y leucemogénesis secundaria (pp. 2523-2526)."
        ),
        cross_reactivity_notes=(
            "Ciclofosfamida se elimina por metabolismo hepático (no exige ajuste en disfunción renal pero sí en "
            "disfunción hepática significativa), a diferencia de ifosfamida que produce cloroacetaldehído neurotóxico y "
            "nefrotóxico (pp. 2525-2526)."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 70 pp. 2519-2526, 2574-2575",
    ),
    _fam(
        id="FAM-VITAMINAS-HEMATOPOYETICAS",
        name_es="Vitaminas hematopoyéticas (folatos y cobalaminas)",
        clinical_domain="hematology",
        source_chapter_id="CH-45",
        source_pages="1704-1715, 1717-1718",
        category="Vitamina esencial para síntesis de DNA y eritropoyesis",
        mechanism_of_action=(
            "Cofactores metabólicos interdependientes para el metabolismo de un carbono, conversión de homocisteína a "
            "metionina (metilcobalamina + CH3H4folato) y síntesis de timidilato/purinas para replicación del DNA; "
            "la vitamina B12 también actúa como desoxiadenosilcobalamina en metilmalonil-CoA mutasa (pp. 1704-1711)."
        ),
        class_guardia_alerts=(
            "Trampa del metilfolato: la administración aislada de dosis altas de ácido fólico (>1 mg) en pacientes con "
            "deficiencia no diagnosticada de vitamina B12 corrige engañosamente la anemia megaloblástica mientras "
            "permite la progresión irreversible del daño neurológico (desmielinización; pp. 1710, 1714-1715). "
            "Cianocobalamina NUNCA debe administrarse por vía intravenosa (p. 1709)."
        ),
        cross_reactivity_notes=(
            "Las presentaciones multivitamínicas con factor intrínseco oral no son fiables en anemia perniciosa grave; "
            "el ácido folínico (leucovorina) rescata antagonistas DHFR (metotrexato) y no aporta ventaja frente a ácido "
            "fólico en deficiencia nutricional común (pp. 1709, 1714)."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 45 pp. 1704-1715, 1717-1718",
    ),
    _fam(
        id="FAM-MODULADORES-UTERINOS-PROGESTAGENOS",
        name_es="Moduladores uterinos y progestágenos",
        clinical_domain="endocrine_metabolic",
        source_chapter_id="CH-48",
        source_pages="1751-1754, 1815-1829, 1836-1837",
        category="Hormona neurohipofisaria uterotónica / progestágeno sintético 19-nor",
        mechanism_of_action=(
            "Oxitocina activa receptores OXTR acoplados a Gq en miometrio y células mioepiteliales mamarias aumentando "
            "Ca2+ intracelular y contracciones uterinas/eyección láctea (cap. 46 pp. 1751-1753); levonorgestrel activa "
            "receptores nucleares de progesterona (PR-A/PR-B) suprimiendo GnRH/pico de LH, espesando el moco cervical y "
            "produciendo decidualización endometrial no receptiva (cap. 48 pp. 1815-1825)."
        ),
        class_guardia_alerts=(
            "Oxitocina es fármaco de alto riesgo: hiperestimulación uterina (>5 contracciones/10 min), rotura uterina, "
            "sufrimiento fetal, hipotensión con taquicardia refleja (agravada en anestesia profunda) e intoxicación hídrica "
            "por activación del receptor V2 cuando se infunde en grandes volúmenes hipotónicos (pp. 1753-1754, 1836-1837). "
            "Progestágenos: los inductores enzimáticos CYP3A4 (rifampicina, fenitoína, carbamazepina, hierba de San Juan) "
            "aceleran el catabolismo de esteroides anticonceptivos con riesgo de falla anticonceptiva (cap. 05 p. 208; cap. 65 p. 2408)."
        ),
        cross_reactivity_notes=(
            "Anticonceptivos con solo progestágeno (como levonorgestrel en SIU o urgencia) no aumentan el riesgo "
            "tromboembólico atribuido al estrógeno ni suprimen la lactancia materna (cap. 48 pp. 1827-1829)."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 46 pp. 1751-1754; Cap. 48 pp. 1815-1829, 1836-1837",
    ),
]


# ==============================================================================
# ACTIVE INGREDIENTS (Exact 50 fármacos del Área 5: 32 stubs actualizados + 18 nuevos)
# ==============================================================================
INGREDIENTS = [
    # ------------------------------------------------------------------
    # CH-05: Inhibidor dietético CYP3A4 (1 stub)
    # ------------------------------------------------------------------
    _drug(
        id="DRG-JUGO-TORONJA",
        inn_es="Jugo de toronja (pomelo)",
        inn_en="Grapefruit juice",
        dcb_pt="Suco de toranja",
        synonyms=["Zumo de pomelo", "Jugo de pomelo", "Toronja", "Citrus paradisi"],
        family_id="FAM-INHIBIDORES-CYP3A4",
        category="Inhibidor dietético irreversible de CYP3A4 intestinal y P-gp",
        primary_chapter_id="CH-05",
        source_pages="188, 206, 2978, 2981",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Agente dietético relevante en conciliación terapéutica (sin indicación clínica). Inhibe CYP3A4 intestinal "
            "aumentando drásticamente la biodisponibilidad oral de sustratos de primer paso: simvastatina (AUCR 16.1 con "
            "200 mL c/8 h), ciclosporina, tacrolimús, sirolimús, albendazol, felodipina, midazolam, palbociclib/ribociclib "
            "y terfenadina (pp. 188, 206, 2978; cap. 39 p. 1433; cap. 68 p. 2485; cap. 71 pp. 2613-2614)."
        ),
        mechanism_of_action=(
            "Componentes bioactivos como naringina y furanocumarinas producen inhibición potente del CYP3A4 enterocítico "
            "(e inhibición de P-gp/transportadores intestinales), aboliendo el metabolismo presistémico intestinal y "
            "elevando la Cmáx y AUC plasmáticos de fármacos orales dependientes de CYP3A4 (pp. 188, 206; cap. 39 p. 1433)."
        ),
        pk_oral_bioavailability="Agente dietético local en luz/enterocito intestinal (efecto presistémico sobre CYP3A4)",
        pk_half_life="Efecto inhibitorio intestinal prolongado por inactivación enzimática hasta resíntesis enterocítica",
        pk_protein_binding="No aplicable (agente dietético)",
        metabolism_pathway="Inhibidor irreversible de CYP3A4 intestinal (furanocumarinas, naringina) e inhibidor de P-gp",
        elimination_route="No aplicable (producto dietético)",
        guardia_adult_dosing=None,
        renal_adjustment_summary="No aplicable (evitar ingestión simultánea con sustratos sensibles de CYP3A4 independiente de función renal).",
        hepatic_adjustment_summary="Mayor riesgo potencial de acumulación sistémica si se combina con hepatopatía y sustratos CYP3A4.",
        pregnancy_lactation_summary="Sin contraindicación dietética general salvo consumo concomitante con fármacos de índice terapéutico estrecho.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 05 pp. 188, 206; Apéndice II pp. 2978, 2981; Cap. 68 p. 2485",
    ),
    # ------------------------------------------------------------------
    # CH-39 (+ CH-55/70): Inmunosupresores (5 stubs, Azatioprina migrada a CH-39)
    # ------------------------------------------------------------------
    _drug(
        id="DRG-CICLOSPORINA",
        inn_es="Ciclosporina",
        inn_en="Cyclosporine",
        dcb_pt="Ciclosporina",
        synonyms=["Ciclosporina A", "Cyclosporine A", "CsA", "Neoral", "Sandimmune"],
        family_id="FAM-INMUNOSUPRESORES-CNI-MTOR",
        category="Inmunosupresor inhibidor de calcineurina / inhibidor OATP1B y P-gp",
        primary_chapter_id="CH-39",
        source_pages="1426, 1431-1433, 1457, 2095, 2895, 2978",
        guardia_priority="critical",
        guardia_clinical_indications=(
            "Profilaxis y tratamiento de rescate del rechazo de trasplante de órgano sólido (riñón, hígado, corazón), "
            "enfermedad inflamatoria intestinal grave resistente a esteroides (colitis ulcerosa grave), artritis "
            "reumatoide grave refractaria a metotrexato, psoriasis grave, dermatitis atópica y xeroftalmia (pp. 1432-1433; cap. 55 p. 2095)."
        ),
        mechanism_of_action=(
            "Polipéptido cíclico de 11 aminoácidos que forma complejo con ciclofilina citoplasmática inhibiendo la "
            "actividad fosfatasa de la calcineurina; bloquea la desfosforilación de NFAT y su translocación nuclear, "
            "suprimiendo la transcripción de IL-2 y la activación/proliferación de linfocitos T (pp. 1431-1432)."
        ),
        pk_oral_bioavailability="Sandimmune 28±18% (20-50%); microemulsión Neoral 125-150% mayor y más uniforme; comidas grasas reducen AUC 13% y Cmáx 33% (pp. 1432, 2895)",
        pk_half_life="10.7 h (intervalo 4.3-53 h; eliminación bifásica terminal 5-18 h; más lenta en trasplante cardiaco, más rápida en niños; pp. 1432, 2895)",
        pk_protein_binding="93±2% (90-98% unido principalmente a lipoproteínas séricas; pp. 2095, 2895)",
        metabolism_pathway="Metabolismo extenso por CYP3A4 hepático (y menor en intestino/riñón) a >25 metabolitos menos activos; inhibidor de CYP3A4, OATP1B y P-gp",
        elimination_route="Biliar/fecal predominante; <1% a 6% excreción renal (no dializable; p. 1432, 2895)",
        guardia_adult_dosing=(
            "Colitis ulcerosa/EII grave refractaria a esteroides: 2-4 mg/kg/día IV (vigilando sangre entera 300-400 ng/mL; "
            "cap. 55 p. 2095). Trasplante de órganos sólidos: individualizada según órgano y protocolo guiada por "
            "concentraciones en sangre entera (intervalo mínimo estable en trasplante renal 150-400 ng/mL o valor C2; "
            "cap. 39 pp. 1431-1432, Apéndice I p. 2895). Neoral y Sandimmune NO son bioequivalentes ni intercambiables."
        ),
        renal_adjustment_summary=(
            "Sin ajuste farmacocinético obligatorio por aclaramiento renal o diálisis (<6% renal), pero su alta "
            "nefrotoxicidad exige retrasar el inicio postrasplante hasta función renal adecuada y diferenciar nefrotoxicidad "
            "de rechazo (biopsia guiada por ecografía; p. 1432)."
        ),
        hepatic_adjustment_summary="Disfunción hepática reduce su eliminación (AUC aumentado): requiere reducción de dosis y vigilancia sanguínea estrecha (pp. 1432, 2895).",
        pregnancy_lactation_summary="Se excreta en la leche materna humana (p. 1432); evaluar estrictamente riesgo/beneficio materno-fetal en trasplante.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 39 pp. 1426, 1431-1433, 1457; Cap. 55 p. 2095; Apéndice I p. 2895; Apéndice II p. 2978",
    ),
    _drug(
        id="DRG-EVEROLIMUS",
        inn_es="Everolimús",
        inn_en="Everolimus",
        dcb_pt="Everolimo",
        synonyms=["Everolimus", "RAD001", "Certican", "Afinitor"],
        family_id="FAM-INMUNOSUPRESORES-CNI-MTOR",
        category="Inmunosupresor e inhibidor antineoplásico de mTOR",
        primary_chapter_id="CH-39",
        source_pages="1426, 1434-1435, 1458, 2622, 2644-2645",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Profilaxis del rechazo de trasplante renal y hepático (con dosis reducida de CNI); tratamiento de "
            "adenocarcinoma renal avanzado, cáncer de mama ER+/HER2- (con exemestano), astrocitoma subependimario "
            "de células gigantes, angiomiolipoma renal y tumor neuroendocrino pancreático/GI (pp. 1435, 1458; cap. 71 p. 2644)."
        ),
        mechanism_of_action=(
            "Análogo 40-O-(2-hidroxietil)-rapamicina que forma complejo con FKBP-12 e inhibe la cinasa mTOR sin "
            "afectar la calcineurina, bloqueando la progresión del ciclo celular G1->S en linfocitos T y células tumorales (pp. 1433-1435)."
        ),
        pk_oral_bioavailability="Absorción oral con Cmáx y estado de equilibrio alcanzados más rápido que sirolimús (no listado en Apéndice I; p. 1435)",
        pk_half_life="Significativamente más corta que sirolimús (alcanza estado de equilibrio más rápido; p. 1435)",
        pk_protein_binding="No especificado en Goodman 14e (toxicidad/PK comentada frente a sirolimús en p. 1435)",
        metabolism_pathway="Metabolismo hepático extenso por CYP3A4 y transporte por P-gp (pp. 1435; cap. 71 p. 2622)",
        elimination_route="Eliminación principalmente hepática/fecal; farmacocinética independiente de función renal (p. 1435; cap. 71 p. 2622)",
        guardia_adult_dosing=(
            "Profilaxis de rechazo del trasplante renal: dosis inicial 0.75 mg VO cada 12 h (combinado con inhibidor "
            "de calcineurina en dosis reducida), con ajuste posterior guiado por concentraciones séricas/sanguíneas (cap. 39 p. 1435)."
        ),
        renal_adjustment_summary="Su farmacocinética no depende de la función renal, pero combinado con CNI acelera deterioro de función renal respecto a CNI solo (p. 1435; cap. 71 p. 2622).",
        hepatic_adjustment_summary="Requiere reducción de dosis en pacientes con insuficiencia hepática moderada y monitoreo de concentraciones (cap. 71 p. 2622).",
        pregnancy_lactation_summary="Toxicidad compartida con inhibidores mTOR (cap. 39 p. 1435); evitar en embarazo/lactancia por acción antiproliferativa.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 39 pp. 1426, 1435, 1458; Cap. 71 pp. 2622, 2644-2645",
    ),
    _drug(
        id="DRG-SIROLIMUS",
        inn_es="Sirolimús",
        inn_en="Sirolimus",
        dcb_pt="Sirolimo",
        synonyms=["Sirolimus", "Rapamicina", "Rapamune"],
        family_id="FAM-INMUNOSUPRESORES-CNI-MTOR",
        category="Inmunosupresor inhibidor de mTOR",
        primary_chapter_id="CH-39",
        source_pages="1426, 1433-1434, 1458, 2245, 2956, 2978, 2981",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Profilaxis del rechazo de trasplante renal (en combinación con dosis reducida de CNI y corticoides, o "
            "esquemas libres de CNI con micofenolato para preservar función renal); preferido en receptores con antecedente "
            "de neoplasia maligna (efecto antitumoral cutáneo); incorporado en stents coronarios (pp. 1433-1434)."
        ),
        mechanism_of_action=(
            "Lactona macrocíclica de Streptomyces hygroscopicus que se une a la inmunofilina FKBP-12 e inhibe la "
            "proteína cinasa mTOR, bloqueando la transición G1->S dependiente de IL-2 y factores de crecimiento (pp. 1433-1434)."
        ),
        pk_oral_bioavailability="~15% (comidas ricas en grasa aumentan F pero reducen Cmáx en 34%; ciclosporina aumenta biodisponibilidad; pp. 1434, 2956)",
        pk_half_life="62.3±16.2 h en trasplante renal estable (Tmáx ~0.8-2 h; estado de equilibrio en 1 día con impregnación 3x; pp. 1434, 2956)",
        pk_protein_binding="40% en plasma (albúmina); se concentra masivamente en eritrocitos (relación sangre/plasma = 38±13; pp. 1434, 2956)",
        metabolism_pathway="Metabolismo extenso hepático/intestinal por CYP3A4 (>90% de la actividad reside en el fármaco original) y sustrato de P-gp (pp. 1434, 2956)",
        elimination_route="Excreción fecal predominante (>90%; eliminación renal despreciable; p. 1434)",
        guardia_adult_dosing=None,
        renal_adjustment_summary="Eliminación no renal; sin embargo, puede agravar proteinuria y deterioro renal: usar con cautela si TFG <30% o proteinuria, vigilando creatinina y proteinuria (p. 1434).",
        hepatic_adjustment_summary="Reducir la dosis diaria de mantenimiento en aproximadamente un tercio (33%) en pacientes con daño hepático (p. 1434).",
        pregnancy_lactation_summary="Evitar en embarazo y lactancia; altera cicatrización tisular y proliferación celular (p. 1434).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 39 pp. 1426, 1433-1434, 1458; Cap. 61 p. 2245; Apéndice I p. 2956; Apéndice II p. 2978",
    ),
    _drug(
        id="DRG-TACROLIMUS",
        inn_es="Tacrolimús",
        inn_en="Tacrolimus",
        dcb_pt="Tacrolimo",
        synonyms=["Tacrolimus", "FK506", "Prograf", "Advagraf"],
        family_id="FAM-INMUNOSUPRESORES-CNI-MTOR",
        category="Inmunosupresor inhibidor de calcineurina de primera línea",
        primary_chapter_id="CH-39",
        source_pages="1426, 1430-1431, 1457-1458, 2095, 2958-2959, 2978",
        guardia_priority="critical",
        guardia_clinical_indications=(
            "Inhibidor de calcineurina preferido en profilaxis del rechazo de trasplante renal, hepático y cardiaco; "
            "tratamiento de rescate de rechazo refractario a ciclosporina; uso sin indicación autorizada en EII "
            "aguda grave resistente a esteroides (pp. 1430-1431; cap. 55 p. 2095)."
        ),
        mechanism_of_action=(
            "Antibiótico macrólido de Streptomyces tsukubaensis que se une a FKBP-12 formando un complejo inhibitorio "
            "de la actividad fosfatasa de la calcineurina dependiente de Ca2+/calmodulina, impidiendo la translocación "
            "de NFAT y la activación del linfocito T (p. 1430)."
        ),
        pk_oral_bioavailability="25±10% (trasplante hepático), 21±19% (renal), 16±7% (sanos); incompleta y variable; alimentos reducen velocidad y magnitud (pp. 1430, 2958)",
        pk_half_life="12±5 h (~12 h; relación concentración sangre/plasma = 35 [12-67]; pp. 1430, 2958-2959)",
        pk_protein_binding="75-99% unido a albúmina y glucoproteína ácida α1 (pp. 1430, 2958)",
        metabolism_pathway="Metabolismo hepático extenso por CYP3A4 y CYP3A5 (algunos metabolitos activos); sustrato de P-gp (pp. 1430, 2958)",
        elimination_route="Excreción biliar/fecal predominante; <1% excreción renal inalterada (pp. 1430, 2958)",
        guardia_adult_dosing=(
            "Dosis orales iniciales en adultos divididas en 2 tomas c/12 h: trasplante renal 0.2 mg/kg/día; trasplante "
            "hepático 0.1-0.15 mg/kg/día; trasplante cardiaco 0.075 mg/kg/día. Ajustar estrictamente por concentración "
            "mínima en sangre entera (objetivo 5-20 ng/mL; 10-15 ng/mL temprano y 6-8 ng/mL a 3 meses; formulaciones "
            "IR y liberación prolongada difieren; cap. 39 pp. 1430-1431)."
        ),
        renal_adjustment_summary="Eliminación no renal (<1%), pero nefrotoxicidad intrínseca frecuente que exige vigilar creatinina y concentraciones mínimas; jamás combinar con ciclosporina o sirolimús (p. 1431).",
        hepatic_adjustment_summary="Disfunción hepática disminuye el aclaramiento y aumenta la semivida: requiere reducción de dosis y TDM estrecha (p. 2958).",
        pregnancy_lactation_summary="Precaución en embarazo; induce diabetes y nefrotoxicidad materna que exigen monitoreo estrecho.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 39 pp. 1426, 1430-1431, 1457-1458; Cap. 55 p. 2095; Apéndice I pp. 2958-2959; Apéndice II p. 2978",
    ),
    _drug(
        id="DRG-AZATIOPRINA",
        inn_es="Azatioprina",
        inn_en="Azathioprine",
        dcb_pt="Azatioprina",
        synonyms=["Azathioprine", "Imuran"],
        family_id="FAM-ANTIMETABOLITOS-ONCO",
        category="Inmunosupresor antimetabolito profármaco tiopurínico",
        primary_chapter_id="CH-39",
        source_pages="1426, 1435, 1458, 2092-2094, 2103, 2887-2888",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Prevención auxiliar del rechazo de trasplante de órganos, artritis reumatoide grave y mantenimiento de "
            "remisión / enfermedad fistulosa en enfermedad de Crohn y colitis ulcerosa dependientes de esteroides "
            "(cap. 39 p. 1435; cap. 55 pp. 2092-2093)."
        ),
        mechanism_of_action=(
            "Derivado imidazolílico profármaco de 6-mercaptopurina: tras escisión por glutatión/nucleófilos libera 6-MP, "
            "que se anaboliza vía HGPRT a nucleótidos 6-tio-IMP/GMP/GTP inhibidores de la síntesis de novo de purinas e "
            "incorporables en el DNA linfocitario (cap. 39 p. 1435; cap. 55 p. 2092; cap. 70 p. 2548)."
        ),
        pk_oral_bioavailability="60±31% (medida como disponibilidad de 6-MP; azatioprina intacta indetectable tras VO por primer paso extenso; p. 2887-2888)",
        pk_half_life="Azatioprina ~10 min (0.16±0.07 h IV); 6-MP ~1 h; metabolitos tiopurínicos hasta 5 h (pp. 1435, 2887)",
        pk_protein_binding="Unión moderada a proteínas plasmáticas (~30%; parcialmente dializable; p. 1435)",
        metabolism_pathway="Conversión a 6-MP -> 3 vías: xantina oxidasa (ácido 6-tioúrico inactivo), TPMT polimórfica (6-MMP) y HGPRT (6-tioguanina activa) (cap. 55 pp. 2093-2094)",
        elimination_route="Metabólica en hígado y eritrocitos; <2% excreción renal inalterada (eliminación renal tiene poco efecto en eficacia/toxicidad; p. 1435, 2887)",
        guardia_adult_dosing=(
            "Trasplante de órganos: dosis inicial habitual 3-5 mg/kg/día VO (cap. 39 p. 1435). Artritis reumatoide: "
            "1 mg/kg/día VO (cap. 39 p. 1435). Enfermedad inflamatoria intestinal: 1.5-2.5 mg/kg/día VO (cap. 55 p. 2093). "
            "Reducir dosis a 25% (bajar 75%) o evitar si se coadministra alopurinol; vigilar TPMT, biometría y PFH."
        ),
        renal_adjustment_summary="La eliminación renal tiene poco impacto en toxicidad o eficacia; parcialmente dializable (p. 1435).",
        hepatic_adjustment_summary="Puede causar hepatotoxicidad (6-MMP en metabolizadores rápidos TPMT y hepatitis colestásica rara); monitorizar PFH (cap. 39 p. 1435; cap. 55 pp. 2093-2094).",
        pregnancy_lactation_summary="Su metabolito activo 6-MP es teratógeno en el primer trimestre del embarazo (cap. 70 p. 2549); evaluar estrictamente relación riesgo/beneficio.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 39 pp. 1426, 1435, 1458; Cap. 55 pp. 2092-2094; Cap. 70 p. 2548; Apéndice I pp. 2887-2888",
    ),
    # ------------------------------------------------------------------
    # CH-59: Aminoglucósidos y antisépticos urinarios (1 stub + 2 nuevos)
    # ------------------------------------------------------------------
    _drug(
        id="DRG-GENTAMICINA",
        inn_es="Gentamicina",
        inn_en="Gentamicin",
        dcb_pt="Gentamicina",
        synonyms=["Gentamicin", "Garamicina"],
        family_id="FAM-AMINOGLUCOSIDOS",
        category="Antibacteriano aminoglucósido parenteral",
        primary_chapter_id="CH-59",
        source_pages="2180-2190, 2197, 2917",
        guardia_priority="critical",
        guardia_clinical_indications=(
            "Infecciones graves por bacilos aerobios gramnegativos (E. coli, Klebsiella, Enterobacter, Pseudomonas "
            "aeruginosa, Serratia), sepsis/choque séptico empírico, pielonefritis aguda, neumonía nosocomial, "
            "meningitis (intratecal si se requiere) y terapia sinérgica en endocarditis bacteriana (pp. 2185-2188)."
        ),
        mechanism_of_action=(
            "Aminoglucósido bactericida dependiente de la concentración que se une a la subunidad ribosómica 30S "
            "alterando el inicio de la traducción y provocando lectura errónea del mRNA con proteínas defectuosas "
            "que alteran la permeabilidad de membrana (pp. 2180-2184)."
        ),
        pk_oral_bioavailability="Oral <1% (no se absorbe en TGI); IM ~100% (Tmáx 30-90 min); IV Tmáx 1 h (pp. 2184, 2917)",
        pk_half_life="2-3 h en función renal normal (liberación tisular terminal 53±25 h; neonatos <2 kg 8-11 h; anéfricos 20-40x; pp. 2184-2185, 2917)",
        pk_protein_binding="<10% (prácticamente nula; p. 2917)",
        metabolism_pathway="Metabolismo insignificante; sin biotransformación hepática",
        elimination_route=">90% excreción renal sin cambios por filtración glomerular (CL proporcional a CLcr; pp. 2185, 2917)",
        guardia_adult_dosing=(
            "Intervalo extendido (preferido si CLcr >=25 mL/min): 5-7 mg/kg IV cada 24 h (UTI dosis única 5 mg/kg IM; "
            "pielonefritis 10-14 días; p. 2187). Dosis dividida (endocarditis, embarazo, CLcr <25 mL/min): 1.7-2 mg/kg "
            "IV/IM cada 8 h (o q36-48 h si CLcr <25). Sinergia en endocarditis: 3 mg/kg/día IV. Intratecal sin "
            "conservantes: 5 mg c/24 h. TDM: valle <1-2 mcg/mL y pico 4-8 mcg/mL (3-4/<1 en sinergia; pp. 2185-2188)."
        ),
        renal_adjustment_summary=(
            "Aclaramiento proporcional a CLcr: evitar dosis única diaria si CLcr <25 mL/min (prolongar intervalo "
            "a 36-48 h o reducir dosis de mantenimiento tras carga estándar); eliminada por hemodiálisis y diálisis peritoneal (pp. 2187-2188)."
        ),
        hepatic_adjustment_summary="No requiere ajuste por disfunción hepática.",
        pregnancy_lactation_summary=(
            "Atraviesa la placenta y se acumula en plasma fetal y líquido amniótico (sordera congénita descrita con "
            "estreptomicina/tobramicina): usar en embarazo solo con indicación clínica sólida sin alternativas y en esquema dividido (pp. 2185-2186)."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 59 pp. 2180-2190, 2197; Apéndice I p. 2917",
    ),
    _drug(
        id="DRG-NITROFURANTOINA",
        inn_es="Nitrofurantoína",
        inn_en="Nitrofurantoin",
        dcb_pt="Nitrofurantoína",
        synonyms=["Nitrofurantoin", "Macrodantina"],
        family_id="FAM-ANTISEPTICOS-URINARIOS",
        category="Antiséptico urinario nitrofurano",
        primary_chapter_id="CH-59",
        source_pages="2192, 2198, 2938",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Tratamiento de infecciones agudas no complicadas de vías urinarias bajas (cistitis) por E. coli, "
            "Enterococcus y Staphylococcus saprophyticus, y profilaxis de ITU recurrentes. NO usar en pielonefritis "
            "ni prostatitis (p. 2192)."
        ),
        mechanism_of_action=(
            "Profármaco reducido por nitrorreductasas bacterianas a intermediarios muy reactivos que dañan de forma "
            "inespecífica el DNA bacteriano (p. 2192)."
        ),
        pk_oral_bioavailability="87±13% (absorción rápida y completa en intestino delgado; macrocristales más lentos con mejor tolerancia GI; pp. 2192, 2938)",
        pk_half_life="0.3-1.0 h (1.0±0.2 h en Apéndice I; p. 2192, 2938)",
        pk_protein_binding="62±4% (p. 2938)",
        metabolism_pathway="Metabolismo rápido tisular/hepático parcial; actividad antibacteriana limitada a orina (~200 mcg/mL) y no en plasma (p. 2192)",
        elimination_route="47±13% (~40%) excreción renal inalterada por filtración glomerular y secreción tubular (proporcional a CLcr; pp. 2192, 2938)",
        guardia_adult_dosing=(
            "Cistitis aguda no complicada: 50-100 mg VO cada 6 h (con alimentos y al acostarse) o macrocristales "
            "100 mg VO cada 12 h durante 7 días (no superar 14 días). Profilaxis de ITU recurrente: 50-100 mg VO al "
            "acostarse (p. 2192)."
        ),
        renal_adjustment_summary=(
            "Contraindicada en alteración de la función glomerular (CLcr <30 mL/min): la excreción urinaria cae "
            "linealmente perdiendo eficacia y acumulándose con riesgo de polineuropatía grave (p. 2192)."
        ),
        hepatic_adjustment_summary="Puede provocar hepatotoxicidad rara; evitar si existe colestasis o disfunción hepática asociada previa.",
        pregnancy_lactation_summary="Debe evitarse en mujeres embarazadas y está contraindicada en lactantes menores de 1 mes (riesgo de anemia hemolítica; p. 2192).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 59 pp. 2192, 2198; Apéndice I p. 2938",
    ),
    _drug(
        id="DRG-FOSFOMICINA",
        inn_es="Fosfomicina",
        inn_en="Fosfomycin",
        dcb_pt="Fosfomicina",
        synonyms=["Fosfomycin", "Fosfomicina trometamol", "Monurol"],
        family_id="FAM-ANTISEPTICOS-URINARIOS",
        category="Antiséptico urinario derivado de ácido fosfónico",
        primary_chapter_id="CH-59",
        source_pages="2192-2193, 2198",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Infecciones agudas no complicadas de vías urinarias bajas (cistitis en mujeres) por E. coli y E. faecalis, "
            "incluyendo cepas productoras de BLEE susceptibles; en investigación en ITU complicada con dosis repetidas "
            "(pp. 2192-2193)."
        ),
        mechanism_of_action=(
            "Inhibe de manera irreversible la enolpiruvil transferasa (MurA), bloqueando el primer paso citoplasmático "
            "de la síntesis del peptidoglucano de la pared celular bacteriana; penetra por sistemas transportadores de "
            "glicerofosfato/hexosa fosfato (pp. 2192-2193)."
        ),
        pk_oral_bioavailability="~40% como sal de trometamina (sobre en agua; alimentos enlentecen pico pero orina alcanza 1 000-4 000 mcg/mL; p. 2193)",
        pk_half_life="5-8 h (p. 2193)",
        pk_protein_binding="Insignificante (p. 2193)",
        metabolism_pathway="No se metaboliza sistémicamente",
        elimination_route="Excreción renal como fármaco activo sin cambios (alrededor de 40% de la dosis oral en orina por 24-48 h; p. 2193)",
        guardia_adult_dosing=(
            "ITU aguda no complicada: 3 g VO (un sobre disuelto en agua) en dosis única. En estudios de ITU complicada "
            "o recurrente: 3 g VO en días alternos por 3 dosis o 3 g c/10 días como profilaxis (p. 2193)."
        ),
        renal_adjustment_summary="Eliminación renal prolongada en disfunción renal, pero la dosis única oral para cistitis mantiene eficacia local.",
        hepatic_adjustment_summary="No requiere ajuste en insuficiencia hepática (sin metabolismo hepático).",
        pregnancy_lactation_summary="Usualmente considerada opción en ITU baja cuando nitrofurantoína está contraindicada; tolerancia favorable con escasos efectos GI/vaginitis (p. 2193).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 59 pp. 2192-2193, 2198",
    ),
    # ------------------------------------------------------------------
    # CH-60: Tetraciclinas, macrólidos y lincosamidas (6 stubs actualizados)
    # ------------------------------------------------------------------
    _drug(
        id="DRG-DOXICICLINA",
        inn_es="Doxiciclina",
        inn_en="Doxycycline",
        dcb_pt="Doxiciclina",
        synonyms=["Doxycycline", "Vibramicina"],
        family_id="FAM-TETRACICLINAS",
        category="Antibacteriano tetraciclina de semivida prolongada",
        primary_chapter_id="CH-60",
        source_pages="2201-2207, 2222, 2905",
        guardia_priority="critical",
        guardia_clinical_indications=(
            "Infecciones por Chlamydia, Mycoplasma, rickettsiosis (fiebre manchada de las Montañas Rocosas), "
            "brucelosis, enfermedad de Lyme, linfogranuloma venéreo, neumonía adquirida en la comunidad (NAC), "
            "cólera, carbunco, malaria profilaxis y alternativa a penicilina en sífilis temprana (pp. 2205-2206)."
        ),
        mechanism_of_action=(
            "Tetraciclina lipófila que inhibe la síntesis proteica bacteriana uniéndose de forma reversible a la "
            "subunidad ribosómica 30S e impidiendo la unión del aminoacil-tRNA al complejo ribosoma-mRNA (pp. 2201-2202)."
        ),
        pk_oral_bioavailability="93% (~90%; no se ve afectada por alimentos ni productos lácteos, pero sí por cationes/antiácidos en clase; pp. 2204, 2905)",
        pk_half_life="16±6 h (16-18 h; permite dosificación c/12-24 h; pp. 2204-2205, 2905)",
        pk_protein_binding="88±5% (disminuye a 71% en uremia; p. 2905)",
        metabolism_pathway="Eliminación metabólica/inactivación parcial por quelación intestinal; t1/2 reducida a la mitad por inductores CYP (fenitoína, carbamazepina, rifampicina; p. 2207)",
        elimination_route="Excreción dual biliar/intestinal y renal (41±19% urinaria sin cambios; NO se acumula en fallo renal; pp. 2204-2205, 2905)",
        guardia_adult_dosing=(
            "Dosis estándar adultos: 100 mg VO o IV cada 12 h (ej. Chlamydia 7 días; sífilis temprana en alérgicos a "
            "penicilina 14 días; LGV 21 días; profilaxis/exposición a carbunco 60 días; pp. 2205-2206)."
        ),
        renal_adjustment_summary=(
            "NO requiere ajuste de dosis en insuficiencia renal ni diálisis (eliminación intestinal compensatoria; es la "
            "tetraciclina de elección en pacientes con nefropatía; pp. 2204-2205)."
        ),
        hepatic_adjustment_summary="Vigilar acumulación en disfunción hepática grave o obstrucción biliar.",
        pregnancy_lactation_summary=(
            "Contraindicada en embarazo y niños <8 años (pigmentación dental permanente, hipoplasia del esmalte e "
            "inhibición del crecimiento óseo), SALVO en rickettsiosis potencialmente letales (RMSF; pp. 2206-2207)."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 pp. 2201-2207, 2222; Apéndice I p. 2905",
    ),
    _drug(
        id="DRG-AZITROMICINA",
        inn_es="Azitromicina",
        inn_en="Azithromycin",
        dcb_pt="Azitromicina",
        synonyms=["Azithromycin", "Zitromax"],
        family_id="FAM-MACROLIDOS",
        category="Antibacteriano azálido (macrólido de 15 miembros)",
        primary_chapter_id="CH-60",
        source_pages="2207-2212, 2223, 2888",
        guardia_priority="critical",
        guardia_clinical_indications=(
            "Neumonía adquirida en la comunidad (NAC), faringitis/sinusitis/otitis en alérgicos a penicilina, "
            "uretritis/cervicitis no gonocócica por Chlamydia, chancroide, linfogranuloma venéreo, gastroenteritis "
            "por Campylobacter, enfermedad del legionario y profilaxis/tratamiento de MAC diseminado (pp. 2210-2211)."
        ),
        mechanism_of_action=(
            "Azálido derivado de eritromicina con nitrógeno en el anillo lactónico de 15 miembros que inhibe la "
            "síntesis proteica bacteriana al unirse al rRNA 23S de la subunidad ribosómica 50S (pp. 2207-2208)."
        ),
        pk_oral_bioavailability="34±19% (30-40% IR; cápsulas disminuyen con alimento, suspensión ER tomar 1 h antes o 2 h después; pp. 2209, 2888)",
        pk_half_life="40 h en dosificación múltiple (semivida terminal hística 68±8 h por lenta liberación desde fagocitos; pp. 2209, 2888)",
        pk_protein_binding="7-50% dependiente de la concentración (50% a 50 ng/mL, 12% a 500 ng/mL; p. 2888)",
        metabolism_pathway="NO inactiva ni inhibe el sistema CYP450 (ventaja clave frente a eritromicina y claritromicina; p. 2211)",
        elimination_route="Excreción biliar predominantemente sin cambios; solo ~12% sin cambios en orina (pp. 2209, 2888)",
        guardia_adult_dosing=(
            "NAC / infecciones respiratorias: 500 mg VO el día 1 seguidos de 250 mg VO c/24 h días 2-5 (o 500 mg VO/IV "
            "c/24 h). Uretritis/cervicitis no gonocócica y chancroide: 1 g VO dosis única. Linfogranuloma venéreo: 1 g "
            "VO/semana x 3 semanas. Profilaxis MAC en VIH: 1 200 mg VO/semana (pp. 2210-2211)."
        ),
        renal_adjustment_summary="Eliminación hepática/biliar predominante; no requiere ajuste habitual en insuficiencia renal leve-moderada.",
        hepatic_adjustment_summary="Precaución en hepatopatía grave por excreción biliar predominante (p. 2209).",
        pregnancy_lactation_summary="Usada con frecuencia en infecciones por Chlamydia durante el embarazo (perfil fetal favorable frente a tetraciclinas/fluoroquinolonas).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 pp. 2207-2212, 2223; Apéndice I p. 2888",
    ),
    _drug(
        id="DRG-CLARITROMICINA",
        inn_es="Claritromicina",
        inn_en="Clarithromycin",
        dcb_pt="Claritromicina",
        synonyms=["Clarithromycin", "Klaricid"],
        family_id="FAM-MACROLIDOS",
        category="Macrólido inhibidor fuerte de CYP3A4 y P-gp",
        primary_chapter_id="CH-60",
        source_pages="2207-2212, 2222-2223, 2896, 2979",
        guardia_priority="critical",
        guardia_clinical_indications=(
            "Infecciones respiratorias altas y bajas (NAC, faringitis, sinusitis), erradicación combinada de "
            "Helicobacter pylori, tratamiento/profilaxis de infecciones por Mycobacterium avium complex (MAC) y "
            "micobacterias no tuberculosas (pp. 2210-2211; cap. 65 p. 2407)."
        ),
        mechanism_of_action=(
            "Macrólido semisintético de 14 miembros con mayor estabilidad ácida que eritromicina que bloquea la "
            "translocación ribosómica uniéndose al rRNA 23S de la subunidad 50S; su metabolito 14-hidroxi conserva actividad (pp. 2207-2210)."
        ),
        pk_oral_bioavailability="55±8% (tabletas estándar con o sin alimentos; liberación prolongada tomar con alimentos; pp. 2209, 2896)",
        pk_half_life="3.3±0.5 h (3-7 h) y 5-9 h para el metabolito activo 14-OH-claritromicina (eliminación no lineal; pp. 2209, 2896)",
        pk_protein_binding="42-50% (70±4% según rango concentraciones; p. 2896)",
        metabolism_pathway="Metabolismo hepático saturable por CYP3A4 a 14-hidroxiclaritromicina activa; INHIBIDOR FUERTE de CYP3A4 y P-gp (pp. 2209-2211, 2979)",
        elimination_route="Excreción renal inalterada 36±7% (20-40% más 10-15% como metabolito 14-OH; pp. 2210, 2896)",
        guardia_adult_dosing=(
            "Infecciones leves-moderadas: 250 mg VO cada 12 h. Infecciones graves, erradicación de H. pylori o MAC: "
            "500 mg VO cada 12 h. Liberación prolongada: 1 000 mg (2 tabletas de 500 mg) VO cada 24 h con alimentos (pp. 2210-2211)."
        ),
        renal_adjustment_summary="Reducir la dosis a la mitad o duplicar intervalo SOLO cuando CLcr <30 mL/min (p. 2210).",
        hepatic_adjustment_summary="Si la función renal es normal, el metabolismo compensatorio permite evitar reducción en hepatopatía moderada, pero vigilar en fallo hepático + renal combinado.",
        pregnancy_lactation_summary="Preferir azitromicina o eritromicina base si es necesario un macrólido en embarazo.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 pp. 2207-2212, 2222-2223; Apéndice I p. 2896; Apéndice II p. 2979",
    ),
    _drug(
        id="DRG-ERITROMICINA",
        inn_es="Eritromicina",
        inn_en="Erythromycin",
        dcb_pt="Eritromicina",
        synonyms=["Erythromycin", "Eritromicina base", "Estolato de eritromicina"],
        family_id="FAM-MACROLIDOS",
        category="Macrólido prototipo / inhibidor potente CYP3A4 y agonista motilina",
        primary_chapter_id="CH-60",
        source_pages="188, 2207-2212, 2222, 2908",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Alternativa en alérgicos a penicilina para infecciones estreptocócicas/neumocócicas, difteria "
            "(erradicación de portadores), tos ferina (Bordetella pertussis), neumonía por Mycoplasma/Legionella, "
            "infecciones por Chlamydia en embarazo/neonatos (conjuntivitis/neumonía; pp. 2210-2211)."
        ),
        mechanism_of_action=(
            "Macrólido natural de 14 miembros que inhibe la síntesis proteica bacteriana uniéndose al rRNA 23S de la "
            "subunidad ribosómica 50S; además actúa como agonista del receptor de motilina en tubo digestivo (pp. 2207-2211)."
        ),
        pk_oral_bioavailability="35±25% (inactivada por ácido gástrico si es base sin recubrimiento; alimentos retrasan base/estearato, estolato no alterado; pp. 2209, 2908)",
        pk_half_life="1.6±0.7 h (~1.6 h; aumenta en anuria pero no exige ajuste rutinario; pp. 2209-2210, 2908)",
        pk_protein_binding="84±3% (70-80% base a albúmina/AGP; estolato 96%; pp. 2209, 2908)",
        metabolism_pathway="N-desmetilación hepática extensa por CYP3A4; INHIBIDOR POTENTE de CYP3A4 y P-gp (pp. 188, 2209-2211)",
        elimination_route="Excreción biliar concentrada principalmente; solo 12±7% (2-5% VO, 12-15% IV) en orina sin cambios; no dializable (pp. 2209-2210, 2908)",
        guardia_adult_dosing=(
            "Vía oral habitual: 1-2 g/día divididos generalmente cada 6 h (250-500 mg VO c/6 h). Infecciones graves "
            "(ej. legionelosis grave): 0.5-1 g IV cada 6 h (p. 2210)."
        ),
        renal_adjustment_summary="No requiere reducción habitual de dosis en insuficiencia renal; no se elimina por hemodiálisis ni diálisis peritoneal (p. 2210).",
        hepatic_adjustment_summary="Contraindicada en hepatopatía colestásica previa por eritromicina (estolato produce hepatitis colestásica idiosincrásica en 10-20 días; p. 2211).",
        pregnancy_lactation_summary="Atraviesa placenta (5-20% concentración fetal) y alcanza ~50% en leche materna; base/estearato se emplean en Chlamydia gestacional (evitar estolato por hepatotoxicidad materna; pp. 2209-2211).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 05 p. 188; Cap. 60 pp. 2207-2212, 2222; Apéndice I p. 2908",
    ),
    _drug(
        id="DRG-TELITROMICINA",
        inn_es="Telitromicina",
        inn_en="Telithromycin",
        dcb_pt="Telitromicina",
        synonyms=["Telithromycin", "Ketek"],
        family_id="FAM-MACROLIDOS",
        category="Antibacteriano cetólido semisintético / inhibidor fuerte CYP3A4",
        primary_chapter_id="CH-60",
        source_pages="2207-2212, 2222, 2960-2961, 2979",
        guardia_priority="low",
        guardia_clinical_indications=(
            "Cetólido desarrollado para neumonía adquirida en la comunidad (NAC) con actividad frente a neumococos "
            "resistentes a macrólidos (mef/erm), pero retirado del mercado en EE. UU. por hepatotoxicidad grave "
            "potencialmente mortal, alteraciones visuales y exacerbación letal de miastenia grave (pp. 2208-2211)."
        ),
        mechanism_of_action=(
            "Cetólido derivado de eritromicina que se une con alta afinidad a dos sitios de la subunidad ribosómica 50S "
            "(23S rRNA), conservando actividad frente a ciertas cepas resistentes por eflujo (mef) o metilación (p. 2208)."
        ),
        pk_oral_bioavailability="57% (intervalo 41-112%; metabolismo hepático y pared intestinal de primer paso; p. 2961)",
        pk_half_life="12 h (intervalo 7-23 h; p. 2961)",
        pk_protein_binding="70% (p. 2961)",
        metabolism_pathway="~35% metabolizada por CYP3A4 y vía no-CYP; INHIBIDOR FUERTE de CYP3A4 (AUCR 6.2 sobre midazolam; pp. 2961, 2979)",
        elimination_route="Excreción biliar/fecal y urinaria (23% inalterada en orina; p. 2961)",
        guardia_adult_dosing=None,
        renal_adjustment_summary="No especificado régimen clínico en Cap. 60 (fármaco descontinuado en EE. UU.; p. 2208).",
        hepatic_adjustment_summary="Riesgo de insuficiencia hepática fulminante letal; evitar en hepatopatía (p. 2208, 2211).",
        pregnancy_lactation_summary="Sin indicación vigente; contraindicada en miastenia grave y evitar en embarazo/lactancia.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 pp. 2207-2212, 2222; Apéndice I pp. 2960-2961; Apéndice II p. 2979",
    ),
    _drug(
        id="DRG-CLINDAMICINA",
        inn_es="Clindamicina",
        inn_en="Clindamycin",
        dcb_pt="Clindamicina",
        synonyms=["Clindamycin", "Dalacin"],
        family_id="FAM-LINCOSAMIDAS",
        category="Antibacteriano lincosamida",
        primary_chapter_id="CH-60",
        source_pages="2212-2214, 2223, 2475, 2896",
        guardia_priority="critical",
        guardia_clinical_indications=(
            "Infecciones graves por bacterias anaerobias (abscesos pulmonares, infecciones intraabdominales y pélvicas "
            "por Bacteroides fragilis), infecciones de piel/tejidos blandos y osteomielitis por Staphylococcus "
            "aureus (incluyendo SARM comunitario), profilaxis/tratamiento de toxoplasmosis (con pirimetamina; pp. 2213-2214; cap. 67 p. 2475)."
        ),
        mechanism_of_action=(
            "Derivado clorodesoxi de lincomicina que inhibe la síntesis proteica bacteriana al unirse al rRNA 23S de la "
            "subunidad ribosómica 50S e impedir la formación del enlace peptídico (p. 2212)."
        ),
        pk_oral_bioavailability="87±?% (~90% clindamicina HCl y éster palmitato; alimentos no reducen absorción; pp. 2213, 2896)",
        pk_half_life="2.9±0.7 h (~3 h; se prolonga en hepatopatía grave; pp. 2213, 2896)",
        pk_protein_binding="93.6±?% (>90%; alta penetración en hueso y abscesos, pero pobre LCR normal; pp. 2213, 2896)",
        metabolism_pathway="Inactivación hepática a sulfóxido de clindamicina y N-desmetilclindamicina (este último activo; p. 2213)",
        elimination_route="Excreción biliar y urinaria (solo ~10% a 13% activo en orina; no eliminada por diálisis; pp. 2213, 2896)",
        guardia_adult_dosing=(
            "Vía oral: 150-300 mg VO cada 6 h (300-600 mg VO cada 6 h en infecciones graves). Vía parenteral (IM/IV): "
            "1 200-2 700 mg/día divididos en 3 o 4 dosis (p. 2213)."
        ),
        renal_adjustment_summary="No requiere ajuste en insuficiencia renal ni en diálisis (pp. 2213, 2896).",
        hepatic_adjustment_summary="Requiere ajuste (reducción) de dosis en pacientes con insuficiencia hepática grave (p. 2213).",
        pregnancy_lactation_summary="Atraviesa la placenta alcanzando ~50% de concentración materna en sangre fetal y se excreta en leche materna; alternativa en infecciones anaerobias obstétricas/alérgicas.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 pp. 2212-2214, 2223; Cap. 67 p. 2475; Apéndice I p. 2896",
    ),
    # ------------------------------------------------------------------
    # CH-61: Azoles, polienos y alilaminas (5 stubs + 2 nuevos)
    # ------------------------------------------------------------------
    _drug(
        id="DRG-FLUCONAZOL",
        inn_es="Fluconazol",
        inn_en="Fluconazole",
        dcb_pt="Fluconazol",
        synonyms=["Fluconazole", "Diflucan"],
        family_id="FAM-AZOLES",
        category="Triazol antimicótico / inhibidor CYP2C19, CYP2C9 y CYP3A4",
        primary_chapter_id="CH-61",
        source_pages="2238-2241, 2243-2244, 2259, 2914, 2979",
        guardia_priority="critical",
        guardia_clinical_indications=(
            "Candidosis bucofaríngea, esofágica, vulvovaginal, urinaria y sistémica/candidemia (especies susceptibles "
            "como C. albicans; C. krusei es intrínsecamente resistente), consolidación y supresión de meningitis "
            "criptocócica y meningitis coccidioidal (excelente penetración en LCR; pp. 2243-2244)."
        ),
        mechanism_of_action=(
            "Bis-triazol hidrosoluble que inhibe selectivamente la enzima CYP51 (14α-desmetilasa de lanosterol) fúngica "
            "bloqueando la biosíntesis de ergosterol de membrana (pp. 2237-2238)."
        ),
        pk_oral_bioavailability=">90% (VO equivalente a IV; NO depende de alimentos ni de acidez gástrica; pp. 2243, 2914)",
        pk_half_life="32±5 h (25-30 h; permite dosis única diaria y requiere impregnación el día 1; pp. 2243, 2914)",
        pk_protein_binding="11-12% (penetra LCR 50-90% de concentración plasmática; pp. 2243, 2914)",
        metabolism_pathway="Metabolismo hepático mínimo; INHIBIDOR FUERTE de CYP2C19 (AUCR 13.5 con omeprazol) y moderado de CYP2C9 y CYP3A4 (cuadro 61-3 p. 2238, p. 2979)",
        elimination_route="Excreción renal inalterada >90% (75±9% en orina; dializable por hemodiálisis; pp. 2243, 2914)",
        guardia_adult_dosing=(
            "Rango general: 50-400 mg VO o IV cada 24 h (impregnar con el doble de dosis el día 1). Candidosis vaginal: "
            "150 mg VO dosis única. Candidosis bucofaríngea: 100-200 mg/día x 7-14 días. Candidemia: 800 mg el día 1, "
            "luego 400 mg/día. Meningitis criptocócica consolidación: 400 mg/día x 8 semanas y mantenimiento 200 mg/día (pp. 2243-2244)."
        ),
        renal_adjustment_summary="Ajustar según CLcr: CLcr 21-40 mL/min administrar cada 48 h; CLcr 10-20 mL/min cada 72 h; pacientes en hemodiálisis 100-200 mg después de cada sesión (p. 2243).",
        hepatic_adjustment_summary="Hepatotoxicidad infrecuente; vigilar transaminasas si hay hepatopatía subyacente (p. 2244).",
        pregnancy_lactation_summary="Debe evitarse durante el embarazo: se ha asociado a anomalías congénitas graves (incluida tetralogía de Fallot) con dosis altas/prolongadas (p. 2244).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 pp. 2238-2244, 2259; Apéndice I p. 2914; Apéndice II p. 2979",
    ),
    _drug(
        id="DRG-ITRACONAZOL",
        inn_es="Itraconazol",
        inn_en="Itraconazole",
        dcb_pt="Itraconazol",
        synonyms=["Itraconazole", "Sporanox"],
        family_id="FAM-AZOLES",
        category="Triazol antimicótico / inhibidor potente CYP3A4 y P-gp",
        primary_chapter_id="CH-61",
        source_pages="2238-2243, 2259, 2925, 2977, 2979",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Fármaco de elección en micosis endémicas indolentes no meníngeas (histoplasmosis, blastomicosis, "
            "paracoccidioidomicosis, esporotricosis), prevención en enfermedad granulomatosa crónica, aspergilosis "
            "indolente no meníngea/ABPA, candidosis bucofaríngea/esofágica (solución) y onicomicosis (pp. 2242-2243)."
        ),
        mechanism_of_action=(
            "Triazol lipofílico que inhibe la 14α-desmetilasa fúngica (CYP51) bloqueando la síntesis de ergosterol y "
            "careciendo de la supresión adrenal de esteroides observada con ketoconazol; activo frente a Aspergillus (p. 2242)."
        ),
        pk_oral_bioavailability="55±?% (cápsulas requieren ácido gástrico y alimentos; solución oral en ciclodextrina se absorbe mejor en ayuno [+150% pico]; pp. 2242, 2925)",
        pk_half_life="21±6 h dosis única; 30-40 h a 64 h en estado de equilibrio (requiere 4-7 días para equilibrio -> dar impregnación; pp. 2242, 2925)",
        pk_protein_binding=">99% (99.8% fármaco y metabolito activo hidroxiitraconazol; penetración nula en LCR y orina; pp. 2242, 2925)",
        metabolism_pathway="Metabolismo hepático extenso por CYP3A4 a hidroxiitraconazol activo; INHIBIDOR POTENTE de CYP3A4 y P-gp (AUCR 10.8 midazolam, 36.4 lovastatina, 6.9 dabigatrán; pp. 2238, 2242, 2977, 2979)",
        elimination_route="Metabólica/biliar; <1% excreción urinaria sin cambios; no dializable (pp. 2242, 2925)",
        guardia_adult_dosing=(
            "Micosis profundas: impregnación 200 mg VO c/8 h x 3 días, luego mantenimiento 200 mg VO c/12 h con "
            "alimentos (cápsulas). Mantenimiento histoplasmosis VIH: 200 mg/día. Candidosis bucofaríngea: solución oral "
            "100 mg/día en ayuno (esofágica 100 mg c/12 h x 2-4 sem). Onicomicosis: 200 mg/día x 12 sem (o pulsos 200 mg "
            "c/12 h x 1 sem/mes). Profilaxis EGC: 5 mg/kg/día (pp. 2242-2243)."
        ),
        renal_adjustment_summary="La hiperazoemia y la hemodiálisis no modifican sus concentraciones (p. 2242).",
        hepatic_adjustment_summary="Enfermedad hepática grave incrementa concentraciones plasmáticas; hepatotoxicidad grave en recuadro negro (p. 2242-2243).",
        pregnancy_lactation_summary="Contraindicado para tratar onicomicosis durante el embarazo o en mujeres que planean concebir (p. 2243).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 pp. 2238-2243, 2259; Apéndice I p. 2925; Apéndice II pp. 2977-2979",
    ),
    _drug(
        id="DRG-KETOCONAZOL",
        inn_es="Ketoconazol",
        inn_en="Ketoconazole",
        dcb_pt="Cetoconazol",
        synonyms=["Ketoconazole", "Nizoral"],
        family_id="FAM-AZOLES",
        category="Imidazol antimicótico / inhibidor fuerte CYP3A4 y esteroidogénesis",
        primary_chapter_id="CH-61",
        source_pages="2242, 2256, 2259, 2977-2978, 2981",
        guardia_priority="low",
        guardia_clinical_indications=(
            "El ketoconazol oral ha sido reemplazado por itraconazol por toxicidad hepática y supresión de "
            "corticoesteroides/andrógenos; uso vigente principalmente tópico (crema, espuma, gel, champú al 0.5%) "
            "en dermatofitosis, tiña versicolor y dermatitis seborreica (pp. 2242, 2256)."
        ),
        mechanism_of_action=(
            "Imidazol que inhibe CYP51 fúngico bloqueando síntesis de ergosterol, pero con baja selectividad inhibiendo "
            "CYP humanos (esteroidogénesis suprarrenal/gonadal y CYP3A4 hepático; pp. 2237, 2242)."
        ),
        pk_oral_bioavailability="Variable dependiente de pH ácido gástrico (no incluido en tablas del Apéndice I)",
        pk_half_life="No tabulado en Apéndice I de Goodman 14e",
        pk_protein_binding="No tabulado en Apéndice I de Goodman 14e",
        metabolism_pathway="Metabolismo hepático; INHIBIDOR MUY POTENTE de CYP3A4 (AUCR 10.9 sirolimús, 10.4 midostaurina, 7.9 venetoclax, 6.2 quetiapina, 5.9 eletriptán; Apéndice II pp. 2977-2978)",
        elimination_route="Eliminación metabólica/biliar predominante",
        guardia_adult_dosing=None,
        renal_adjustment_summary="Uso sistémico prácticamente abandonado; uso tópico al 0.5% con mínima absorción sistémica (pp. 2242, 2256).",
        hepatic_adjustment_summary="Riesgo elevado de hepatotoxicidad grave con uso sistémico (motivo de sustitución por itraconazol; p. 2242).",
        pregnancy_lactation_summary="Evitar uso sistémico en embarazo; suprime síntesis de esteroides y presenta riesgo fetal.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 pp. 2242, 2256, 2259; Apéndice II pp. 2977-2978",
    ),
    _drug(
        id="DRG-POSACONAZOL",
        inn_es="Posaconazol",
        inn_en="Posaconazole",
        dcb_pt="Posaconazol",
        synonyms=["Posaconazole", "Noxafil"],
        family_id="FAM-AZOLES",
        category="Triazol antimicótico de espectro extendido / inhibidor fuerte CYP3A4",
        primary_chapter_id="CH-61",
        source_pages="2238-2241, 2246, 2259, 2942-2943, 2979",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Profilaxis de aspergilosis invasora y candidosis en pacientes gravemente inmunodeprimidos (leucemia "
            "mieloide aguda, EICH), único azol con actividad destacada contra mucormicosis (junto con isavuconazol) y "
            "tratamiento de candidosis bucofaríngea refractaria (p. 2246)."
        ),
        mechanism_of_action=(
            "Análogo estructural de itraconazol que inhibe CYP51 fúngico bloqueando la síntesis de ergosterol con "
            "espectro ampliado frente a mohos (Aspergillus y Mucorales; p. 2246)."
        ),
        pk_oral_bioavailability="Suspensión oral muy errática y dependiente de ácido gástrico/alimentos grasos (IBP reducen AUC 32-50%); tableta LP muy superior (p. 2246)",
        pk_half_life="21.6±8.4 h (25-31 h; pp. 2246, 2942)",
        pk_protein_binding=">98% (pp. 2246, 2942)",
        metabolism_pathway="Glucuronidación hepática por UGT (sin metabolismo significativo por CYP); INHIBIDOR FUERTE de CYP3A4 (AUCR 6.2 midazolam; pp. 2238, 2246, 2943, 2979)",
        elimination_route="~80% fecal (66% como fármaco sin cambios); eliminación renal mínima (<1% inalterado; no dializable; pp. 2246, 2942)",
        guardia_adult_dosing=(
            "Profilaxis o tratamiento IV / tabletas LP: 300 mg cada 12 h el día 1, seguidos de 300 mg cada 24 h. "
            "Suspensión oral: 200 mg VO cada 8 h con alimentos o complemento nutricional líquido (p. 2246)."
        ),
        renal_adjustment_summary="No requiere ajuste de dosis en insuficiencia renal ni se elimina por hemodiálisis (vigilar vehículo IV en CLcr <50 mL/min según formulación; p. 2246).",
        hepatic_adjustment_summary="Aumento moderado de exposición en disfunción hepática; vigilar pruebas hepáticas (p. 2246).",
        pregnancy_lactation_summary="Evitar en embarazo salvo beneficio crítico superior al riesgo fetal potencial.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 pp. 2238-2241, 2246, 2259; Apéndice I pp. 2942-2943; Apéndice II p. 2979",
    ),
    _drug(
        id="DRG-VORICONAZOL",
        inn_es="Voriconazol",
        inn_en="Voriconazole",
        dcb_pt="Voriconazol",
        synonyms=["Voriconazole", "Vfend"],
        family_id="FAM-AZOLES",
        category="Triazol antimicótico de elección en aspergilosis / inhibidor CYP3A4, 2C9, 2C19",
        primary_chapter_id="CH-61",
        source_pages="2238-2241, 2244-2246, 2259, 2968, 2979-2980",
        guardia_priority="critical",
        guardia_clinical_indications=(
            "Fármaco de elección en aspergilosis invasora, fusariosis y seudalesqueriasis (Scedosporium); alternativa "
            "eficaz en candidemia en pacientes no neutropénicos y candidosis esofágica (pp. 2244-2245)."
        ),
        mechanism_of_action=(
            "Triazol estructuralmente relacionado con fluconazol que inhibe potentemente la CYP51 fúngica (14α-desmetilasa) "
            "impidiendo la biosíntesis de ergosterol, con actividad fungicida contra muchos aislados de Aspergillus (p. 2244)."
        ),
        pk_oral_bioavailability="96% (alta absorción oral; comidas grasas reducen absorción -> tomar 1 h antes o después de comidas; pp. 2244-2245)",
        pk_half_life="~6 h (farmacocinética no lineal saturable; aumento de dosis produce aumentos desproporcionados en AUC; p. 2244)",
        pk_protein_binding="58% (excelente penetración en LCR y tejidos; p. 2244)",
        metabolism_pathway="Metabolismo hepático extenso por CYP2C19 (polimorfo; 20% asiáticos metabolizadores lentos con AUC 4x mayor), CYP2C9 y CYP3A4; inhibe 2C19 > 2C9 > 3A4 (AUCR 9.6 midazolam; pp. 2238, 2244, 2979)",
        elimination_route="Metabólica con <2% de excreción urinaria sin cambios (pp. 2244, 2968)",
        guardia_adult_dosing=(
            "Régimen IV: impregnación 6 mg/kg IV cada 12 h x 2 dosis (máx 3 mg/kg/h), seguido de mantenimiento "
            "3-4 mg/kg IV cada 12 h. Mantenimiento oral: 200 mg VO cada 12 h (hasta 300 mg VO c/12 h si respuesta "
            "inadecuada), 1 h antes/después de comidas. Objetivo terapéutico TDM: 1-5 mg/L (p. 2245)."
        ),
        renal_adjustment_summary=(
            "Voriconazol oral NO requiere ajuste renal (<2% excreción), pero el vehículo SBECD de la formulación IV se "
            "acumula si CLcr <50 mL/min -> evitar vía IV y preferir vía oral en disfunción renal moderada-grave (p. 2245)."
        ),
        hepatic_adjustment_summary="En cirrosis leve a moderada administrar la misma dosis de impregnación y REDUCIR A LA MITAD (50%) la dosis de mantenimiento (p. 2245).",
        pregnancy_lactation_summary="Contraindicado en el embarazo por teratogenicidad en animales (p. 2245).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 pp. 2238-2246, 2259; Apéndice I p. 2968; Apéndice II pp. 2979-2980",
    ),
    _drug(
        id="DRG-NISTATINA",
        inn_es="Nistatina",
        inn_en="Nystatin",
        dcb_pt="Nistatina",
        synonyms=["Nystatin", "Micostatin"],
        family_id="FAM-ANTIFUNGICOS-POLIENOS-ALILAMINAS",
        category="Antimicótico polieno macrólido no absorbible",
        primary_chapter_id="CH-61",
        source_pages="2233-2235, 2257",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Exclusivamente útil para candidosis superficial: candidosis bucal (algodoncillo en lactantes e "
            "inmunocompetentes en suspensión oral), candidosis cutánea (exantema del pañal en polvo o crema/ungüento) "
            "y candidosis vaginal (aunque los azoles tópicos son más eficaces; p. 2257)."
        ),
        mechanism_of_action=(
            "Macrólido polieno tetraeno producido por Streptomyces noursei que se une al ergosterol de la membrana "
            "fúngica generando poros que alteran la permeabilidad iónica y causan lisis celular, de modo idéntico a la anfotericina B (pp. 2233-2235, 2257)."
        ),
        pk_oral_bioavailability="No se absorbe en el tubo digestivo, la piel ni la mucosa vaginal (acción estrictamente local; p. 2257)",
        pk_half_life="No aplicable (sin absorción sistémica)",
        pk_protein_binding="No aplicable (sin absorción sistémica)",
        metabolism_pathway="No se absorbe sistémicamente; se excreta inalterada en heces tras deglución",
        elimination_route="Fecal inalterada tras administración oral (sin eliminación renal sistémica)",
        guardia_adult_dosing=None,
        renal_adjustment_summary="No requiere ajuste en insuficiencia renal (absorción sistémica nula; p. 2257).",
        hepatic_adjustment_summary="No requiere ajuste en insuficiencia hepática (absorción sistémica nula).",
        pregnancy_lactation_summary="Seguro en lactantes/recién nacidos (suspensión oral) y embarazo para uso tópico/local por ausencia de absorción; instruir enjuagar y deglutir en candidosis oral (p. 2257).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 pp. 2233-2235, 2257",
    ),
    _drug(
        id="DRG-TERBINAFINA",
        inn_es="Terbinafina",
        inn_en="Terbinafine",
        dcb_pt="Terbinafina",
        synonyms=["Terbinafine", "Lamisil"],
        family_id="FAM-ANTIFUNGICOS-POLIENOS-ALILAMINAS",
        category="Antimicótico alilamina inhibidor de escualeno epoxidasa",
        primary_chapter_id="CH-61",
        source_pages="2233, 2242, 2252, 2257",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Onicomicosis por dermatofitos (más eficaz que itraconazol), tiña de la cabeza, tiña corporal, tiña "
            "inguinal y tiña del pie (crema o aerosol tópico al 1%; menor actividad contra Candida y Malassezia; pp. 2252, 2257)."
        ),
        mechanism_of_action=(
            "Alilamina sintética que inhibe la enzima fúngica escualeno 2,3-epoxidasa bloqueando la biosíntesis de "
            "ergosterol con acumulación intracelular tóxica de escualeno (pp. 2252, 2257)."
        ),
        pk_oral_bioavailability="~40% debido a metabolismo de primer paso hepático (se acumula ampliamente en piel, uñas y tejido adiposo; p. 2252)",
        pk_half_life="Inicial ~12 h; semivida terminal en estado de equilibrio >200 a 400 h por liberación tisular lenta (p. 2252)",
        pk_protein_binding="No especificado en Goodman 14e",
        metabolism_pathway="Metabolismo hepático extenso; rifampicina reduce y cimetidina aumenta concentraciones plasmáticas de terbinafina (p. 2252)",
        elimination_route="Metabólica hepática y excreción urinaria de metabolitos; no recomendada si hay hiperazoemia marcada (p. 2252)",
        guardia_adult_dosing=(
            "Onicomicosis en adultos: 1 tableta de 250 mg VO cada 24 h durante 6 semanas (manos) a 12 semanas (pies; "
            "p. 2252). Dermatofitosis cutáneas tópicas: crema o aerosol al 1% aplicada 2 veces al día (p. 2257)."
        ),
        renal_adjustment_summary="NO se recomienda tratamiento oral con terbinafina en pacientes con hiperazoemia marcada / insuficiencia renal significativa (p. 2252).",
        hepatic_adjustment_summary="NO se recomienda en pacientes con insuficiencia hepática; riesgo muy raro de hepatotoxicidad letal (p. 2252).",
        pregnancy_lactation_summary="El tratamiento sistémico para onicomicosis debe posponerse hasta después de finalizado el embarazo (p. 2252).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 pp. 2233, 2242, 2252, 2257",
    ),
    # ------------------------------------------------------------------
    # CH-62: Antivirales no retrovirales (3 nuevos)
    # ------------------------------------------------------------------
    _drug(
        id="DRG-ACICLOVIR",
        inn_es="Aciclovir",
        inn_en="Acyclovir",
        dcb_pt="Aciclovir",
        synonyms=["Acyclovir", "Zovirax"],
        family_id="FAM-ANTIVIRALES-HERPES",
        category="Antiviral análogo acíclico de guanosina",
        primary_chapter_id="CH-62",
        source_pages="2271-2274, 2291, 2882",
        guardia_priority="critical",
        guardia_clinical_indications=(
            "Infecciones por HSV-1 y HSV-2 (herpes genital primario/recurrente/supresión, gingivoestomatitis, "
            "infección mucocutánea en inmunodeprimidos, encefalitis por HSV e infección neonatal diseminada), "
            "herpes zóster/varicela (VZV requiere dosis altas) y coadyuvante con esteroides en parálisis de Bell (pp. 2273-2274)."
        ),
        mechanism_of_action=(
            "Análogo de guanina sin posiciones 2'/3' fosforilado selectivamente por la timidina cinasa viral (afinidad "
            "200x sobre enzima humana) y por cinasas celulares a trifosfato de aciclovir, inhibiendo competitivamente "
            "la DNA polimerasa viral con terminación obligada de cadena y desactivación suicida (pp. 2271-2272)."
        ),
        pk_oral_bioavailability="15-30% (10-30%, disminuye al aumentar dosis; absorción percutánea baja; pp. 2272, 2882)",
        pk_half_life="2.4±0.7 h (~2.5 h, intervalo 1.5-6 h adultos; neonatos ~4 h; anúricos 20 h; pp. 2273, 2882)",
        pk_protein_binding="15±4% (penetra bien LCR, humor acuoso, líquido vesicular, placenta y leche humana; pp. 2272-2273, 2882)",
        metabolism_pathway="Metabolismo hepático mínimo; se activa intracelularmente por TK viral solo en células infectadas (pp. 2271-2273)",
        elimination_route="75±10% excreción renal inalterada por filtración glomerular y secreción tubular activa (CL = 3.37*CLcr + 0.41; pp. 2273, 2882)",
        guardia_adult_dosing=(
            "Herpes genital primario: 200 mg VO 5x/día o 400 mg VO c/8 h x 7-10 días (grave: 5 mg/kg IV c/8 h). "
            "Recurrencia HSV genital: 200 mg 5x/día o 400 mg c/8 h x 5 días u 800 mg c/8 h x 2 días. Supresión crónica: "
            "400 mg VO c/12 h o 200 mg c/8 h. Mucocutáneo inmunodeprimidos: 250 mg/m2 IV c/8 h x 7 d u 800 mg VO 5x/día. "
            "Encefalitis por HSV: 10 mg/kg IV c/8 h mínimo 10 días (muchos recomiendan 15-20 mg/kg IV c/8 h hasta 21 d; pp. 2273-2274)."
        ),
        renal_adjustment_summary="Requiere ajuste obligatorio de dosis/intervalo en insuficiencia renal (t1/2 alcanza 20 h en anuria) y adecuada hidratación IV para prevenir nefropatía cristalina; eliminable por hemodiálisis (pp. 2273-2274).",
        hepatic_adjustment_summary="No requiere ajuste específico por hepatopatía (eliminación renal).",
        pregnancy_lactation_summary="Supresión en último mes de embarazo reduce diseminación y cesáreas sin exceso de anomalías congénitas documentadas; se concentra en líquido amniótico, placenta y leche materna (pp. 2272-2274).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 62 pp. 2271-2274, 2291; Apéndice I p. 2882",
    ),
    _drug(
        id="DRG-VALACICLOVIR",
        inn_es="Valaciclovir",
        inn_en="Valacyclovir",
        dcb_pt="Valaciclovir",
        synonyms=["Valacyclovir", "Valtrex"],
        family_id="FAM-ANTIVIRALES-HERPES",
        category="Antiviral profármaco éster L-valílico de aciclovir",
        primary_chapter_id="CH-62",
        source_pages="2271-2274, 2291, 2963-2964",
        guardia_priority="critical",
        guardia_clinical_indications=(
            "Herpes genital primario, episódico y supresión crónica (reduce en ~50% la transmisión a pareja susceptible), "
            "herpes bucolabial recurrente (ciclo corto), herpes zóster (más eficaz que aciclovir oral) e infecciones "
            "mucocutáneas en inmunodeprimidos (p. 2273)."
        ),
        mechanism_of_action=(
            "Éster L-valílico profármaco transportado por transportadores peptídicos intestinales/renales que se "
            "desesterifica de forma rápida y casi completa a aciclovir por esterasas intestinales y hepáticas (pp. 2271-2272)."
        ),
        pk_oral_bioavailability="54% (42-73%; reportado 55-70% de aciclovir disponible frente a 10-30% de aciclovir oral; pp. 2272, 2963)",
        pk_half_life="Aciclovir derivado 2.5±0.3 h (prolongada en insuficiencia renal/anuria; pp. 2273, 2963)",
        pk_protein_binding="Valaciclovir 13.5-17.9%; aciclovir derivado 22-33% (p. 2963)",
        metabolism_pathway="Hidrólisis presistémica completa de primer paso intestinal y hepática hacia aciclovir activo (pp. 2272, 2964)",
        elimination_route="44±10% a 76% excreción renal como aciclovir (eliminado por hemodiálisis; pp. 2963-2964)",
        guardia_adult_dosing=(
            "HSV genital primario: 1 000 mg VO c/12 h x 7-10 días. HSV genital recurrente: 500 mg VO c/12 h x 3-5 días. "
            "Supresión crónica HSV genital: 500-1 000 mg VO c/24 h. Herpes bucolabial recurrente: 2 g VO c/12 h x 1 día. "
            "Mucocutáneo inmunodeprimidos: 1 000 mg VO c/12 h x 5-10 días (p. 2273)."
        ),
        renal_adjustment_summary="Aclaramiento reducido en nefropatía crónica y terminal: ajustar dosis según función renal para evitar toxicidad del SNC (confusión, alucinaciones) y nefrotoxicidad; dializable (pp. 2274, 2963-2964).",
        hepatic_adjustment_summary="Conversión hepática conservada; sin ajuste específico en hepatopatía aislada.",
        pregnancy_lactation_summary="Comparte perfil de aciclovir activo con alta exposición placentaria y concentración en leche humana; síndromes trombocitopénicos descritos en inmunodeprimidos (p. 2274).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 62 pp. 2271-2274, 2291; Apéndice I pp. 2963-2964",
    ),
    _drug(
        id="DRG-OSELTAMIVIR",
        inn_es="Oseltamivir",
        inn_en="Oseltamivir",
        dcb_pt="Oseltamivir",
        synonyms=["Oseltamivir fosfato", "Tamiflu", "Fosfato de oseltamivir"],
        family_id="FAM-INHIBIDORES-NEURAMINIDASA",
        category="Antiviral antigripal inhibidor de neuraminidasa",
        primary_chapter_id="CH-62",
        source_pages="2267, 2283-2285, 2292",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Tratamiento temprano (<48 h de síntomas) y profilaxis estacional o posexposición de gripe por virus "
            "influenza A y B (incluyendo nH1N1; reduce duración en 1-2 días y complicaciones/hospitalizaciones en ~40-50%; p. 2285)."
        ),
        mechanism_of_action=(
            "El fosfato de oseltamivir es un profármaco éster etílico activado por esterasas a carboxilato de oseltamivir, "
            "análogo del ácido siálico que inhibe selectivamente las neuraminidasas de influenza A/B impidiendo la "
            "liberación viral desde células infectadas (pp. 2284-2285)."
        ),
        pk_oral_bioavailability="80% como carboxilato activo (alimento no reduce AUC y mejora tolerancia GI; pp. 2283-2284)",
        pk_half_life="6-10 h (carboxilato activo; p. 2283)",
        pk_protein_binding="3% (carboxilato activo; p. 2283)",
        metabolism_pathway="Hidrolizado rápida y ampliamente por esterasas gastrointestinales/hepáticas a carboxilato activo; NO interactúa con CYP450 in vitro (pp. 2283-2285)",
        elimination_route="95% excreción renal del carboxilato activo sin metabolismo posterior, por filtración y secreción tubular aniónica (pp. 2283-2284)",
        guardia_adult_dosing=(
            "Tratamiento de gripe A/B aguda en adultos: 75 mg VO cada 12 h durante 5 días. Profilaxis estacional o de "
            "contactos: 75 mg VO cada 24 h (administrar con alimentos si hay náusea; p. 2285)."
        ),
        renal_adjustment_summary="Ajustar obligatoriamente la dosis cuando CLcr <=30 mL/min (cuadro 62-3 p. 2283).",
        hepatic_adjustment_summary="No requiere ajuste relevante en hepatopatía (activación por esterasas abundante).",
        pregnancy_lactation_summary="No parece afectar la fertilidad pero no se ha confirmado de forma definitiva su seguridad durante el embarazo (p. 2285).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 62 pp. 2267, 2283-2285, 2292",
    ),
    # ------------------------------------------------------------------
    # CH-63: Antivirales VHC (2 stubs - SOLO Apéndice II, Cap. 63 omite monografía)
    # ------------------------------------------------------------------
    _drug(
        id="DRG-DASABUVIR",
        inn_es="Dasabuvir",
        inn_en="Dasabuvir",
        dcb_pt="Dasabuvir",
        synonyms=["Dasabuvir", "ABT-333"],
        family_id=None,
        category="Antiviral VHC inhibidor no nucleosídico de polimerasa NS5B / sustrato CYP2C8",
        primary_chapter_id="CH-63",
        source_pages="2979, 2982",
        guardia_priority="low",
        guardia_clinical_indications=(
            "Antiviral de acción directa contra el virus de la hepatitis C (empleado históricamente en régimen "
            "combinado paritaprevir/ritonavir + ombitasvir + dasabuvir). NOTA DE FUENTE: El Cap. 63 de Goodman 14e "
            "omite monografía clínica de dasabuvir; datos estrictamente procedentes del Apéndice II (pp. 2979, 2982)."
        ),
        mechanism_of_action=(
            "Sustrato sensible de CYP2C8 documentado en interacciones metabólicas graves (mecanismo farmacodinámico "
            "antiviral VHC y ficha terapéutica omitidos en Cap. 63 de Goodman 14e; Apéndice II pp. 2979, 2982)."
        ),
        pk_oral_bioavailability="No documentado en Goodman 14e (Cap. 63 y Apéndice I omiten dasabuvir)",
        pk_half_life="No documentado en Goodman 14e (Cap. 63 y Apéndice I omiten dasabuvir)",
        pk_protein_binding="No documentado en Goodman 14e (Cap. 63 y Apéndice I omiten dasabuvir)",
        metabolism_pathway="Metabolismo dependiente de CYP2C8 sensible a inhibición extrema (AUCR 11.3 con gemfibrozilo 600 mg c/12 h; p. 2979)",
        elimination_route="No documentado en Goodman 14e (Cap. 63 y Apéndice I omiten dasabuvir)",
        guardia_adult_dosing=None,
        renal_adjustment_summary="No documentado en Goodman 14e (Cap. 63 omite monografía de dasabuvir).",
        hepatic_adjustment_summary="No documentado en Goodman 14e (Cap. 63 omite monografía; vigilar en hepatitis C crónica).",
        pregnancy_lactation_summary="No documentado en Goodman 14e (Cap. 63 omite monografía).",
        bibliographic_ref="Goodman & Gilman 14e, Apéndice II pp. 2979, 2982 (Nota: Cap. 63 omite monografía de dasabuvir)",
    ),
    _drug(
        id="DRG-TELAPREVIR",
        inn_es="Telaprevir",
        inn_en="Telaprevir",
        dcb_pt="Telaprevir",
        synonyms=["Telaprevir", "Incivek"],
        family_id=None,
        category="Antiviral inhibidor de proteasa NS3/4A del VHC / inhibidor fuerte CYP3A",
        primary_chapter_id="CH-63",
        source_pages="2613, 2978, 2981",
        guardia_priority="low",
        guardia_clinical_indications=(
            "Inhibidor de proteasa NS3/4A del VHC documentado por su extrema capacidad de inhibir CYP3A4 (eleva "
            "AUC de tacrolimús 78 veces y aumenta ciclosporina y palbociclib/ribociclib). NOTA DE FUENTE: El Cap. 63 "
            "de Goodman 14e omite monografía clínica de telaprevir; datos extraídos del Cap. 71 y Apéndice II (pp. 2613, 2978, 2981)."
        ),
        mechanism_of_action=(
            "Inhibidor fuerte de CYP3A4 capaz de elevar dramáticamente la exposición de inmunosupresores e inhibidores "
            "de cinasas (monografía antiviral y datos ADME completos omitidos en Cap. 63 de Goodman 14e; pp. 2613, 2978)."
        ),
        pk_oral_bioavailability="No documentado en Goodman 14e (Cap. 63 y Apéndice I omiten telaprevir)",
        pk_half_life="No documentado en Goodman 14e (Cap. 63 y Apéndice I omiten telaprevir)",
        pk_protein_binding="No documentado en Goodman 14e (Cap. 63 y Apéndice I omiten telaprevir)",
        metabolism_pathway="Inhibidor muy potente de CYP3A4 (AUCR 78.0 sobre tacrolimús a 750 mg c/8 h; pp. 2613, 2978, 2981)",
        elimination_route="No documentado en Goodman 14e (Cap. 63 y Apéndice I omiten telaprevir)",
        guardia_adult_dosing=None,
        renal_adjustment_summary="No documentado en Goodman 14e (Cap. 63 omite monografía de telaprevir).",
        hepatic_adjustment_summary="No documentado en Goodman 14e (Cap. 63 omite monografía).",
        pregnancy_lactation_summary="No documentado en Goodman 14e (Cap. 63 omite monografía).",
        bibliographic_ref="Goodman & Gilman 14e, Apéndice II pp. 2978, 2981; Cap. 71 p. 2613 (Nota: Cap. 63 omite monografía de telaprevir)",
    ),
    # ------------------------------------------------------------------
    # CH-64: Inhibidores de proteasa VIH (4 stubs actualizados)
    # ------------------------------------------------------------------
    _drug(
        id="DRG-ATAZANAVIR",
        inn_es="Atazanavir",
        inn_en="Atazanavir",
        dcb_pt="Atazanavir",
        synonyms=["Atazanavir", "Reyataz"],
        family_id="FAM-ANTIRRETROVIRALES-IP",
        category="Inhibidor de proteasa del VIH azapéptido",
        primary_chapter_id="CH-64",
        source_pages="2337, 2351-2352, 2354-2355, 2368, 2886, 2977",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Infección por VIH-1 y VIH-2 en adultos y pacientes pediátricos >=3 meses (>=5 kg), generalmente "
            "potenciado con dosis bajas de ritonavir o cobicistat (mejor tolerancia GI y perfil lipídico más "
            "favorable que lopinavir o nelfinavir; pp. 2354-2355, 2368)."
        ),
        mechanism_of_action=(
            "Inhibidor azapéptido de la proteasa del VIH-1/VIH-2 que bloquea la escisión de poliproteínas virales "
            "impidiendo la maduración del virión; inhibidor moderado de CYP3A4 y UGT1A1 (pp. 2351-2355)."
        ),
        pk_oral_bioavailability="Absorción rápida dependiente de pH ácido (IBP/anti-H2 la reducen drásticamente); comida ligera aumenta AUC 70% (pp. 2352, 2355, 2886)",
        pk_half_life="7.9±2.9 h (6.5-7.9 h con 400 mg; ~10 h con 600 mg; pp. 2352, 2355, 2886)",
        pk_protein_binding="86% (LCR <3% del plasma; excelente penetración en líquido seminal; pp. 2352, 2355, 2886)",
        metabolism_pathway="Metabolismo hepático extenso por CYP3A4; inhibidor moderado de CYP3A4 y UGT1A1 (pp. 2351-2355, 2886)",
        elimination_route="Biliar/fecal predominante; 7% excreción renal sin cambios (puede precipitar nefrolitiasis; pp. 2352, 2355, 2886)",
        guardia_adult_dosing=(
            "Adultos (con alimentos): 300 mg VO una vez al día combinado con ritonavir 100 mg (o cobicistat 150 mg), "
            "o 400 mg VO una vez al día sin potenciador en pacientes seleccionados sin tratamiento previo (evitar IBP/anti-H2 "
            "sin ritonavir; pp. 2355, 2368)."
        ),
        renal_adjustment_summary="Excreción renal ~7%; vigilar riesgo de precipitación urinaria con nefrolitiasis/cálculos renales (p. 2355).",
        hepatic_adjustment_summary="Hepatopatía disminuye CL/F y prolonga semivida (p. 2886); hiperbilirrubinemia no conjugada frecuente por UGT1A1 sin hepatotoxicidad, aunque se notificó colestasis/colelitiasis rara (p. 2355).",
        pregnancy_lactation_summary="Potenciación con ritonavir indicada según protocolo VIH obstétrico; evitar rifampicina e IBP.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 64 pp. 2351-2355, 2368; Apéndice I p. 2886; Apéndice II p. 2977",
    ),
    _drug(
        id="DRG-LOPINAVIR",
        inn_es="Lopinavir",
        inn_en="Lopinavir",
        dcb_pt="Lopinavir",
        synonyms=["Lopinavir", "Kaletra (con ritonavir)"],
        family_id="FAM-ANTIRRETROVIRALES-IP",
        category="Inhibidor de proteasa del VIH (coformulado con ritonavir)",
        primary_chapter_id="CH-64",
        source_pages="2337, 2351-2354, 2368, 2928, 2977",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Infección por VIH-1 y VIH-2 en adultos y pacientes pediátricos >=14 días (con o sin tratamiento previo), "
            "disponible exclusivamente coformulado con dosis bajas de ritonavir como potenciador CYP3A4 (pp. 2354, 2368)."
        ),
        mechanism_of_action=(
            "Peptidomimético inhibidor de proteasa estructuralmente análogo a ritonavir pero 3-10x más potente contra "
            "VIH-1; requiere ritonavir (AUCR <=30) para inhibir su rápido metabolismo de primer paso por CYP3A4 (pp. 2354, 2928, 2977)."
        ),
        pk_oral_bioavailability="Desconocida absoluta; con ritonavir la razón plasmática es ~20:1 pese a tableta 4:1; comida grasa moderada ↑ AUC 27% (pp. 2351, 2354, 2928)",
        pk_half_life="5.3±2.5 h (5-6 h coformulado con ritonavir; autoinducción metabólica; pp. 2351, 2928)",
        pk_protein_binding="98-99% (principalmente a glucoproteína ácida α1; escasa penetración en LCR y semen; pp. 2351, 2354, 2928)",
        metabolism_pathway="Metabolismo hepático casi exclusivo por CYP3A4 (inhibido fuertemente por ritonavir en coformulación; pp. 2351, 2354)",
        elimination_route="Excreción biliar/fecal; <3% excreción renal inalterada (pp. 2351, 2928)",
        guardia_adult_dosing=(
            "Lopinavir/ritonavir adultos: 400/100 mg VO (2 tabletas) cada 12 h, o bien 800/200 mg VO (4 tabletas) cada 24 h "
            "(dosis única diaria contraindicada en pacientes con tratamiento antiviral previo; p. 2354)."
        ),
        renal_adjustment_summary="Eliminación renal <3%; no requiere ajuste por disfunción renal.",
        hepatic_adjustment_summary="Metabolismo hepático extenso por CYP3A4; precaución y vigilancia de transaminasas en hepatopatía.",
        pregnancy_lactation_summary="Aprobado desde neonatos >=14 días (solución oral contiene 42% de etanol -> incompatible con metronidazol/disulfiram; p. 2354).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 64 pp. 2351-2354, 2368; Apéndice I p. 2928; Apéndice II p. 2977",
    ),
    _drug(
        id="DRG-NELFINAVIR",
        inn_es="Nelfinavir",
        inn_en="Nelfinavir",
        dcb_pt="Nelfinavir",
        synonyms=["Nelfinavir", "Viracept"],
        family_id="FAM-ANTIRRETROVIRALES-IP",
        category="Inhibidor de proteasa del VIH antiguo (desuso)",
        primary_chapter_id="CH-64",
        source_pages="2337, 2351, 2353, 2355-2356, 2613, 2979, 2982",
        guardia_priority="low",
        guardia_clinical_indications=(
            "Inhibidor de proteasa de primera generación contra VIH-1; rara vez se utiliza actualmente debido a su "
            "menor potencia virológica (inferior a lopinavir) y mayor toxicidad/intolerancia respecto a atazanavir y "
            "darunavir. Única excepción de la clase que NO se potencia con ritonavir (pp. 2353-2356)."
        ),
        mechanism_of_action=(
            "Inhibidor competitivo de proteasa viral; a diferencia de otros IP se metaboliza por CYP2C19 (generando un "
            "metabolito activo eliminado por CYP3A4) e inhibe moderadamente a fuertemente CYP3A4 (AUCR 5.3 midazolam; pp. 2351, 2979)."
        ),
        pk_oral_bioavailability="20-80% dependiente de la formulación y alimentos (alimentos ↑ AUC 100%-200%; cuadro 64-4 p. 2351)",
        pk_half_life="3.5-5 h (con autoinducción metabólica; cuadro 64-4 p. 2351)",
        pk_protein_binding=">98% (cuadro 64-4 p. 2351)",
        metabolism_pathway="Metabolismo por CYP2C19 > CYP3A4 (metabolito principal eliminado por CYP3A4); inhibidor fuerte/moderado CYP3A4 (pp. 2351, 2979)",
        elimination_route="1-2% excreción renal del fármaco original (cuadro 64-4 p. 2351)",
        guardia_adult_dosing=None,
        renal_adjustment_summary="Eliminación renal mínima (1-2%); Cap. 64 p. 2356 omite régimen clínico por desuso.",
        hepatic_adjustment_summary="Metabolismo hepático por CYP2C19/CYP3A4; evitar en disfunción hepática significativa.",
        pregnancy_lactation_summary="Reemplazado en la clínica actual por atazanavir/darunavir potenciados (p. 2356).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 64 pp. 2351, 2353, 2356; Apéndice II pp. 2979, 2982",
    ),
    _drug(
        id="DRG-RITONAVIR",
        inn_es="Ritonavir",
        inn_en="Ritonavir",
        dcb_pt="Ritonavir",
        synonyms=["Ritonavir", "Norvir"],
        family_id="FAM-ANTIRRETROVIRALES-IP",
        category="Potenciador farmacocinético (inhibidor muy potente CYP3A4) e IP VIH",
        primary_chapter_id="CH-64",
        source_pages="208, 2337, 2351-2353, 2367, 2952, 2977-2980",
        guardia_priority="critical",
        guardia_clinical_indications=(
            "Uso clínico actual prácticamente exclusivo en dosis bajas como potenciador farmacocinético ('booster') de "
            "otros inhibidores de proteasa del VIH (atazanavir, darunavir, lopinavir) o antivirales al bloquear el "
            "metabolismo de primer paso y sistémico por CYP3A4 (pp. 2352-2353, 2367)."
        ),
        mechanism_of_action=(
            "Peptidomimético inhibidor de proteasa del VIH-1/VIH-2 y uno de los inhibidores más potentes conocidos "
            "de CYP3A4 (inhibición mixta, competitiva e irreversible que persiste 2-3 días tras suspenderlo); inhibidor "
            "débil de CYP2D6 e inductor moderado de CYP3A4/CYP2C19 y UGT (pp. 2351-2353, 2367)."
        ),
        pk_oral_bioavailability="Absorción >60% (absoluta desconocida; alimentos aumentan AUC cápsulas 13-15%; pp. 2351, 2952)",
        pk_half_life="3-5 h dosis única; 2.1±0.8 h en dosis múltiple por autoinducción (pp. 2351, 2952)",
        pk_protein_binding="98-99% (pp. 2351, 2952)",
        metabolism_pathway="Metabolismo hepático extenso por CYP3A4 > CYP2D6 (autoinducción); inhibidor potentísimo de CYP3A4 (AUCR 26.4 midazolam, 49.1 vardenafil, 25.9 atazanavir) e inductor de CYP2C19 (AUCR 0.16 voriconazol; pp. 2351-2353, 2977-2980)",
        elimination_route="3.5±1.8% excreción renal inalterada (eliminación hepática predominante; pp. 2351, 2952)",
        guardia_adult_dosing=(
            "Como potenciador farmacocinético de otros IP: 100-200 mg VO una o dos veces al día (ej. atazanavir 300 mg + "
            "ritonavir 100 mg c/24 h; lopinavir/ritonavir 400/100 mg c/12 h). Dosis antirretroviral aislada histórica "
            "(rara vez tolerada): 600 mg VO c/12 h con alimentos (pp. 2352-2354)."
        ),
        renal_adjustment_summary="Eliminación renal 3.5%; no requiere ajuste específico en insuficiencia renal.",
        hepatic_adjustment_summary=(
            "CL/F ligeramente reducida en daño hepático moderado (p. 2952). Precaución extrema con inductores PXR "
            "(rifampicina, efavirenz) porque inducen CYP3A4 aumentando metabolitos reactivos hepatotóxicos de ritonavir (cap. 05 p. 208)."
        ),
        pregnancy_lactation_summary="Reduce ~40% el AUC de etinilestradiol: exigir anticoncepción alternativa (p. 2353). Cápsulas y solución oral contienen alcohol (incompatible con metronidazol/disulfiram).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 05 p. 208; Cap. 64 pp. 2351-2354, 2367; Apéndice I p. 2952; Apéndice II pp. 2977-2980",
    ),
    # ------------------------------------------------------------------
    # CH-65: Antituberculosos de primera línea (1 stub + 3 nuevos)
    # ------------------------------------------------------------------
    _drug(
        id="DRG-RIFAMPICINA",
        inn_es="Rifampicina",
        inn_en="Rifampin",
        dcb_pt="Rifampicina",
        synonyms=["Rifampicin", "Rifampin", "Rimactan"],
        family_id="FAM-ANTITUBERCULOSOS",
        category="Rifamicina bactericida / inductor potente CYP, UGT, P-gp e inhibidor OATP1B",
        primary_chapter_id="CH-65",
        source_pages="208, 2376, 2379-2382, 2401-2408, 2951-2952, 2977-2980",
        guardia_priority="critical",
        guardia_clinical_indications=(
            "Pilar de primera línea en tuberculosis pulmonar y extrapulmonar activa (combinada con INH, PZA, EMB) "
            "e infección tuberculosa latente; profilaxis de enfermedad meningocócica y meningitis por H. influenzae; "
            "brucelosis; endocarditis estafilocócica/osteomielitis sobre material protésico (pp. 2381, 2401-2408)."
        ),
        mechanism_of_action=(
            "Rifamicina semisintética que se une a la subunidad β de la RNA polimerasa dependiente de DNA bacteriana "
            "(rpoB) suprimiendo el inicio de la transcripción de RNA; además activa el receptor nuclear PXR induciendo "
            "masivamente enzimas CYP, UGT y glucoproteína P, e inhibe transportadores OATP1B de forma aguda (pp. 2376, 2380-2382)."
        ),
        pk_oral_bioavailability="68% (administrar 1 h antes o 2 h después de comidas; autoinducción reduce AUC 38%; pp. 2380-2381, 2951)",
        pk_half_life="3.5±0.8 h (2-5 h; cae a 1.7±0.5 h con dosis repetidas por autoinducción; pp. 2380, 2951)",
        pk_protein_binding="85% (60-90%; penetra bien tejidos y lesiones pulmonares, SNC 5-10% sin inflamación; pp. 2380, 2951)",
        metabolism_pathway="Desacetilación por β-esterasas/colinesterasas microsómicas a metabolito desacetil activo (NO es sustrato CYP3A); INDUCTOR MUY POTENTE vía PXR de CYP3A/2C9/2C19/2B6, UGT y P-gp (AUCR budesonida 0.003, omeprazol 0.07) e inhibidor agudo OATP1B (pp. 2380-2382, 2977-2980)",
        elimination_route="Excreción biliar/fecal predominante; 7±3% excreción renal inalterada (pp. 2380, 2951)",
        guardia_adult_dosing=(
            "Tuberculosis activa o latente en adultos: 10 mg/kg/día (dosis estándar 600 mg VO una vez al día, al menos "
            "1 h antes o 2 h después de comidas; p. 2381, 2401-2402)."
        ),
        renal_adjustment_summary="Eliminación biliar predominante; sin ajuste con dosis de 300-600 mg salvo vigilancia a dosis elevadas >900 mg (p. 2952).",
        hepatic_adjustment_summary="Mayor incidencia de hepatotoxicidad (colestasis/DILI) en hepatopatía crónica, alcoholismo y ancianos; t1/2 prolongada en hepatopatía crónica (pp. 2381, 2951).",
        pregnancy_lactation_summary=(
            "Atraviesa la placenta y su eliminación disminuye ligeramente, pero sigue considerándose tratamiento preferido "
            "de la tuberculosis en el embarazo (p. 2381). Reduce eficacia de anticonceptivos hormonales (p. 2408)."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 05 p. 208; Cap. 65 pp. 2376-2382, 2401-2408; Apéndice I pp. 2951-2952; Apéndice II pp. 2977-2980",
    ),
    _drug(
        id="DRG-ISONIACIDA",
        inn_es="Isoniazida",
        inn_en="Isoniazid",
        dcb_pt="Isoniazida",
        synonyms=["Isoniazid", "INH", "Hidrazida del ácido isonicotínico"],
        family_id="FAM-ANTITUBERCULOSOS",
        category="Antituberculoso bactericida de primera línea / inhibidor CYP2C19-3A",
        primary_chapter_id="CH-65",
        source_pages="2379, 2383-2388, 2401-2402, 2408, 2923",
        guardia_priority="critical",
        guardia_clinical_indications=(
            "Fármaco fundamental de primera línea en tuberculosis activa (en combinación) e infección tuberculosa latente "
            "(monoterapia 6-9 meses o combinada con rifamicinas) e infecciones por M. kansasii (pp. 2383-2386, 2401-2408)."
        ),
        mechanism_of_action=(
            "Profármaco activado dentro del bacilo por catalasa-peroxidasa KatG a radical nicotinoilo, formando aductos "
            "con NAD+ y NADP+ que inhiben InhA/KasA (síntesis de ácido micólico de pared celular) y la DHFR "
            "micobacteriana (síntesis de ácidos nucleicos; p. 2384)."
        ),
        pk_oral_bioavailability="~100% con dosis de 300 mg (alimentos disminuyen absorción; pp. 2385, 2923)",
        pk_half_life="Acetiladores rápidos (RA): 1.1±0.1 h; acetiladores lentos (SA): 3.1±1.1 h (polimorfismo NAT2 explica ~88% de variabilidad; pp. 2385, 2923)",
        pk_protein_binding="~0% (casi 10% en cap. 65 p. 2385; p. 2923)",
        metabolism_pathway="N-acetilación hepática polimórfica vía NAT2 a acetilisoniazida/acetilhidrazina (metabolitos hepatotóxicos vía CYP2E1); INHIBIDOR POTENTE CYP2C19 y CYP3A e inductor débil CYP2E1 (pp. 2385-2388)",
        elimination_route="75-95% excreción urinaria en 24 h como acetilisoniazida y ácido isonicotínico (7% inalterada en RA vs 29% en SA; pp. 2385, 2923)",
        guardia_adult_dosing=(
            "Tuberculosis activa y latente en adultos: 5 mg/kg/día (máximo 300 mg VO o parenteral cada 24 h). "
            "Asociar piridoxina (vitamina B6) 10-50 mg/día en pacientes con riesgo de neuropatía. Intoxicación grave "
            "(>=30 mg/kg): piridoxina IV gramo a gramo (o 70 mg/kg si dosis desconocida; pp. 2386-2387, 2401-2402)."
        ),
        renal_adjustment_summary="Insuficiencia renal predispone a neuropatía periférica (administrar piridoxina profiláctica; dosis estándar suele mantenerse salvo fallo avanzado en acetiladores lentos; p. 2402, 2923).",
        hepatic_adjustment_summary="Hepatotoxicidad grave (~0.1%, mayor >60 años y a las 4-8 semanas; elevaciones transitorias frecuentes); suspender de inmediato ante hepatitis sintomática o elevación marcada (pp. 2386, 2408).",
        pregnancy_lactation_summary="Usada en tuberculosis durante el embarazo añadiendo obligatoriamente suplementación profiláctica con piridoxina (10-50 mg/día; p. 2402).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 65 pp. 2379, 2383-2388, 2401-2402, 2408; Apéndice I p. 2923",
    ),
    _drug(
        id="DRG-ETAMBUTOL",
        inn_es="Etambutol",
        inn_en="Ethambutol",
        dcb_pt="Etambutol",
        synonyms=["Ethambutol", "Myambutol"],
        family_id="FAM-ANTITUBERCULOSOS",
        category="Antituberculoso bacteriostático inhibidor de pared micobacteriana",
        primary_chapter_id="CH-65",
        source_pages="2379, 2388-2389, 2402, 2409, 2911",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Componente protector de primera línea en fase inicial de tuberculosis activa (protege contra selección "
            "de resistencia hasta confirmar sensibilidad a isoniazida), infección por MAC diseminado y M. kansasii "
            "(pp. 2388-2389, 2402, 2409)."
        ),
        mechanism_of_action=(
            "Dextroisómero hidrosoluble que inhibe las arabinosiltransferasas III (codificadas por embB), bloqueando la "
            "incorporación de arabinosa al arabinogalactano y alterando el ensamble de la pared celular micobacteriana (p. 2388)."
        ),
        pk_oral_bioavailability="77±8% (~80%; pp. 2389, 2911)",
        pk_half_life="3.1±0.4 h (descenso biexponencial: 3 h en primeras 12 h y 9 h entre 12-24 h por redistribución; pp. 2389, 2911)",
        pk_protein_binding="6 a 30% (10-40% en cap. 65; pp. 2389, 2911)",
        metabolism_pathway="~20% oxidado por aldehído deshidrogenasa a metabolitos aldehído/ácido dicarboxílico (p. 2389)",
        elimination_route="79±3% (~80%) excreción renal inalterada sin metabolismo; requiere ajuste renal obligatorio (pp. 2389, 2911)",
        guardia_adult_dosing=(
            "Tuberculosis activa y micobacterias susceptibles en adultos: 15-25 mg/kg VO cada 24 h (15 mg/kg/día "
            "recomendado en TB sensible por menor incidencia de neuritis óptica <1%, frente a 5% con 25 mg/kg/día; pp. 2389, 2402)."
        ),
        renal_adjustment_summary="En insuficiencia renal (incluida hemodiálisis): administrar 15-25 mg/kg TRES VECES POR SEMANA en lugar de diariamente para evitar acumulación (>10 mcg/mL causan toxicidad ocular; pp. 2389, 2409, 2911).",
        hepatic_adjustment_summary="No requiere ajuste específico por disfunción hepática.",
        pregnancy_lactation_summary="Utilizado en esquemas combinados antituberculosos; en niños <5 años usar con extrema cautela por imposibilidad de evaluar agudeza visual y discriminación rojo-verde (p. 2402).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 65 pp. 2379, 2388-2389, 2402, 2409; Apéndice I p. 2911",
    ),
    _drug(
        id="DRG-PIRAZINAMIDA",
        inn_es="Pirazinamida",
        inn_en="Pyrazinamide",
        dcb_pt="Pirazinamida",
        synonyms=["Pyrazinamide", "PZA"],
        family_id="FAM-ANTITUBERCULOSOS",
        category="Antituberculoso esterilizante de primera línea (pH ácido)",
        primary_chapter_id="CH-65",
        source_pages="2379, 2382-2383, 2402, 2408-2409, 2942",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Fase intensiva (primeros 2 meses) de tuberculosis activa sensible: permite acortar la duración total "
            "del tratamiento de 9-12 meses a 6 meses en sinergia con isoniazida y rifampicina (sin actividad frente a "
            "M. bovis; pp. 2383, 2402, 2408)."
        ),
        mechanism_of_action=(
            "Análogo sintético de nicotinamida activo solo en medio ácido (fagosoma) donde la pirazinamidasa bacteriana "
            "(pncA) lo desamina a ácido pirazinoico (POA-), el cual bloquea PanD (síntesis de CoA) e induce su "
            "degradación por ClpC1-ClpP además de bloquear RpsA (pp. 2382-2383)."
        ),
        pk_oral_bioavailability=">90% (absorción rápida ~70% recuperada entre fármaco y metabolitos; pp. 2383, 2942)",
        pk_half_life="6 h (intervalo 2-23 h; prolongada en insuficiencia renal; pp. 2383, 2942)",
        pk_protein_binding="10% (p. 2942)",
        metabolism_pathway="Hidrólisis hepática por desamidasa microsómica a ácido 2-pirazinoico (activo) e hidroxilación a 5-hidroxi-POA (pp. 2383, 2942)",
        elimination_route="Excreción renal de metabolitos (4-14% fármaco inalterado y 37±5% como ácido pirazinoico; inhibe secreción renal de urato; pp. 2383, 2942)",
        guardia_adult_dosing=(
            "Fase intensiva de tuberculosis activa en adultos: 15-30 mg/kg/día VO (máximo 2 g/día; p. 2402; también "
            "citado 25-35 mg/kg/día en p. 2383) una vez al día durante los 2 primeros meses."
        ),
        renal_adjustment_summary="Eliminación reducida en insuficiencia renal: reducir frecuencia a 3 veces por semana si la TFG es baja y readministrar después de cada sesión de hemodiálisis (pp. 2383, 2408).",
        hepatic_adjustment_summary="EVITAR en pacientes con disfunción hepática de base; vigilar PFH antes y durante el tratamiento y suspender ante daño hepático significativo (p. 2383).",
        pregnancy_lactation_summary="Aunque la OMS recomienda su uso sistemático en embarazo, en EE. UU. no está aprobada durante la gestación por datos insuficientes de teratogenicidad (p. 2383).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 65 pp. 2379, 2382-2383, 2402, 2408-2409; Apéndice I p. 2942",
    ),
    # ------------------------------------------------------------------
    # CH-67: Nitroimidazoles (1 stub actualizado)
    # ------------------------------------------------------------------
    _drug(
        id="DRG-TINIDAZOL",
        inn_es="Tinidazol",
        inn_en="Tinidazole",
        dcb_pt="Tinidazol",
        synonyms=["Tinidazole", "Tindamax", "Fasigyn"],
        family_id="FAM-NITROIMIDAZOLES",
        category="Antiprotozoario y antibacteriano 5-nitroimidazol",
        primary_chapter_id="CH-67",
        source_pages="2455-2456, 2465-2467, 2474-2475",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Primera línea en giardiasis (dosis única) y tricomoniasis (incluyendo cepas con falla al metronidazol); "
            "colitis amebiana y absceso hepático amebiano (siempre seguido de un amebicida luminal; pp. 2466-2467, 2474-2475)."
        ),
        mechanism_of_action=(
            "Profármaco 5-nitroimidazol estrechamente relacionado con metronidazol que se activa por reducción de su "
            "grupo nitro mediante sistemas de ferredoxina/PFOR de anaerobios y protozoarios carentes de mitocondrias, "
            "generando radicales nitroaniónicos citotóxicos que dañan el DNA (pp. 2465-2466)."
        ),
        pk_oral_bioavailability="Excelente absorción oral tras ingestión (datos específicos tabulados para metronidazol en Apéndice I; p. 2466)",
        pk_half_life="Semivida plasmática más prolongada que la de metronidazol (~8 h para metronidazol; p. 2466)",
        pk_protein_binding="Baja unión a proteínas plasmáticas (clase <20%; p. 2466)",
        metabolism_pathway="Metabolismo oxidativo hepático inducible por rifampicina/fenobarbital/prednisona e inhibido por cimetidina (clase nitroimidazoles; p. 2466)",
        elimination_route="Metabólica hepática y excreción urinaria de metabolitos y fármaco original (clase p. 2466)",
        guardia_adult_dosing=(
            "Tricomoniasis y giardiasis en adultos: 2 g VO en dosis única (mejor tolerado y t1/2 más larga que "
            "metronidazol; tratar también a la pareja en tricomoniasis; pp. 2466-2467, 2475). En amebiasis invasora "
            "se emplean ciclos cortos seguidos siempre de amebicida luminal (pp. 2466, 2474)."
        ),
        renal_adjustment_summary="No requiere reducción rutinaria en disfunción renal leve-moderada.",
        hepatic_adjustment_summary="Reducir la dosis en pacientes con enfermedad hepática grave (clase nitroimidazoles p. 2467).",
        pregnancy_lactation_summary="En general no se aconseja el uso durante el primer trimestre del embarazo (en giardiasis gestacional puede preferirse paromomicina; pp. 2467, 2474).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 67 pp. 2455-2456, 2465-2467, 2474-2475",
    ),
    # ------------------------------------------------------------------
    # CH-68: Antihelmínticos (3 nuevos)
    # ------------------------------------------------------------------
    _drug(
        id="DRG-ALBENDAZOL",
        inn_es="Albendazol",
        inn_en="Albendazole",
        dcb_pt="Albendazol",
        synonyms=["Albendazole", "Eskazole", "Zentel"],
        family_id="FAM-ANTIHELMINTICOS",
        category="Antihelmíntico carbamato de benzimidazol de amplio espectro",
        primary_chapter_id="CH-68",
        source_pages="2252, 2485-2488, 2498, 2882",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Helmintiasis intestinales (Ascaris, Trichuris, Enterobius, uncinarias), fármaco de elección en "
            "neurocisticercosis (Taenia solium), hidatidosis quística (Echinococcus granulosus) y alveolar, larva "
            "migratoria cutánea, toxocariosis, microsporidiosis intestinal en VIH y Capillaria philippinensis (pp. 2486-2487, 2498)."
        ),
        mechanism_of_action=(
            "Su metabolito activo sulfóxido de albendazol inhibe selectivamente la polimerización de la β-tubulina "
            "del parásito provocando pérdida de microtúbulos citoplasmáticos, agotamiento de glucógeno y muerte "
            "helmíntica; también activo frente a microsporidios (pp. 2252, 2485-2486)."
        ),
        pk_oral_bioavailability="Errática y baja en ayuno, aumenta hasta 5 veces con comidas ricas en grasas (el jugo de toronja multiplica Cmax por 3.2 y reduce t1/2 en 46%; pp. 2485-2486)",
        pk_half_life="Albendazol ~1.5 h; metabolito activo sulfóxido 8 h (intervalo 4-15 h; más corta en niños; pp. 2486, 2882)",
        pk_protein_binding="70% (sulfóxido de albendazol; penetra quistes hidatídicos ~20% de plasma; pp. 2486, 2882)",
        metabolism_pathway="Primer paso rápido por CYP3A4 intestinal/hepático y FMO a sulfóxido de albendazol (+) y (−) activo; sulfona inactiva posterior; autoinducción (pp. 2485-2486, 2882)",
        elimination_route="Metabolitos excretados principalmente por la orina (<1% sin cambios; pp. 2486, 2882)",
        guardia_adult_dosing=(
            "Nematodos intestinales (ascariosis, enterobiosis, anquilostomiasis, tricuriosis): 400 mg VO dosis única "
            "(ciclo de 3 días en T. trichiura, uncinarias o estrongiloidiosis). Neurocisticercosis: 400 mg VO c/12 h "
            "con comidas x 8-30 días (con glucocorticoides). Hidatidosis quística: 400 mg VO c/12 h x 1-6 meses. "
            "Capillaria/microsporidios: 400 mg VO c/24 h (pp. 2486-2487)."
        ),
        renal_adjustment_summary="Uso corto no requiere ajuste; precaución si disfunción renal extrema en ciclos prolongados.",
        hepatic_adjustment_summary="NO se recomienda en pacientes con cirrosis; vigilar transaminasas y recuentos hemáticos durante tratamientos prolongados (p. 2487).",
        pregnancy_lactation_summary="Evitar durante el primer trimestre del embarazo (OMS avala 2.º-3.º trimestre en zonas endémicas por anemia ferropénica); sin riesgo demostrado en lactancia ni niños >12 meses (200 mg 12-24 m; pp. 2487-2488).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 p. 2252; Cap. 68 pp. 2485-2488, 2498; Apéndice I p. 2882",
    ),
    _drug(
        id="DRG-MEBENDAZOL",
        inn_es="Mebendazol",
        inn_en="Mebendazole",
        dcb_pt="Mebendazol",
        synonyms=["Mebendazole", "Vermox"],
        family_id="FAM-ANTIHELMINTICOS",
        category="Antihelmíntico benzimidazol luminal",
        primary_chapter_id="CH-68",
        source_pages="2467, 2485, 2487-2488, 2498",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Infecciones por nematodos gastrointestinales luminales: enterobiosis (oxiuros), ascariosis, tricuriosis y "
            "anquilostomiasis (baja absorción sistémica limita su eficacia en helmintos tisulares frente a albendazol; pp. 2485, 2487)."
        ),
        mechanism_of_action=(
            "Benzimidazol poco absorbible cuya molécula original (no sus metabolitos) inhibe la β-tubulina del "
            "nematodo intestinal provocando degeneración microtúbular y parálisis/expulsión luminal (pp. 2485, 2498)."
        ),
        pk_oral_bioavailability="22% (baja biodisponibilidad sistémica por mala absorción y rápido metabolismo de primer paso intestinal/hepático; p. 2485)",
        pk_half_life="No tabulado en Apéndice I de Goodman 14e",
        pk_protein_binding="~95% de la pequeña fracción absorbida (p. 2485)",
        metabolism_pathway="Amplio metabolismo de primer paso por CYP hepático e intestinal (cimetidina aumenta sus niveles plasmáticos; p. 2485)",
        elimination_route="Excreción biliar de conjugados y metabolitos y fecal directa del fármaco no absorbido; muy escaso en orina (p. 2485)",
        guardia_adult_dosing=(
            "Enterobiosis: 100 mg VO dosis única y repetir una segunda dosis de 100 mg a las 2 semanas. Ascariosis, "
            "tricuriosis y anquilostomiasis: 100 mg VO cada 12 h por 3 días consecutivos (o 500 mg VO dosis única; "
            "repetir ciclo a las 3 semanas si no hay curación; p. 2487)."
        ),
        renal_adjustment_summary="No requiere ajuste en disfunción renal por escasa excreción urinaria.",
        hepatic_adjustment_summary="Metabolismo hepático extenso; precaución solo en hepatopatía grave con ciclos prolongados.",
        pregnancy_lactation_summary="Evitar en el primer trimestre del embarazo (OMS avala 2.º-3.º trimestre en zonas de alta prevalencia); compatible con lactancia materna (pp. 2487-2488).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 67 p. 2467; Cap. 68 pp. 2485, 2487-2488, 2498",
    ),
    _drug(
        id="DRG-IVERMECTINA",
        inn_es="Ivermectina",
        inn_en="Ivermectin",
        dcb_pt="Ivermectina",
        synonyms=["Ivermectin", "Stromectol", "Mectizan"],
        family_id="FAM-ANTIHELMINTICOS",
        category="Antihelmíntico lactona macrocíclica semisintética (avermectina)",
        primary_chapter_id="CH-68",
        source_pages="2489-2491, 2498, 2925",
        guardia_priority="critical",
        guardia_clinical_indications=(
            "Fármaco de elección en oncocercosis, estrongiloidiosis humana (más eficaz que albendazol), larva "
            "migratoria cutánea, escabiosis (sarna común y costrosa), pediculosis (loción al 0.2%) y control de "
            "filariosis linfática (en combinación con albendazol y DEC; pp. 2490-2491)."
        ),
        mechanism_of_action=(
            "Activa los conductos de Cl- regulados por glutamato exclusivos de invertebrados (y receptores GABA con "
            "afinidad ~100x mayor que en mamíferos), induciendo hiperpolarización neuronal/muscular y parálisis tónica "
            "de nematodos y artrópodos (p. 2490)."
        ),
        pk_oral_bioavailability="Absorción oral con Tmáx 4.7±0.5 h (4-5 h; alta liposolubilidad; pp. 2490, 2925)",
        pk_half_life="56.5±7.5 h (~57 h en adultos; CL/F 1-2 L/h o 2.06±0.81 mL/min/kg; pp. 2490, 2925)",
        pk_protein_binding="93.1±0.2% (~93%; la glucoproteína P [ABCB1/MDR1] bloquea el paso por BHE; pp. 2490, 2925)",
        metabolism_pathway="Metabolismo hepático extenso por CYP3A4 (p. 2490)",
        elimination_route="Excreción biliar/fecal; prácticamente nula excreción urinaria (<1%, ni inalterada ni conjugada; pp. 2490, 2925)",
        guardia_adult_dosing=(
            "Oncocercosis: 150-200 mcg/kg VO dosis única cada 6-12 meses. Estrongiloidiosis: 150-200 mcg/kg VO dosis "
            "única (o combinada con albendazol 400 mg). Larva migratoria cutánea: 200 mcg/kg VO dosis única. "
            "Escabiosis no complicada: 200 mcg/kg VO (2 dosis separadas 1-2 semanas). Escabiosis costrosa: 7 dosis "
            "de 200 mcg/kg con alimentos en días 1, 2, 8, 9, 15, 22 y 29 (pp. 2490-2491)."
        ),
        renal_adjustment_summary="Eliminación prácticamente no renal (<1% en orina); no requiere ajuste en disfunción renal (p. 2490).",
        hepatic_adjustment_summary="Metabolismo hepático amplio por CYP3A4 y excreción biliar; vigilar en insuficiencia hepática grave.",
        pregnancy_lactation_summary="Seguridad incierta en embarazo y en niños <15 kg (o <5 años en oncocercosis; pp. 2490, 2498). Neurotoxicidad grave si hay mutaciones ABCB1/MDR1 o hipermicrofilaremia Loa loa >=30 000 mf/mL (p. 2491).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 68 pp. 2489-2491, 2498; Apéndice I p. 2925",
    ),
    # ------------------------------------------------------------------
    # CH-70 & CH-71: Citotóxicos, antimetabolitos e inhibidores oncológicos (6 stubs actualizados)
    # ------------------------------------------------------------------
    _drug(
        id="DRG-CICLOFOSFAMIDA",
        inn_es="Ciclofosfamida",
        inn_en="Cyclophosphamide",
        dcb_pt="Ciclofosfamida",
        synonyms=["Cyclophosphamide", "Cytoxan", "Endoxan"],
        family_id="FAM-ALQUILANTES-ONCO",
        category="Alquilante mostaza nitrogenada oxazafosforina / inmunosupresor",
        primary_chapter_id="CH-70",
        source_pages="2520, 2523-2526, 2574-2575, 2591, 2894-2895",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Linfomas (Hodgkin, no Hodgkin, Burkitt), leucemias agudas y crónicas, mieloma múltiple, cáncer de mama "
            "(esquemas AC) y ovario, neuroblastoma, sarcoma; enfermedades autoinmunitarias graves (granulomatosis con "
            "poliangeítis/Wegener, síndrome nefrótico, vasculitis/AR refractaria; pp. 2525, 2574-2575)."
        ),
        mechanism_of_action=(
            "Profármaco activado por CYP2C9/CYP hepático a 4-hidroxiciclofosfamida y aldofosfamida, la cual se escinde "
            "espontáneamente en las células liberando mostaza fosforamida (agente alquilante bifuncional del DNA) y "
            "acroleína (responsable de urotóxicidad; pp. 2520, 2524-2525, 2895)."
        ),
        pk_oral_bioavailability="74±22% (buena absorción oral; Tmáx ~1 h; pp. 2525, 2894)",
        pk_half_life="7.5±4.0 h (~7 h; mostaza fosforamida ~9 h; pp. 2525, 2894-2895)",
        pk_protein_binding="13% (p. 2894)",
        metabolism_pathway="Activación hepática saturable por CYP2C9/CYP hacia 4-hidroxiciclofosfamida (oxidable a metabolitos inactivos por aldehído oxidasa) y aldofosfamida; autoinducción (pp. 2525, 2895)",
        elimination_route="Metabolismo hepático predominante; 6.5±4.3% excreción renal inalterada (pp. 2525, 2894)",
        guardia_adult_dosing=None,
        renal_adjustment_summary="Puede emplearse a dosis completas en disfunción renal por eliminación hepática predominante (vigilar hidratación/eliminación de acroleína; pp. 2525, 2575).",
        hepatic_adjustment_summary="Los pacientes con disfunción hepática significativa deben recibir dosis reducidas (pp. 2525, 2575).",
        pregnancy_lactation_summary="Teratógena; causa amenorrea prematura/menopausia a menudo permanente y azoospermia irreversible, además de leucemia secundaria (pp. 2524-2525).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 70 pp. 2520, 2523-2526, 2574-2575; Cap. 71 p. 2591; Apéndice I pp. 2894-2895",
    ),
    _drug(
        id="DRG-MERCAPTOPURINA",
        inn_es="Mercaptopurina",
        inn_en="Mercaptopurine",
        dcb_pt="Mercaptopurina",
        synonyms=["6-Mercaptopurina", "6-MP", "Purinethol"],
        family_id="FAM-ANTIMETABOLITOS-ONCO",
        category="Antimetabolito análogo de 6-tiopurina",
        primary_chapter_id="CH-70",
        source_pages="2092-2094, 2548-2549, 2578, 2930-2931",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Tratamiento de mantenimiento de leucemia linfocítica aguda (ALL, sinérgico con metotrexato) y leucemia "
            "mielógena aguda; mantenimiento de remisión en enfermedad inflamatoria intestinal (enfermedad de Crohn "
            "y colitis ulcerosa dependientes de esteroides; cap. 55 p. 2093; cap. 70 pp. 2548-2549, 2578)."
        ),
        mechanism_of_action=(
            "Análogo de hipoxantina convertido por HGPRT en ribonucleótido 6-tio-IMP (y 6-tioguanina), inhibiendo el "
            "primer paso de novo de biosíntesis de purinas e incorporándose como nucleótido falso al DNA causando "
            "roturas de cadena (pp. 2548-2549)."
        ),
        pk_oral_bioavailability="12±7% (10-50%, primer paso hepático extenso por XO; sube a 60% con alopurinol; alimentos y antibióticos orales la reducen; pp. 2549, 2930-2931)",
        pk_half_life="0.90±0.37 h (~50 min IV; PO ~2.4 h; pp. 2549, 2930-2931)",
        pk_protein_binding="19% (baja distribución cerebral por transporte de salida en BHE; pp. 2549, 2930)",
        metabolism_pathway="Tres vías competitivas: HGPRT (activación), xantina oxidasa (ácido 6-tioúrico inactivo) y TPMT polimórfica (metilación); p. 2549",
        elimination_route="Metabólica en hígado/eritrocitos; 22±12% excreción urinaria (pp. 2549, 2930)",
        guardia_adult_dosing=(
            "Enfermedad de Crohn / colitis ulcerosa: 1.5-2 mg/kg/día VO (cap. 55 p. 2093). En ALL: dosis oral diaria "
            "ajustada según recuentos de leucocitos y plaquetas (cap. 70 p. 2549). REDUCIR dosis oral en 75% si se "
            "coadministra alopurinol (no requiere ajuste por vía IV; p. 2549) y evaluar polimorfismo TPMT."
        ),
        renal_adjustment_summary="Vigilar acumulación en disfunción renal avanzada; toxicidad dominada por TPMT y xantina oxidasa.",
        hepatic_adjustment_summary="Ictericia y elevación de enzimas hepáticas hasta en 30% de adultos (reversible al suspender; hepatitis colestásica infrecuente; p. 2549).",
        pregnancy_lactation_summary="Teratógena durante el primer trimestre del embarazo; asociada a carcinoma espinocelular y AML tras uso crónico en Crohn (p. 2549; cap. 55 p. 2094).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 55 pp. 2092-2094; Cap. 70 pp. 2548-2549, 2578; Apéndice I pp. 2930-2931",
    ),
    _drug(
        id="DRG-METOTREXATO",
        inn_es="Metotrexato",
        inn_en="Methotrexate",
        dcb_pt="Metotrexato",
        synonyms=["Methotrexate", "MTX", "Ametopterina"],
        family_id="FAM-ANTIMETABOLITOS-ONCO",
        category="Antimetabolito antifolato inhibidor de DHFR / DMARD",
        primary_chapter_id="CH-70",
        source_pages="1829, 2094-2095, 2538-2540, 2577, 2933",
        guardia_priority="critical",
        guardia_clinical_indications=(
            "ALL infantil, linfoma de Burkitt/SNC, coriocarcinoma y tumores trofoblásticos, sarcoma osteógeno "
            "(dosis altas + leucovorina), cáncer de mama/cabeza y cuello/vejiga/ovario; artritis reumatoide, psoriasis "
            "grave, enfermedad de Crohn, EICH y terminación de embarazo temprano con prostaglandina (pp. 2539-2540; cap. 48 p. 1829; cap. 55 p. 2094)."
        ),
        mechanism_of_action=(
            "Análogo del ácido fólico que inhibe potentemente la dihidrofolato reductasa (DHFR) agotando tetrahidrofolatos "
            "necesarios para síntesis de timidilato y purinas; poliglutamación intracelular retiene el fármaco por "
            "semanas/meses inhibiendo directamente timidilato sintasa y AICAR transformilasa (pp. 2538-2539)."
        ),
        pk_oral_bioavailability="70±27% (<25 mg/m2 buena absorción; baja hasta 20% con dosis >80 mg/m2 por absorción saturable -> usar IV/SC; pp. 2538, 2933)",
        pk_half_life="7.2±2.1 h (cinética trifásica: 2-3 h eliminación renal y terminal 8-10 h hasta 52 h; pp. 2538, 2933)",
        pk_protein_binding="46±11% (~50% desplazable por salicilatos, sulfonamidas, fenitoína, tetraciclinas; pp. 2538, 2933)",
        metabolism_pathway="Metabolismo escaso en dosis bajas; a dosis altas genera 7-hidroxi-MTX (nefrotóxico); poliglutamación intracelular prolongada (pp. 2538, 2933)",
        elimination_route="81±9% (hasta 90%) excreción renal inalterada por filtración glomerular y secreción tubular activa (OATs); p. 2538, 2933",
        guardia_adult_dosing=(
            "Enfermedad de Crohn: inducción 12.5-25 mg/semana SC y mantenimiento 15-25 mg SC una vez por semana (junto "
            "con ácido fólico 1 mg/día; cap. 55 p. 2094). Terminación médica del embarazo: 50 mg/m2 IM u oral con "
            "prostaglandina (cap. 48 p. 1829). En indicaciones oncológicas/AR/psoriasis los esquemas dependen de protocolo; "
            "dosis altas exigen hidratación intensiva, alcalinización urinaria y rescate con ácido folínico (pp. 2539-2540)."
        ),
        renal_adjustment_summary=(
            "Ajustar dosis proporcionalmente a cualquier descenso de CLcr y evitar regímenes de dosis altas. Evitar en "
            "derrames pleurales o ascitis (tercer espacio libera MTX lentamente con mielosupresión grave). Hemodiálisis "
            "intermitente es ineficaz; glucarpidasa reduce MTX >=99% en 5-15 min en toxicidad renal grave (pp. 2538-2540)."
        ),
        hepatic_adjustment_summary="Retención prolongada de poliglutamatos en hígado; dosis bajas prolongadas (psoriasis) pueden causar fibrosis/cirrosis hepática (pp. 2538, 2540).",
        pregnancy_lactation_summary="Potente abortivo y teratógeno; defectos en ovogénesis/espermatogénesis; estrictamente contraindicado en embarazo deseado (pp. 2539-2540).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 48 p. 1829; Cap. 55 p. 2094; Cap. 70 pp. 2538-2540, 2577; Apéndice I p. 2933",
    ),
    _drug(
        id="DRG-VENETOCLAX",
        inn_es="Venetoclax",
        inn_en="Venetoclax",
        dcb_pt="Venetoclax",
        synonyms=["Venetoclax", "Venclexta"],
        family_id=None,
        category="Antineoplásico mimético BH3 inhibidor selectivo de BCL-2",
        primary_chapter_id="CH-71",
        source_pages="2639-2640, 2647, 2966, 2978, 2982",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Leucemia linfocítica crónica (CLL, incluyendo deleción 17p de mal pronóstico) y linfoma linfocítico pequeño "
            "(SLL); leucemia mieloide aguda (AML) recién diagnosticada en adultos >=75 años o no aptos para quimioterapia "
            "intensiva (combinado con azacitidina, decitabina o citarabina en dosis bajas; pp. 2640, 2647)."
        ),
        mechanism_of_action=(
            "Primer mimético selectivo de BH3 inhibidor de BCL-2 (IC50 <0.01 nM): bloquea la unión de BCL-2 a "
            "proteínas proapoptóticas BAX/BAK y BIM/BID/BAD, restableciendo la permeabilización mitocondrial, liberación "
            "de citocromo c y apoptosis de células neoplásicas (p. 2639)."
        ),
        pk_oral_bioavailability="Administración con comida baja en grasas ↑ exposición 3.4x y comida rica en grasas ↑ 5.1-5.3x frente a ayuno (pp. 2640, 2966)",
        pk_half_life="26 h (18-26 h; Tmáx 5-8 h con alimentos; pp. 2640, 2966)",
        pk_protein_binding=">99.9% (p. 2966)",
        metabolism_pathway="Metabolismo hepático extenso por CYP3A4/5 a metabolito M27 inactivo (también metabolizado por CYP3A4/5; AUCR 7.9 con ketoconazol; pp. 2640, 2966, 2978)",
        elimination_route=">99.9% fecal (21% sin cambios); <0.1% excreción urinaria (p. 2966)",
        guardia_adult_dosing=None,
        renal_adjustment_summary="Eliminación renal <0.1%; sin ajuste farmacocinético directo en insuficiencia renal leve-moderada (vigilar síndrome de lisis tumoral si aplica en protocolo).",
        hepatic_adjustment_summary="Metabolismo hepático exclusivo por CYP3A4/5; evitar inhibidores fuertes CYP3A (ketoconazol ↑ AUC 7.9x) y vigilar en hepatopatía (pp. 2640, 2978).",
        pregnancy_lactation_summary="Puede causar daño fetal grave (p. 2640); usar anticoncepción efectiva y evitar embarazo/lactancia.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 71 pp. 2639-2640, 2647; Apéndice I p. 2966; Apéndice II pp. 2978, 2982",
    ),
    _drug(
        id="DRG-MIDOSTAURINA",
        inn_es="Midostaurina",
        inn_en="Midostaurin",
        dcb_pt="Midostaurina",
        synonyms=["Midostaurin", "Rydapt"],
        family_id="FAM-INHIBIDORES-CINASA-ONCO",
        category="Inhibidor multicinasa (FLT3, KIT, PDGFR, PKC)",
        primary_chapter_id="CH-71",
        source_pages="2624, 2934, 2977",
        guardia_priority="medium",
        guardia_clinical_indications=(
            "Leucemia mieloide aguda (AML) recién diagnosticada con mutación FLT3 en combinación con citarabina y "
            "daunorrubicina; mastocitosis sistémica avanzada con neoplasia hematológica asociada (p. 2624)."
        ),
        mechanism_of_action=(
            "Inhibidor oral de múltiples cinasas que bloquea FLT3 mutante y silvestre, KIT (silvestre y D816V), PDGFR, "
            "SRC y PKC, interrumpiendo la proliferación mieloide neoplásica (p. 2624)."
        ),
        pk_oral_bioavailability=">90% (alimentos aumentan AUC 1.2x-1.6x y reducen Cmáx 20-27%; p. 2934)",
        pk_half_life="19 h (fármaco original); metabolitos activos CGP62221 (t1/2 32 h) y CGP52421 (t1/2 482 h; equilibrio en ~28 días; pp. 2624, 2934)",
        pk_protein_binding=">99.8% (p. 2934)",
        metabolism_pathway="Metabolismo hepático predominante por CYP3A4 a dos metabolitos activos CGP52421 (38%) y CGP62221 (28%); AUCR 10.4 con ketoconazol (pp. 2624, 2934, 2977)",
        elimination_route="Eliminación metabólica/fecal (0% inalterada en orina; p. 2934)",
        guardia_adult_dosing=None,
        renal_adjustment_summary="Eliminación urinaria nula del fármaco original; sin ajuste habitual en insuficiencia renal leve-moderada.",
        hepatic_adjustment_summary="Metabolismo dependiente de CYP3A4 (ketoconazol ↑ AUC 10.4x); vigilar toxicidad y evitar inhibidores/inductores fuertes CYP3A4 (pp. 2624, 2977).",
        pregnancy_lactation_summary="Contraindicada en embarazo/lactancia por riesgo de daño fetal en terapia antineoplásica.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 71 p. 2624; Apéndice I p. 2934; Apéndice II p. 2977",
    ),
    _drug(
        id="DRG-RIBOCICLIB",
        inn_es="Ribociclib",
        inn_en="Ribociclib",
        dcb_pt="Ribociclibe",
        synonyms=["Ribociclib", "Kisqali"],
        family_id="FAM-INHIBIDORES-CINASA-ONCO",
        category="Inhibidor selectivo de cinasas dependientes de ciclina CDK4/6",
        primary_chapter_id="CH-71",
        source_pages="2612-2614, 2642, 2951, 2979, 2982",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Cáncer de mama avanzado o metastásico positivo para receptores hormonales (ER+) y negativo para HER2 "
            "en mujeres pre, peri o posmenopáusicas combinado con inhibidor de aromatasa o con fulvestrant (pp. 2613-2614)."
        ),
        mechanism_of_action=(
            "Inhibidor oral de cinasas dependientes de ciclina CDK4 y CDK6 que impide la fosforilación e inactivación "
            "de la proteína Rb, reprimiendo factores de transcripción E2F y deteniendo el ciclo celular en fase G1 (pp. 2612-2614)."
        ),
        pk_oral_bioavailability="Biodisponible por vía oral (Tmáx 1-4 h; estado de equilibrio ~8 días; pp. 2613, 2951)",
        pk_half_life="32.0 h (29.7-54.7 h; pp. 2614, 2951)",
        pk_protein_binding="70% (p. 2951)",
        metabolism_pathway="Metabolismo hepático extenso por CYP3A (metabolitos M13, M4, M1 con contribución clínica mínima) e INHIBIDOR FUERTE de CYP3A4 (AUCR 5.2 sobre midazolam a 600 mg/día; pp. 2613-2614, 2951, 2979)",
        elimination_route="Metabólica/fecal predominante; 12% excreción renal (pp. 2951)",
        guardia_adult_dosing=None,
        renal_adjustment_summary="Eliminación urinaria 12%; precaución en insuficiencia renal grave no estudiada.",
        hepatic_adjustment_summary="El aclaramiento disminuye en hepatopatía (p. 2951); vigilar toxicidad hematológica, QTc y PFH.",
        pregnancy_lactation_summary="Evitar lactancia materna durante el tratamiento y prevenir embarazo por potencial riesgo fetal (clase CDK4/6; p. 2613).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 71 pp. 2612-2614, 2642; Apéndice I p. 2951; Apéndice II pp. 2979, 2982",
    ),
    # ------------------------------------------------------------------
    # CH-45: Vitaminas hematopoyéticas (2 nuevos)
    # ------------------------------------------------------------------
    _drug(
        id="DRG-ACIDO-FOLICO",
        inn_es="Ácido fólico",
        inn_en="Folic acid",
        dcb_pt="Ácido fólico",
        synonyms=["Folic acid", "Vitamina B9", "Ácido pteroilglutámico", "PteGlu"],
        family_id="FAM-VITAMINAS-HEMATOPOYETICAS",
        category="Vitamina hidrosoluble hematopoyética",
        primary_chapter_id="CH-45",
        source_pages="1711-1715, 1718",
        guardia_priority="critical",
        guardia_clinical_indications=(
            "Prevención y tratamiento de anemia megaloblástica por deficiencia de folato (dietética, alcoholismo, "
            "malabsorción, anemias hemolíticas crónicas), prevención periconcepcional de defectos del tubo neural y "
            "suplementación durante metotrexato en dosis bajas / fenitoína (pp. 1712-1715, 1718)."
        ),
        mechanism_of_action=(
            "Precursor (PteGlu) reducido por DHFR a tetrahidrofolato (H4PteGlu), actuando como cofactor esencial para "
            "transferencia de unidades de un carbono en síntesis de timidilato (dTMP), purinas y metilación de homocisteína "
            "a metionina en coordinación con vitamina B12 (pp. 1711-1712)."
        ),
        pk_oral_bioavailability="Absorción activa eficiente en duodeno y yeyuno proximal mediante metilación/reducción mucosa a CH3H4PteGlu (p. 1712)",
        pk_half_life="No tabulado en Apéndice I; ciclo enterohepático aporta >=200 mcg/día (reservas limitadas, deficiencia clínica en 1-4 semanas; p. 1713)",
        pk_protein_binding="Circula unido a proteínas plasmáticas fijadoras de folato (p. 1713)",
        metabolism_pathway="Conversión hepática e intestinal por DHFR a metiltetrahidrofolato y poliglutamación intracelular (pp. 1712-1713)",
        elimination_route="Ciclo enterohepático biliar (bloqueado por alcohol) y excreción urinaria del exceso",
        guardia_adult_dosing=(
            "Deficiencia de folato / anemia megaloblástica: 1-5 mg VO cada 24 h (Cuadro Resumen p. 1718). Recambio "
            "celular alto (ej. anemia hemolítica): 1 mg VO 1-2 veces/día (p. 1714). Ingesta diaria / profilaxis "
            "periconcepcional defectos del tubo neural: >=400-500 mcg VO/día desde 1 mes antes y durante embarazo/lactancia "
            "(4 mg/día si antecedente previo de defecto del tubo neural; pp. 1712, 1714). Nota FDA: tabletas <=1 mg (p. 1715)."
        ),
        renal_adjustment_summary="No requiere ajuste en insuficiencia renal (en uremia se altera unión plasmática pero se mantiene suplementación).",
        hepatic_adjustment_summary="En hepatopatía/alcoholismo se interrumpe el ciclo enterohepático biliar de folato requiriendo reposición (pp. 1713-1714).",
        pregnancy_lactation_summary=(
            "Indicación prioritaria en embarazo y lactancia (400-500 mcg/día; 4 mg/día si antecedente de defecto del tubo "
            "neural; pp. 1712, 1714). En deficiencia de B12, dosis altas de ácido fólico pueden enmascarar anemia sin frenar daño neurológico (p. 1714)."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 45 pp. 1711-1715, 1718",
    ),
    _drug(
        id="DRG-CIANOCOBALAMINA",
        inn_es="Cianocobalamina",
        inn_en="Cyanocobalamin",
        dcb_pt="Cianocobalamina",
        synonyms=["Cyanocobalamin", "Vitamina B12", "Cobalamina"],
        family_id="FAM-VITAMINAS-HEMATOPOYETICAS",
        category="Vitamina B12 hematopoyética y neurotrópica",
        primary_chapter_id="CH-45",
        source_pages="1707-1711, 1717",
        guardia_priority="critical",
        guardia_clinical_indications=(
            "Anemia megaloblástica/perniciosa por deficiencia de vitamina B12 (ausencia de factor intrínseco, "
            "gastrectomía, enfermedad ileal o dieta vegana estricta), síntomas neurológicos/demencia por déficit "
            "de B12 y mantenimiento de por vida tras deficiencia demostrada (pp. 1708-1711, 1717)."
        ),
        mechanism_of_action=(
            "Precursor estable convertido en coenzimas activas metilcobalamina (necesaria para metionina sintasa "
            "evitando la 'trampa de metilfolato' y permitiendo síntesis de DNA) y 5-desoxiadenosilcobalamina (cofactor "
            "de metilmalonil-CoA mutasa evitando daño mielínico; p. 1707)."
        ),
        pk_oral_bioavailability="Oral fisiológica depende de factor intrínseco en íleon (dosis farmacológicas altas 1 000-2 000 mcg absorben ~1% por difusión pasiva); parenteral IM/SC es de elección (pp. 1708-1709, 1717)",
        pk_half_life="Depósitos hepáticos totales de 1-10 mg (90% del organismo) con recambio lento 0.5-8 mcg/día (pp. 1708, 1710)",
        pk_protein_binding="Unida a transcobalamina II (entrega tisular rápida) y transcobalaminas I/III en plasma (p. 1708)",
        metabolism_pathway="Conversión intracelular a metilcobalamina y desoxiadenosilcobalamina",
        elimination_route="Dosis parenterales >100 mcg saturan transcobalamina II y se excretan >50-90% rápido en orina (en 24 h); secreción biliar ~3 mcg/día (pp. 1708-1709)",
        guardia_adult_dosing=(
            "Deficiencia grave/sintomática: 1 000 mcg IM o SC profunda 3 veces/semana x 1 semana, luego 1 vez/semana "
            "x 4-8 semanas y mantenimiento 1 000 mcg IM/SC mensual de por vida (Cuadro Resumen p. 1717; también esquema "
            "del texto: 100 mcg IM/día x 1-2 semanas con folato 1-5 mg/día, seguido de 100 mcg IM cada 4 semanas; "
            "pp. 1710-1711). Alternativa oral dosis altas: 1 000-2 000 mcg VO/día (p. 1717). NUNCA por vía IV (p. 1709)."
        ),
        renal_adjustment_summary="No requiere ajuste en disfunción renal; en uremia pueden alterarse concentraciones plasmáticas pero se administra según esquema habitual.",
        hepatic_adjustment_summary="Almacenamiento hepático (1-10 mg): hepatopatía puede alterar mediciones séricas de B12 sin contraindicar reposición (p. 1708).",
        pregnancy_lactation_summary="Requerimiento aumentado en embarazo: reevaluar con mayor frecuencia durante gestación y lactancia (p. 1710).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 45 pp. 1707-1711, 1717",
    ),
    # ------------------------------------------------------------------
    # CH-46 & CH-48: Oxitocina y Levonorgestrel (2 nuevos)
    # ------------------------------------------------------------------
    _drug(
        id="DRG-OXITOCINA",
        inn_es="Oxitocina",
        inn_en="Oxytocin",
        dcb_pt="Ocitocina",
        synonyms=["Oxytocin", "Syntocinon", "Pitocin", "Oxitocina sintética"],
        family_id="FAM-MODULADORES-UTERINOS-PROGESTAGENOS",
        category="Hormona peptídica neurohipofisaria uterotónica (medicamento de alto riesgo)",
        primary_chapter_id="CH-46",
        source_pages="1751-1754, 1836-1837",
        guardia_priority="critical",
        guardia_clinical_indications=(
            "Inducción médica del trabajo de parto con cuello uterino maduro (NUNCA para inducción electiva sin "
            "indicación médica), conducción/aumento del trabajo de parto hipotónico disfuncional y profilaxis o "
            "tratamiento de la hemorragia puerperal (cap. 46 pp. 1753-1754; cap. 48 pp. 1836-1837)."
        ),
        mechanism_of_action=(
            "Nonapéptido que activa receptores OXTR acoplados a Gq/PLC en miometrio incrementando Ca2+ intracelular "
            "para estimular frecuencia y fuerza de contracciones uterinas (sensibilidad uterina aumenta 8x al final del "
            "embarazo); a dosis altas activa débilmente receptores V2 renales (pp. 1751-1753; cap. 48 p. 1836)."
        ),
        pk_oral_bioavailability="Inactiva por vía oral (péptido degradado en TGI); administración IV continua (bomba) o IM posparto (pp. 1753-1754)",
        pk_half_life="12-15 min por vía IV (respuesta uterina en estado de equilibrio tras ~30 min; efectos ceden rápido al suspender; p. 1753; cap. 48 p. 1836)",
        pk_protein_binding="No tabulado en Apéndice I",
        metabolism_pathway="Inactivación rápida por oxitocinasa placentaria/plasmática y proteólisis hepática y renal",
        elimination_route="Aclaramiento plasmático rápido en hígado y riñón (t1/2 12-15 min)",
        guardia_adult_dosing=(
            "Inducción del trabajo de parto (bomba de infusión IV): protocolo dosis baja inicia 0.5-2 mUI/min o dosis "
            "alta 6 mUI/min, titulando hasta máx 40 mUI/min (pp. 1753, 1836). Trabajo de parto disfuncional: goteo "
            "10 mUI/min IV (máx 40 mUI/min; pp. 1754, 1837). Hemorragia puerperal: 10 UI IM inmediatamente tras el "
            "parto, o infusión de 20 UI en 1 L IV (20 mU/mL) a 10 mU/min hasta contracción y luego 1-2 mU/min (cap. 46 p. 1754)."
        ),
        renal_adjustment_summary="Sin ajuste renal específico, pero el efecto antidiurético V2 en dosis altas con soluciones hipotónicas causa intoxicación hídrica grave (pp. 1753, 1836).",
        hepatic_adjustment_summary="Sin ajuste específico en insuficiencia hepática para uso agudo con titulación obstétrica.",
        pregnancy_lactation_summary=(
            "Medicamento de ALTO RIESGO en obstetricia: NO usar en inducción programada sin indicación médica; esperar "
            ">=3 h tras suspender misoprostol antes de iniciar oxitocina (cap. 48 p. 1836). Induce eyección láctea fisiológica en lactancia (p. 1753)."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 46 pp. 1751-1754; Cap. 48 pp. 1836-1837",
    ),
    _drug(
        id="DRG-LEVONORGESTREL",
        inn_es="Levonorgestrel",
        inn_en="Levonorgestrel",
        dcb_pt="Levonorgestrel",
        synonyms=["Levonorgestrel", "LNg", "Plan B One-Step", "Mirena", "LNg-IUS"],
        family_id="FAM-MODULADORES-UTERINOS-PROGESTAGENOS",
        category="Progestágeno sintético 19-nor (gonano) anticonceptivo y de urgencia",
        primary_chapter_id="CH-48",
        source_pages="1796, 1820-1829, 1841, 1845",
        guardia_priority="high",
        guardia_clinical_indications=(
            "Anticoncepción de urgencia poscoital (<72 h tras coito sin protección), anticoncepción intrauterina de "
            "larga duración (SIU LNg 3-5 años, también efectivo como anticoncepción de urgencia hasta 5 días y para "
            "menorragia/endometriosis/hiperplasia endometrial) y componente progestacional de anticonceptivos orales/transdérmicos combinados (pp. 1820, 1823-1829)."
        ),
        mechanism_of_action=(
            "Derivado gonano de 19-nortestosterona agonista potente de receptores nucleares de progesterona (PR-A/PR-B): "
            "suprime la frecuencia de pulsos de GnRH/pico de LH (inhibe ovulación ~60-80% con solo progestágeno y >99% "
            "combinado), espesa el moco cervical y genera atrofia/decidualización endometrial; NO interrumpe embarazos establecidos (pp. 1815, 1824-1829)."
        ),
        pk_oral_bioavailability="Adecuada actividad oral gracias al sustituyente etinilo en C17 que reduce metabolismo hepático de primer paso (p. 1817; no tabulado en Apéndice I)",
        pk_half_life="No tabulado en Apéndice I de Goodman 14e",
        pk_protein_binding="No tabulado en Apéndice I de Goodman 14e",
        metabolism_pathway="Metabolismo hepático esteroideo dependiente de CYP3A4 y enzimas de fase 2 (vulnerable a inductores PXR como rifampicina/hierba de San Juan/anticonvulsivos; cap. 05 p. 208; cap. 65 p. 2408)",
        elimination_route="Metabólica hepática y excreción conjugada",
        guardia_adult_dosing=(
            "Anticoncepción de urgencia oral: 1.5 mg VO dosis única dentro de las primeras 72 h poscoito (p. 1829). "
            "Anticonceptivo oral combinado con etinilestradiol: 0.1 mg, 0.15 mg o 0.3 mg VO/día en esquemas de "
            "21/28 días (Cuadro 48-2 p. 1820). Sistema intrauterino (SIU): 52 mg [LNg20, 20 mcg/día x 5 años], 19.5 mg "
            "[3 años] o 13.5 mg [LNg14, 14 mcg/día x 3 años] (pp. 1823-1824)."
        ),
        renal_adjustment_summary="No requiere ajuste renal específico (metabolismo hepático).",
        hepatic_adjustment_summary="Los anticonceptivos de solo progestágeno están CONTRAINDICADOS en presencia o antecedente de enfermedad/tumores hepáticos benignos o malignos (p. 1828).",
        pregnancy_lactation_summary=(
            "Contraindicado ante embarazo confirmado o sospechado (anticoncepción de urgencia no afecta embarazos ya "
            "establecidos; p. 1828-1829). Preferido durante la LACTANCIA frente a estrógenos porque NO suprime la producción láctea (p. 1827)."
        ),
        bibliographic_ref="Goodman & Gilman 14e, Cap. 48 pp. 1817, 1820, 1823-1829, 1845; Cap. 05 p. 208; Cap. 65 p. 2408",
    ),
    # ------------------------------------------------------------------
    # CH-76 (+ CH-09, CH-42, CH-44): N-Acetilcisteína (1 nuevo)
    # ------------------------------------------------------------------
    _drug(
        id="DRG-N-ACETILCISTEINA",
        inn_es="N-acetilcisteína",
        inn_en="N-acetylcysteine",
        dcb_pt="Acetilcisteína",
        synonyms=["Acetilcisteína", "NAC", "Acetylcysteine", "Fluimucil", "Mucomyst"],
        family_id=None,
        category="Antídoto donador de glutatión (intoxicación por paracetamol) / mucolítico tiólico",
        primary_chapter_id="CH-76",
        source_pages="298, 1545, 1564-1565, 1663-1665, 2834, 2855",
        guardia_priority="critical",
        guardia_clinical_indications=(
            "Antídoto específico aceptado en intoxicación aguda por paracetamol para pacientes con riesgo de lesión "
            "hepática (reduce mortalidad de intoxicación grave a <1% cuando se administra dentro de las 8-16 h "
            "posingestión; cap. 09 p. 298; cap. 42 p. 1565). Uso histórico como mucolítico antioxidante respiratorio "
            "(ya NO se recomienda en EPOC/asma/bronquiectasias por evidencia decepcionante; cap. 44 p. 1665) y "
            "conjugación de xenobióticos/cromo hexavalente (cap. 76 pp. 2834, 2855)."
        ),
        mechanism_of_action=(
            "Derivado tiólico de cisteína que repone las reservas intracelulares de glutatión (GSH) hepático y actúa "
            "como sustituto directo de GSH conjugando y desintoxicando el metabolito reactivo hepatotóxico NAPQI del "
            "paracetamol (cap. 42 pp. 1564-1565); como mucolítico reduce puentes disulfuro de glucoproteínas del moco "
            "y actúa como agente reductor/antioxidante (cap. 44 p. 1665; cap. 76 p. 2855)."
        ),
        pk_oral_bioavailability="No tabulado en Apéndice I de Goodman 14e (administración oral o parenteral en toxicología; pp. 1565, 1665)",
        pk_half_life="No tabulado en Apéndice I de Goodman 14e",
        pk_protein_binding="No tabulado en Apéndice I de Goodman 14e",
        metabolism_pathway="Desacetilación a cisteína alimentando síntesis hepática de glutatión (GSH) y formación de conjugados mercaptúricos (cap. 42 p. 1565; cap. 76 p. 2834)",
        elimination_route="Conjugación/metabolismo tisular y excreción urinaria como conjugados mercaptúricos/sulfatos",
        guardia_adult_dosing=None,
        renal_adjustment_summary="Goodman 14e no especifica dosis ni ajuste renal (uso toxicológico de rescate guiado por protocolo hospitalario y nomograma de paracetamol; p. 1565).",
        hepatic_adjustment_summary="Indicada precisamente para prevenir o limitar insuficiencia hepática aguda fulminante inducida por NAPQI (paracetamol; p. 1565).",
        pregnancy_lactation_summary="Goodman 14e no especifica restricciones gestacionales; su indicación antídoto en riesgo hepático vital por paracetamol supera riesgos teóricos.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 09 p. 298; Cap. 42 pp. 1545, 1564-1565; Cap. 44 pp. 1663-1665; Cap. 76 pp. 2834, 2855",
    ),
]


# ==============================================================================
# INTERACTIONS (INT-T181-A5-001 .. INT-T181-A5-058)
# Sin duplicar ninguno de los 263 pares existentes en existing_vademecum_refs.json
# ==============================================================================
INTERACTIONS = [
    # --- Aminoglucósidos (CH-59) ---
    _int(
        id="INT-T181-A5-001",
        source_chapter_id="CH-59",
        source_pages="2189",
        source_section="Aminoglucósidos - Efectos adversos e interacciones",
        drug_a_id="DRG-GENTAMICINA",
        target_id="DRG-FUROSEMIDA",
        target_type="drug",
        interaction_type="pharmacodynamic",
        severity_tier="major_action_required",
        clinical_consequence="Potenciación sinérgica de ototoxicidad coclear y vestibular irreversible (y agravamiento de nefrotoxicidad si hay depleción de volumen).",
        onset_window="Días de tratamiento combinado o dosis altas IV",
        action_now="Evitar asociación siempre que sea posible; si es indispensable, hidratar, usar dosis mínima eficaz de furosemida y vigilar audición/vestíbulo.",
        monitoring_required="Audiometría clínica/anamnesis vestibular diaria, creatinina sérica y niveles valle de gentamicina.",
        patient_risk_modifiers="Insuficiencia renal previa, ancianos, tratamiento >5-7 días o bolo IV rápido de furosemida.",
        mechanism="Sinergia tóxica sobre células ciliadas cocleares/vestibulares y alteración iónica endolinfática más contracción de volumen que reduce aclaramiento tubular.",
        aucr_or_magnitude="Riesgo aumentado significativo de sordera permanente",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 59 p. 2189",
    ),
    _int(
        id="INT-T181-A5-002",
        source_chapter_id="CH-59",
        source_pages="2190",
        source_section="Aminoglucósidos - Nefrotoxicidad",
        drug_a_id="DRG-GENTAMICINA",
        target_id="DRG-CICLOSPORINA",
        target_type="drug",
        interaction_type="pharmacodynamic",
        severity_tier="major_action_required",
        clinical_consequence="Nefrotoxicidad proximal y vasoconstricción arteriolar aferente aditiva/sinérgica con deterioro rápido de la TFG y pérdida de función renal/injerto.",
        onset_window="24-72 h del inicio combinado",
        action_now="Preferir antimicrobianos no nefrotóxicos (p. ej. cefalosporinas/carbapenémicos si sensibles); si se usa gentamicina, ajustar por CLcr y vigilar creatinina diaria.",
        monitoring_required="Creatinina sérica diaria, niveles valle de gentamicina y concentración sanguínea de ciclosporina.",
        patient_risk_modifiers="Trasplante renal reciente, deshidratación, edad avanzada.",
        mechanism="Acumulación tubular proximal de gentamicina sumada a vasoconstricción renal aferente mediada por calcineurina.",
        aucr_or_magnitude="Potenciación clínica marcada de lesión renal aguda",
        justified_alternatives=["DRG-CEFTRIAXONA"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 59 p. 2190",
    ),
    _int(
        id="INT-T181-A5-003",
        source_chapter_id="CH-59",
        source_pages="2190",
        source_section="Aminoglucósidos - Nefrotoxicidad",
        drug_a_id="DRG-GENTAMICINA",
        target_id="FAM-IECA",
        target_type="family",
        interaction_type="pharmacodynamic",
        severity_tier="moderate_monitor",
        clinical_consequence="Aumento del riesgo de nefrotoxicidad e insuficiencia renal aguda prerrenal/intrínseca durante tratamiento sistémico con aminoglucósidos.",
        onset_window="Primeros días de tratamiento combinado",
        action_now="Mantener euvolemia y función renal estrechamente monitorizada; suspender temporalmente IECA en sepsis/hipotensión.",
        monitoring_required="Creatinina sérica y potasio sérico cada 24-48 h, balance hídrico.",
        patient_risk_modifiers="Sepsis, hipovolemia, uso simultáneo de AINEs o diuréticos.",
        mechanism="Reducción de presión de filtración glomerular eferente inducida por IECA que agrava vulnerabilidad tubular a aminoglucósidos.",
        aucr_or_magnitude="Efecto nefrotóxico aditivo documentado (p. 2190)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 59 p. 2190",
    ),
    # --- Tetraciclinas y Macrólidos (CH-60) ---
    _int(
        id="INT-T181-A5-004",
        source_chapter_id="CH-60",
        source_pages="2204, 2207",
        source_section="Tetraciclinas - ADME e interacciones",
        drug_a_id="DRG-DOXICICLINA",
        target_id="FAM-CATIONES-ANTIACIDOS",
        target_type="family",
        interaction_type="pharmacokinetic",
        severity_tier="moderate_monitor",
        clinical_consequence="Quelación intraluminal de doxiciclina reduciendo su absorción gastrointestinal y riesgo de fracaso terapéutico.",
        onset_window="Inmediato tras coadministración oral",
        action_now="Separar la administración oral de doxiciclina al menos 2-3 horas de sales de calcio, magnesio, aluminio, hierro, zinc o subsalicilato de bismuto.",
        monitoring_required="Respuesta clínica microbiológica; verificar separación horaria en conciliación.",
        patient_risk_modifiers="Suplementación diaria con hierro o uso crónico de antiácidos.",
        mechanism="Formación de quelatos insolubles con cationes divalentes y trivalentes en la luz digestiva que impiden la absorción.",
        aucr_or_magnitude="Reducción sustancial de absorción oral (pp. 2204, 2207)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 pp. 2204, 2207",
    ),
    _int(
        id="INT-T181-A5-005",
        source_chapter_id="CH-60",
        source_pages="2207",
        source_section="Tetraciclinas - Interacciones",
        drug_a_id="DRG-DOXICICLINA",
        target_id="FAM-ANTICONVULSIVOS-INDUCTORES",
        target_type="family",
        interaction_type="pharmacokinetic",
        severity_tier="moderate_monitor",
        clinical_consequence="Aceleración del metabolismo hepático de doxiciclina con reducción aproximada a la mitad de su semivida (de 16 h a ~7 h) y posible fracaso terapéutico.",
        onset_window="Días tras administración concomitante",
        action_now="Evaluar incremento de frecuencia/dosis o elegir antibiótico alternativo no metabolizado hepáticamente (p. ej. azitromicina si el espectro lo permite).",
        monitoring_required="Respuesta clínica infecciosa.",
        patient_risk_modifiers="Tratamiento crónico con carbamazepina, fenitoína o barbitúricos.",
        mechanism="Inducción de enzimas microsomales hepáticas por fenitoína/carbamazepina/barbitúricos que acelera aclaramiento de doxiciclina.",
        aucr_or_magnitude="Semivida reducida ~50% (p. 2207)",
        justified_alternatives=["DRG-AZITROMICINA"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 p. 2207",
    ),
    _int(
        id="INT-T181-A5-006",
        source_chapter_id="CH-60",
        source_pages="2207",
        source_section="Tetraciclinas - Interacciones",
        drug_a_id="DRG-DOXICICLINA",
        target_id="DRG-RIFAMPICINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Inducción enzimática potente por rifampicina que reduce drásticamente las concentraciones séricas y eficacia de doxiciclina (relevante en brucelosis combinada).",
        onset_window="Primeros días tras inicio de rifampicina",
        action_now="Vigilar estrechamente respuesta clínica en brucelosis/infecciones combinadas o considerar alternativa terapéutica no sujeta a inducción.",
        monitoring_required="Signos clínicos de recaída o persistencia infecciosa.",
        patient_risk_modifiers="Esquemas combinados rifampicina + doxiciclina para brucelosis.",
        mechanism="Inducción de biotransformación hepática mediada por PXR sobre doxiciclina.",
        aucr_or_magnitude="Disminución sustancial de exposición y t1/2 (~50%, p. 2207)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 p. 2207",
    ),
    _int(
        id="INT-T181-A5-007",
        source_chapter_id="CH-60",
        source_pages="2211",
        source_section="Macrólidos - Interacciones farmacológicas",
        drug_a_id="DRG-CLARITROMICINA",
        target_id="DRG-SIMVASTATINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="contraindicated",
        clinical_consequence="Elevación extrema de simvastatina plasmática con alto riesgo de miopatía grave, rabdomiólisis e insuficiencia renal aguda.",
        onset_window="24-72 h de coadministración",
        action_now="SUSPENDER simvastatina durante el ciclo de claritromicina o sustituir claritromicina por azitromicina.",
        monitoring_required="Mialgias, debilidad muscular, CK sérica si existió exposición inadvertida.",
        patient_risk_modifiers="Ancianos, dosis altas de estatina, hipotiroidismo o disfunción renal.",
        mechanism="Inhibición potente de CYP3A4 y transportadores hepáticos OATP1B por claritromicina bloqueando metabolismo de primer paso de simvastatina.",
        aucr_or_magnitude="Aumento masivo del AUC de simvastatina; combinación contraindicada (cap. 37, cap. 60 p. 2211)",
        justified_alternatives=["DRG-AZITROMICINA"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 p. 2211; Cap. 37",
    ),
    _int(
        id="INT-T181-A5-008",
        source_chapter_id="CH-60",
        source_pages="2211",
        source_section="Macrólidos - Interacciones farmacológicas",
        drug_a_id="DRG-ERITROMICINA",
        target_id="DRG-SIMVASTATINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="contraindicated",
        clinical_consequence="Riesgo elevado de miopatía grave y rabdomiólisis por inhibición del metabolismo presistémico de simvastatina.",
        onset_window="Primeros días",
        action_now="Suspender simvastatina mientras se administre eritromicina o sustituir eritromicina por azitromicina.",
        monitoring_required="Dolor muscular proximal, orina oscura, CK sérica.",
        patient_risk_modifiers="Dosis altas de estatina, edad avanzada, nefropatía.",
        mechanism="Inhibición potente de CYP3A4 intestinal y hepático por eritromicina (p. 2211).",
        aucr_or_magnitude="Elevación marcada de exposición a simvastatina (p. 2211)",
        justified_alternatives=["DRG-AZITROMICINA"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 p. 2211",
    ),
    _int(
        id="INT-T181-A5-009",
        source_chapter_id="CH-60",
        source_pages="2211",
        source_section="Macrólidos - Interacciones farmacológicas",
        drug_a_id="DRG-CLARITROMICINA",
        target_id="DRG-COLCHICINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="contraindicated",
        clinical_consequence="Toxicidad potencialmente letal por colchicina (pancitopenia, falla multiorgánica, diarrea hemorrágica, neuropatía/miopatía), descrita en muertes notificadas.",
        onset_window="1-5 días",
        action_now="EVITAR combinación; contraindicada absolutamente si existe insuficiencia renal o hepática. Utilizar azitromicina si se requiere macrólido.",
        monitoring_required="Diarrea, náuseas intensas, biometría hemática, función renal y CK.",
        patient_risk_modifiers="Insuficiencia renal o hepática, edad avanzada (cap. 42, cap. 60 p. 2211).",
        mechanism="Inhibición dual de CYP3A4 y glucoproteína P (P-gp) por claritromicina bloqueando la depuración renal y biliar de colchicina.",
        aucr_or_magnitude="Incremento grave de exposición a colchicina con toxicidad fatal reportada (p. 2211)",
        justified_alternatives=["DRG-AZITROMICINA"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 p. 2211; Cap. 42",
    ),
    _int(
        id="INT-T181-A5-010",
        source_chapter_id="CH-60",
        source_pages="2211",
        source_section="Macrólidos - Interacciones farmacológicas",
        drug_a_id="DRG-CLARITROMICINA",
        target_id="DRG-TACROLIMUS",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Incremento brusco de concentraciones sanguíneas de tacrolimús con nefrotoxicidad aguda, hiperpotasemia y neurotoxicidad.",
        onset_window="24-72 h",
        action_now="Preferir azitromicina (sin inhibición CYP3A4); si claritromicina es obligatoria, reducir dosis de tacrolimús empíricamente y medir valles c/24-48 h.",
        monitoring_required="Concentración mínima de tacrolimús en sangre entera, creatinina y potasio sérico.",
        patient_risk_modifiers="Trasplante reciente, disfunción hepática.",
        mechanism="Inhibición potente de CYP3A4 y P-gp por claritromicina reduciendo aclaramiento hepático e intestinal de tacrolimús (p. 2211; cap. 39 p. 1431).",
        aucr_or_magnitude="Aumento múltiple de niveles valle de tacrolimús (p. 2211)",
        justified_alternatives=["DRG-AZITROMICINA"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 p. 2211; Cap. 39 p. 1431",
    ),
    _int(
        id="INT-T181-A5-011",
        source_chapter_id="CH-39",
        source_pages="1433, 2211",
        source_section="Inmunodepresores / Macrólidos - Interacciones",
        drug_a_id="DRG-ERITROMICINA",
        target_id="DRG-CICLOSPORINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Elevación marcada de concentraciones sanguíneas de ciclosporina con riesgo de nefrotoxicidad aguda, hipertensión y neurotoxicidad.",
        onset_window="24-72 h",
        action_now="Evitar sustituir por azitromicina; si se coadministra, reducir dosis de ciclosporina y monitorizar concentraciones valle/C2.",
        monitoring_required="Niveles sanguíneos de ciclosporina, creatinina sérica, presión arterial.",
        patient_risk_modifiers="Receptores de trasplante renal o cardiaco.",
        mechanism="Inhibición potente de CYP3A4 y P-gp por eritromicina reduciendo metabolismo de ciclosporina (cap. 39 p. 1433; cap. 60 p. 2211).",
        aucr_or_magnitude="Elevación clínicamente significativa de ciclosporina sanguínea (p. 1433)",
        justified_alternatives=["DRG-AZITROMICINA"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 39 p. 1433; Cap. 60 p. 2211",
    ),
    _int(
        id="INT-T181-A5-012",
        source_chapter_id="CH-60",
        source_pages="2211",
        source_section="Macrólidos - Interacciones farmacológicas",
        drug_a_id="DRG-CLARITROMICINA",
        target_id="DRG-WARFARINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Potenciación del efecto anticoagulante con elevación marcada del INR y riesgo de hemorragia grave.",
        onset_window="3-7 días",
        action_now="Preferir azitromicina si el espectro antibacteriano es adecuado o controlar INR frecuentemente reduciendo dosis de warfarina.",
        monitoring_required="INR cada 2-3 días desde el inicio hasta días después de terminar el macrólido.",
        patient_risk_modifiers="Ancianos, dosis altas de warfarina, comorbilidad infecciosa febril.",
        mechanism="Inhibición del metabolismo hepático de warfarina (CYP) y posible alteración de síntesis de vitamina K intestinal (p. 2211).",
        aucr_or_magnitude="Prolongación clínicamente significativa del TP/INR (p. 2211)",
        justified_alternatives=["DRG-AZITROMICINA"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 p. 2211",
    ),
    _int(
        id="INT-T181-A5-013",
        source_chapter_id="CH-60",
        source_pages="2211",
        source_section="Macrólidos - Interacciones farmacológicas",
        drug_a_id="DRG-ERITROMICINA",
        target_id="DRG-DIGOXINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Aumento de biodisponibilidad y concentraciones séricas de digoxina (intoxicación digitálica: arritmias, bloqueo AV, náuseas, xantopsia) en ~10% de pacientes.",
        onset_window="3-7 días",
        action_now="Vigilar digoxinemia y síntomas de toxicidad o reducir empíricamente digoxina si la exposición se eleva.",
        monitoring_required="Digoxinemia, ECG, potasio sérico y síntomas digestivos/visuales.",
        patient_risk_modifiers="Pacientes con microbiota intestinal colonizada por Eubacterium lentum que normalmente inactiva digoxina, más inhibición de P-gp.",
        mechanism="Erradicación de bacterias colónicas reductoras de digoxina y bloqueo del eflujo renal/intestinal por P-gp (p. 2211).",
        aucr_or_magnitude="Aumento relevante de digoxinemia en subgrupo colonizado (p. 2211)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 p. 2211",
    ),
    _int(
        id="INT-T181-A5-014",
        source_chapter_id="CH-60",
        source_pages="2211",
        source_section="Macrólidos - Interacciones farmacológicas",
        drug_a_id="DRG-ERITROMICINA",
        target_id="DRG-TEOFILINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Aumento de concentraciones plasmáticas de teofilina con riesgo de náuseas, vómitos, taquiarritmias y convulsiones.",
        onset_window="2-5 días",
        action_now="Preferir azitromicina; si se usa eritromicina, monitorizar teofilinemia y reducir dosis de teofilina si procede.",
        monitoring_required="Teofilinemia sérica y signos clínicos (temblor, taquicardia).",
        patient_risk_modifiers="Ancianos, EPOC, dosis altas de teofilina.",
        mechanism="Inhibición del metabolismo hepático dependiente de CYP por eritromicina (p. 2211).",
        aucr_or_magnitude="Elevación significativa de teofilina plasmática (p. 2211)",
        justified_alternatives=["DRG-AZITROMICINA"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 p. 2211",
    ),
    _int(
        id="INT-T181-A5-015",
        source_chapter_id="CH-60",
        source_pages="2211",
        source_section="Macrólidos - Prolongación QT",
        drug_a_id="DRG-ERITROMICINA",
        target_id="DRG-AMIODARONA",
        target_type="drug",
        interaction_type="pharmacodynamic",
        severity_tier="contraindicated",
        clinical_consequence="Prolongación aditiva del intervalo QTc con alto riesgo de taquicardia ventricular polimorfa (torsades de pointes) y muerte súbita.",
        onset_window="Horas a días (máximo en bolos IV)",
        action_now="Evitar macrólidos en pacientes bajo amiodarona; seleccionar antibiótico sin prolongación del QT ni inhibición CYP3A4.",
        monitoring_required="ECG seriado con medición de QTc, potasio y magnesio séricos.",
        patient_risk_modifiers="Sexo femenino, bradicardia, hipopotasemia, hipomagnesemia, cardiopatía estructural.",
        mechanism="Bloqueo aditivo de canales de potasio cardiacos hERG/IKr (p. 2211) más potencial inhibición CYP3A4 de amiodarona.",
        aucr_or_magnitude="Riesgo arritmogénico sinérgico grave",
        justified_alternatives=["DRG-DOXICICLINA"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 pp. 2211-2212",
    ),
    # --- Antimicóticos azólicos y alilaminas (CH-61) ---
    _int(
        id="INT-T181-A5-016",
        source_chapter_id="CH-61",
        source_pages="2239, 2241, 2245",
        source_section="Azoles - Cuadro 61-6 combinaciones contraindicadas",
        drug_a_id="DRG-VORICONAZOL",
        target_id="DRG-SIROLIMUS",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="contraindicated",
        clinical_consequence="Incremento masivo de la exposición sistémica de sirolimús (AUC aumentado ~11 veces) con riesgo grave de mielosupresión, hiperlipidemia y neumonitis/toxicidad severa.",
        onset_window="24-48 h",
        action_now="COMBINACIÓN ESTRICTAMENTE CONTRAINDICADA según Goodman 14e (p. 2241, 2245). Cambiar a antimicótico alternativo o suspender sirolimús según protocolo.",
        monitoring_required="Concentración sanguínea urgente de sirolimús si ocurrió exposición inadvertida.",
        patient_risk_modifiers="Receptores de trasplante de órgano sólido.",
        mechanism="Inhibición potente del metabolismo CYP3A4 de sirolimús por voriconazol (p. 2245).",
        aucr_or_magnitude="AUC de sirolimús multiplicada ~11 veces (p. 2245)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 pp. 2239, 2241, 2245",
    ),
    _int(
        id="INT-T181-A5-017",
        source_chapter_id="CH-61",
        source_pages="2241",
        source_section="Azoles - Cuadro 61-6 combinaciones contraindicadas",
        drug_a_id="DRG-ITRACONAZOL",
        target_id="DRG-EVEROLIMUS",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="contraindicated",
        clinical_consequence="Acumulación tóxica severa de everolimús con mielosupresión, nefrotoxicidad combinada, estomatitis e infecciones graves.",
        onset_window="24-72 h",
        action_now="Combinación contraindicada (cuadro 61-6 p. 2241); evitar azoles inhibidores potentes de CYP3A4 durante tratamiento con everolimús.",
        monitoring_required="Niveles séricos de everolimús, biometría hemática, creatinina y glucosa.",
        patient_risk_modifiers="Trasplante o pacientes oncológicos.",
        mechanism="Inhibición potente del metabolismo de primer paso y hepático CYP3A4/P-gp de everolimús (cuadros 61-3 y 61-6 pp. 2238, 2241).",
        aucr_or_magnitude="Contraindicación absoluta de clase en Cuadro 61-6 (p. 2241)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 pp. 2238, 2241",
    ),
    _int(
        id="INT-T181-A5-018",
        source_chapter_id="CH-61",
        source_pages="2241",
        source_section="Azoles - Cuadro 61-6 combinaciones contraindicadas",
        drug_a_id="DRG-ITRACONAZOL",
        target_id="DRG-RIVAROXABAN",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="contraindicated",
        clinical_consequence="Elevación marcada de rivaroxabán plasmático con riesgo grave de hemorragia mayor intracraneal o gastrointestinal.",
        onset_window="24-72 h",
        action_now="Combinación contraindicada (cuadro 61-6 p. 2241); cambiar anticoagulante o sustituir itraconazol por fármaco sin inhibición dual CYP3A4+P-gp.",
        monitoring_required="Signos clínicos de sangrado, hemoglobina y función renal.",
        patient_risk_modifiers="Insuficiencia renal concomitante (doble vía afectada).",
        mechanism="Inhibición dual potente por itraconazol tanto de CYP3A4 hepático como de P-gp renal/intestinal (pp. 2238, 2241).",
        aucr_or_magnitude="Combinación explícitamente contraindicada (cuadro 61-6 p. 2241)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 pp. 2238, 2241",
    ),
    _int(
        id="INT-T181-A5-019",
        source_chapter_id="CH-61",
        source_pages="2241",
        source_section="Azoles - Cuadro 61-6 combinaciones contraindicadas",
        drug_a_id="DRG-ITRACONAZOL",
        target_id="DRG-CLOPIDOGREL",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="contraindicated",
        clinical_consequence="Posible pérdida crítica de bioactivación antiagregante o toxicidad/interacción de clase contraindicada con riesgo trombótico coronario.",
        onset_window="Primeros días",
        action_now="Evitar combinación (marcada X en cuadro 61-6 p. 2241); considerar prasugrel o ticagrelor (verificado si compatible) o antimicótico no azólico.",
        monitoring_required="Vigilancia de eventos isquémicos coronarios o de stent.",
        patient_risk_modifiers="Síndrome coronario agudo o stent coronario reciente.",
        mechanism="Interferencia enzimática hepática sobre bioactivación/disposición de clopidogrel (cuadro 61-6 p. 2241).",
        aucr_or_magnitude="Combinación contraindicada para itraconazol en Cuadro 61-6 (p. 2241)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 p. 2241",
    ),
    _int(
        id="INT-T181-A5-020",
        source_chapter_id="CH-61",
        source_pages="2239, 2241",
        source_section="Azoles - Cuadro 61-6 combinaciones contraindicadas",
        drug_a_id="DRG-ITRACONAZOL",
        target_id="DRG-SIMVASTATINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="contraindicated",
        clinical_consequence="Exposición masiva a simvastatina ácida con rabdomiólisis e insuficiencia renal aguda por mioglobinuria.",
        onset_window="24-72 h",
        action_now="Suspender simvastatina de forma obligatoria antes y durante el tratamiento con itraconazol (cuadro 61-6 p. 2241).",
        monitoring_required="CK sérica y síntomas musculares si hubo coadministración.",
        patient_risk_modifiers="Edad avanzada, disfunción renal.",
        mechanism="Inhibición potente de CYP3A4 intestinal y hepático (pp. 2238, 2241).",
        aucr_or_magnitude="Contraindicación absoluta en Cuadro 61-6 (p. 2241)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 pp. 2239, 2241",
    ),
    _int(
        id="INT-T181-A5-021",
        source_chapter_id="CH-61",
        source_pages="2239, 2242, 2246",
        source_section="Azoles - Interacciones CYP y P-gp",
        drug_a_id="DRG-POSACONAZOL",
        target_id="DRG-TACROLIMUS",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Elevación marcada de concentraciones sanguíneas de tacrolimús (nefrotoxicidad aguda, temblor, hiperpotasemia, QTc prolongado).",
        onset_window="24-72 h",
        action_now="Reducir empíricamente la dosis de tacrolimús al iniciar posaconazol y ajustar mediante monitorización frecuente de concentraciones valle (p. 2246).",
        monitoring_required="Tacrolimús valle diario/c/48 h, creatinina, electrolitos y ECG.",
        patient_risk_modifiers="Trasplante alogénico de progenitores o de órgano sólido.",
        mechanism="Inhibición potente de CYP3A4 hepático e intestinal por posaconazol (pp. 2238, 2246).",
        aucr_or_magnitude="Aumento sustancial de exposición a tacrolimús requiriendo reducción de dosis (p. 2246)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 pp. 2238-2239, 2246",
    ),
    _int(
        id="INT-T181-A5-022",
        source_chapter_id="CH-61",
        source_pages="2239, 2245",
        source_section="Azoles - Interacciones",
        drug_a_id="DRG-ITRACONAZOL",
        target_id="DRG-TACROLIMUS",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Aumento drástico de tacrolimús con lesión renal aguda, neurotoxicidad y prolongación de QTc.",
        onset_window="24-48 h",
        action_now="Reducir dosis de tacrolimús al iniciar itraconazol y realizar TDM inmediata en sangre entera.",
        monitoring_required="Niveles sanguíneos de tacrolimús, creatinina sérica, K+, glucemia.",
        patient_risk_modifiers="Trasplante reciente o hepatopatía.",
        mechanism="Inhibición potente de CYP3A4 y P-gp por itraconazol e hidroxiitraconazol (cuadro 61-4 p. 2239).",
        aucr_or_magnitude="Aumento múltiple de concentración de tacrolimús (p. 2239)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 p. 2239",
    ),
    _int(
        id="INT-T181-A5-023",
        source_chapter_id="CH-61",
        source_pages="2239",
        source_section="Azoles - Cuadro 61-4",
        drug_a_id="DRG-ITRACONAZOL",
        target_id="DRG-CICLOSPORINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Incremento significativo de ciclosporina sanguínea con nefrotoxicidad, hipertensión y toxicidad neurológica.",
        onset_window="24-72 h",
        action_now="Reducir dosis de ciclosporina empíricamente al iniciar itraconazol y medir concentraciones valle/C2 seriadas.",
        monitoring_required="Ciclosporina sanguínea y creatinina cada 48 h hasta estabilización.",
        patient_risk_modifiers="Trasplante renal, enfermedad granulomatosa crónica.",
        mechanism="Inhibición de CYP3A4 y P-gp por itraconazol disminuyendo aclaramiento de ciclosporina (cuadro 61-4 p. 2239; cap. 39 p. 1433).",
        aucr_or_magnitude="Elevación pronunciada de ciclosporina (p. 2239)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 p. 2239; Cap. 39 p. 1433",
    ),
    _int(
        id="INT-T181-A5-024",
        source_chapter_id="CH-61",
        source_pages="2239",
        source_section="Azoles - Cuadro 61-4",
        drug_a_id="DRG-ITRACONAZOL",
        target_id="DRG-DIGOXINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Elevación de digoxinemia por inhibición de excreción tubular renal con riesgo de arritmias digitálicas.",
        onset_window="3-7 días",
        action_now="Monitorizar concentraciones séricas de digoxina y ECG; reducir dosis de digoxina si supera rango terapéutico.",
        monitoring_required="Digoxinemia, frecuencia cardiaca, K+ y signos digestivos.",
        patient_risk_modifiers="Insuficiencia renal, hipopotasemia.",
        mechanism="Inhibición de la glucoproteína P renal e intestinal por itraconazol (p. 2239).",
        aucr_or_magnitude="Aumento significativo de digoxina plasmática (p. 2239)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 p. 2239",
    ),
    _int(
        id="INT-T181-A5-025",
        source_chapter_id="CH-61",
        source_pages="2240, 2246",
        source_section="Azoles - Cuadro 61-5 fármacos que reducen azoles",
        drug_a_id="DRG-ITRACONAZOL",
        target_id="DRG-OMEPRAZOL",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Reducción drástica de la absorción oral de cápsulas de itraconazol por elevación del pH gástrico con riesgo de falla antifúngica.",
        onset_window="Desde la primera dosis de IBP",
        action_now="Si requiere IBP, cambiar cápsulas de itraconazol a solución oral en hidroxipropil-β-ciclodextrina en ayuno (o preferir fluconazol/voriconazol si sensible; pp. 2240, 2242).",
        monitoring_required="Niveles plasmáticos de itraconazol (TDM) y respuesta clínica.",
        patient_risk_modifiers="Micosis profundas graves (histoplasmosis, aspergilosis).",
        mechanism="Aumento del pH gástrico por IBP impidiendo disolución de cápsulas lipofílicas de itraconazol (cuadro 61-5 p. 2240).",
        aucr_or_magnitude="Descenso severo de biodisponibilidad oral de cápsulas (p. 2240)",
        justified_alternatives=["DRG-FLUCONAZOL", "DRG-VORICONAZOL"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 pp. 2240, 2242",
    ),
    _int(
        id="INT-T181-A5-026",
        source_chapter_id="CH-61",
        source_pages="2240, 2246",
        source_section="Azoles - Cuadro 61-5 y Posaconazol",
        drug_a_id="DRG-POSACONAZOL",
        target_id="DRG-OMEPRAZOL",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Reducción del 32% al 50% en concentraciones plasmáticas de posaconazol suspensión oral con riesgo de infección micótica invasora intercurrente.",
        onset_window="Inmediato",
        action_now="Evitar suspensión oral de posaconazol con omeprazol; usar tableta LP o formulación IV de posaconazol que no dependen del pH gástrico (p. 2246).",
        monitoring_required="Niveles plasmáticos valle si se usa suspensión oral.",
        patient_risk_modifiers="Pacientes neutropénicos o con EICH en profilaxis antifúngica.",
        mechanism="Elevación del pH gástrico por omeprazol disminuyendo disolución/absorción de la suspensión oral de posaconazol (pp. 2240, 2246).",
        aucr_or_magnitude="Disminución de exposición 32%-50% con suspensión oral (p. 2246)",
        justified_alternatives=["DRG-VORICONAZOL"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 pp. 2240, 2246",
    ),
    _int(
        id="INT-T181-A5-027",
        source_chapter_id="CH-61",
        source_pages="2240, 2245",
        source_section="Azoles - Cuadro 61-5 y nota c",
        drug_a_id="DRG-VORICONAZOL",
        target_id="DRG-OMEPRAZOL",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="moderate_monitor",
        clinical_consequence="Voriconazol y omeprazol elevan mutuamente sus concentraciones plasmáticas con incremento de efectos adversos del omeprazol y posible toxicidad de voriconazol.",
        onset_window="1-3 días",
        action_now="Reducir la dosis de omeprazol en un 50% al iniciar tratamiento con voriconazol (nota c cuadro 61-5 p. 2240); no reducir voriconazol de rutina salvo TDM.",
        monitoring_required="Efectos adversos visuales/hepáticos y niveles TDM de voriconazol (1-5 mg/L).",
        patient_risk_modifiers="Metabolizadores lentos CYP2C19.",
        mechanism="Inhibición competitiva mutua sobre CYP2C19 y CYP3A4 (cuadro 61-5 nota c p. 2240).",
        aucr_or_magnitude="Aumento mutuo de exposición -> reducir omeprazol 50% (p. 2240)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 p. 2240",
    ),
    _int(
        id="INT-T181-A5-028",
        source_chapter_id="CH-61",
        source_pages="2240, 2245",
        source_section="Azoles - Cuadro 61-5 inductores",
        drug_a_id="DRG-VORICONAZOL",
        target_id="DRG-RIFAMPICINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="contraindicated",
        clinical_consequence="Inducción metabólica extrema por rifampicina reduciendo concentraciones de voriconazol hasta niveles subterapéuticos con fracaso mortal en aspergilosis invasora.",
        onset_window="24-72 h tras iniciar rifampicina",
        action_now="COMBINACIÓN CONTRAINDICADA; sustituir rifampicina (si es posible) o emplear antifúngico no metabolizado por CYP (anfotericina B / equinocandina).",
        monitoring_required="Vigilancia clínica y TDM en caso de transición tras suspender rifampicina (inducción persiste ~2 semanas).",
        patient_risk_modifiers="Coinfección tuberculosis + aspergilosis.",
        mechanism="Inducción potente vía PXR de CYP2C19, CYP2C9 y CYP3A4 acelerando masivamente el aclaramiento de voriconazol (cuadro 61-5 p. 2240).",
        aucr_or_magnitude="Reducción masiva de AUC >80%-90% -> pérdida total de eficacia (p. 2240)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 p. 2240",
    ),
    _int(
        id="INT-T181-A5-029",
        source_chapter_id="CH-61",
        source_pages="2240",
        source_section="Azoles - Cuadro 61-5 inductores",
        drug_a_id="DRG-ITRACONAZOL",
        target_id="DRG-RIFAMPICINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="contraindicated",
        clinical_consequence="Pérdida casi total de exposición sistémica de itraconazol e hidroxiitraconazol con recaída o progresión fatal de micosis invasora.",
        onset_window="Primeros días",
        action_now="Evitar administración simultánea (cuadro 61-5 p. 2240); recurrir a esquemas antifúngicos sin metabolismo CYP3A4.",
        monitoring_required="Niveles plasmáticos indetectables si se combinaron inadvertidamente.",
        patient_risk_modifiers="Histoplasmosis o aspergilosis en paciente con TB.",
        mechanism="Inducción potente por rifampicina de CYP3A4 y P-gp eliminando itraconazol en primer paso y aclaramiento sistémico (p. 2240).",
        aucr_or_magnitude="Caída severa de niveles plasmáticos de itraconazol (p. 2240)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 p. 2240",
    ),
    _int(
        id="INT-T181-A5-030",
        source_chapter_id="CH-61",
        source_pages="2240",
        source_section="Azoles - Cuadro 61-5 inductores",
        drug_a_id="DRG-FLUCONAZOL",
        target_id="DRG-RIFAMPICINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="moderate_monitor",
        clinical_consequence="Reducción de concentraciones plasmáticas de fluconazol (~20-25% de aumento de aclaramiento) con posible respuesta subóptima en micosis profundas.",
        onset_window="Días tras inducción",
        action_now="Vigilar respuesta clínica y considerar incremento de dosis de fluconazol si se combina con rifampicina (cuadro 61-5 p. 2240).",
        monitoring_required="Evolución micológica y clínica.",
        patient_risk_modifiers="Meningitis criptocócica o candidemia con dosis limítrofes.",
        mechanism="Inducción moderada de metabolismo menor de fluconazol y transportadores por rifampicina (cuadro 61-5 p. 2240).",
        aucr_or_magnitude="Disminución significativa de exposición a fluconazol (cuadro 61-5 p. 2240)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 p. 2240",
    ),
    _int(
        id="INT-T181-A5-031",
        source_chapter_id="CH-61",
        source_pages="2239, 2244",
        source_section="Azoles - Cuadro 61-4",
        drug_a_id="DRG-FLUCONAZOL",
        target_id="FAM-SULFONILUREAS",
        target_type="family",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Aumento de concentraciones plasmáticas de glimepirida y glipizida con riesgo de hipoglucemia grave y prolongada.",
        onset_window="24-72 h",
        action_now="Monitorizar glucemia capilar estrechamente al iniciar fluconazol y reducir dosis de sulfonilurea según necesidad.",
        monitoring_required="Glucemia capilar frecuente y síntomas neuroglucopénicos.",
        patient_risk_modifiers="Ancianos, nefropatía crónica, ingesta alimentaria irregular.",
        mechanism="Inhibición moderada de CYP2C9 hepático por fluconazol reduciendo depuración de sulfonilureas (cuadros 61-3 y 61-4 pp. 2238-2239).",
        aucr_or_magnitude="Elevación marcada de exposición a sulfonilureas (p. 2239)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 pp. 2238-2239",
    ),
    _int(
        id="INT-T181-A5-032",
        source_chapter_id="CH-61",
        source_pages="2252",
        source_section="Terbinafina - ADME",
        drug_a_id="DRG-TERBINAFINA",
        target_id="DRG-RIFAMPICINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="moderate_monitor",
        clinical_consequence="La rifampicina disminuye las concentraciones plasmáticas de terbinafina con riesgo de fracaso terapéutico en onicomicosis o tiña.",
        onset_window="Primeros días",
        action_now="Evitar uso simultáneo o posponer tratamiento de onicomicosis hasta finalizar esquema con rifampicina.",
        monitoring_required="Respuesta clínica micológica.",
        patient_risk_modifiers="Tratamiento antituberculoso concomitante.",
        mechanism="Inducción del metabolismo hepático de primer paso y aclaramiento sistémico de terbinafina por rifampicina (p. 2252).",
        aucr_or_magnitude="Descenso significativo de niveles plasmáticos de terbinafina (p. 2252)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 p. 2252",
    ),
    # --- Antivirales no retrovirales y VHC (CH-62 y CH-63/APP-02) ---
    _int(
        id="INT-T181-A5-033",
        source_chapter_id="CH-62",
        source_pages="2274",
        source_section="Aciclovir - Efectos adversos e interacciones",
        drug_a_id="DRG-ACICLOVIR",
        target_id="DRG-PROBENECID",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="moderate_monitor",
        clinical_consequence="El probenecid reduce la secreción tubular renal de aciclovir prolongando su semivida y aumentando riesgo de neurotoxicidad o cristaluria en dosis altas.",
        onset_window="Horas",
        action_now="Vigilar función renal y síntomas del SNC (confusión, letargo); asegurar hidratación si se administran dosis IV.",
        monitoring_required="Creatinina sérica, estado neurológico.",
        patient_risk_modifiers="Dosis altas IV (encefalitis), disfunción renal previa.",
        mechanism="Bloqueo competitivo de transportadores aniónicos de secreción tubular renal (p. 2274).",
        aucr_or_magnitude="Disminución de aclaramiento renal y prolongación de t1/2 de aciclovir (p. 2274)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 62 p. 2274",
    ),
    _int(
        id="INT-T181-A5-034",
        source_chapter_id="CH-62",
        source_pages="2274",
        source_section="Aciclovir - Interacciones renales",
        drug_a_id="DRG-ACICLOVIR",
        target_id="DRG-CICLOSPORINA",
        target_type="drug",
        interaction_type="pharmacodynamic",
        severity_tier="major_action_required",
        clinical_consequence="Aumento del riesgo de nefrotoxicidad aguda e insuficiencia renal por suma de toxicidad tubular/vascular.",
        onset_window="24-72 h",
        action_now="Mantener hidratación intensiva con infusión lenta IV de aciclovir (>1 h) y vigilar creatinina y concentraciones de ciclosporina.",
        monitoring_required="Creatinina sérica diaria, ciclosporina sanguínea, diuresis.",
        patient_risk_modifiers="Trasplante de órgano sólido, infusión IV rápida sin hidratación.",
        mechanism="Nefrotoxicidad aditiva entre precipitación intratubular de aciclovir e isquemia aferente por ciclosporina (p. 2274).",
        aucr_or_magnitude="Incremento clínico de nefrotoxicidad en trasplantados (p. 2274)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 62 p. 2274",
    ),
    _int(
        id="INT-T181-A5-035",
        source_chapter_id="CH-62",
        source_pages="2274",
        source_section="Aciclovir - Secreción tubular activa",
        drug_a_id="DRG-ACICLOVIR",
        target_id="DRG-METOTREXATO",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Aciclovir puede disminuir la excreción renal de metotrexato aumentando riesgo de mielosupresión y toxicidad mucosa.",
        onset_window="24-72 h",
        action_now="Evitar aciclovir en dosis altas IV durante ciclos de metotrexato en dosis altas o vigilar estrictamente concentraciones de metotrexato y creatinina.",
        monitoring_required="Concentraciones séricas de metotrexato (en dosis altas), creatinina y biometría hemática.",
        patient_risk_modifiers="Pacientes oncológicos inmunodeprimidos con dosis altas IV.",
        mechanism="Competencia por secreción tubular renal activa de ácidos orgánicos (p. 2274).",
        aucr_or_magnitude="Retraso en depuración renal de metotrexato (p. 2274)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 62 p. 2274",
    ),
    _int(
        id="INT-T181-A5-036",
        source_chapter_id="CH-62",
        source_pages="2284, 2292",
        source_section="Oseltamivir - ADME",
        drug_a_id="DRG-OSELTAMIVIR",
        target_id="DRG-PROBENECID",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="moderate_monitor",
        clinical_consequence="El probenecid duplica la semivida plasmática del carboxilato de oseltamivir activo aumentando exposición sistémica.",
        onset_window="Horas",
        action_now="Vigilar tolerancia GI y efectos adversos; considerar reducción de frecuencia si hay insuficiencia renal adicional.",
        monitoring_required="Tolerancia clínica y función renal.",
        patient_risk_modifiers="Insuficiencia renal leve-moderada.",
        mechanism="Inhibición de la secreción tubular renal por vía aniónica del carboxilato de oseltamivir (pp. 2284, 2292).",
        aucr_or_magnitude="Duplicación de la t1/2 plasmática (2x, pp. 2284, 2292)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 62 pp. 2284, 2292",
    ),
    _int(
        id="INT-T181-A5-037",
        source_chapter_id="APP-02",
        source_pages="2978, 2981",
        source_section="Apéndice II - Inhibidores CYP3A (Cap. 63 omite monografía)",
        drug_a_id="DRG-TELAPREVIR",
        target_id="DRG-CICLOSPORINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="contraindicated",
        clinical_consequence="Incremento extremo de concentraciones sanguíneas de ciclosporina con riesgo grave de nefrotoxicidad aguda, hipertensión y neurotoxicidad.",
        onset_window="24-48 h",
        action_now="Evitar combinación o reducir drásticamente dosis e intervalo de ciclosporina bajo monitorización diaria intensiva en sangre entera (ref. Garg et al., p. 2981).",
        monitoring_required="Concentración sanguínea diaria de ciclosporina y creatinina.",
        patient_risk_modifiers="Trasplante hepático con VHC (contexto de referencia Garg et al., p. 2981).",
        mechanism="Inhibición potente y prolongada de CYP3A4 intestinal y hepático por telaprevir (ref. 19 pp. 2978, 2981).",
        aucr_or_magnitude="Elevación múltiple masiva del AUC (análogo a tacrolimús AUCR 78.0, ref. 19 p. 2981)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Apéndice II pp. 2978, 2981 ref. 19 (Nota: Cap. 63 omite monografía de telaprevir)",
    ),
    # --- Inhibidores de proteasa VIH (CH-64) y Antituberculosos (CH-65) ---
    _int(
        id="INT-T181-A5-038",
        source_chapter_id="CH-64",
        source_pages="2355, 2368",
        source_section="Atazanavir - Interacciones",
        drug_a_id="DRG-ATAZANAVIR",
        target_id="DRG-OMEPRAZOL",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="contraindicated",
        clinical_consequence="Los inhibidores de bomba de protones reducen drásticamente la solubilidad y absorción oral de atazanavir generando fallo virológico y resistencia VIH.",
        onset_window="Desde la primera dosis de omeprazol",
        action_now="EVITAR IBP en atazanavir sin ritonavir (p. 2355); en atazanavir/ritonavir evitar o limitar dosis máxima según pauta y separar tomas.",
        monitoring_required="Carga viral VIH-1 y adherencia.",
        patient_risk_modifiers="Pacientes tratados con atazanavir no potenciado (p. 2355).",
        mechanism="Elevación sostenida del pH gástrico por IBP reduciendo absorción pH-dependiente de atazanavir (pp. 2355, 2368).",
        aucr_or_magnitude="Reducción sustancial de biodisponibilidad oral (pp. 2355, 2368)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 64 pp. 2355, 2368",
    ),
    _int(
        id="INT-T181-A5-039",
        source_chapter_id="CH-64",
        source_pages="2355",
        source_section="Atazanavir - Contraindicación con inductores CYP3A4",
        drug_a_id="DRG-ATAZANAVIR",
        target_id="DRG-RIFAMPICINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="contraindicated",
        clinical_consequence="Pérdida severa de concentraciones plasmáticas de atazanavir con fracaso terapéutico virológico y aparición de mutaciones de resistencia.",
        onset_window="Primeros días",
        action_now="COMBINACIÓN CONTRAINDICADA (p. 2355). Sustituir rifampicina por rifabutina con ajuste de dosis según protocolo VIH-TB (cap. 65 p. 2402).",
        monitoring_required="Carga viral de VIH y pruebas hepáticas si ocurrió exposición.",
        patient_risk_modifiers="Coinfección VIH y tuberculosis.",
        mechanism="Inducción masiva de CYP3A4 y P-gp por rifampicina acelerando el metabolismo de primer paso y sistémico de atazanavir (p. 2355).",
        aucr_or_magnitude="Contraindicación absoluta explícita en Goodman 14e (p. 2355)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 64 p. 2355; Cap. 65 p. 2402",
    ),
    _int(
        id="INT-T181-A5-040",
        source_chapter_id="CH-64",
        source_pages="2354",
        source_section="Lopinavir - Interacciones",
        drug_a_id="DRG-LOPINAVIR",
        target_id="DRG-RIFAMPICINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="contraindicated",
        clinical_consequence="Reducción considerable de concentraciones plasmáticas de lopinavir con pérdida de eficacia antiviral además de hepatotoxicidad por metabolitos de ritonavir.",
        onset_window="Días tras inicio de rifampicina",
        action_now="Evitar combinación estándar lopinavir/ritonavir + rifampicina (pp. 2354, 2402); emplear rifabutina 150 mg/día o esquema ART alternativo.",
        monitoring_required="Transaminasas hepáticas (ALT/AST) y carga viral VIH.",
        patient_risk_modifiers="Coinfección VIH-tuberculosis.",
        mechanism="Activación de PXR por rifampicina induciendo masivamente CYP3A4 (reduciendo lopinavir y generando metabolitos reactivos de ritonavir; cap. 05 p. 208; cap. 64 p. 2354).",
        aucr_or_magnitude="Reducción considerable de lopinavir y riesgo de hepatotoxicidad severa (pp. 208, 2354)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 05 p. 208; Cap. 64 p. 2354; Cap. 65 p. 2402",
    ),
    _int(
        id="INT-T181-A5-041",
        source_chapter_id="CH-05",
        source_pages="208, 2353",
        source_section="Inducción hPXR / Ritonavir - Hepatotoxicidad",
        drug_a_id="DRG-RITONAVIR",
        target_id="DRG-RIFAMPICINA",
        target_type="drug",
        interaction_type="mixed",
        severity_tier="contraindicated",
        clinical_consequence="Inducción de CYP3A4 por rifampicina reduce concentraciones de ritonavir/IP acompañantes y aumenta drásticamente metabolitos reactivos hepatotóxicos causando lesión hepática severa.",
        onset_window="Días a primeras semanas",
        action_now="Evitar asociación de rifampicina con regímenes potenciados con ritonavir (cap. 05 p. 208; cap. 64 p. 2353); usar rifabutina en dosis reducida o cambiar ART.",
        monitoring_required="PFH frecuentes (transaminasas, bilirrubinas) y carga viral VIH.",
        patient_risk_modifiers="Coinfección VIH-TB, hepatopatía viral crónica (VHB/VHC).",
        mechanism="Rifampicina activa hPXR hepático induciendo CYP3A4 que bioactiva ritonavir hacia metabolitos reactivos causantes de estrés del retículo endoplásmico hepatocelular (cap. 05 p. 208).",
        aucr_or_magnitude="Alta incidencia documentada de hepatotoxicidad severa + fracaso virológico (p. 208)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 05 p. 208; Cap. 64 p. 2353",
    ),
    _int(
        id="INT-T181-A5-042",
        source_chapter_id="CH-64",
        source_pages="2353, 2354",
        source_section="Ritonavir y Lopinavir - Vehículo alcohólico",
        drug_a_id="DRG-LOPINAVIR",
        target_id="DRG-METRONIDAZOL",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Reacción tipo disulfiram grave (vómitos, enrojecimiento facial, taquicardia, hipotensión) si se administra la solución líquida oral (42% etanol) con metronidazol.",
        onset_window="Minutos a horas tras la toma",
        action_now="NO administrar solución oral de lopinavir/ritonavir (ni solución/cápsulas alcohólicas de ritonavir) junto con metronidazol; preferir tabletas recubiertas si es factible o alternativa.",
        monitoring_required="Signos autonómicos/digestivos agudos si hubo ingesta.",
        patient_risk_modifiers="Pacientes pediátricos o con disfagia que reciben solución líquida (42% alcohol; p. 2354).",
        mechanism="Inhibición de aldehído deshidrogenasa atribuida al metronidazol frente al excipiente etanol (42%) de la solución oral (pp. 2353-2354).",
        aucr_or_magnitude="Reacción disulfiram aguda clínicamente severa (p. 2354)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 64 pp. 2353-2354",
    ),
    _int(
        id="INT-T181-A5-043",
        source_chapter_id="CH-64",
        source_pages="2353",
        source_section="Ritonavir - Interacciones con sustratos CYP3A4",
        drug_a_id="DRG-RITONAVIR",
        target_id="DRG-TACROLIMUS",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="contraindicated",
        clinical_consequence="Aumento extremo (>10-50x) de concentraciones de tacrolimús con nefrotoxicidad fulminante, hiperpotasemia y neurotoxicidad grave.",
        onset_window="24 h",
        action_now="Si es inevitable en trasplantado con VIH, reducir dosis de tacrolimús de forma masiva (dosis mínimas semanales) guiado por TDM diaria en sangre entera.",
        monitoring_required="Concentración sanguínea diaria de tacrolimús, creatinina y potasio.",
        patient_risk_modifiers="Receptores de trasplante con infección por VIH.",
        mechanism="Inhibición mixta, competitiva e irreversible extremadamente potente de CYP3A4/P-gp por ritonavir persistiendo 2-3 días tras suspender (p. 2353).",
        aucr_or_magnitude="Elevación extrema comparable a otros inhibidores potentes CYP3A4 (p. 2353)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 64 p. 2353; Cap. 39 p. 1431",
    ),
    _int(
        id="INT-T181-A5-044",
        source_chapter_id="CH-64",
        source_pages="2353, 2354",
        source_section="Ritonavir / Lopinavir - Anticonceptivos hormonales",
        drug_a_id="DRG-RITONAVIR",
        target_id="DRG-LEVONORGESTREL",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Ritonavir induce glucuronosiltransferasas y CYP alterando la exposición de anticonceptivos hormonales combinados (AUC de etinilestradiol -40%) con riesgo de embarazo no deseado.",
        onset_window="Días a semanas",
        action_now="Utilizar métodos anticonceptivos alternativos o de respaldo (p. ej. dispositivo intrauterino o barrera; pp. 2353-2354).",
        monitoring_required="Verificación de método anticonceptivo adicional/SIU.",
        patient_risk_modifiers="Mujeres en edad fértil con ART basado en IP reforzado con ritonavir.",
        mechanism="Inducción moderada de glucuronosiltransferasas y enzimas hepáticas por ritonavir (pp. 2353-2354).",
        aucr_or_magnitude="AUC de etinilestradiol reducido ~40% (p. 2353)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 64 pp. 2353-2354",
    ),
    _int(
        id="INT-T181-A5-045",
        source_chapter_id="CH-65",
        source_pages="2382, 2408",
        source_section="Rifampicina - Anticonceptivos hormonales",
        drug_a_id="DRG-RIFAMPICINA",
        target_id="DRG-LEVONORGESTREL",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="contraindicated",
        clinical_consequence="Inducción hepática masiva que acelera el catabolismo de progestágenos y estrógenos anticonceptivos causando falla anticonceptiva y embarazo no deseado.",
        onset_window="Primeros días tras inicio de rifampicina (persiste ~2 semanas tras suspender)",
        action_now="Revisar anticoncepción ANTES de iniciar rifampicina (p. 2408); indicar anticoncepción no hormonal (DIU de cobre) o método de barrera confiable.",
        monitoring_required="Confirmar método anticonceptivo alternativo eficaz durante todo el ciclo + 1 mes post-rifampicina.",
        patient_risk_modifiers="Mujeres en edad fértil con TB o profilaxis meningocócica.",
        mechanism="Activación de PXR por rifampicina con fuerte inducción de CYP3A4, UGT y sulfotransferasas que metabolizan esteroides anticonceptivos (cap. 05 pp. 208-209; cap. 65 pp. 2382, 2408).",
        aucr_or_magnitude="Pérdida marcada de eficacia anticonceptiva hormonal sistémica (pp. 208, 2408)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 65 pp. 2382, 2408; Cap. 05 pp. 208-209",
    ),
    _int(
        id="INT-T181-A5-046",
        source_chapter_id="CH-65",
        source_pages="2382, 2408",
        source_section="Rifampicina - Inducción CYP3A4/P-gp sobre anticoagulantes",
        drug_a_id="DRG-RIFAMPICINA",
        target_id="FAM-DOAC-ANTI-XA",
        target_type="family",
        interaction_type="pharmacokinetic",
        severity_tier="contraindicated",
        clinical_consequence="Descenso drástico de concentraciones plasmáticas de rivaroxabán y apixabán con pérdida de anticoagulación y alto riesgo de tromboembolia/ictus.",
        onset_window="Días tras iniciar rifampicina",
        action_now="EVITAR combinación de rifampicina con inhibidores directos del factor Xa (rivaroxabán, apixabán); considerar anticoagulación alternativa (HBPM o warfarina con ajuste estrecho de INR).",
        monitoring_required="Signos clínicos de trombosis/embolia si hubo exposición previa.",
        patient_risk_modifiers="Pacientes con fibrilación auricular o TEV en tratamiento antituberculoso.",
        mechanism="Inducción potente dual vía PXR de CYP3A4 y glucoproteína P por rifampicina (pp. 2382, 2408; cap. 36).",
        aucr_or_magnitude="Reducción >50-80% de exposición a sustratos CYP3A4/P-gp",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 65 pp. 2382, 2408",
    ),
    _int(
        id="INT-T181-A5-047",
        source_chapter_id="CH-65",
        source_pages="2382, 2408",
        source_section="Rifampicina - Inmunosupresores CNI/mTOR",
        drug_a_id="DRG-RIFAMPICINA",
        target_id="FAM-INMUNOSUPRESORES-CNI-MTOR",
        target_type="family",
        interaction_type="pharmacokinetic",
        severity_tier="contraindicated",
        clinical_consequence="Aclaramiento acelerado de ciclosporina, tacrolimús, sirolimús y everolimús hacia niveles indetectables con alto riesgo de rechazo agudo del injerto.",
        onset_window="2-5 días",
        action_now="EVITAR rifampicina (considerar rifabutina como sustitutivo en coordinación con infectología/trasplante); de usarse, requeriría incrementos múltiples de dosis guiados por TDM intensiva (cap. 39 pp. 1433-1434; cap. 65 p. 2408).",
        monitoring_required="Concentraciones sanguíneas diarias/c/48 h de CNI/mTOR y función del injerto.",
        patient_risk_modifiers="Receptores de trasplante de órgano sólido con tuberculosis activa o latente.",
        mechanism="Inducción potente mediada por PXR de CYP3A4 hepático/intestinal y P-gp (pp. 1433-1434, 2382, 2408).",
        aucr_or_magnitude="Caída drástica de niveles sanguíneos de inmunosupresores con rechazo documentado (p. 1433)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 39 pp. 1433-1434; Cap. 65 pp. 2382, 2408",
    ),
    _int(
        id="INT-T181-A5-048",
        source_chapter_id="CH-65",
        source_pages="2388",
        source_section="Isoniazida - Cuadro 65-4 interacciones CYP2E1",
        drug_a_id="DRG-ISONIACIDA",
        target_id="DRG-PARACETAMOL",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Mayor riesgo de hepatotoxicidad aguda y necrosis hepática por paracetamol incluso a dosis terapéuticas altas.",
        onset_window="Horas a días tras ingestión de paracetamol",
        action_now="Limitar estrictamente dosis diaria de paracetamol o preferir analgésico alternativo seguro mientras recibe isoniazida.",
        monitoring_required="Transaminasas (ALT/AST), bilirrubinas, síntomas digestivos.",
        patient_risk_modifiers="Consumo de alcohol, ayuno o desnutrición, edad >60 años.",
        mechanism="Inducción débil de CYP2E1 por isoniazida (sobre todo tras suspender/fluctuar niveles) aumentando conversión de paracetamol al metabolito hepatotóxico NAPQI (cuadro 65-4 p. 2388; cap. 42 p. 1564).",
        aucr_or_magnitude="Potenciación clínica de hepatotoxicidad por paracetamol (cuadro 65-4 p. 2388)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 65 p. 2388 (cuadro 65-4); Cap. 42 p. 1564",
    ),
    _int(
        id="INT-T181-A5-049",
        source_chapter_id="CH-65",
        source_pages="2388",
        source_section="Isoniazida - Cuadro 65-4 inhibición CYP",
        drug_a_id="DRG-ISONIACIDA",
        target_id="DRG-FENITOINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Acumulación de fenitoína plasmática con toxicidad neurológica grave (nistagmo, ataxia, letargo, encefalopatía).",
        onset_window="3-10 días",
        action_now="Monitorizar concentraciones plasmáticas de fenitoína y síntomas cerebelosos al iniciar/suspender isoniazida; reducir dosis de fenitoína si aumenta.",
        monitoring_required="Niveles séricos de fenitoína (libre/total) y exploración neurológica (ataxia).",
        patient_risk_modifiers="Acetiladores lentos de NAT2 con niveles más altos de isoniazida.",
        mechanism="Inhibición potente de CYP2C19 hepático por isoniazida bloqueando el metabolismo de difenilhidantoinato (cuadro 65-4 p. 2388).",
        aucr_or_magnitude="Elevación marcada de fenitoína con neurotoxicidad (cuadro 65-4 p. 2388)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 65 p. 2388 (cuadro 65-4)",
    ),
    _int(
        id="INT-T181-A5-050",
        source_chapter_id="CH-65",
        source_pages="2388",
        source_section="Isoniazida - Cuadro 65-4 inhibición CYP3A",
        drug_a_id="DRG-ISONIACIDA",
        target_id="DRG-CARBAMAZEPINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Toxicidad neurológica por carbamazepina (mareo, diplopía, ataxia, somnolencia) más posible aumento de hepatotoxicidad de isoniazida.",
        onset_window="2-7 días",
        action_now="Monitorizar carbamazepinemia y clínica neurológica ajustando dosis; vigilar además pruebas hepáticas.",
        monitoring_required="Concentración plasmática de carbamazepina, síntomas neurológicos y PFH.",
        patient_risk_modifiers="Politerapia antiepiléptica, acetiladores lentos.",
        mechanism="Inhibición potente de CYP3A por isoniazida reduciendo el aclaramiento de carbamazepina (cuadro 65-4 p. 2388).",
        aucr_or_magnitude="Elevación rápida de carbamazepina plasmática con neurotoxicidad (cuadro 65-4 p. 2388)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 65 p. 2388 (cuadro 65-4)",
    ),
    _int(
        id="INT-T181-A5-051",
        source_chapter_id="CH-65",
        source_pages="2388",
        source_section="Isoniazida - Cuadro 65-4 warfarina",
        drug_a_id="DRG-ISONIACIDA",
        target_id="DRG-WARFARINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Posibilidad de aumento del riesgo hemorrágico (especialmente con dosis de isoniazida >300 mg/día), aunque cuando se combina con rifampicina suele predominar la inducción.",
        onset_window="3-7 días",
        action_now="Monitorizar INR estrechamente al iniciar o suspender isoniazida (especialmente en monoterapia de TB latente).",
        monitoring_required="TP/INR semanal al inicio y signos de hemorragia.",
        patient_risk_modifiers="Dosis >300 mg/día de INH, tratamiento de infección latente sin rifampicina.",
        mechanism="Inhibición del metabolismo de warfarina mediado por CYP2C9 (cuadro 65-4 p. 2388).",
        aucr_or_magnitude="Mayor riesgo de sangrado a dosis >300 mg/día (cuadro 65-4 p. 2388)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 65 p. 2388 (cuadro 65-4)",
    ),
    _int(
        id="INT-T181-A5-052",
        source_chapter_id="CH-65",
        source_pages="2383, 2408",
        source_section="Antituberculosos - Hepatotoxicidad combinada",
        drug_a_id="DRG-ISONIACIDA",
        target_id="DRG-PIRAZINAMIDA",
        target_type="drug",
        interaction_type="pharmacodynamic",
        severity_tier="moderate_monitor",
        clinical_consequence="Aunque son estándar en la fase inicial de TB activa, la combinación (más rifampicina) incrementa de forma aditiva el riesgo de hepatitis medicamentosa grave.",
        onset_window="Primeras 4-8 semanas",
        action_now="Obtener PFH basales antes de iniciar y repetir durante tratamiento; suspender fármacos hepatotóxicos ante elevación significativa de transaminasas o ictericia (pp. 2383, 2408).",
        monitoring_required="ALT, AST y bilirrubinas basales y periódicas, además de vigilancia de síntomas (náusea, vómito, anorexia, ictericia).",
        patient_risk_modifiers="Edad >60 años, hepatopatía crónica previa, consumo de alcohol.",
        mechanism="Toxicidad hepatocelular sinérgica/aditiva entre metabolitos reactivos de isoniazida y pirazinamida (pp. 2383, 2386, 2408).",
        aucr_or_magnitude="Riesgo aditivo documentado de hepatitis combinada (pp. 2383, 2408)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 65 pp. 2383, 2386, 2408",
    ),
    # --- Antihelmínticos (CH-68) y Nitroimidazoles (CH-67) ---
    _int(
        id="INT-T181-A5-053",
        source_chapter_id="CH-68",
        source_pages="2485-2486",
        source_section="Albendazol - ADME e interacciones",
        drug_a_id="DRG-ALBENDAZOL",
        target_id="DRG-JUGO-TORONJA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="moderate_monitor",
        clinical_consequence="El jugo de toronja multiplica por 3.2 las concentraciones máximas del metabolito activo sulfóxido de albendazol aunque acorta su semivida en 46%.",
        onset_window="Inmediato con dosis oral",
        action_now="Evitar administrar albendazol con jugo de toronja para evitar fluctuaciones impredecibles de exposición (administrar con comida grasa en cisticercosis/hidatidosis).",
        monitoring_required="Respuesta terapéutica y PFH en cursos prolongados.",
        patient_risk_modifiers="Ciclos prolongados para neurocisticercosis o hidatidosis.",
        mechanism="Inhibición de CYP3A4 en la mucosa intestinal por jugo de toronja (pp. 2485-2486).",
        aucr_or_magnitude="Cmáx de sulfóxido de albendazol 3.2x; t1/2 -46% (p. 2485)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 68 pp. 2485-2486",
    ),
    _int(
        id="INT-T181-A5-054",
        source_chapter_id="CH-68",
        source_pages="2486-2487",
        source_section="Albendazol - Usos e interacciones",
        drug_a_id="DRG-ALBENDAZOL",
        target_id="DRG-DEXAMETASONA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="minor",
        clinical_consequence="Los glucocorticoides incrementan las concentraciones plasmáticas del sulfóxido de albendazol activo (combinación terapéutica estándar previa en neurocisticercosis para reducir edema inflamatorio).",
        onset_window="Días de tratamiento conjunto",
        action_now="Mantener coadministración beneficiosa en neurocisticercosis monitorizando transaminasas y glucemia en tratamientos prolongados.",
        monitoring_required="PFH, recuento leucocitario y evolución neurológica en neurocisticercosis.",
        patient_risk_modifiers="Neurocisticercosis parenquimatosa múltiple o subaracnoidea.",
        mechanism="Modulación del metabolismo/aclaramiento hepático del sulfóxido de albendazol por glucocorticoides (pp. 2486-2487).",
        aucr_or_magnitude="Aumento favorable documentado de sulfóxido de albendazol plasmático (pp. 2486-2487)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 68 pp. 2486-2487",
    ),
    _int(
        id="INT-T181-A5-055",
        source_chapter_id="CH-67",
        source_pages="2467",
        source_section="Nitroimidazoles - Efectos tóxicos graves",
        drug_a_id="DRG-MEBENDAZOL",
        target_id="DRG-METRONIDAZOL",
        target_type="drug",
        interaction_type="pharmacodynamic",
        severity_tier="major_action_required",
        clinical_consequence="Mayor incidencia notificada de síndrome de Stevens-Johnson (SSJ) grave cuando se combinan dosis altas de metronidazol con mebendazol.",
        onset_window="Primeros días a 2 semanas",
        action_now="Evitar combinación simultánea de mebendazol con dosis altas de metronidazol; secuenciar o usar alternativa según indicación.",
        monitoring_required="Vigilancia inmediata de exantema, fiebre o lesiones mucosas; suspender ante cualquier erupción.",
        patient_risk_modifiers="Dosis altas simultáneas de ambos agentes.",
        mechanism="Reacción de hipersensibilidad cutánea grave potenciada por exposición simultánea (cap. 67 p. 2467).",
        aucr_or_magnitude="Asociación epidemiológica notificada con SSJ (p. 2467)",
        justified_alternatives=["DRG-ALBENDAZOL"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 67 p. 2467",
    ),
    # --- Inmunosupresores / Citotóxicos / Cinasa oncológicos (CH-39, CH-55, CH-70, CH-71) ---
    _int(
        id="INT-T181-A5-056",
        source_chapter_id="CH-39",
        source_pages="1431",
        source_section="Tacrolimús - Interacciones farmacológicas",
        drug_a_id="DRG-CICLOSPORINA",
        target_id="DRG-TACROLIMUS",
        target_type="drug",
        interaction_type="pharmacodynamic",
        severity_tier="contraindicated",
        clinical_consequence="Nefrotoxicidad aditiva o sinérgica grave e hipertensión/neurotoxicidad sin beneficio inmunosupresor adicional.",
        onset_window="Inmediato (primeras 24 h)",
        action_now="JAMÁS administrar juntos; dejar transcurrir un intervalo mínimo de >=24 h al rotar de ciclosporina a tacrolimús (p. 1431).",
        monitoring_required="Creatinina sérica, diuresis y niveles sanguíneos previos al cambio.",
        patient_risk_modifiers="Trasplante renal.",
        mechanism="Inhibición dual convergente sobre calcineurina vascular/tubular produciendo vasoconstricción arteriolar renal sinérgica (p. 1431).",
        aucr_or_magnitude="Contraindicación absoluta de coadministración (p. 1431)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 39 p. 1431",
    ),
    _int(
        id="INT-T181-A5-057",
        source_chapter_id="CH-39",
        source_pages="1433, 1434, 2956",
        source_section="Ciclosporina y Sirolimús - Interacciones",
        drug_a_id="DRG-CICLOSPORINA",
        target_id="DRG-SIROLIMUS",
        target_type="drug",
        interaction_type="mixed",
        severity_tier="major_action_required",
        clinical_consequence="Ciclosporina eleva la biodisponibilidad/AUC de sirolimús agravando dislipidemia y mielosupresión, mientras sirolimús potencia el deterioro renal inducido por ciclosporina.",
        onset_window="24-72 h",
        action_now="Administrar ciclosporina y sirolimús en horarios separados (p. 1433) con dosis reducida de CNI y TDM estrecha.",
        monitoring_required="Creatinina sérica, proteinuria, perfil lipídico, biometría hemática y niveles de ambos fármacos.",
        patient_risk_modifiers="Trasplante renal, TFG basal reducida.",
        mechanism="Competencia por CYP3A4/P-gp intestinal (ciclosporina aumenta F de sirolimús) y toxicidad parenquimatosa/tubular renal combinada (pp. 1433-1434, 2956).",
        aucr_or_magnitude="Incremento relevante de AUC de sirolimús y mayor disfunción renal a 1 año (pp. 1433-1434)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 39 pp. 1433-1434; Apéndice I p. 2956",
    ),
    _int(
        id="INT-T181-A5-058",
        source_chapter_id="CH-39",
        source_pages="1433, 2978",
        source_section="Ciclosporina / Cap. 05 - Jugo de toronja",
        drug_a_id="DRG-CICLOSPORINA",
        target_id="DRG-JUGO-TORONJA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Aumento errático e impredecible de concentraciones sanguíneas de ciclosporina con riesgo de nefrotoxicidad aguda e hipertensión.",
        onset_window="Inmediato tras ingesta oral",
        action_now="Prohibir el consumo de jugo de toronja en todo paciente tratado con ciclosporina (cap. 39 p. 1433; cap. 05 p. 206).",
        monitoring_required="Niveles sanguíneos de ciclosporina y creatinina ante ingesta accidental.",
        patient_risk_modifiers="Uso de formulaciones con absorción variable.",
        mechanism="Inhibición del metabolismo intestinal de primer paso por CYP3A4 y P-gp por furanocumarinas del jugo de toronja (p. 1433).",
        aucr_or_magnitude="Elevación clínicamente relevante de exposición sistémica oral (p. 1433)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 39 p. 1433; Cap. 05 p. 206",
    ),
    _int(
        id="INT-T181-A5-059",
        source_chapter_id="CH-39",
        source_pages="1433",
        source_section="Ciclosporina - Toxicidad renal y AINEs",
        drug_a_id="DRG-CICLOSPORINA",
        target_id="FAM-NSAID",
        target_type="family",
        interaction_type="pharmacodynamic",
        severity_tier="major_action_required",
        clinical_consequence="Nefrotoxicidad aditiva grave con caída aguda de la TFG, retención hidrosalina, hiperpotasemia y elevación de presión arterial.",
        onset_window="Horas a días",
        action_now="Evitar AINEs sistémicos en pacientes bajo ciclosporina (preferir paracetamol si no hay hepatopatía).",
        monitoring_required="Creatinina sérica, potasio y presión arterial.",
        patient_risk_modifiers="Trasplante renal, hipovolemia, uso de IECA/diuréticos.",
        mechanism="Pérdida de vasodilatación compensadora mediada por prostaglandinas (COX) frente a vasoconstricción arteriolar aferente por ciclosporina (p. 1433).",
        aucr_or_magnitude="Deterioro agudo frecuente de función renal (p. 1433)",
        justified_alternatives=["DRG-PARACETAMOL"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 39 p. 1433",
    ),
    _int(
        id="INT-T181-A5-060",
        source_chapter_id="CH-39",
        source_pages="1433",
        source_section="Ciclosporina - Interacciones farmacocinéticas",
        drug_a_id="DRG-CICLOSPORINA",
        target_id="DRG-DIGOXINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Disminución de la eliminación de digoxina con elevación plasmática y alto riesgo de intoxicación digitálica (arritmias, bradicardia).",
        onset_window="2-5 días",
        action_now="Reducir dosis de mantenimiento de digoxina y vigilar niveles séricos y ECG al iniciar o ajustar ciclosporina.",
        monitoring_required="Digoxinemia, ECG, potasio y creatinina.",
        patient_risk_modifiers="Disfunción renal inducida por ciclosporina.",
        mechanism="Inhibición potente de la glucoproteína P renal y biliar por ciclosporina reduciendo excreción de digoxina (p. 1433).",
        aucr_or_magnitude="Disminución sustancial del aclaramiento de digoxina (p. 1433)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 39 p. 1433",
    ),
    _int(
        id="INT-T181-A5-061",
        source_chapter_id="CH-39",
        source_pages="1435",
        source_section="Azatioprina - Interacciones farmacológicas",
        drug_a_id="DRG-AZATIOPRINA",
        target_id="FAM-IECA",
        target_type="family",
        interaction_type="pharmacodynamic",
        severity_tier="major_action_required",
        clinical_consequence="Riesgo aumentado de mielosupresión sinérgica con leucopenia, trombocitopenia y anemia potencialmente graves.",
        onset_window="Semanas de tratamiento combinado",
        action_now="Monitorizar biometría hemática completa de manera frecuente cuando se combine azatioprina con inhibidores de la ECA (p. 1435).",
        monitoring_required="Hemograma completo (neutrófilos, plaquetas, hemoglobina) periódico.",
        patient_risk_modifiers="Trasplante renal, anemia preexistente o actividad intermedia/baja de TPMT.",
        mechanism="Efecto mielosupresor aditivo sobre precursores hematopoyéticos (cap. 39 p. 1435).",
        aucr_or_magnitude="Aumento documentado de citopenias combinadas (p. 1435)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 39 p. 1435",
    ),
    _int(
        id="INT-T181-A5-062",
        source_chapter_id="CH-55",
        source_pages="2094, 2538",
        source_section="Metotrexato - Interacciones renales",
        drug_a_id="DRG-METOTREXATO",
        target_id="FAM-PENICILINAS",
        target_type="family",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Inhibición de la secreción tubular renal de metotrexato con riesgo de mielosupresión grave, mucositis y nefrotoxicidad.",
        onset_window="24-72 h",
        action_now="Evitar penicilinas durante regímenes con metotrexato de dosis altas o intermedias; vigilar creatinina, niveles de MTX y hemograma.",
        monitoring_required="Concentración de MTX (en dosis altas), hemograma y creatinina.",
        patient_risk_modifiers="Insuficiencia renal previa, dosis oncológicas de MTX.",
        mechanism="Competencia por transportadores tubulares renales de aniones orgánicos (OAT; cap. 55 p. 2094; cap. 70 p. 2538).",
        aucr_or_magnitude="Reducción significativa del aclaramiento renal de MTX (p. 2094)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 55 p. 2094; Cap. 70 p. 2538",
    ),
    _int(
        id="INT-T181-A5-063",
        source_chapter_id="CH-55",
        source_pages="2094",
        source_section="Metotrexato - Inhibidores de la bomba de protones",
        drug_a_id="DRG-METOTREXATO",
        target_id="DRG-OMEPRAZOL",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Retraso en la excreción renal de metotrexato (y su metabolito 7-OH-MTX) con riesgo de mielosupresión y toxicidad orgánica grave en dosis altas.",
        onset_window="24-72 h",
        action_now="Suspender omeprazol temporalmente antes de dosis altas de metotrexato (cap. 55 p. 2094) o vigilar estrechamente niveles séricos de MTX.",
        monitoring_required="Concentración plasmática de MTX, creatinina y recuentos hemáticos.",
        patient_risk_modifiers="Quimioterapia con dosis altas de MTX.",
        mechanism="Inhibición de la secreción tubular renal mediada por transportadores por omeprazol (cap. 55 p. 2094).",
        aucr_or_magnitude="Retraso significativo de eliminación de MTX (p. 2094)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 55 p. 2094",
    ),
    _int(
        id="INT-T181-A5-064",
        source_chapter_id="CH-71",
        source_pages="2613-2614",
        source_section="Inhibidores CDK4/6 - Interacciones CYP3A",
        drug_a_id="DRG-RIBOCICLIB",
        target_id="DRG-JUGO-TORONJA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Aumento de exposición sistémica a ribociclib con mayor riesgo de prolongación del QTc dependiente de concentración, neutropenia grave y neumonitis.",
        onset_window="Horas a días",
        action_now="Prohibir el consumo de jugo de toronja durante el tratamiento con ribociclib (pp. 2613-2614).",
        monitoring_required="ECG (QTc), electrolitos y biometría hemática cada 2 semanas.",
        patient_risk_modifiers="Antecedente de QT largo o uso concomitante de otros fármacos prolongadores de QT.",
        mechanism="Inhibición irreversible de CYP3A4 intestinal por furanocumarinas del jugo de toronja (pp. 2613-2614).",
        aucr_or_magnitude="Elevación sustancial de AUC similar a inhibidores fuertes CYP3A (pp. 2613-2614)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 71 pp. 2613-2614",
    ),
    _int(
        id="INT-T181-A5-065",
        source_chapter_id="CH-71",
        source_pages="2613-2614",
        source_section="Inhibidores CDK4/6 - Inhibidores fuertes CYP3A",
        drug_a_id="DRG-RIBOCICLIB",
        target_id="DRG-CLARITROMICINA",
        target_type="drug",
        interaction_type="mixed",
        severity_tier="contraindicated",
        clinical_consequence="Elevación marcada de ribociclib plasmático más prolongación aditiva del intervalo QTc (riesgo de torsades de pointes y neutropenia grado 3-4).",
        onset_window="24-72 h",
        action_now="EVITAR claritromicina (y demás inhibidores fuertes CYP3A: itraconazol, ketoconazol, posaconazol, voriconazol, ritonavir, telaprevir); preferir azitromicina si se requiere antibiótico sin inhibición CYP3A ni toxicidad aditiva, vigilando QTc.",
        monitoring_required="ECG frecuente (QTc), electrolitos (K+, Mg2+) y biometría hemática.",
        patient_risk_modifiers="Cardiopatía, hipopotasemia.",
        mechanism="Inhibición fuerte de CYP3A4 por claritromicina aumentando exposición de ribociclib más bloqueo aditivo de canales hERG/QTc (pp. 2613-2614; cap. 60 p. 2211).",
        aucr_or_magnitude="Aumento sustancial de exposición + riesgo arritmogénico sinérgico (p. 2613)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 71 pp. 2613-2614; Cap. 60 p. 2211",
    ),
    _int(
        id="INT-T181-A5-066",
        source_chapter_id="CH-71",
        source_pages="2613-2614",
        source_section="Inhibidores CDK4/6 - Sustratos CYP3A",
        drug_a_id="DRG-RIBOCICLIB",
        target_id="DRG-TACROLIMUS",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="major_action_required",
        clinical_consequence="Ribociclib inhibe potentemente CYP3A4 elevando concentraciones sanguíneas de tacrolimús con riesgo de nefrotoxicidad, neurotoxicidad y prolongación de QTc.",
        onset_window="24-72 h",
        action_now="Evitar o reducir dosis del sustrato CYP3A4 de índice estrecho bajo vigilancia estrecha sanguínea y electrocardiográfica (p. 2613).",
        monitoring_required="Niveles sanguíneos de tacrolimús, creatinina y QTc en ECG.",
        patient_risk_modifiers="Receptores de trasplante en tratamiento oncológico.",
        mechanism="Inhibición potente de CYP3A4 por ribociclib (AUCR 5.2 sobre midazolam; pp. 2613-2614, 2979).",
        aucr_or_magnitude="Inhibidor fuerte CYP3A4 (AUCR >=5x sobre sustratos sensibles; p. 2613, 2979)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 71 pp. 2613-2614; Apéndice II p. 2979",
    ),
    _int(
        id="INT-T181-A5-067",
        source_chapter_id="CH-71",
        source_pages="2640, 2978",
        source_section="Venetoclax - CYP3A4",
        drug_a_id="DRG-VENETOCLAX",
        target_id="DRG-ITRACONAZOL",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="contraindicated",
        clinical_consequence="Incremento masivo de exposición sistémica a venetoclax (similar a ketoconazol AUCR 7.9) con alto riesgo de síndrome de lisis tumoral mortal y neutropenia grave.",
        onset_window="24-48 h",
        action_now="Evitar inhibidores fuertes CYP3A especialmente en fase de escalado inicial (o aplicar reducción protocolizada severa en mantenimiento bajo supervisión hematológica).",
        monitoring_required="Electrolitos, ácido úrico, LDH, creatinina y recuento de neutrófilos.",
        patient_risk_modifiers="Alta carga tumoral en CLL, inicio de tratamiento.",
        mechanism="Inhibición potente de CYP3A4/5 por itraconazol bloqueando la depuración de venetoclax y su metabolito M27 (pp. 2640, 2966, 2978).",
        aucr_or_magnitude="Elevación esperada ~5-8x similar a ketoconazol (AUCR 7.9, p. 2978)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 71 p. 2640; Apéndice I p. 2966; Apéndice II p. 2978",
    ),
    _int(
        id="INT-T181-A5-068",
        source_chapter_id="CH-71",
        source_pages="2624, 2977",
        source_section="Midostaurina - CYP3A4",
        drug_a_id="DRG-MIDOSTAURINA",
        target_id="DRG-RIFAMPICINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="contraindicated",
        clinical_consequence="Reducción drástica de las concentraciones de midostaurina y sus metabolitos activos CGP52421/CGP62221 con riesgo de pérdida de eficacia antileucémica.",
        onset_window="Días tras iniciar rifampicina",
        action_now="Evitar inductores potentes de CYP3A4 (rifampicina, carbamazepina, fenitoína) durante tratamiento con midostaurina.",
        monitoring_required="Respuesta hematológica/médula ósea si ocurrió exposición previa.",
        patient_risk_modifiers="Pacientes con AML FLT3+ con infección micobacteriana.",
        mechanism="Inducción masiva de CYP3A4 vía PXR acelerando el aclaramiento de midostaurina y sus metabolitos activos (pp. 2624, 2934).",
        aucr_or_magnitude="Caída severa de exposición por metabolismo exclusivo CYP3A4 (p. 2624)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 71 p. 2624; Apéndice I p. 2934",
    ),
    # --- Vitaminas hematopoyéticas (CH-45) ---
    _int(
        id="INT-T181-A5-069",
        source_chapter_id="CH-45",
        source_pages="1715",
        source_section="Ácido fólico - Efectos adversos e interacciones",
        drug_a_id="DRG-ACIDO-FOLICO",
        target_id="DRG-FENITOINA",
        target_type="drug",
        interaction_type="pharmacokinetic",
        severity_tier="moderate_monitor",
        clinical_consequence="Las grandes dosis de ácido fólico pueden contrarrestar el efecto antiepiléptico de la fenitoína y aumentar la frecuencia de crisis convulsivas (además la fenitoína depleta folato).",
        onset_window="Días a semanas con dosis elevadas (>1 mg/día)",
        action_now="Limitar la suplementación a <=1 mg/día salvo indicación estricta y monitorizar control de crisis y fenitoinemia (p. 1715).",
        monitoring_required="Frecuencia de crisis convulsivas y concentraciones séricas de fenitoína.",
        patient_risk_modifiers="Niños susceptibles y epilépticos con dosis altas de folato (p. 1715).",
        mechanism="Antagonismo farmacocinético/farmacodinámico bidireccional entre folato exógeno y depuración/actividad de anticonvulsivos (pp. 1713, 1715).",
        aucr_or_magnitude="Riesgo clínico de pérdida de control convulsivo con dosis altas (p. 1715)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 45 pp. 1713, 1715",
    ),
    _int(
        id="INT-T181-A5-070",
        source_chapter_id="CH-45",
        source_pages="1715",
        source_section="Ácido fólico - Efectos adversos",
        drug_a_id="DRG-ACIDO-FOLICO",
        target_id="DRG-FENOBARBITAL",
        target_type="drug",
        interaction_type="pharmacodynamic",
        severity_tier="moderate_monitor",
        clinical_consequence="Las dosis elevadas de ácido fólico antagonizan la eficacia anticonvulsiva del fenobarbital favoreciendo crisis comiciales.",
        onset_window="Días a semanas",
        action_now="Mantener dosis suplementarias bajas (<=1 mg/día) si no existe deficiencia severa y vigilar niveles/control de crisis.",
        monitoring_required="Control clínico de convulsiones y niveles séricos de fenobarbital.",
        patient_risk_modifiers="Niños epilépticos y gestantes bajo fenobarbital.",
        mechanism="Interferencia de grandes cantidades de folato con la acción antiepiléptica del fenobarbital (p. 1715).",
        aucr_or_magnitude="Disminución clínica del control antiepiléptico (p. 1715)",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 45 p. 1715",
    ),
]


# ==============================================================================
# PATIENT CONTEXT RULES (CTX-T181-A5-001 .. CTX-T181-A5-042)
# Enums estrictos: context_domain en 8 valores válidos; severity_tier usa 'precaution' (NUNCA 'minor')
# ==============================================================================
CONTEXT_RULES = [
    # --- Gentamicina (CH-59) ---
    _ctx(
        id="CTX-T181-A5-001",
        source_chapter_id="CH-59",
        source_pages="2187-2188",
        source_section="Gentamicina - Dosis e insuficiencia renal",
        target_id="DRG-GENTAMICINA",
        applies_to_type="drug",
        context_domain="renal",
        condition_key="gentamicina_renal_crcl_lt_25",
        condition_label_es="Insuficiencia renal grave (CLcr < 25 mL/min)",
        threshold_spec="crcl_ml_min < 25",
        severity_tier="major_action_required",
        clinical_consequence="Acumulación sistémica prolongada de gentamicina con alto riesgo de nefrotoxicidad proximal aguda y ototoxicidad vestibular/coclear irreversible.",
        mechanism="Excreción >90% por filtración glomerular; la semivida aumenta de 2-3 h hasta 20-40x en anéfricos (pp. 2184-2185).",
        dose_adjustment_rule="EVITAR esquema de dosis única diaria (5-7 mg/kg c/24 h) si CLcr <25 mL/min; administrar dosis de carga estándar y prolongar intervalo a 36-48 h o emplear esquema dividido guiado por niveles plasmáticos (pp. 2187-2188).",
        action_now="Cambiar de dosis única diaria a intervalo extendido >=36-48 h o dosis dividida guiada por TDM (valle <1-2 mcg/mL).",
        monitoring_required="Concentraciones valle/pico y creatinina sérica diaria; suplementar tras hemodiálisis.",
        justified_alternatives=["DRG-CEFTRIAXONA"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 59 pp. 2184-2188",
    ),
    _ctx(
        id="CTX-T181-A5-002",
        source_chapter_id="CH-59",
        source_pages="2185-2186",
        source_section="Gentamicina - Embarazo",
        target_id="DRG-GENTAMICINA",
        applies_to_type="drug",
        context_domain="pregnancy",
        condition_key="gentamicina_pregnancy_caution",
        condition_label_es="Embarazo (riesgo de ototoxicidad fetal)",
        threshold_spec="boolean_flag equals true (gestación confirmada)",
        severity_tier="precaution",
        clinical_consequence="Se acumula en plasma fetal y líquido amniótico (sordera congénita documentada en la clase de aminoglucósidos).",
        mechanism="Paso transplacentario y acumulación renal/coclear fetal (pp. 2185-2186).",
        dose_adjustment_rule="Usar en el embarazo ÚNICAMENTE ante indicación clínica sólida sin alternativa segura y empleando esquema dividido (1.7-2 mg/kg c/8 h) con TDM estricta (pp. 2185-2187).",
        action_now="Evaluar betalactámico seguro alternativo; si es indispensable, usar esquema dividido con monitorización de niveles.",
        monitoring_required="Niveles plasmáticos valle/pico maternos y función renal.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 59 pp. 2185-2187",
    ),
    _ctx(
        id="CTX-T181-A5-003",
        source_chapter_id="CH-59",
        source_pages="2189",
        source_section="Aminoglucósidos - Bloqueo neuromuscular",
        target_id="FAM-AMINOGLUCOSIDOS",
        applies_to_type="family",
        context_domain="comorbidity",
        condition_key="aminoglycosides_myasthenia_gravis",
        condition_label_es="Miastenia grave o bloqueo neuromuscular activo",
        threshold_spec="cie10_prefix equals G70 (Miastenia grave)",
        severity_tier="contraindicated",
        clinical_consequence="Debilidad muscular aguda, parálisis diafragmática y paro respiratorio por bloqueo neuromuscular presináptico y postsináptico.",
        mechanism="Inhibición de la liberación presináptica de acetilcolina dependiente de Ca2+ y reducción de sensibilidad postsináptica en placa motora (p. 2189).",
        dose_adjustment_rule="Evitar aminoglucósidos en miastenia grave salvo amenaza vital sin alternativa; tener calcio IV disponible para revertir bloqueo agudo (p. 2189).",
        action_now="Suspender aminoglucósido y cambiar a familia alternativa; si ocurre apnea aguda administrar gluconato de calcio IV y soporte ventilatorio.",
        monitoring_required="Capacidad vital respiratoria, fuerza bulbar/motora.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 59 p. 2189",
    ),
    # --- Nitrofurantoína (CH-59) ---
    _ctx(
        id="CTX-T181-A5-004",
        source_chapter_id="CH-59",
        source_pages="2192, 2938",
        source_section="Nitrofurantoína - Contraindicación renal",
        target_id="DRG-NITROFURANTOINA",
        applies_to_type="drug",
        context_domain="renal",
        condition_key="nitrofurantoina_renal_impaired",
        condition_label_es="Insuficiencia renal (CLcr < 30 mL/min o disminución glomerular significativa)",
        threshold_spec="crcl_ml_min < 30",
        severity_tier="contraindicated",
        clinical_consequence="Fracaso terapéutico urinario por excreción insuficiente acompañado de acumulación sistémica con polineuropatía sensitivomotora grave.",
        mechanism="Excreción urinaria de nitrofurantoína disminuye linealmente con la depuración de creatinina impidiendo alcanzar concentración antibacteriana vesical (p. 2192).",
        dose_adjustment_rule="Contraindicada cuando existe alteración de la función glomerular (CLcr <30 mL/min); sustituir por fosfomicina o antibiótico sistémico ajustado (pp. 2192-2193).",
        action_now="No prescribir nitrofurantoína; sustituir por fosfomicina 3 g VO dosis única en cistitis no complicada.",
        monitoring_required="Función renal basal antes de prescribir nitrofurantoína.",
        justified_alternatives=["DRG-FOSFOMICINA"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 59 pp. 2192-2193",
    ),
    _ctx(
        id="CTX-T181-A5-005",
        source_chapter_id="CH-59",
        source_pages="2192",
        source_section="Nitrofurantoína - Embarazo y neonatos",
        target_id="DRG-NITROFURANTOINA",
        applies_to_type="drug",
        context_domain="pregnancy",
        condition_key="nitrofurantoina_pregnancy_avoid",
        condition_label_es="Embarazo (evitar según Goodman 14e)",
        threshold_spec="boolean_flag equals true (gestación)",
        severity_tier="contraindicated",
        clinical_consequence="Riesgo de hemólisis neonatal e inmadurez enzimática eritrocitaria fetal.",
        mechanism="Estrés oxidativo sobre eritrocitos fetales/neonatales con sistemas glutatión reducidos inmaduros (p. 2192).",
        dose_adjustment_rule="Goodman 14e establece explícitamente que la nitrofurantoína está contraindicada en mujeres embarazadas y lactantes <1 mes (p. 2192).",
        action_now="Evitar en embarazo; considerar fosfomicina o betalactámico urinario seguro (p. ej. amoxicilina/cefalexina si susceptible).",
        monitoring_required="Urocultivo de control en bacteriuria del embarazo.",
        justified_alternatives=["DRG-FOSFOMICINA", "DRG-CEFALEXINA"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 59 p. 2192",
    ),
    _ctx(
        id="CTX-T181-A5-006",
        source_chapter_id="CH-59",
        source_pages="2192",
        source_section="Nitrofurantoína - G6PD",
        target_id="DRG-NITROFURANTOINA",
        applies_to_type="drug",
        context_domain="comorbidity",
        condition_key="nitrofurantoina_g6pd_deficiency",
        condition_label_es="Deficiencia de glucosa-6-fosfato deshidrogenasa (G6PD)",
        threshold_spec="cie10_prefix equals D55.0 (Deficiencia de G6PD)",
        severity_tier="contraindicated",
        clinical_consequence="Crisis hemolítica aguda potencialmente grave con anemia e hiperbilirrubinemia.",
        mechanism="Generación de especies oxidantes en eritrocitos incapaces de regenerar NADPH/GSH por déficit de G6PD (p. 2192).",
        dose_adjustment_rule="Contraindicación absoluta en pacientes con déficit de G6PD conocido; sustituir por fosfomicina (pp. 2192-2193).",
        action_now="Evitar nitrofurantoína y reemplazar por fosfomicina.",
        monitoring_required="Hemograma, reticulocitos y LDH si hubo exposición accidental.",
        justified_alternatives=["DRG-FOSFOMICINA"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 59 pp. 2192-2193",
    ),
    _ctx(
        id="CTX-T181-A5-007",
        source_chapter_id="CH-59",
        source_pages="2192",
        source_section="Nitrofurantoína - Lactantes",
        target_id="DRG-NITROFURANTOINA",
        applies_to_type="drug",
        context_domain="age_pediatric",
        condition_key="nitrofurantoina_neonate_under_1mo",
        condition_label_es="Recién nacidos y lactantes menores de 1 mes",
        threshold_spec="age_years < 0.083 (menores de 1 mes)",
        severity_tier="contraindicated",
        clinical_consequence="Anemia hemolítica neonatal grave por inmadurez metabólica de eritrocitos.",
        mechanism="Inmadurez del sistema antioxidante eritrocitario (glutatión reductasa/G6PD; p. 2192).",
        dose_adjustment_rule="Contraindicada de forma absoluta en lactantes <1 mes (p. 2192).",
        action_now="No administrar en menores de 1 mes; emplear antibiótico neonatal aprobado según urocultivo.",
        monitoring_required="Hematocrito y bilirrubinas si hubo exposición.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 59 p. 2192",
    ),
    _ctx(
        id="CTX-T181-A5-008",
        source_chapter_id="CH-59",
        source_pages="2192",
        source_section="Nitrofurantoína - Fibrosis pulmonar en ancianos",
        target_id="DRG-NITROFURANTOINA",
        applies_to_type="drug",
        context_domain="age_elderly",
        condition_key="nitrofurantoina_elderly_chronic_lung",
        condition_label_es="Adultos mayores (uso prolongado / riesgo renal y pulmonar)",
        threshold_spec="age_years >= 65",
        severity_tier="precaution",
        clinical_consequence="Mayor incidencia de fibrosis pulmonar intersticial crónica en tratamientos supresores prolongados (>6 meses) y descenso oculto de la TFG con neuropatía.",
        mechanism="Toxicidad oxidativa crónica alveolar y acumulación sistémica por caída fisiológica de la filtración glomerular senil (p. 2192).",
        dose_adjustment_rule="Verificar CLcr >=30 mL/min antes de prescribir; evitar profilaxis indefinida no vigilada y suspender de inmediato ante disnea o tos seca (p. 2192).",
        action_now="Calcular CLcr real (Cockcroft-Gault) en todo adulto mayor; limitar duración a <=7-14 días en ITU aguda.",
        monitoring_required="Síntomas respiratorios (tos, disnea), función renal y parestesias.",
        justified_alternatives=["DRG-FOSFOMICINA"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 59 p. 2192",
    ),
    # --- Doxiciclina y Macrólidos y Clindamicina (CH-60) ---
    _ctx(
        id="CTX-T181-A5-009",
        source_chapter_id="CH-60",
        source_pages="2206-2207",
        source_section="Doxiciclina - Embarazo",
        target_id="DRG-DOXICICLINA",
        applies_to_type="drug",
        context_domain="pregnancy",
        condition_key="doxiciclina_pregnancy_contraindicated",
        condition_label_es="Embarazo (quelación ósea/dental fetal)",
        threshold_spec="boolean_flag equals true (gestación)",
        severity_tier="contraindicated",
        clinical_consequence="Tinción dental permanente amarillenta/parda en dentición primaria del feto, hipoplasia del esmalte y retraso del crecimiento óseo fetal.",
        mechanism="Depósito como complejo tetraciclina-ortofosfato cálcico en huesos y dientes en mineralización fetal (pp. 2206-2207).",
        dose_adjustment_rule="Evitar en el embarazo EXCEPTO en infecciones amenazantes para la vida sin alternativa eficaz (como fiebre manchada de las Montañas Rocosas; p. 2207).",
        action_now="Reemplazar por macrólido (azitromicina) o betalactámico según germen; mantener solo si se trata de rickettsiosis grave.",
        monitoring_required="Evaluación clínica obstétrica y alternativa segura.",
        justified_alternatives=["DRG-AZITROMICINA"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 pp. 2206-2207",
    ),
    _ctx(
        id="CTX-T181-A5-010",
        source_chapter_id="CH-60",
        source_pages="2206-2207",
        source_section="Doxiciclina - Pediatría <8 años",
        target_id="DRG-DOXICICLINA",
        applies_to_type="drug",
        context_domain="age_pediatric",
        condition_key="doxiciclina_pediatric_lt_8",
        condition_label_es="Niños menores de 8 años",
        threshold_spec="age_years < 8",
        severity_tier="major_action_required",
        clinical_consequence="Pigmentación dental permanente e hipoplasia del esmalte en dientes en desarrollo e inhibición transitoria del crecimiento peroneal.",
        mechanism="Quelación irreversible de calcio en tejidos calcificados en desarrollo (pp. 2206-2207).",
        dose_adjustment_rule="Evitar en niños <8 años salvo infecciones graves sin alternativa (rickettsiosis/RMSF o exposición a carbunco; pp. 2206-2207).",
        action_now="Utilizar azitromicina o betalactámico pediátrico salvo sospecha firme de rickettsiosis.",
        monitoring_required="Duración mínima indispensable si su uso es vital.",
        justified_alternatives=["DRG-AZITROMICINA"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 pp. 2206-2207",
    ),
    _ctx(
        id="CTX-T181-A5-011",
        source_chapter_id="CH-60",
        source_pages="2210",
        source_section="Claritromicina - Insuficiencia renal",
        target_id="DRG-CLARITROMICINA",
        applies_to_type="drug",
        context_domain="renal",
        condition_key="claritromicina_renal_crcl_lt_30",
        condition_label_es="Insuficiencia renal grave (CLcr < 30 mL/min)",
        threshold_spec="crcl_ml_min < 30",
        severity_tier="major_action_required",
        clinical_consequence="Acumulación del fármaco original y del metabolito activo 14-OH-claritromicina con mayor riesgo de prolongación QTc, tinnitus y toxicidad GI.",
        mechanism="Excreción renal combinada de claritromicina (20-40%) y metabolito 14-OH (10-15%) saturable (pp. 2209-2210).",
        dose_adjustment_rule="Reducir la dosis de claritromicina a la mitad (o duplicar intervalo posológico) SOLO cuando CLcr <30 mL/min (p. 2210).",
        action_now="Ajustar dosis en CLcr <30 mL/min o preferir azitromicina (sin ajuste renal).",
        monitoring_required="Síntomas auditivos (tinnitus), tolerancia GI y ECG si hay factores QTc.",
        justified_alternatives=["DRG-AZITROMICINA", "DRG-ERITROMICINA"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 pp. 2209-2210",
    ),
    _ctx(
        id="CTX-T181-A5-012",
        source_chapter_id="CH-60",
        source_pages="2213",
        source_section="Clindamicina - Disfunción hepática grave",
        target_id="DRG-CLINDAMICINA",
        applies_to_type="drug",
        context_domain="hepatic",
        condition_key="clindamicina_severe_hepatic",
        condition_label_es="Insuficiencia hepática grave",
        threshold_spec="hepatic_child_pugh equals C (insuficiencia hepática grave)",
        severity_tier="moderate_monitor",
        clinical_consequence="Prolongación de la semivida (>3 h) y acumulación plasmática aumentando riesgo de toxicidad digestiva y elevación de transaminasas.",
        mechanism="Metabolismo hepático predominante hacia metabolitos inactivos y N-desmetilclindamicina con excreción biliar (p. 2213).",
        dose_adjustment_rule="Ajustar/reducir la dosis de clindamicina en pacientes con insuficiencia hepática grave (p. 2213); no requiere ajuste en fallo renal.",
        action_now="Reducir frecuencia o dosis en hepatopatía grave y vigilar PFH.",
        monitoring_required="Transaminasas séricas y aparición de diarrea.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 p. 2213",
    ),
    _ctx(
        id="CTX-T181-A5-013",
        source_chapter_id="CH-60",
        source_pages="2211-2212",
        source_section="Macrólidos - Riesgo arrítmico cardíaco",
        target_id="FAM-MACROLIDOS",
        applies_to_type="family",
        context_domain="comorbidity",
        condition_key="macrolides_qt_cardiac_disease",
        condition_label_es="Síndrome de QT largo, bradicardia o cardiopatía estructural",
        threshold_spec="cie10_prefix equals I49 (Arritmias / QT prolongado)",
        severity_tier="major_action_required",
        clinical_consequence="Mayor riesgo de prolongación del intervalo QTc, taquicardia ventricular polimorfa (torsades de pointes) y muerte súbita cardiovascular (p. 2211-2212).",
        mechanism="Bloqueo de canales rectificadores tardíos de potasio cardiacos hERG/IKr (pp. 2211-2212).",
        dose_adjustment_rule="Evitar macrólidos en pacientes con QT largo congénito o adquirido, bradicardia no corregida o hipopotasemia; si se emplean, corregir K+/Mg2+ y monitorizar ECG.",
        action_now="Seleccionar doxiciclina u otro antibacteriano sin prolongación de QTc en cardiopatía de alto riesgo.",
        monitoring_required="ECG basal/seguimiento y electrolitos séricos (K+, Mg2+).",
        justified_alternatives=["DRG-DOXICICLINA"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 pp. 2211-2212",
    ),
    # --- Antimicóticos (CH-61) ---
    _ctx(
        id="CTX-T181-A5-014",
        source_chapter_id="CH-61",
        source_pages="2243-2244",
        source_section="Fluconazol - Ajuste renal",
        target_id="DRG-FLUCONAZOL",
        applies_to_type="drug",
        context_domain="renal",
        condition_key="fluconazol_renal_crcl",
        condition_label_es="Insuficiencia renal (CLcr <= 40 mL/min o hemodiálisis)",
        threshold_spec="crcl_ml_min <= 40",
        severity_tier="major_action_required",
        clinical_consequence="Acumulación sistémica prolongada de fluconazol aumentando riesgo de hepatotoxicidad, toxicidad neurológica y prolongación QTc.",
        mechanism="Más del 90% de la eliminación ocurre sin cambios por vía renal (pp. 2243, 2914).",
        dose_adjustment_rule="CLcr 21-40 mL/min: administrar cada 48 h; CLcr 10-20 mL/min: administrar cada 72 h; en hemodiálisis administrar 100-200 mg después de cada sesión de diálisis (p. 2243).",
        action_now="Mantener dosis inicial del día 1 y espaciar intervalo a c/48 h o c/72 h según CLcr.",
        monitoring_required="Creatinina sérica, QTc y PFH.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 pp. 2243-2244; Apéndice I p. 2914",
    ),
    _ctx(
        id="CTX-T181-A5-015",
        source_chapter_id="CH-61",
        source_pages="2244",
        source_section="Fluconazol - Embarazo",
        target_id="DRG-FLUCONAZOL",
        applies_to_type="drug",
        context_domain="pregnancy",
        condition_key="fluconazol_pregnancy_teratogenic",
        condition_label_es="Embarazo (riesgo teratogénico / tetralogía de Fallot)",
        threshold_spec="boolean_flag equals true (gestación)",
        severity_tier="contraindicated",
        clinical_consequence="Asociado a anomalías congénitas múltiples (incluyendo tetralogía de Fallot y malformaciones craneofaciales/esqueléticas) especialmente con uso repetido o dosis altas.",
        mechanism="Inhibición de enzimas CYP implicadas en embriogénesis fetal (p. 2244).",
        dose_adjustment_rule="Debe evitarse durante el embarazo (p. 2244); en candidosis vaginal emplear tratamiento tópico breve (nistatina o imidazol tópico).",
        action_now="No usar fluconazol sistémico en gestantes; sustituir por nistatina/antimicóticos tópicos locales.",
        monitoring_required="Control obstétrico si existió exposición involuntaria.",
        justified_alternatives=["DRG-NISTATINA"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 p. 2244",
    ),
    _ctx(
        id="CTX-T181-A5-016",
        source_chapter_id="CH-61",
        source_pages="2243",
        source_section="Itraconazol - Insuficiencia cardiaca",
        target_id="DRG-ITRACONAZOL",
        applies_to_type="drug",
        context_domain="comorbidity",
        condition_key="itraconazol_heart_failure",
        condition_label_es="Insuficiencia cardiaca congestiva o disfunción ventricular",
        threshold_spec="cie10_prefix equals I50 (Insuficiencia cardiaca)",
        severity_tier="contraindicated",
        clinical_consequence="Efecto inotrópico negativo capaz de desencadenar o agravar insuficiencia cardiaca congestiva aguda y edema pulmonar (advertencia de recuadro negro FDA).",
        mechanism="Efecto inotrópico negativo directo miocárdico independiente de otros factores (p. 2243).",
        dose_adjustment_rule="CONTRAINDICADO en pacientes con disfunción ventricular o antecedente de insuficiencia cardiaca para onicomicosis; en micosis graves usar solo si no existe alternativa (p. 2243).",
        action_now="Sustituir por terbinafina en onicomicosis o antifúngico alternativo en micosis sistémicas.",
        monitoring_required="Signos de disnea, edema periférico, estertores pulmonares; suspender de inmediato si aparece IC.",
        justified_alternatives=["DRG-TERBINAFINA"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 p. 2243",
    ),
    _ctx(
        id="CTX-T181-A5-017",
        source_chapter_id="CH-61",
        source_pages="2245",
        source_section="Voriconazol - Vehículo IV SBECD en daño renal",
        target_id="DRG-VORICONAZOL",
        applies_to_type="drug",
        context_domain="renal",
        condition_key="voriconazol_iv_sbecd_crcl_lt_50",
        condition_label_es="Insuficiencia renal moderada-grave (CLcr < 50 mL/min, formulación IV)",
        threshold_spec="crcl_ml_min < 50",
        severity_tier="major_action_required",
        clinical_consequence="Acumulación del vehículo sulfobutiléter-β-ciclodextrina (SBECD) presente en la presentación IV con empeoramiento de la función renal.",
        mechanism="El excipiente ciclodextrina SBECD de voriconazol IV se elimina exclusivamente por filtración glomerular (p. 2245).",
        dose_adjustment_rule="EVITAR voriconazol intravenoso si CLcr <50 mL/min; administrar la formulación ORAL a dosis estándar (voriconazol oral <2% renal no requiere ajuste; p. 2245).",
        action_now="Cambiar de voriconazol IV a voriconazol oral (200 mg VO c/12 h) si tolera vía oral y CLcr <50 mL/min.",
        monitoring_required="Creatinina sérica diaria y TDM de voriconazol.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 p. 2245",
    ),
    _ctx(
        id="CTX-T181-A5-018",
        source_chapter_id="CH-61",
        source_pages="2245",
        source_section="Voriconazol - Cirrosis / Insuficiencia hepática",
        target_id="DRG-VORICONAZOL",
        applies_to_type="drug",
        context_domain="hepatic",
        condition_key="voriconazol_cirrhosis_maintenance",
        condition_label_es="Cirrosis hepática leve a moderada (Child-Pugh A o B)",
        threshold_spec="hepatic_child_pugh in {'A', 'B'}",
        severity_tier="major_action_required",
        clinical_consequence="Acumulación desproporcionada de voriconazol (cinética no lineal) con hepatotoxicidad colestásica/hepatocelular y neurotoxicidad visual/alucinaciones.",
        mechanism="Eliminación casi exclusiva por metabolismo hepático CYP2C19/CYP2C9/CYP3A4 (p. 2244-2245).",
        dose_adjustment_rule="Administrar la dosis de impregnación estándar (6 mg/kg IV c/12 h x 2) y REDUCIR A LA MITAD (50%) la dosis diaria de mantenimiento en cirrosis leve a moderada (p. 2245).",
        action_now="Mantener carga y reducir mantenimiento al 50% guiando ajustes posteriores por TDM (objetivo 1-5 mg/L).",
        monitoring_required="Concentraciones valle de voriconazol y PFH periódicas.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 p. 2245",
    ),
    _ctx(
        id="CTX-T181-A5-019",
        source_chapter_id="CH-61",
        source_pages="2245",
        source_section="Voriconazol - Embarazo",
        target_id="DRG-VORICONAZOL",
        applies_to_type="drug",
        context_domain="pregnancy",
        condition_key="voriconazol_pregnancy_contraindicated",
        condition_label_es="Embarazo (teratogénesis documentada)",
        threshold_spec="boolean_flag equals true (gestación)",
        severity_tier="contraindicated",
        clinical_consequence="Teratogenicidad en estudios animales y riesgo fetal grave en humanos (p. 2245).",
        mechanism="Inhibición de enzimas esteroidogénicas/CYP durante organogénesis (p. 2245).",
        dose_adjustment_rule="CONTRAINDICADO en el embarazo (p. 2245).",
        action_now="Evitar en mujeres gestantes; consultar alternativa sistémica segura (p. ej. anfotericina B liposomal).",
        monitoring_required="Anticoncepción efectiva en mujeres fértiles.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 p. 2245",
    ),
    _ctx(
        id="CTX-T181-A5-020",
        source_chapter_id="CH-61",
        source_pages="2252",
        source_section="Terbinafina - Contraindicaciones hepática/renal/embarazo",
        target_id="DRG-TERBINAFINA",
        applies_to_type="drug",
        context_domain="hepatic",
        condition_key="terbinafina_hepatic_failure",
        condition_label_es="Insuficiencia hepática crónica o activa",
        threshold_spec="hepatic_child_pugh in {'A', 'B', 'C'} (insuficiencia hepática)",
        severity_tier="contraindicated",
        clinical_consequence="Riesgo muy raro pero potencialmente mortal de insuficiencia hepática aguda / hepatotoxicidad letal y menor aclaramiento del fármaco.",
        mechanism="Metabolismo hepático extenso con lesión hepatocelular/colestásica idiosincrásica rara (p. 2252).",
        dose_adjustment_rule="NO se recomienda tratamiento sistémico con terbinafina en insuficiencia hepática ni en hiperazoemia marcada (p. 2252).",
        action_now="Evitar terbinafina oral en hepatopatía o azotemia marcada; considerar tratamiento tópico.",
        monitoring_required="PFH basales antes de iniciar tratamiento oral prolongado.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 p. 2252",
    ),
    # --- Antivirales (CH-62) ---
    _ctx(
        id="CTX-T181-A5-021",
        source_chapter_id="CH-62",
        source_pages="2273-2274, 2963-2964",
        source_section="Aciclovir y valaciclovir - Eliminación renal",
        target_id="FAM-ANTIVIRALES-HERPES",
        applies_to_type="family",
        context_domain="renal",
        condition_key="antiherpeticos_renal_crcl_reduction",
        condition_label_es="Insuficiencia renal (reducción de CLcr o anuria)",
        threshold_spec="crcl_ml_min < 50",
        severity_tier="major_action_required",
        clinical_consequence="Semivida prolongada hasta ~20 h en anuria con riesgo grave de nefropatía cristalina intratubular y neurotoxicidad del SNC (confusión, agitación, alucinaciones, mioclonías).",
        mechanism="Eliminación renal exclusiva por filtración glomerular y secreción tubular (pp. 2273-2274, 2882).",
        dose_adjustment_rule="Ajustar dosis e intervalo proporcionalmente al CLcr (y administrar post-hemodiálisis) manteniendo hidratación intensa durante tratamiento IV (pp. 2273-2274).",
        action_now="Calcular CLcr, reducir dosis/espaciar intervalo según función renal e hidratar adecuadamente antes y durante infusión IV lenta.",
        monitoring_required="Creatinina sérica, diuresis y estado de conciencia/SNC.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 62 pp. 2273-2274; Apéndice I pp. 2882, 2963-2964",
    ),
    _ctx(
        id="CTX-T181-A5-022",
        source_chapter_id="CH-62",
        source_pages="2283",
        source_section="Oseltamivir - Cuadro 62-3 ajuste renal",
        target_id="DRG-OSELTAMIVIR",
        applies_to_type="drug",
        context_domain="renal",
        condition_key="oseltamivir_crcl_le_30",
        condition_label_es="Insuficiencia renal moderada-grave (CLcr <= 30 mL/min)",
        threshold_spec="crcl_ml_min <= 30",
        severity_tier="major_action_required",
        clinical_consequence="Acumulación sistémica del carboxilato de oseltamivir activo (95% excreción renal) aumentando náuseas, vómitos y cefalea.",
        mechanism="Eliminación urinaria del metabolito carboxilato activo de 95% (cuadro 62-3 p. 2283).",
        dose_adjustment_rule="Requiere reducción obligatoria de dosis/frecuencia cuando CLcr <=30 mL/min (cuadro 62-3 p. 2283).",
        action_now="Ajustar pauta de oseltamivir (espaciando intervalo a cada 24 h para tratamiento según protocolo renal) en CLcr <=30 mL/min.",
        monitoring_required="Función renal y tolerancia gastrointestinal.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 62 p. 2283 (cuadro 62-3)",
    ),
    # --- Antituberculosos (CH-65) ---
    _ctx(
        id="CTX-T181-A5-023",
        source_chapter_id="CH-65",
        source_pages="2385-2386, 2408",
        source_section="Isoniazida - Polimorfismo NAT2",
        target_id="DRG-ISONIACIDA",
        applies_to_type="drug",
        context_domain="comorbidity",
        condition_key="isoniazida_nat2_slow_vs_fast",
        condition_label_es="Fenotipo acetilador lento vs rápido de NAT2",
        threshold_spec="manual_key equals nat2_acetylator_polymorphism",
        severity_tier="precaution",
        clinical_consequence="Acetiladores lentos alcanzan concentraciones 3x mayores con mayor incidencia de neuropatía periférica y hepatotoxicidad; acetiladores rápidos tienen menor curación y más recaída/resistencia.",
        mechanism="Metabolismo hepático polimórfico por NAT2 explicando 88% de variabilidad en aclaramiento (t1/2 3 h en lentos vs 1 h en rápidos; pp. 2385-2386).",
        dose_adjustment_rule="Administrar piridoxina profiláctica (10-50 mg/día) especialmente en acetiladores lentos, ancianos, diabéticos, desnutridos o VIH; no suspender por elevaciones leves transitorias sin síntomas (pp. 2386, 2402).",
        action_now="Asociar piridoxina 10-50 mg/día y monitorizar transaminasas y parestesias distales.",
        monitoring_required="ALT/AST y examen sensitivo de extremidades.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 65 pp. 2385-2386, 2402, 2408",
    ),
    _ctx(
        id="CTX-T181-A5-024",
        source_chapter_id="CH-65",
        source_pages="2386, 2408",
        source_section="Isoniazida - Mayor hepatotoxicidad >60 años",
        target_id="DRG-ISONIACIDA",
        applies_to_type="drug",
        context_domain="age_elderly",
        condition_key="isoniazida_elderly_hepatotoxicity",
        condition_label_es="Adultos mayores (> 60 años): hepatotoxicidad aumentada",
        threshold_spec="age_years > 60",
        severity_tier="major_action_required",
        clinical_consequence="Incidencia progresivamente creciente de hepatitis grave inducida por isoniazida (rara <20 años; máxima >60 años, frecuentemente semanas 4-8) y mayor riesgo neuropático.",
        mechanism="Mayor acumulación/bioactivación a acetilhidrazina oxidada por CYP2E1 en tejido hepático senescente (pp. 2386, 2408).",
        dose_adjustment_rule="Monitorizar transaminasas basales y periódicas, educar sobre síntomas prodrómicos (anorexia, náusea, ictericia) y asociar siempre piridoxina 10-50 mg/día (pp. 2386, 2402, 2408).",
        action_now="Prescribir piridoxina 10-50 mg/día junto a INH y realizar vigilancia clínica/bioquímica hepática mensual en >60 años.",
        monitoring_required="ALT/AST y clínica de hepatitis/neuropatía periférica.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 65 pp. 2386, 2402, 2408",
    ),
    _ctx(
        id="CTX-T181-A5-025",
        source_chapter_id="CH-65",
        source_pages="2389, 2409",
        source_section="Etambutol - Insuficiencia renal",
        target_id="DRG-ETAMBUTOL",
        applies_to_type="drug",
        context_domain="renal",
        condition_key="etambutol_renal_adjustment",
        condition_label_es="Insuficiencia renal (incluyendo hemodiálisis)",
        threshold_spec="crcl_ml_min < 30",
        severity_tier="major_action_required",
        clinical_consequence="Acumulación sistémica (>10 mcg/mL) con alto riesgo de neuritis óptica retrobulbar y pérdida irreversible de agudeza visual y discriminación rojo-verde.",
        mechanism="~80% de etambutol se excreta inalterado por vía renal sin metabolismo previo (pp. 2389, 2911).",
        dose_adjustment_rule="Dosificar etambutol a razón de 15-25 mg/kg TRES VECES POR SEMANA en lugar de diariamente en insuficiencia renal e incluso en pacientes en hemodiálisis (pp. 2389, 2409).",
        action_now="Cambiar esquema diario a 15-25 mg/kg 3 veces/semana y realizar tamizaje oftalmológico basal/periódico.",
        monitoring_required="Agudeza visual (cartilla de Snellen) y visión de colores rojo-verde (Ishihara) antes de iniciar y mensualmente.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 65 pp. 2389, 2409; Apéndice I p. 2911",
    ),
    _ctx(
        id="CTX-T181-A5-026",
        source_chapter_id="CH-65",
        source_pages="2402",
        source_section="Etambutol - Pediatría <5 años",
        target_id="DRG-ETAMBUTOL",
        applies_to_type="drug",
        context_domain="age_pediatric",
        condition_key="etambutol_pediatric_lt_5",
        condition_label_es="Niños menores de 5 años",
        threshold_spec="age_years < 5",
        severity_tier="precaution",
        clinical_consequence="Dificultad clínica para evaluar objetivamente deterioro incipiente de la agudeza visual y discriminación cromática rojo-verde (riesgo de secuela visual no detectada).",
        mechanism="Toxicidad óptica dosis-dependiente difícil de detectar sin colaboración visual verbal en preescolares (p. 2402).",
        dose_adjustment_rule="Usar con extrema cautela en <5 años (limitar dosis a 15 mg/kg/día y suspender en cuanto se confirme susceptibilidad a isoniazida; p. 2402).",
        action_now="Retirar etambutol tan pronto se confirme antibiograma sensible a INH; vigilar respuesta visual pediátrica.",
        monitoring_required="Valoración oftalmológica adaptada a la edad y antibiograma temprano.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 65 p. 2402",
    ),
    _ctx(
        id="CTX-T181-A5-027",
        source_chapter_id="CH-65",
        source_pages="2383, 2408",
        source_section="Pirazinamida - Insuficiencia hepática y gota y renal",
        target_id="DRG-PIRAZINAMIDA",
        applies_to_type="drug",
        context_domain="hepatic",
        condition_key="pirazinamida_baseline_hepatic",
        condition_label_es="Disfunción hepática de base",
        threshold_spec="hepatic_child_pugh in {'A', 'B', 'C'}",
        severity_tier="contraindicated",
        clinical_consequence="Riesgo elevado de hepatitis grave (hasta 15% a dosis altas) y muerte rara por necrosis hepática.",
        mechanism="Hepatotoxicidad idiosincrásica/dependiente de exposición tras hidrólisis microsómica a ácido pirazinoico (p. 2383).",
        dose_adjustment_rule="EVITAR pirazinamida en individuos con disfunción hepática de base; si no puede usarse, el esquema con rifampicina + isoniazida + etambutol debe prolongarse de 6 a 9 meses (p. 2383).",
        action_now="Omitir pirazinamida en hepatopatía crónica previa y prolongar esquema de 3 fármacos (HRE) a 9 meses.",
        monitoring_required="Pruebas de función hepática basales y seriadas durante todo el tratamiento.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 65 pp. 2383, 2408",
    ),
    _ctx(
        id="CTX-T181-A5-028",
        source_chapter_id="CH-65",
        source_pages="2383, 2408",
        source_section="Pirazinamida - Insuficiencia renal y diálisis",
        target_id="DRG-PIRAZINAMIDA",
        applies_to_type="drug",
        context_domain="renal",
        condition_key="pirazinamida_renal_gfr",
        condition_label_es="Insuficiencia renal con TFG baja y hemodiálisis",
        threshold_spec="crcl_ml_min < 30",
        severity_tier="major_action_required",
        clinical_consequence="Acumulación de ácido 2-pirazinoico y 5-hidroxi-POA provocando hiperuricemia grave, artralgias/gota aguda y hepatotoxicidad.",
        mechanism="Excreción renal predominante de metabolitos hidroxilados; eliminada por hemodiálisis (pp. 2383, 2408).",
        dose_adjustment_rule="Reducir frecuencia de administración a 3 veces por semana en tasas de filtración glomerular bajas y readministrar después de cada sesión de hemodiálisis (pp. 2383, 2408).",
        action_now="Ajustar intervalo a 3 veces/semana posdiálisis.",
        monitoring_required="Ácido úrico sérico, función renal y transaminasas.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 65 pp. 2383, 2408",
    ),
    # --- Antihelmínticos (CH-68) ---
    _ctx(
        id="CTX-T181-A5-029",
        source_chapter_id="CH-68",
        source_pages="2487",
        source_section="Benzimidazoles - Embarazo",
        target_id="FAM-ANTIHELMINTICOS",
        applies_to_type="family",
        context_domain="pregnancy",
        condition_key="antihelminticos_pregnancy_first_trimester",
        condition_label_es="Embarazo (especialmente primer trimestre)",
        threshold_spec="gestational_weeks < 13",
        severity_tier="contraindicated",
        clinical_consequence="Embriotoxicidad/teratogenicidad experimental con benzimidazoles y seguridad incierta de ivermectina en gestantes.",
        mechanism="Inhibición de polimerización de tubulina en tejidos embrionarios en división rápida (pp. 2487, 2498).",
        dose_adjustment_rule="Evitar albendazol y mebendazol durante el primer trimestre del embarazo (OMS avala benzimidazoles en 2.º y 3.º trimestre por anemia ferropénica por uncinarias; evitar ivermectina por datos insuficientes; pp. 2487, 2498).",
        action_now="Diferir tratamiento antihelmíntico al segundo trimestre salvo urgencia materna vital.",
        monitoring_required="Edad gestacional y hemoglobina materna.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 68 pp. 2487, 2498",
    ),
    _ctx(
        id="CTX-T181-A5-030",
        source_chapter_id="CH-68",
        source_pages="2491, 2498",
        source_section="Ivermectina - Encefalopatía por Loa loa y peso <15 kg",
        target_id="DRG-IVERMECTINA",
        applies_to_type="drug",
        context_domain="comorbidity",
        condition_key="ivermectina_loiasis_high_load",
        condition_label_es="Coinfección por Loa loa con alta microfilaremia (>= 30 000 mf/mL)",
        threshold_spec="manual_key equals loa_loa_ge_30000_mf_ml",
        severity_tier="contraindicated",
        clinical_consequence="Encefalopatía aguda grave, discapacidad permanente o muerte tras administración de ivermectina en individuos con alta carga de microfilarias de Loa loa.",
        mechanism="Muerte masiva intravascular y capilar cerebral de microfilarias desencadenando reacción inflamatoria y oclusión microvascular (p. 2491).",
        dose_adjustment_rule="Evaluar microfilaremia por L. loa antes de tratar en zonas endémicas (África central/occidental); CONTRAINDICADA si >=30 000 microfilarias/mL y evitar combinación con albendazol+DEC donde coexiste loiosis u oncocercosis (pp. 2487, 2491).",
        action_now="Descartar loiosis de alta carga antes de administrar ivermectina en viajeros/residentes de zonas endémicas.",
        monitoring_required="Estado de conciencia y fiebre postratamiento.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 68 pp. 2487, 2491",
    ),
    _ctx(
        id="CTX-T181-A5-031",
        source_chapter_id="CH-68",
        source_pages="2490, 2498",
        source_section="Ivermectina - Pediatría",
        target_id="DRG-IVERMECTINA",
        applies_to_type="drug",
        context_domain="age_pediatric",
        condition_key="ivermectina_pediatric_lt_15kg",
        condition_label_es="Niños con peso corporal < 15 kg",
        threshold_spec="weight_kg < 15",
        severity_tier="major_action_required",
        clinical_consequence="Seguridad no establecida en niños <15 kg ni <5 años (riesgo teórico de paso por BHE inmadura / neurotoxicidad).",
        mechanism="Afinidad residual sobre receptores GABA del SNC si disminuye la eficacia de barrera hematoencefálica por P-gp (pp. 2490, 2498).",
        dose_adjustment_rule="Seguridad incierta en niños <15 kg (<5 años en oncocercosis): evitar administración sistémica rutinaria (pp. 2490, 2498).",
        action_now="En escabiosis/pediculosis de niños <15 kg utilizar tratamiento tópico alternativo seguro (ej. permetrina).",
        monitoring_required="Vigilancia clínica si su uso fuera estrictamente excepcional.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 68 pp. 2490, 2498",
    ),
    # --- Inmunosupresores / Antineoplásicos (CH-39, CH-55, CH-70, CH-71) ---
    _ctx(
        id="CTX-T181-A5-032",
        source_chapter_id="CH-55",
        source_pages="2093-2094, 2549",
        source_section="Tiopurinas - Polimorfismo TPMT",
        target_id="FAM-ANTIMETABOLITOS-ONCO",
        applies_to_type="family",
        context_domain="comorbidity",
        condition_key="tiopurinas_tpmt_deficiency",
        condition_label_es="Deficiencia genética de tiopurina metiltransferasa (TPMT) en tiopurinas",
        threshold_spec="manual_key equals tpmt_deficient_or_intermediate",
        severity_tier="contraindicated",
        clinical_consequence="Desviación masiva hacia nucleótidos citotóxicos 6-tioguanina causando aplasia medular profunda, pancitopenia potencialmente letal e infecciones oportunistas.",
        mechanism="Ausencia (~1 de cada 300 personas) o déficit intermedio (~10%) de metilación inactivadora por TPMT (cap. 55 p. 2093; cap. 70 p. 2549).",
        dose_adjustment_rule="Realizar genotipificación o actividad eritrocítica de TPMT antes de iniciar azatioprina o 6-mercaptopurina; reducir drásticamente dosis o evitar en homocigotos deficientes (p. 2093, 2549).",
        action_now="Solicitar TPMT basal; no iniciar dosis plenas de azatioprina o 6-MP en deficiencia homocigota.",
        monitoring_required="Biometría hemática completa semanal al inicio y PFH (metabolizadores rápidos elevan 6-MMP hepatotóxica).",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 55 pp. 2093-2094; Cap. 70 p. 2549",
    ),
    _ctx(
        id="CTX-T181-A5-033",
        source_chapter_id="CH-70",
        source_pages="2538-2540",
        source_section="Metotrexato - Insuficiencia renal y terceros espacios",
        target_id="DRG-METOTREXATO",
        applies_to_type="drug",
        context_domain="renal",
        condition_key="metotrexato_renal_and_third_space",
        condition_label_es="Insuficiencia renal (reducción de CLcr) o derrame pleural/ascitis",
        threshold_spec="crcl_ml_min < 60",
        severity_tier="contraindicated",
        clinical_consequence="Prolongación severa de fase terminal de eliminación y liberación lenta desde terceros espacios causando mielosupresión prolongada letal, mucositis grave y nefrotoxicidad cristalina.",
        mechanism="Excreción renal del 80-90% y atrapamiento lento en cavidades pleurales/peritoneales ampliadas (pp. 2538-2540).",
        dose_adjustment_rule="Reducir dosis de MTX en proporción exacta al descenso de CLcr; EVITAR regímenes de dosis altas en insuficiencia renal o derrames pleurales/ascitis no drenados; hidratar, alcalinizar y rescatar con ácido folínico o glucarpidasa (pp. 2538-2540).",
        action_now="Drenar derrames antes de dosis altas; ajustar o suspender MTX si deterioro de CLcr.",
        monitoring_required="Concentración de MTX a las 48 h (<1 uM objetivo para rescate estándar), creatinina, pH urinario y hemograma.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 70 pp. 2538-2540",
    ),
    _ctx(
        id="CTX-T181-A5-034",
        source_chapter_id="CH-70",
        source_pages="2539-2540, 2549",
        source_section="Antimetabolitos - Teratogenicidad",
        target_id="FAM-ANTIMETABOLITOS-ONCO",
        applies_to_type="family",
        context_domain="pregnancy",
        condition_key="antimetabolitos_pregnancy_teratogenic",
        condition_label_es="Embarazo (teratogénesis y efecto abortivo)",
        threshold_spec="boolean_flag equals true (gestación)",
        severity_tier="contraindicated",
        clinical_consequence="Metotrexato es abortivo y potente teratógeno; 6-mercaptopurina es teratógena en el primer trimestre del embarazo.",
        mechanism="Inhibición de síntesis de DNA/RNA en tejidos embrionarios y trofoblásticos de rápida proliferación (pp. 2539-2540, 2549).",
        dose_adjustment_rule="CONTRAINDICADO en embarazo deseado (suspender con antelación según protocolo); metotrexato se emplea médicamente como abortivo en combinación con prostaglandina (p. 2539; cap. 48 p. 1829).",
        action_now="Confirmar prueba negativa de embarazo antes de iniciar y garantizar anticoncepción efectiva.",
        monitoring_required="Prueba de embarazo previa y evaluación obstétrica ante exposición.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 70 pp. 2539-2540, 2549; Cap. 48 p. 1829",
    ),
    _ctx(
        id="CTX-T181-A5-035",
        source_chapter_id="CH-39",
        source_pages="1434",
        source_section="Sirolimús - Insuficiencia hepática",
        target_id="DRG-SIROLIMUS",
        applies_to_type="drug",
        context_domain="hepatic",
        condition_key="sirolimus_hepatic_impairment",
        condition_label_es="Daño hepático / insuficiencia hepática",
        threshold_spec="hepatic_child_pugh in {'A', 'B', 'C'}",
        severity_tier="major_action_required",
        clinical_consequence="Reducción sustancial del metabolismo CYP3A4 con elevación tóxica de sirolimús (hiperlipidemia, trombocitopenia, anemia, infecciones, retraso de cicatrización).",
        mechanism="Aclaramiento casi exclusivamente metabólico por CYP3A4 hepático (p. 1434).",
        dose_adjustment_rule="Reducir la dosis diaria de mantenimiento de sirolimús en aproximadamente un tercio (33%) en pacientes con daño hepático (p. 1434).",
        action_now="Disminuir dosis de mantenimiento ~33% y monitorizar concentraciones sanguíneas (objetivo 5-15 ng/mL).",
        monitoring_required="Sirolimús valle en sangre entera, lípidos y hemograma.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 39 p. 1434",
    ),
    _ctx(
        id="CTX-T181-A5-036",
        source_chapter_id="CH-71",
        source_pages="2613-2614",
        source_section="Ribociclib - Lactancia y QT largo",
        target_id="DRG-RIBOCICLIB",
        applies_to_type="drug",
        context_domain="lactation",
        condition_key="ribociclib_lactation_avoid",
        condition_label_es="Lactancia materna durante inhibidores CDK4/6",
        threshold_spec="boolean_flag equals true (lactancia)",
        severity_tier="contraindicated",
        clinical_consequence="Potencial toxicidad hematológica e inhibición de proliferación celular en el lactante.",
        mechanism="Paso potencial a leche materna de molécula pequeña antiproliferativa (p. 2613).",
        dose_adjustment_rule="Evitar la lactancia materna durante el tratamiento con inhibidores de CDK4/6 (pp. 2613-2614).",
        action_now="Suspender lactancia antes de iniciar ribociclib.",
        monitoring_required="Confirmar estado no gestacional ni lactancia al prescribir.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 71 pp. 2613-2614",
    ),
    # --- Vitaminas hematopoyéticas, Oxitocina, Levonorgestrel, NAC ---
    _ctx(
        id="CTX-T181-A5-037",
        source_chapter_id="CH-45",
        source_pages="1710, 1714-1715",
        source_section="Ácido fólico - Riesgo neurológico en deficiencia de vitamina B12",
        target_id="DRG-ACIDO-FOLICO",
        applies_to_type="drug",
        context_domain="comorbidity",
        condition_key="acido_folico_b12_masking",
        condition_label_es="Deficiencia no descartada o confirmada de vitamina B12 (anemia megaloblástica)",
        threshold_spec="cie10_prefix equals D51 (Anemia por deficiencia de vitamina B12)",
        severity_tier="major_action_required",
        clinical_consequence="La administración de grandes dosis de ácido fólico induce respuesta hematológica engañosa mientras el daño neurológico medular y encefálico por déficit de B12 progresa hacia secuela irreversible.",
        mechanism="El ácido fólico exógeno se reduce por DHFR a H4PteGlu evitando la 'trampa de metilfolato' para síntesis de DNA pero no sustituye a la adenosil/metilcobalamina neuronal (pp. 1710, 1714).",
        dose_adjustment_rule="Descartar SIEMPRE deficiencia de vitamina B12 (niveles séricos de B12 y metilmalonato) antes de administrar ácido fólico aislado >1 mg/día; en anemia megaloblástica grave urgente coadministrar B12 parenteral + folato (pp. 1710, 1714-1715).",
        action_now="Medir vitamina B12 sérica antes o junto al inicio de ácido fólico; no tratar anemia macrocítica inexplicada solo con folato.",
        monitoring_required="Vitamina B12 sérica, ácido metilmalónico, homocisteína y signos neurológicos (parestesias, ataxia).",
        justified_alternatives=["DRG-CIANOCOBALAMINA"],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 45 pp. 1710, 1714-1715",
    ),
    _ctx(
        id="CTX-T181-A5-038",
        source_chapter_id="CH-45",
        source_pages="1709",
        source_section="Cianocobalamina - Vía parenteral segura",
        target_id="DRG-CIANOCOBALAMINA",
        applies_to_type="drug",
        context_domain="comorbidity",
        condition_key="cianocobalamina_never_iv",
        condition_label_es="Anemia perniciosa o deficiencia grave (vía de administración)",
        threshold_spec="manual_key equals route_check_im_sc_never_iv",
        severity_tier="contraindicated",
        clinical_consequence="La administración intravenosa está contraindicada (p. 1709) y produce pérdida urinaria masiva inmediata sin saturación tisular eficaz ni seguridad parenteral; la vía oral es poco fiable en déficit grave con síntomas neurológicos.",
        mechanism="Saturación brusca de transcobalamina II en bolo IV excretando >90% por orina y riesgo anafilactoide parenteral (pp. 1709-1710).",
        dose_adjustment_rule="Administrar por vía INTRAMUSCULAR o SUBCUTÁNEA PROFUNDA (NUNCA intravenosa) en deficiencia severa o con alteración neurológica (p. 1709).",
        action_now="Verificar orden médica estricta IM o SC profunda (prohibir vía IV).",
        monitoring_required="Reticulocitos a los 2-5 días, hierro sérico (desciende rápido a 48 h al formar Hb) y B12 cada 3-6 meses.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 45 pp. 1709-1710",
    ),
    _ctx(
        id="CTX-T181-A5-039",
        source_chapter_id="CH-48",
        source_pages="1836-1837",
        source_section="Oxitocina - Hiperestimulación e intoxicación hídrica",
        target_id="DRG-OXITOCINA",
        applies_to_type="drug",
        context_domain="pregnancy",
        condition_key="oxitocina_intrapartum_high_alert",
        condition_label_es="Trabajo de parto (riesgo de hiperestimulación uterina e intoxicación hídrica)",
        threshold_spec="boolean_flag equals true (gestación en trabajo de parto)",
        severity_tier="major_action_required",
        clinical_consequence="Taquisistolia (>5 contracciones en 10 min) o tetania uterina con rotura uterina, traumatismo materno-fetal e hipoxia fetal; intoxicación hídrica grave (convulsiones, coma, muerte) si se infunden grandes volúmenes de líquidos hipotónicos.",
        mechanism="Sobreestimulación miometrial de OXTR más activación del receptor V2 de vasopresina con antidiuresis (pp. 1753-1754, 1836-1837).",
        dose_adjustment_rule="Usar bomba de infusión continua, NUNCA en inducción electiva sin indicación médica y esperar >=3 h tras misoprostol. Ante >5 contracciones/10 min o tetania SUSPENDER DE INMEDIATO (t1/2 12-15 min) y reiniciar luego a la mitad de dosis (pp. 1836-1837).",
        action_now="Suspender goteo de oxitocina ante taquisistolia/sufrimiento fetal; evitar diluyentes hipotónicos en volúmenes altos.",
        monitoring_required="Monitorización cardiotocográfica continua fetal/uterina, balance hídrico, sodio sérico y PA materna.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 46 pp. 1753-1754; Cap. 48 pp. 1836-1837",
    ),
    _ctx(
        id="CTX-T181-A5-040",
        source_chapter_id="CH-48",
        source_pages="1828",
        source_section="Progestágenos - Contraindicaciones",
        target_id="DRG-LEVONORGESTREL",
        applies_to_type="drug",
        context_domain="hepatic",
        condition_key="levonorgestrel_hepatic_tumor_or_disease",
        condition_label_es="Enfermedad hepática benigna o maligna (incluyendo tumores hepáticos)",
        threshold_spec="hepatic_child_pugh in {'A', 'B', 'C'}",
        severity_tier="contraindicated",
        clinical_consequence="Contraindicación de anticonceptivos con solo progestágeno por alteración del metabolismo esteroideo y posible estímulo de neoplasia hepática (p. 1828).",
        mechanism="Metabolismo hepático esteroideo comprometido y sensibilidad tumoral hepática a hormonas esteroideas (p. 1828).",
        dose_adjustment_rule="Contraindicado el uso regular anticonceptivo en hepatopatía benigna o maligna (además contraindicado en sangrado vaginal sin diagnóstico y cáncer de mama; p. 1828).",
        action_now="Recomendar método no hormonal (como DIU de cobre TCu380A).",
        monitoring_required="Confirmar ausencia de cáncer de mama, hepatopatía y descartar embarazo antes de insertar SIU.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 48 p. 1828",
    ),
    _ctx(
        id="CTX-T181-A5-041",
        source_chapter_id="CH-48",
        source_pages="1827",
        source_section="Anticonceptivos solo con progestágenos - Lactancia",
        target_id="DRG-LEVONORGESTREL",
        applies_to_type="drug",
        context_domain="lactation",
        condition_key="levonorgestrel_lactation_preferred",
        condition_label_es="Lactancia materna (ventaja sobre combinados con estrógeno)",
        threshold_spec="boolean_flag equals true (lactancia posparto)",
        severity_tier="precaution",
        clinical_consequence="A diferencia de los productos que contienen estrógenos (que disminuyen el volumen lácteo), los anticonceptivos de solo progestágeno NO reducen la lactancia materna (p. 1827).",
        mechanism="Ausencia del componente estrogénico supresor de la lactancia fisiológica posparto (p. 1827).",
        dose_adjustment_rule="Opción anticonceptiva favorable durante la lactancia materna (informar posibilidad de manchado irregular intercurrente; p. 1827).",
        action_now="Preferir levonorgestrel solo (SIU o minipíldora progestacional) frente a estrógenos combinados durante la lactancia.",
        monitoring_required="Asesorar sobre patrón de sangrado irregular.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 48 p. 1827",
    ),
    _ctx(
        id="CTX-T181-A5-042",
        source_chapter_id="CH-44",
        source_pages="1665",
        source_section="Mucolíticos - EPOC",
        target_id="DRG-N-ACETILCISTEINA",
        applies_to_type="drug",
        context_domain="comorbidity",
        condition_key="nac_copd_not_recommended",
        condition_label_es="EPOC, asma o bronquiectasias (uso mucolítico crónico)",
        threshold_spec="cie10_prefix equals J44 (EPOC / bronquitis crónica)",
        severity_tier="precaution",
        clinical_consequence="Los estudios clínicos en bronquitis crónica, asma y bronquiectasias han resultado decepcionantes; Goodman 14e NO recomienda N-acetilcisteína para tratar la EPOC (p. 1665).",
        mechanism="Eficacia mucolítica in vitro limitada e inconsistente clínicamente en enfermedad obstructiva crónica (p. 1665).",
        dose_adjustment_rule="Evitar uso rutinario crónico como mucolítico en EPOC; reservar NAC primordialmente como antídoto vital en sobredosis de paracetamol (>7.5 g o riesgo de hepatotoxicidad; cap. 42 p. 1565; cap. 44 p. 1665).",
        action_now="Priorizar broncodilatadores y corticoides inhalados basados en evidencia para EPOC; mantener NAC disponible para toxicología de paracetamol.",
        monitoring_required="Control clínico respiratorio estándar.",
        justified_alternatives=[],
        bibliographic_ref="Goodman & Gilman 14e, Cap. 44 p. 1665; Cap. 42 p. 1565",
    ),
]


# ==============================================================================
# ADVERSE REACTIONS (ADR-T181-A5-001 .. ADR-T181-A5-042)
# ==============================================================================
ADVERSE_REACTIONS = [
    _adr(
        id="ADR-T181-A5-001",
        source_chapter_id="CH-59",
        source_pages="2188-2189",
        target_id="DRG-GENTAMICINA",
        applies_to_type="drug",
        organ_system="Oído interno (vestibular y coclear)",
        reaction_name_es="Ototoxicidad vestibular y coclear irreversible",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Vértigo posicional, ataxia, oscilopsia, acúfenos de tono agudo o hipoacusia bilateral frecuentemente irreversibles (incidencia subclínica/audiométrica hasta ~25%; p. 2188).",
        mechanism="Acumulación en perilinfa/endolinfa y destrucción de células ciliadas vestibulares y cocleares (gentamicina afecta más vestíbulo que cóclea; p. 2188).",
        predisposing_factors="Concentraciones valle elevadas, tratamiento >5-7 días, insuficiencia renal, edad avanzada, coadministración de furosemida o polimorfismo mitocondrial.",
        action_now="SUSPENDER gentamicina de inmediato ante acúfenos, vértigo o alteración auditiva y cambiar a antibiótico no ototóxico.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 59 pp. 2188-2189",
    ),
    _adr(
        id="ADR-T181-A5-002",
        source_chapter_id="CH-59",
        source_pages="2188",
        target_id="DRG-GENTAMICINA",
        applies_to_type="drug",
        organ_system="Riñón",
        reaction_name_es="Nefrotoxicidad tubular proximal reversible",
        guardia_alert_tier="serious_monitor",
        clinical_presentation="Elevación progresiva de creatinina sérica (8%-26% en cursos >varios días), cilindruria y déficit de concentración urinaria habitualmente no oligúricos y reversibles al suspender (p. 2188).",
        mechanism="Captación por megalina y acumulación en lisosomas del túbulo contorneado proximal causando fosfolipidosis y necrosis celular (p. 2188).",
        predisposing_factors="Valles elevados, esquema en dosis múltiples frente a una toma/día, hipovolemia, edad avanzada, vancomicina/ciclosporina/IECA.",
        action_now="Suspender o ajustar intervalo guiado por niveles valle y optimizar hidratación del paciente.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 59 p. 2188",
    ),
    _adr(
        id="ADR-T181-A5-003",
        source_chapter_id="CH-59",
        source_pages="2192",
        target_id="DRG-NITROFURANTOINA",
        applies_to_type="drug",
        organ_system="Sistema respiratorio",
        reaction_name_es="Neumonitis aguda por hipersensibilidad y fibrosis pulmonar intersticial crónica",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Forma aguda: fiebre, escalofríos, tos, disnea e infiltrados con eosinofilia (días-semanas); forma crónica: disnea insidiosa y fibrosis intersticial irreversible tras meses de uso (p. 2192).",
        mechanism="Reacción de hipersensibilidad inmunitaria aguda y daño oxidativo alveolar crónico (p. 2192).",
        predisposing_factors="Edad avanzada y tratamientos profilácticos crónicos prolongados (>6 meses).",
        action_now="SUSPENDER nitrofurantoína inmediatamente de forma definitiva y realizar radiografía/evaluación pulmonar.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 59 p. 2192",
    ),
    _adr(
        id="ADR-T181-A5-004",
        source_chapter_id="CH-59",
        source_pages="2192",
        target_id="DRG-NITROFURANTOINA",
        applies_to_type="drug",
        organ_system="Sistema nervioso periférico",
        reaction_name_es="Polineuropatía sensitivomotora periférica grave",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Parestesias distales ascendentes en guante y calcetín con debilidad motora que puede progresar rápidamente si no se retira el fármaco (p. 2192).",
        mechanism="Acumulación sistémica neurotóxica cuando la depuración renal está comprometida (p. 2192).",
        predisposing_factors="Insuficiencia renal (CLcr <30 mL/min), uso prolongado y edad avanzada.",
        action_now="Suspender inmediatamente ante los primeros signos sensitivos (parestesias) para evitar daño axonal permanente.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 59 p. 2192",
    ),
    _adr(
        id="ADR-T181-A5-005",
        source_chapter_id="CH-60",
        source_pages="2206",
        target_id="DRG-DOXICICLINA",
        applies_to_type="drug",
        organ_system="Tubo digestivo (esófago)",
        reaction_name_es="Esofagitis y ulceración esofágica inducida por comprimidos",
        guardia_alert_tier="common_manageable",
        clinical_presentation="Odinofagia intensa aguda y dolor retroesternal urente poco después de deglutir la cápsula/tableta (p. 2206).",
        mechanism="Lesión cáustica ácida directa sobre la mucosa esofágica cuando la cápsula queda retenida por decúbito o poca agua (p. 2206).",
        predisposing_factors="Ingestión inmediatamente antes de acostarse o con insuficiente cantidad de líquido.",
        action_now="Indicar siempre toma en bipedestación/sedestación con un vaso lleno de agua y permanecer erguido >=30 min; suspender o cambiar si ocurre úlcera.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 p. 2206",
    ),
    _adr(
        id="ADR-T181-A5-006",
        source_chapter_id="CH-60",
        source_pages="2211",
        target_id="DRG-ERITROMICINA",
        applies_to_type="drug",
        organ_system="Hígado y vías biliares",
        reaction_name_es="Hepatitis colestásica aguda",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Náuseas, vómitos, cólico abdominal que simula colecistitis aguda seguido de ictericia, coluria, fiebre, leucocitosis y eosinofilia a los 10-20 días de iniciar (p. 2211).",
        mechanism="Reacción de hipersensibilidad hepática colestásica (históricamente más frecuente con la sal estolato en adultos; p. 2211).",
        predisposing_factors="Uso >10 días, exposición repetida, adultos y preparación estolato.",
        action_now="Suspender de inmediato y no reexponer a eritromicina.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 p. 2211",
    ),
    _adr(
        id="ADR-T181-A5-007",
        source_chapter_id="CH-60",
        source_pages="2208, 2211",
        target_id="DRG-TELITROMICINA",
        applies_to_type="drug",
        organ_system="Hígado",
        reaction_name_es="Hepatotoxicidad grave fulminante y exacerbación de miastenia grave",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Insuficiencia hepática aguda fulminante mortal (causa de retiro comercial en EE. UU.), visión borrosa y debilidad/paro respiratorio en miastenia grave (pp. 2208, 2211).",
        mechanism="Lesión hepatocelular grave y bloqueo colinérgico/neuromuscular en placa motora (pp. 2208, 2211).",
        predisposing_factors="Miastenia grave (contraindicación absoluta), hepatopatía.",
        action_now="No utilizar telitromicina habiendo alternativas seguras; suspender de inmediato ante ictericia o alteración visual.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 pp. 2208, 2211",
    ),
    _adr(
        id="ADR-T181-A5-008",
        source_chapter_id="CH-60",
        source_pages="2214",
        target_id="DRG-CLINDAMICINA",
        applies_to_type="drug",
        organ_system="Colon",
        reaction_name_es="Colitis seudomembranosa asociada a Clostridioides difficile",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Diarrea acuosa profusa o sanguinolenta, fiebre, cólicos abdominales, leucocitosis y placas seudomembranosas en colon (advertencia de recuadro negro FDA, OR ~16; p. 2214).",
        mechanism="Disrupción profunda de la microbiota anaerobia colónica que permite sobrecrecimiento de C. difficile productor de toxinas A y B (p. 2214).",
        predisposing_factors="Hospitalización, edad avanzada, uso prolongado de clindamicina o IBP.",
        action_now="SUSPENDER clindamicina inmediatamente ante diarrea persistente y realizar prueba de toxina C. difficile + tratamiento específico (vancomicina VO/fidaxomicina/metronidazol).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 p. 2214",
    ),
    _adr(
        id="ADR-T181-A5-009",
        source_chapter_id="CH-61",
        source_pages="2245",
        target_id="DRG-VORICONAZOL",
        applies_to_type="drug",
        organ_system="Sistema nervioso y ocular",
        reaction_name_es="Alteraciones visuales transitorias y alucinaciones visuales/auditivas",
        guardia_alert_tier="common_manageable",
        clinical_presentation="Visión borrosa, fotofobia, percepción alterada del brillo/colores en ~30% de pacientes (~30 min tras dosis y dura ~30 min) y alucinaciones visuales o auditivas ocasionales (p. 2245).",
        mechanism="Efecto retiniano reversible sobre la señalización fotorreceptora relacionado con concentraciones plasmáticas pico (p. 2245).",
        predisposing_factors="Inicio de tratamiento, concentraciones séricas >5 mg/L o polimorfismos CYP2C19.",
        action_now="Advertir al paciente para evitar conducción nocturna/maquinaria y verificar nivel valle TDM si aparecen alucinaciones persistentes.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 p. 2245",
    ),
    _adr(
        id="ADR-T181-A5-010",
        source_chapter_id="CH-61",
        source_pages="2241, 2243, 2245",
        target_id="FAM-AZOLES",
        applies_to_type="family",
        organ_system="Hígado y sistema cardiovascular",
        reaction_name_es="Hepatotoxicidad y prolongación del intervalo QTc",
        guardia_alert_tier="serious_monitor",
        clinical_presentation="Elevación de transaminasas hasta insuficiencia hepática rara (recuadro negro en itraconazol y alerta en voriconazol/fluconazol/ketoconazol) y arritmias por QTc prolongado (pp. 2241-2246).",
        mechanism="Inhibición de enzimas hepáticas/estrés hepatocelular y bloqueo de canales cardiacos de K+ hERG (pp. 2242-2246).",
        predisposing_factors="Uso con otros fármacos prolongadores de QT (haloperidol, metadona, pimozida, quinidina, amiodarona) y hepatopatía previa.",
        action_now="Solicitar PFH basales y periódicas y ECG si hay combinación con fármacos QT; suspender ante hepatitis clínica.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 pp. 2241-2246",
    ),
    _adr(
        id="ADR-T181-A5-011",
        source_chapter_id="CH-61",
        source_pages="2252",
        target_id="DRG-TERBINAFINA",
        applies_to_type="drug",
        organ_system="Hígado, sangre y piel",
        reaction_name_es="Hepatotoxicidad letal rara, neutropenia grave y SSJ/NET",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Muy raramente insuficiencia hepática fulminante, neutropenia severa, síndrome de Stevens-Johnson o necrólisis epidérmica tóxica (p. 2252).",
        mechanism="Toxicidad idiosincrásica inmunoalérgica/metabólica rara durante cursos sistémicos prolongados (p. 2252).",
        predisposing_factors="Hepatopatía previa o hiperazoemia marcada.",
        action_now="Suspender de inmediato ante ictericia, anorexia intensa, fiebre con úlceras cutáneas/mucosas o infección intercurrente.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 p. 2252",
    ),
    _adr(
        id="ADR-T181-A5-012",
        source_chapter_id="CH-62",
        source_pages="2274",
        target_id="DRG-ACICLOVIR",
        applies_to_type="drug",
        organ_system="Riñón y sistema nervioso central",
        reaction_name_es="Nefropatía obstructiva cristalina y neurotoxicidad del SNC (vía IV)",
        guardia_alert_tier="serious_monitor",
        clinical_presentation="Aumento rápido de creatinina por precipitación tubular de cristales y encefalopatía con confusión, letargo, temblor o alucinaciones (principales toxicidades limitantes IV; p. 2274).",
        mechanism="Baja solubilidad de aciclovir en orina concentrada dentro del túbulo distal y paso al LCR con aclaramiento renal disminuido (p. 2274).",
        predisposing_factors="Infusión IV rápida en bolo, deshidratación, insuficiencia renal previa y dosis altas.",
        action_now="Infundir siempre en >=1 h con expansión de volumen/hidratación IV; suspender o ajustar dosis ante disfunción renal (hemodiálisis en casos graves; p. 2274).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 62 p. 2274",
    ),
    _adr(
        id="ADR-T181-A5-013",
        source_chapter_id="CH-62",
        source_pages="2274",
        target_id="DRG-VALACICLOVIR",
        applies_to_type="drug",
        organ_system="Sangre y sistema nervioso central",
        reaction_name_es="Síndrome trombocitopénico trombótico (PTT/SHU) y neurotoxicidad en inmunodeprimidos",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Microangiopatía trombótica/trombocitopenia infrecuente potencialmente mortal en pacientes gravemente inmunodeprimidos (dosis altas), además de confusión y alucinaciones (p. 2274).",
        mechanism="Toxicidad endotelial/hematológica rara a exposiciones altas de aciclovir en VIH avanzado o trasplante (p. 2274).",
        predisposing_factors="Inmunosupresión avanzada, dosis altas prolongadas e insuficiencia renal no ajustada.",
        action_now="Suspender inmediatamente ante trombocitopenia inexplicable, anemia hemolítica microangiopática o síntomas graves del SNC.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 62 p. 2274",
    ),
    _adr(
        id="ADR-T181-A5-014",
        source_chapter_id="CH-64",
        source_pages="2355, 2368",
        target_id="DRG-ATAZANAVIR",
        applies_to_type="drug",
        organ_system="Hígado, vías biliares y riñón",
        reaction_name_es="Hiperbilirrubinemia indirecta frecuente (UGT1A1), colelitiasis y nefrolitiasis",
        guardia_alert_tier="common_manageable",
        clinical_presentation="Ictericia escleral/cutánea por bilirrubina no conjugada sin elevación de transaminasas (frecuente); en vigilancia poscomercialización cálculos renales por precipitación urinaria y colelitiasis/colestasis (pp. 2355, 2368).",
        mechanism="Inhibición competitiva de la enzima conjugadora UDP-glucuronosiltransferasa 1A1 (UGT1A1) y escasa solubilidad en orina (p. 2355).",
        predisposing_factors="Polimorfismo UGT1A1*28 (síndrome de Gilbert), deshidratación.",
        action_now="Diferenciar ictericia benigna por bilirrubina indirecta de hepatitis real midiendo ALT/AST; asegurar hidratación adecuada ante dolor cólico renal.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 64 pp. 2355, 2368",
    ),
    _adr(
        id="ADR-T181-A5-015",
        source_chapter_id="CH-64",
        source_pages="2353-2354, 2367-2368",
        target_id="FAM-ANTIRRETROVIRALES-IP",
        applies_to_type="family",
        organ_system="Metabolismo y aparato gastrointestinal",
        reaction_name_es="Dislipidemia severa, lipodistrofia e intolerancia gastrointestinal",
        guardia_alert_tier="serious_monitor",
        clinical_presentation="Hipertrigliceridemia e hipercolesterolemia marcadas dependientes de dosis (especialmente ritonavir y lopinavir/ritonavir), redistribución adiposa, náuseas, vómitos y diarrea frecuentes (pp. 2353-2354).",
        mechanism="Alteración del metabolismo lipídico hepático y adipocitario mediada por IP (menor impacto con atazanavir; pp. 2353-2355).",
        predisposing_factors="Tratamiento prolongado, dislipidemia basal, dosis terapéuticas altas de ritonavir.",
        action_now="Monitorizar perfil lipídico periódico y evaluar estatinas compatibles (evitando simvastatina/lovastatina).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 64 pp. 2353-2355, 2367-2368",
    ),
    _adr(
        id="ADR-T181-A5-016",
        source_chapter_id="CH-65",
        source_pages="2381, 2408",
        target_id="DRG-RIFAMPICINA",
        applies_to_type="drug",
        organ_system="Sistema inmunitario y riñón",
        reaction_name_es="Síndrome seudogripal, anemia hemolítica, trombocitopenia y nefritis intersticial/NTA",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Fiebre, escalofríos, mialgias y en casos infrecuentes eosinofilia, nefritis intersticial aguda, necrosis tubular aguda, trombocitopenia grave, hemólisis y choque (pp. 2381, 2408).",
        mechanism="Reacción inmunitaria mediada por anticuerpos antirrifampicina, mucho más común con dosificación intermitente en dosis altas (pp. 2381, 2408).",
        predisposing_factors="Esquemas intermitentes con dosis altas, mujeres y pacientes de ascendencia asiática.",
        action_now="SUSPENDER rifampicina de inmediato y definitivamente si aparece trombocitopenia, anemia hemolítica, insuficiencia renal aguda o choque.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 65 pp. 2381, 2408",
    ),
    _adr(
        id="ADR-T181-A5-017",
        source_chapter_id="CH-65",
        source_pages="2381",
        target_id="DRG-RIFAMPICINA",
        applies_to_type="drug",
        organ_system="Secreciones corporales y piel",
        reaction_name_es="Coloración rojizo-anaranjada inocua de orina, lágrimas y secreciones",
        guardia_alert_tier="common_manageable",
        clinical_presentation="Teñido anaranjado-rojizo característico de orina, heces, saliva, sudor, lágrimas y piel, con tinción permanente de lentes de contacto blandas (p. 2381).",
        mechanism="Eliminación del cromóforo pigmentado de rifampicina y sus metabolitos por secreciones fisiológicas (p. 2381).",
        predisposing_factors="Universal en pacientes tratados (utilizada también como marcador indirecto de adherencia).",
        action_now="Tranquilizar al paciente informando que es benigno y recomendar retirar lentes de contacto blandas durante el tratamiento.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 65 p. 2381",
    ),
    _adr(
        id="ADR-T181-A5-018",
        source_chapter_id="CH-65",
        source_pages="2386-2387, 2408",
        target_id="DRG-ISONIACIDA",
        applies_to_type="drug",
        organ_system="Hígado y sistema nervioso",
        reaction_name_es="Hepatitis grave, neuropatía periférica y tríada tóxica de sobredosis",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Hepatitis idiosincrásica/metabólica (semanas 4-8; ~0.1% grave), parestesias simétricas en pies y manos (2% sin piridoxina) y en sobredosis >=30 mg/kg o >1.5 g tríada de convulsiones refractarias + acidosis metabólica + coma (pp. 2386-2387).",
        mechanism="Metabolitos tóxicos vía CYP2E1 de acetilhidrazina en hígado; depleción de piridoxal 5'-fosfato bloqueando síntesis neuronal de GABA (pp. 2386-2387).",
        predisposing_factors="Edad >60 años, acetiladores lentos, desnutrición, alcoholismo, diabetes, VIH, embarazo.",
        action_now="Suspender ante hepatitis clínica o transaminasas elevadas sintomáticas; en sobredosis aguda administrar piridoxina IV gramo por gramo (o 70 mg/kg) + benzodiacepinas.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 65 pp. 2386-2387, 2408",
    ),
    _adr(
        id="ADR-T181-A5-019",
        source_chapter_id="CH-65",
        source_pages="2389, 2409",
        target_id="DRG-ETAMBUTOL",
        applies_to_type="drug",
        organ_system="Ojo y nervio óptico",
        reaction_name_es="Neuritis óptica retrobulbar dosis-dependiente",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Disminución unilateral o bilateral de la agudeza visual y pérdida de discriminación entre colores rojo y verde (15% a 50 mg/kg/día, 5% a 25 mg/kg/día y <1% a 15 mg/kg/día; p. 2389).",
        mechanism="Quelación de cationes/toxicidad axonal sobre fibras papilomaculares del nervio óptico dependiente de dosis y duración (p. 2389).",
        predisposing_factors="Dosis >=25 mg/kg/día, insuficiencia renal no ajustada y continuación tras el inicio de síntomas.",
        action_now="SUSPENDER etambutol inmediatamente ante cualquier descenso de agudeza visual o discromatopsia rojo-verde (la recuperación suele ocurrir tras retiro temprano, pero puede volverse permanente; p. 2389).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 65 pp. 2389, 2409",
    ),
    _adr(
        id="ADR-T181-A5-020",
        source_chapter_id="CH-65",
        source_pages="2383, 2408-2409",
        target_id="DRG-PIRAZINAMIDA",
        applies_to_type="drug",
        organ_system="Hígado y metabolismo (ácido úrico)",
        reaction_name_es="Hepatotoxicidad grave e hiperuricemia con crisis gotosa",
        guardia_alert_tier="serious_monitor",
        clinical_presentation="Lesión hepática (efecto adverso más grave; ictericia en 2%-3% con dosis altas previas, rara necrosis hepática) e hiperuricemia casi universal con artralgias o gota aguda (p. 2383).",
        mechanism="Toxicidad hepatocelular e inhibición de la excreción tubular renal de urato por ácido pirazinoico (p. 2383).",
        predisposing_factors="Hepatopatía crónica basal, dosis altas (>35-40 mg/kg) o antecedente de gota.",
        action_now="Suspender de inmediato ante indicios de daño hepático significativo; tratar episodios gotosos agudos si ocurren.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 65 pp. 2383, 2408-2409",
    ),
    _adr(
        id="ADR-T181-A5-021",
        source_chapter_id="CH-68",
        source_pages="2486-2487",
        target_id="DRG-ALBENDAZOL",
        applies_to_type="drug",
        organ_system="SNC, hígado y médula ósea",
        reaction_name_es="Reacción inflamatoria neurocística (aracnoiditis/edema), transaminitis y mielosupresión prolongada",
        guardia_alert_tier="serious_monitor",
        clinical_presentation="En neurocisticercosis: cefalea, convulsiones, edema cerebral, vasculitis o hidrocefalia por cisticercos moribundos; en uso crónico: elevación de transaminasas (más común) y supresión medular ocasional (pp. 2486-2487).",
        mechanism="Respuesta inmunitaria inflamatoria del hospedador a la muerte del parásito en SNC y toxicidad hepática/medular directa en cursos de 1-6 meses (pp. 2486-2487).",
        predisposing_factors="Neurocisticercosis múltiple sin cobertura con glucocorticoides/anticonvulsivos; cirrosis o tratamientos prolongados.",
        action_now="Iniciar glucocorticoides (dexametasona/prednisona) y anticonvulsivos ANTES de albendazol en neurocisticercosis; monitorizar PFH y hemograma en uso prolongado.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 68 pp. 2486-2487",
    ),
    _adr(
        id="ADR-T181-A5-022",
        source_chapter_id="CH-68",
        source_pages="2491",
        target_id="DRG-IVERMECTINA",
        applies_to_type="drug",
        organ_system="Sistema inmunitario y SNC",
        reaction_name_es="Reacción de tipo Mazzotti y encefalopatía asociada a Loa loa o defecto ABCB1",
        guardia_alert_tier="serious_monitor",
        clinical_presentation="Prurito, adenopatías dolorosas (5%-35%), fiebre alta, taquicardia e hipotensión en oncocercosis; encefalopatía discapacitante o letal en loiosis con >=30 000 mf/mL o mutación en MDR1/ABCB1 (p. 2491).",
        mechanism="Liberación masiva de antígenos de microfilarias moribundas o penetración cerebral sin eflujo P-gp (p. 2491).",
        predisposing_factors="Carga microfilárica alta de O. volvulus o Loa loa (>=30 000 mf/mL), mutación ABCB1.",
        action_now="Manejar reacciones leves con AAS/antihistamínicos y graves con glucocorticoides; descartar L. loa antes de tratar en zonas endémicas.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 68 p. 2491",
    ),
    _adr(
        id="ADR-T181-A5-023",
        source_chapter_id="CH-39",
        source_pages="1430-1435",
        target_id="FAM-INMUNOSUPRESORES-CNI-MTOR",
        applies_to_type="family",
        organ_system="Riñón, sistema nervioso y metabolismo",
        reaction_name_es="Nefrotoxicidad, hipertensión, neurotoxicidad y diabetes postrasplante",
        guardia_alert_tier="serious_monitor",
        clinical_presentation="Disfunción renal (principal causa de suspensión de ciclosporina), hipertensión (~50%-100%), temblor/cefalea/convulsiones, hiperpotasemia, dislipidemia (ciclosporina/mTOR) y diabetes de nuevo inicio (más alta con tacrolimús; pp. 1431-1434).",
        mechanism="Vasoconstricción arteriolar aferente renal, toxicidad directa sobre células β pancreáticas (tacrolimús) e inhibición mTOR de vías metabólicas (pp. 1431-1434).",
        predisposing_factors="Concentraciones valle supraterapéuticas, uso combinado con corticoides o entre CNI+mTOR, obesidad.",
        action_now="Monitorizar concentraciones sanguíneas estrechamente, creatinina, potasio, PA, perfil lipídico y glucemia; ajustar dosis o rotar según toxicidad.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 39 pp. 1430-1435",
    ),
    _adr(
        id="ADR-T181-A5-024",
        source_chapter_id="CH-39",
        source_pages="1435, 2094, 2549",
        target_id="DRG-AZATIOPRINA",
        applies_to_type="drug",
        organ_system="Médula ósea y páncreas",
        reaction_name_es="Mielosupresión (leucopenia > trombocitopenia > anemia) y pancreatitis aguda",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Neutropenia/leucopenia grave (especialmente en déficit de TPMT o con alopurinol), pancreatitis idiosincrásica (~5% en EII), hepatitis colestásica e infecciones virales oportunistas (VZV, HSV) y neoplasias (linfoma no Hodgkin 4x; pp. 1435, 2094).",
        mechanism="Incorporación de nucleótidos 6-tioguanina y toxicidad idiosincrásica pancreática/medular (pp. 1435, 2094).",
        predisposing_factors="Deficiencia TPMT, coadministración de alopurinol/IECA.",
        action_now="Suspender de inmediato ante pancreatitis aguda o neutropenia profunda/fiebre; vigilar biometría y PFH periódicamente.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 39 p. 1435; Cap. 55 p. 2094; Cap. 70 p. 2549",
    ),
    _adr(
        id="ADR-T181-A5-025",
        source_chapter_id="CH-70",
        source_pages="2524-2526, 2574-2575",
        target_id="DRG-CICLOFOSFAMIDA",
        applies_to_type="drug",
        organ_system="Vejiga, médula ósea, corazón e hígado",
        reaction_name_es="Cistitis hemorrágica por acroleína, mielosupresión, SIADH y cardiotoxicidad/VOD en dosis altas",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Hematuria macroscópica potencialmente letal (cistitis hemorrágica), neutropenia (nadir día 14), hiponatremia por SIADH (>50 mg/kg), necrosis miocárdica hemorrágica y VOD hepática (>200 mg/kg; pp. 2524-2526).",
        mechanism="Liberación urinaria de acroleína urotóxica y daño endotelial/alquilante de dosis altas (pp. 2524-2526).",
        predisposing_factors="Regímenes de altas dosis sin hidratación intensa o MESNA.",
        action_now="En tratamiento oral diario SUSPENDER DE INMEDIATO si aparece hematuria intensa (p. 2526); en dosis altas asegurar hidratación vigorosa y MESNA profiláctico.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 70 pp. 2524-2526, 2574-2575",
    ),
    _adr(
        id="ADR-T181-A5-026",
        source_chapter_id="CH-70",
        source_pages="2539-2540, 2577",
        target_id="DRG-METOTREXATO",
        applies_to_type="drug",
        organ_system="Médula ósea, epitelio GI, hígado y pulmón",
        reaction_name_es="Mielosupresión con sepsis/hemorragia, mucositis, neumonitis alérgica y cirrosis crónica",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Pancitopenia febril y úlceras mucosas graves (revierten en ~2 semanas salvo fallo renal), disnea/neumonitis intersticial alérgica, cirrosis en psoriasis prolongada y nefrotoxicidad en dosis altas (p. 2540).",
        mechanism="Inhibición de DHFR y retención prolongada de poliglutamatos en médula, riñón e hígado (pp. 2538-2540).",
        predisposing_factors="Insuficiencia renal, ascitis/derrame pleural, interacción con AINEs/TMP-SMX/IBP.",
        action_now="Administrar rescate con ácido folínico (y glucarpidasa si fallo renal + dosis altas), antibióticos de amplio espectro en neutropenia febril y suspender en neumonitis/cirrosis.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 70 pp. 2538-2540, 2577",
    ),
    _adr(
        id="ADR-T181-A5-027",
        source_chapter_id="CH-71",
        source_pages="2613-2614",
        target_id="DRG-RIBOCICLIB",
        applies_to_type="drug",
        organ_system="Corazón, pulmón, médula ósea y piel",
        reaction_name_es="Prolongación QTc dependiente de concentración, neumonitis intersticial, neutropenia y SSJ/NET",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Aumento del QTc, disnea/tos por enfermedad pulmonar intersticial/neumonitis, neutropenia grave (requiere hemograma c/2 semanas) y reacciones cutáneas graves SSJ/NET (pp. 2613-2614).",
        mechanism="Detención CDK4/6 en médula ósea y efecto directo dosis-dependiente sobre repolarización cardiaca/tejido pulmonar (pp. 2613-2614).",
        predisposing_factors="Coadministración de inhibidores CYP3A4 o fármacos prolongadores de QT, hipopotasemia.",
        action_now="Monitorizar ECG, electrolitos y biometría hemática; suspender de inmediato ante neumonitis, SSJ/NET o QTc marcadamente prolongado.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 71 pp. 2613-2614",
    ),
    _adr(
        id="ADR-T181-A5-028",
        source_chapter_id="CH-71",
        source_pages="2624",
        target_id="DRG-MIDOSTAURINA",
        applies_to_type="drug",
        organ_system="Médula ósea y corazón",
        reaction_name_es="Leucopenia y trombocitopenia graves prolongadas y prolongación del intervalo QT",
        guardia_alert_tier="serious_monitor",
        clinical_presentation="Citopenias graves y prolongadas, mucositis, infecciones respiratorias altas, diarrea, dolor musculoesquelético y prolongación del intervalo QT (p. 2624).",
        mechanism="Inhibición multicinasa de progenitores mieloides (FLT3/KIT) y canales cardiacos de repolarización (p. 2624).",
        predisposing_factors="Combinación con quimioterapia de inducción o inhibidores CYP3A4 (metabolitos t1/2 hasta 482 h).",
        action_now="Vigilar biometría hemática, electrolitos y ECG periódicos durante todo el ciclo.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 71 p. 2624",
    ),
    _adr(
        id="ADR-T181-A5-029",
        source_chapter_id="CH-71",
        source_pages="2640, 2647",
        target_id="DRG-VENETOCLAX",
        applies_to_type="drug",
        organ_system="Médula ósea y tubo digestivo",
        reaction_name_es="Neutropenia grave, trombocitopenia, anemia y toxicidad fetal",
        guardia_alert_tier="serious_monitor",
        clinical_presentation="Neutropenia (frecuente), trombocitopenia, anemia, diarrea, náuseas, fatiga, infecciones respiratorias altas y riesgo de daño fetal (pp. 2640, 2647).",
        mechanism="Restablecimiento potente de la apoptosis mediada por BAX/BAK al bloquear BCL-2 en células mieloides/tumorales (pp. 2639-2640).",
        predisposing_factors="Coadministración de comidas ricas en grasas (↑ exposición 5x) o inhibidores CYP3A4.",
        action_now="Vigilar recuentos hemáticos estrechamente, estandarizar toma con comidas según protocolo y suspender/ajustar si neutropenia febril.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 71 pp. 2639-2640, 2647; Apéndice I p. 2966",
    ),
    _adr(
        id="ADR-T181-A5-030",
        source_chapter_id="CH-46",
        source_pages="1753-1754, 1836-1837",
        target_id="DRG-OXITOCINA",
        applies_to_type="drug",
        organ_system="Útero, feto, sistema cardiovascular y equilibrio hídrico",
        reaction_name_es="Tetania/rotura uterina, hipoxia fetal, hipotensión refleja e intoxicación hídrica",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Contracciones >5 en 10 min o tetania uterina con sufrimiento fetal/rotura uterina; hipotensión con taquicardia refleja (agravada con anestesia profunda); convulsiones/coma por intoxicación hídrica hiponatrémica (pp. 1753-1754, 1836-1837).",
        mechanism="Hiperestimulación OXTR miometrial, vasodilatación periférica a dosis altas y activación antidiurética V2 renal con fluidos hipotónicos (pp. 1753-1754, 1836-1837).",
        predisposing_factors="Infusión sin bomba, administración <3 h tras misoprostol, dosis altas en solución glucosada hipotónica o anestesia profunda.",
        action_now="SUSPENDER la infusión IV de inmediato ante hiperestimulación uterina (>5 contracciones/10 min) o sufrimiento fetal (t1/2 12-15 min permite reversión rápida; p. 1836).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 46 pp. 1753-1754; Cap. 48 pp. 1836-1837",
    ),
    _adr(
        id="ADR-T181-A5-031",
        source_chapter_id="CH-48",
        source_pages="1827-1828",
        target_id="DRG-LEVONORGESTREL",
        applies_to_type="drug",
        organ_system="Aparato reproductor y endocrino",
        reaction_name_es="Manchado irregular, amenorrea y complicaciones locales de SIU (expulsión/perforación)",
        guardia_alert_tier="common_manageable",
        clinical_presentation="Manchado irregular impredecible los primeros 3-6 meses y amenorrea al año (30%-40% con LNg20); efectos sistémicos como acné, cefalea, sensibilidad mamaria; rara perforación (~1/1 000) o expulsión de SIU (3%-6%; pp. 1827-1828).",
        mechanism="Atrofia decidual endometrial continua por progestágeno local/sistémico y actividad androgénica leve de derivados 19-nor (pp. 1827-1828).",
        predisposing_factors="Inserción difícil o distorsión uterina para mala posición/perforación del SIU.",
        action_now="Evaluar dolor pélvico persistente >3 meses o hilos ausentes para descartar expulsión/perforación quirúrgica; tranquilizar sobre sangrado leve.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 48 pp. 1827-1828",
    ),
    _adr(
        id="ADR-T181-A5-032",
        source_chapter_id="CH-67",
        source_pages="2467",
        target_id="DRG-TINIDAZOL",
        applies_to_type="drug",
        organ_system="Sistema nervioso y tubo digestivo",
        reaction_name_es="Sabor metálico, cefalea, reacción disulfiram con alcohol y neurotoxicidad sensitiva",
        guardia_alert_tier="serious_monitor",
        clinical_presentation="Cefalea, náuseas, sequedad bucal y sabor metálico frecuentes; mareo, vértigo, ataxia, parestesias de extremidades y raramente encefalopatía o convulsiones (clase nitroimidazoles; pp. 2467, 2474).",
        mechanism="Radicales nitrorreactivos e interferencia metabólica con aldehído deshidrogenasa y SNC (pp. 2465-2467).",
        predisposing_factors="Consumo de etanol durante tratamiento o hasta 3 días después; enfermedad activa del SNC.",
        action_now="Prohibir alcohol durante tratamiento y 3 días posteriores; SUSPENDER inmediatamente si aparecen parestesias de extremidades o ataxia.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 67 pp. 2467, 2474",
    ),
]


# ==============================================================================
# THERAPEUTIC ALTERNATIVES (ALT-T181-A5-001 .. ALT-T181-A5-010)
# Sin duplicar ninguno de los 56 keys existentes en existing_vademecum_refs.json
# ==============================================================================
THERAPEUTIC_ALTERNATIVES = [
    _alt(
        id="ALT-T181-A5-001",
        source_chapter_id="CH-59",
        source_pages="2192-2193",
        problematic_drug_id="DRG-NITROFURANTOINA",
        blocking_scenario_key="uti_uncomplicated_renal_g6pd_or_pregnancy",
        blocking_scenario_es="ITU baja no complicada con CLcr <30 mL/min, deficiencia de G6PD o embarazo",
        alternative_drug_id="DRG-FOSFOMICINA",
        clinical_justification="Fosfomicina (3 g VO en dosis única) alcanza altas concentraciones urinarias (1 000-4 000 mcg/mL) contra E. coli y Enterococcus sin producir hemólisis por G6PD ni neuropatía sistémica grave.",
        metabolic_or_safety_advantage="Dosis única oral con 0% riesgo hemolítico en G6PD y sin contraindicación por neuropatía asociada a uremia.",
        cross_reactivity_status="no_cross_reactivity_documented_with_evidence",
        residual_risks_and_limits="Al igual que nitrofurantoína, fosfomicina no debe emplearse para pielonefritis ni bacteriemia sistémica (pp. 2192-2193).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 59 pp. 2192-2193",
    ),
    _alt(
        id="ALT-T181-A5-002",
        source_chapter_id="CH-60",
        source_pages="2209-2211",
        problematic_drug_id="DRG-CLARITROMICINA",
        blocking_scenario_key="macrolide_cyp3a4_pgp_interaction_risk",
        blocking_scenario_es="Necesidad de macrólido en paciente con estatinas, colchicina, tacrolimús, ciclosporina o warfarina",
        alternative_drug_id="DRG-AZITROMICINA",
        clinical_justification="Azitromicina ofrece cobertura macrólida respiratoria/Chlamydia/MAC evitando la inhibición enzimática de CYP3A4 y P-gp de claritromicina (p. 2211).",
        metabolic_or_safety_advantage="No inactiva ni inhibe CYP450, eliminando el riesgo de rabdomiólisis por estatinas o toxicidad fatal por colchicina/CNI (p. 2211).",
        cross_reactivity_status="partial_or_possible_cross_reactivity",
        residual_risks_and_limits="Mantiene resistencia cruzada en cepas erm y conserva riesgo propio de prolongación del QTc en pacientes cardiópatas (pp. 2208, 2211-2212).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 pp. 2208-2212",
    ),
    _alt(
        id="ALT-T181-A5-003",
        source_chapter_id="CH-60",
        source_pages="2209-2211",
        problematic_drug_id="DRG-ERITROMICINA",
        blocking_scenario_key="erythromycin_cyp3a4_gi_or_hepatotoxicity",
        blocking_scenario_es="Intolerancia GI grave, hepatitis colestásica o interacción CYP3A4 por eritromicina",
        alternative_drug_id="DRG-AZITROMICINA",
        clinical_justification="Azitromicina carece de la estimulación intensa de motilina y de la inhibición de CYP3A4, con régimen de una sola toma al día y t1/2 prolongada (pp. 2210-2211).",
        metabolic_or_safety_advantage="Mejor tolerancia digestiva, dosificación cada 24 h y ausencia de inhibición CYP3A4.",
        cross_reactivity_status="partial_or_possible_cross_reactivity",
        residual_risks_and_limits="Resistencia cruzada antibacteriana compartida entre macrólidos (MLSB/mef) y precaución en QTc prolongado.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 pp. 2208-2212",
    ),
    _alt(
        id="ALT-T181-A5-004",
        source_chapter_id="CH-61",
        source_pages="2242",
        problematic_drug_id="DRG-KETOCONAZOL",
        blocking_scenario_key="ketoconazole_oral_hepatotoxicity_and_adrenal_suppression",
        blocking_scenario_es="Requerimiento de antimicótico azólico oral evitando supresión esteroidea y hepatotoxicidad de ketoconazol",
        alternative_drug_id="DRG-ITRACONAZOL",
        clinical_justification="Goodman 14e indica explícitamente que el ketoconazol oral ha sido reemplazado por itraconazol, que conserva propiedades y amplía espectro contra Aspergillus sin suprimir esteroides (p. 2242).",
        metabolic_or_safety_advantage="Carece de inhibición suprarrenal/gonadal de esteroides y amplía cobertura frente a mohos (Aspergillus).",
        cross_reactivity_status="partial_or_possible_cross_reactivity",
        residual_risks_and_limits="Mantiene inhibición potente de CYP3A4 y P-gp, absorción dependiente de pH/alimentos y advertencia de insuficiencia cardiaca (pp. 2242-2243).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 pp. 2242-2243",
    ),
    _alt(
        id="ALT-T181-A5-005",
        source_chapter_id="CH-61",
        source_pages="2242-2243, 2252",
        problematic_drug_id="DRG-ITRACONAZOL",
        blocking_scenario_key="onychomycosis_hf_or_cyp3a4_interactions",
        blocking_scenario_es="Onicomicosis en paciente con insuficiencia cardiaca, IBP o interacciones CYP3A4",
        alternative_drug_id="DRG-TERBINAFINA",
        clinical_justification="Terbinafina (250 mg VO/día x 6-12 semanas) es ligeramente más eficaz que itraconazol para onicomicosis por dermatofitos (p. 2252) y carece de efecto inotrópico negativo o inhibición fuerte CYP3A4.",
        metabolic_or_safety_advantage="Mayor eficacia micológica en onicomicosis ungueal sin bloqueo masivo de CYP3A4 ni cardiotoxicidad inotrópica negativa.",
        cross_reactivity_status="no_cross_reactivity_documented_with_evidence",
        residual_risks_and_limits="No recomendada en insuficiencia hepática o hiperazoemia marcada, menor eficacia en Candida y posponer en embarazo (p. 2252).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 61 pp. 2242-2243, 2252",
    ),
    _alt(
        id="ALT-T181-A5-006",
        source_chapter_id="CH-62",
        source_pages="2272-2273",
        problematic_drug_id="DRG-ACICLOVIR",
        blocking_scenario_key="herpes_oral_low_bioavailability_or_zoster",
        blocking_scenario_es="Infección herpética o herpes zóster ambulatorio donde la baja biodisponibilidad/frecuencia de aciclovir oral limita eficacia",
        alternative_drug_id="DRG-VALACICLOVIR",
        clinical_justification="Valaciclovir alcanza biodisponibilidad oral de 55%-70% (frente a 10%-30% de aciclovir), permite dosificación cada 12 h o diaria en supresión y es más eficaz en herpes zóster (pp. 2272-2273).",
        metabolic_or_safety_advantage="Triple biodisponibilidad oral con mayor adherencia posológica manteniendo el mismo espectro activo.",
        cross_reactivity_status="cross_reactivity_not_ruled_out_in_source",
        residual_risks_and_limits="Al convertirse íntegramente en aciclovir, comparte resistencia cruzada en cepas deficientes en TK, necesidad de ajuste renal y riesgo raro de PTT en inmunodeprimidos (pp. 2272-2274).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 62 pp. 2272-2274",
    ),
    _alt(
        id="ALT-T181-A5-007",
        source_chapter_id="CH-68",
        source_pages="2485-2487",
        problematic_drug_id="DRG-MEBENDAZOL",
        blocking_scenario_key="tissue_helminthiasis_poor_systemic_absorption",
        blocking_scenario_es="Helmintiasis tisular (neurocisticercosis, hidatidosis) o microsporidiosis donde mebendazol tiene mala absorción",
        alternative_drug_id="DRG-ALBENDAZOL",
        clinical_justification="Albendazol genera sulfóxido de albendazol activo con penetración sistémica y quística (~20% plasmática) muy superior a mebendazol (biodisponibilidad 22%; pp. 2485-2486).",
        metabolic_or_safety_advantage="Único benzimidazol eficaz de elección para quistes hidatídicos y cisticercosis cerebral.",
        cross_reactivity_status="cross_reactivity_not_ruled_out_in_source",
        residual_risks_and_limits="Exige control de PFH y hemograma en uso prolongado, esteroides previos en neurocisticercosis y evitar en 1.er trimestre/cirrosis (pp. 2486-2487).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 68 pp. 2485-2487",
    ),
    _alt(
        id="ALT-T181-A5-008",
        source_chapter_id="CH-68",
        source_pages="2486, 2491",
        problematic_drug_id="DRG-ALBENDAZOL",
        blocking_scenario_key="strongyloidiasis_inferior_benzimidazole_efficacy",
        blocking_scenario_es="Estrongiloidiosis humana donde albendazol presenta menor tasa de curación",
        alternative_drug_id="DRG-IVERMECTINA",
        clinical_justification="Goodman 14e establece que ivermectina (150-200 mcg/kg VO dosis única) es el fármaco preferido y más eficaz que un ciclo de 3 días de albendazol para estrongiloidiosis (pp. 2486, 2491).",
        metabolic_or_safety_advantage="Mayor erradicación parasitológica en una sola dosis oral.",
        cross_reactivity_status="no_cross_reactivity_documented_with_evidence",
        residual_risks_and_limits="Descartar coinfección por Loa loa >=30 000 mf/mL y evitar en <15 kg o gestación por datos limitados (pp. 2491, 2498).",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 68 pp. 2486, 2491, 2498",
    ),
    _alt(
        id="ALT-T181-A5-009",
        source_chapter_id="CH-60",
        source_pages="2206-2207",
        problematic_drug_id="DRG-DOXICICLINA",
        blocking_scenario_key="doxycycline_pregnancy_or_age_lt_8_chlamydia_cap",
        blocking_scenario_es="Infección por Chlamydia, Mycoplasma o NAC no grave en embarazo o niño <8 años",
        alternative_drug_id="DRG-AZITROMICINA",
        clinical_justification="Azitromicina es eficaz frente a Chlamydia trachomatis y patógenos atípicos respiratorios sin provocar tinción dental ni toxicidad ósea fetal/pediátrica (pp. 2206, 2210-2211).",
        metabolic_or_safety_advantage="Seguro sobre dentición y crecimiento óseo infantil y con pauta oral de dosis única en uretritis/cervicitis.",
        cross_reactivity_status="no_cross_reactivity_documented_with_evidence",
        residual_risks_and_limits="No sustituye a doxiciclina en fiebre manchada de las Montañas Rocosas ni sífilis; vigilar factores de QTc.",
        bibliographic_ref="Goodman & Gilman 14e, Cap. 60 pp. 2206-2207, 2210-2211",
    ),
]
