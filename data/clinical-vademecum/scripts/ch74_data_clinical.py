"""
Verified clinical interactions (45), patient context rules (20), adverse
reactions (18), and therapeutic alternatives (12) extracted from Goodman &
Gilman 14e, Chapter 74: Farmacología ocular (pp. PDF 2718-2759, Upneet K. Bains;
Zeba A. Syed; Jeffrey D. Henderer; Christopher J. Rapuano), with explicit
cross-references to chapters cited inside CH-74 (Cap. 11, 14, 25, 29, 42, 43,
44, 50, 57, 61, 62) and openFDA drop-spacing intervals where Goodman lacks
numeric timing.

Action-label classification (decisión Eduardo 29/12, issue #1431 / #1471):
Every CH-74 interaction carries one of the 6 medical action labels + its
one-line condition at the beginning of `action_now`, with documented mapping to
the current DB `severity_tier` enum:
- NO DAR            -> contraindicated         (4)
- EVITAR            -> major_action_required   (12)
- NO SIRVE          -> major_action_required   (6)
- AJUSTAR DOSIS     -> major_action_required   (4)
- SEPARAR HORARIOS  -> moderate_monitor        (4)
- VIGILAR           -> moderate_monitor        (15)

Zero-duplication & strict scope guard:
- Zero pre-existing CH-74 records existed; zero existing records from other
  chapters are modified.
- Uses ONLY existing active_ingredient/family IDs plus the 35 new CH-74 drugs
  and 6 new CH-74 families (0 cross-chapter stubs, 0 orphan target families).
"""

from __future__ import annotations

REF_CH74 = (
    "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., "
    "Cap. 74 (Upneet K. Bains; Zeba A. Syed; Jeffrey D. Henderer; Christopher J. Rapuano)"
)

ACTION_LABEL_SEVERITY_MAP: dict[str, str] = {
    "NO DAR": "contraindicated",
    "EVITAR": "major_action_required",
    "NO SIRVE": "major_action_required",
    "AJUSTAR DOSIS": "major_action_required",
    "SEPARAR HORARIOS": "moderate_monitor",
    "VIGILAR": "moderate_monitor",
}


def _int(
    iid: str,
    pages: str,
    section: str,
    drug_a_id: str,
    target_type: str,
    target_id: str,
    interaction_type: str,
    action_label: str,
    action_condition_line: str,
    clinical_consequence: str,
    onset_window: str,
    monitoring_required: str,
    patient_risk_modifiers: list[str],
    mechanism: str,
    aucr_or_magnitude: str | None,
    evidence_level: str,
    justified_alternatives: list[dict],
    bib_extra: str = "",
) -> dict:
    if action_label not in ACTION_LABEL_SEVERITY_MAP:
        raise ValueError(f"Invalid #1431 action_label {action_label!r} on {iid}")
    severity_tier = ACTION_LABEL_SEVERITY_MAP[action_label]
    bib = f"{REF_CH74}, {pages}."
    if bib_extra:
        bib = f"{REF_CH74}, {pages}; {bib_extra}."
    return {
        "id": iid,
        "source_chapter_id": "CH-74",
        "source_pages": pages,
        "source_section": section,
        "drug_a_id": drug_a_id,
        "target_type": target_type,
        "target_drug_id": target_id if target_type == "drug" else None,
        "target_family_id": target_id if target_type == "family" else None,
        "interaction_type": interaction_type,
        "severity_tier": severity_tier,
        "clinical_consequence": clinical_consequence,
        "onset_window": onset_window,
        "action_now": f"{action_label} — {action_condition_line}",
        "monitoring_required": monitoring_required,
        "patient_risk_modifiers": patient_risk_modifiers,
        "mechanism": mechanism,
        "aucr_or_magnitude": aucr_or_magnitude,
        "evidence_level": evidence_level,
        "justified_alternatives": justified_alternatives,
        "bibliographic_ref": bib,
        "validation_status": "validated",
    }


def _ctx(
    cid: str,
    pages: str,
    section: str,
    applies_to_type: str,
    target_id: str,
    context_domain: str,
    condition_key: str,
    condition_label_es: str,
    threshold_spec: str,
    severity_tier: str,
    clinical_consequence: str,
    mechanism: str,
    dose_adjustment_rule: str,
    action_now: str,
    monitoring_required: str,
    cross_reactivity_evidence: str | None,
    justified_alternatives: list[dict],
    evidence_level: str,
    rule_metric: str,
    rule_operator: str,
    rule_min_value: float | None = None,
    rule_max_value: float | None = None,
    match_clinical_flags: list[str] | None = None,
    match_allergy_classes: list[str] | None = None,
    cie10_codes: list[str] | None = None,
    bib_extra: str = "",
) -> dict:
    bib = f"{REF_CH74}, {pages}."
    if bib_extra:
        bib = f"{REF_CH74}, {pages}; {bib_extra}."
    return {
        "id": cid,
        "source_chapter_id": "CH-74",
        "source_pages": pages,
        "source_section": section,
        "applies_to_type": applies_to_type,
        "drug_id": target_id if applies_to_type == "drug" else None,
        "family_id": target_id if applies_to_type == "family" else None,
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
        "rule_metric": rule_metric,
        "rule_operator": rule_operator,
        "rule_min_value": rule_min_value,
        "rule_max_value": rule_max_value,
        "match_clinical_flags": match_clinical_flags or [],
        "match_allergy_classes": match_allergy_classes or [],
        "cie10_codes": cie10_codes or [],
        "bibliographic_ref": bib,
        "validation_status": "validated",
    }


def _adr(
    aid: str,
    pages: str,
    applies_to_type: str,
    target_id: str,
    organ_system: str,
    reaction_name_es: str,
    guardia_alert_tier: str,
    clinical_presentation: str,
    mechanism: str,
    predisposing_factors: list[str],
    action_now: str,
    evidence_level: str,
    bib_extra: str = "",
) -> dict:
    bib = f"{REF_CH74}, {pages}."
    if bib_extra:
        bib = f"{REF_CH74}, {pages}; {bib_extra}."
    return {
        "id": aid,
        "source_chapter_id": "CH-74",
        "source_pages": pages,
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
        "bibliographic_ref": bib,
        "validation_status": "validated",
    }


def _alt(
    alid: str,
    pages: str,
    problematic_drug_id: str,
    scenario_key: str,
    scenario_es: str,
    alternative_drug_id: str,
    justification: str,
    advantage: str,
    cross_rx: str,
    residual_risks: str,
    evidence_level: str = "clinical",
    bib_extra: str = "",
) -> dict:
    bib = f"{REF_CH74}, {pages}."
    if bib_extra:
        bib = f"{REF_CH74}, {pages}; {bib_extra}."
    return {
        "id": alid,
        "source_chapter_id": "CH-74",
        "source_pages": pages,
        "problematic_drug_id": problematic_drug_id,
        "blocking_scenario_key": scenario_key,
        "blocking_scenario_es": scenario_es,
        "alternative_drug_id": alternative_drug_id,
        "clinical_justification": justification,
        "metabolic_or_safety_advantage": advantage,
        "cross_reactivity_status": cross_rx,
        "residual_risks_and_limits": residual_risks,
        "evidence_level": evidence_level,
        "bibliographic_ref": bib,
        "validation_status": "validated",
    }


INTERACTIONS: list[dict] = [
    # -------------------------------------------------------------------------
    # A. BETABLOQUEANTE OFTÁLMICO (LEVOBUNOLOL) — ABSORCIÓN SISTÉMICA NASOLAGRIMAL
    # -------------------------------------------------------------------------
    _int(
        iid="INT-CH74-001",
        pages="2726-2727, 2736, 2739",
        section="Absorción sistémica nasolagrimal y betabloqueantes oftálmicos",
        drug_a_id="DRG-LEVOBUNOLOL",
        target_type="family",
        target_id="FAM-ANTAGONISTAS-CALCIO-NO-DHP",
        interaction_type="pharmacodynamic",
        action_label="NO DAR",
        action_condition_line="riesgo de bloqueo AV completo, bradicardia grave e insuficiencia cardiaca por absorción sistémica de levobunolol; sustituir por latanoprost o CAI tópico.",
        clinical_consequence=(
            "La absorción nasolagrimal de levobunolol evita el primer paso hepático y suma "
            "depresión nodal AV e inotropismo negativo con verapamilo o diltiazem, causando "
            "bradicardia sintomática, bloqueo AV avanzado o hipotensión grave."
        ),
        onset_window="hours_days",
        monitoring_required="Frecuencia cardiaca, presión arterial y ECG si existió exposición inadvertida.",
        patient_risk_modifiers=["Ancianos", "Enfermedad del nodo sinusal o bloqueo AV", "Insuficiencia cardiaca"],
        mechanism=(
            "Absorción directa de betabloqueante tópico por la mucosa nasal sin metabolismo de "
            "primer paso (pp. 2726-2727, 2739) con sinergia cronotrópica y dromotrópica negativa "
            "junto a bloqueadores de canales de calcio no dihidropiridínicos (Cap. 14)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-LATANOPROST", "rationale": "Primera línea antiglaucomatosa sin bloqueo β cardiaco (pp. 2736-2737)."},
            {"drug_id": "DRG-DORZOLAMIDA", "rationale": "Inhibidor tópico de anhidrasa carbónica sin efecto dromotrópico negativo (p. 2738)."},
        ],
        bib_extra="Goodman & Gilman 14e, Cap. 14 pp. 495-496",
    ),
    _int(
        iid="INT-CH74-002",
        pages="2726-2727, 2736-2737, 2739",
        section="Antagonistas adrenérgicos β oftálmicos",
        drug_a_id="DRG-LEVOBUNOLOL",
        target_type="family",
        target_id="FAM-AGONISTAS-BETA2",
        interaction_type="pharmacodynamic",
        action_label="EVITAR",
        action_condition_line="el bloqueo β2 tras absorción nasolagrimal desencadena broncoespasmo y antagoniza el rescate broncodilatador; cambiar a latanoprost o betaxolol β1-selectivo solo si no hay alternativa.",
        clinical_consequence=(
            "Exacerbación aguda de asma o EPOC y pérdida de eficacia de agonistas β2 "
            "inhalados (salbutamol, formoterol) por bloqueo β2 bronquial sistémico."
        ),
        onset_window="immediate_hours",
        monitoring_required="Espirometría/sibilancias, saturación de O2 y frecuencia de uso de broncodilatadores de rescate.",
        patient_risk_modifiers=["Asma bronquial", "EPOC", "Instilación frecuente o sin oclusión nasolagrimal"],
        mechanism=(
            "Levobunolol es un betabloqueante no selectivo (β1/β2) que alcanza circulación "
            "sistémica por vía nasolagrimal sin primer paso hepático, antagonizando directamente "
            "los receptores β2 del músculo liso bronquial (pp. 2726-2727, 2736-2737, 2739)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-LATANOPROST", "rationale": "Análogo PGF2α de primera línea sin bloqueo β2 pulmonar (pp. 2736-2737)."},
            {"drug_id": "DRG-BETAXOLOL", "rationale": "Antagonista β1-selectivo con menor incidencia respiratoria si un β-bloqueante es imprescindible (pp. 2736-2737)."},
        ],
    ),
    _int(
        iid="INT-CH74-003",
        pages="2726-2727, 2736, 2739",
        section="Antagonistas adrenérgicos β oftálmicos",
        drug_a_id="DRG-LEVOBUNOLOL",
        target_type="family",
        target_id="FAM-BETABLOQUEANTES",
        interaction_type="pharmacodynamic",
        action_label="AJUSTAR DOSIS",
        action_condition_line="limitar a 1 gota/día o cambiar a latanoprost por bloqueo β sistémico aditivo (bradicardia/hipotensión) y menor efecto adicional sobre la PIO.",
        clinical_consequence=(
            "Potenciación de bradicardia, hipotensión arterial, fatiga y bloqueo β sistémico "
            "con beneficio hipotensor ocular atenuado en pacientes que ya reciben betabloqueante oral."
        ),
        onset_window="hours_days",
        monitoring_required="Frecuencia cardiaca, presión arterial en reposo y respuesta real de la PIO.",
        patient_risk_modifiers=["Ancianos", "Bradicardia basal", "Hipotensión ortostática"],
        mechanism=(
            "Absorción nasolagrimal de levobunolol sumada al bloqueo β sistémico oral sin "
            "metabolismo de primer paso (pp. 2726-2727, 2736, 2739)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-LATANOPROST", "rationale": "Mecanismo uveoescleral aditivo sin duplicar bloqueo β sistémico (p. 2737)."},
        ],
    ),
    _int(
        iid="INT-CH74-004",
        pages="2726-2727, 2736, 2739",
        section="Efectos sistémicos de betabloqueantes oftálmicos",
        drug_a_id="DRG-LEVOBUNOLOL",
        target_type="drug",
        target_id="DRG-AMIODARONA",
        interaction_type="pharmacodynamic",
        action_label="EVITAR",
        action_condition_line="riesgo de bradicardia sinusal grave, pausas sinusales y bloqueo AV por sinergia depresora nodal; salvo ausencia de alternativa, sustituir por análogo de prostaglandinas.",
        clinical_consequence=(
            "Bradicardia marcada, paro sinusal o bloqueo auriculoventricular por suma del "
            "efecto antiadrenérgico de amiodarona y el bloqueo β sistémico del colirio."
        ),
        onset_window="days_weeks",
        monitoring_required="ECG basal y seriado (PR, FC) y síntomas de presíncope si coexisten.",
        patient_risk_modifiers=["Ancianos", "Enfermedad del nodo sinusal", "Polifarmacia cardiovascular"],
        mechanism=(
            "Absorción sistémica nasolagrimal de levobunolol (pp. 2726-2727, 2739) con "
            "depresión aditiva del automatismo sinusal y conducción AV junto a amiodarona."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-LATANOPROST", "rationale": "Control de PIO sin interacción cronotrópica con amiodarona (p. 2737)."},
        ],
    ),
    _int(
        iid="INT-CH74-005",
        pages="2726-2727, 2736, 2739",
        section="Efectos sistémicos de betabloqueantes oftálmicos",
        drug_a_id="DRG-LEVOBUNOLOL",
        target_type="drug",
        target_id="DRG-DIGOXINA",
        interaction_type="pharmacodynamic",
        action_label="VIGILAR",
        action_condition_line="frecuencia cardiaca y conducción AV (ECG) por bradicardia aditiva tras absorción nasolagrimal de levobunolol; instruir oclusión del punto lagrimal 2 min.",
        clinical_consequence=(
            "Prolongación del tiempo de conducción auriculoventricular y bradicardia sinusal "
            "aditiva en pacientes digitalizados."
        ),
        onset_window="hours_days",
        monitoring_required="Frecuencia cardiaca, intervalo PR en ECG y signos de bradicardia sintomática.",
        patient_risk_modifiers=["Ancianos", "Insuficiencia renal con acumulación de digoxina", "Hipopotasemia"],
        mechanism=(
            "Sinergia depresora del nodo AV entre digoxina (tono vagal) y bloqueo β1 sistémico "
            "derivado de la absorción nasolagrimal de levobunolol (pp. 2726-2727, 2739)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-LATANOPROST", "rationale": "Alternativa sin efecto sobre conducción AV (p. 2737)."},
        ],
    ),
    _int(
        iid="INT-CH74-006",
        pages="2726-2727, 2736, 2739",
        section="Efectos sistémicos de betabloqueantes oftálmicos",
        drug_a_id="DRG-LEVOBUNOLOL",
        target_type="drug",
        target_id="DRG-CLONIDINA",
        interaction_type="pharmacodynamic",
        action_label="EVITAR",
        action_condition_line="riesgo de bradicardia grave e hipertensión de rebote al suspender clonidina; si ya coexisten, retirar primero el betabloqueante antes de descender clonidina.",
        clinical_consequence=(
            "Bradicardia aditiva durante el uso conjunto y crisis hipertensiva de rebote "
            "potenciada por bloqueo β2 vasodilatador si se suspende bruscamente clonidina."
        ),
        onset_window="hours_days",
        monitoring_required="Presión arterial, frecuencia cardiaca y vigilancia estricta ante cualquier cambio de dosis.",
        patient_risk_modifiers=["Mala adherencia a clonidina", "Hipertensión grave"],
        mechanism=(
            "Absorción sistémica de betabloqueante oftálmico no selectivo (pp. 2726-2727, 2739) "
            "que deja sin oposición la vasoconstricción α-adrenérgica de rebote tras retirada de clonidina (Cap. 14)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-LATANOPROST", "rationale": "Sin interacción simpática con clonidina (p. 2737)."},
        ],
        bib_extra="Goodman & Gilman 14e, Cap. 14 p. 495",
    ),
    _int(
        iid="INT-CH74-007",
        pages="2726-2727, 2736, 2739",
        section="Efectos sistémicos de betabloqueantes oftálmicos",
        drug_a_id="DRG-LEVOBUNOLOL",
        target_type="drug",
        target_id="DRG-ADRENALINA",
        interaction_type="pharmacodynamic",
        action_label="EVITAR",
        action_condition_line="el bloqueo β2 sistémico por colirio puede atenuar la respuesta a adrenalina en anafilaxia y causar hipertensión refleja con bradicardia; en alérgicos graves preferir latanoprost.",
        clinical_consequence=(
            "Respuesta terapéutica reducida a adrenalina durante anafilaxia (anafilaxia "
            "refractaria) o elevación presora brusca por vasoconstricción α1 sin oposición β2."
        ),
        onset_window="immediate_hours",
        monitoring_required="Presión arterial, frecuencia cardiaca y disponibilidad de glucagón en anafilaxia refractaria.",
        patient_risk_modifiers=["Antecedente de anafilaxia", "Uso de autoinyector de adrenalina", "Inmunoterapia alergénica"],
        mechanism=(
            "Bloqueo sistémico β1/β2 por absorción nasolagrimal de levobunolol sin primer paso "
            "hepático (pp. 2726-2727, 2739; Cap. 14)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-LATANOPROST", "rationale": "No interfiere con el rescate adrenérgico en anafilaxia (p. 2737)."},
        ],
        bib_extra="Goodman & Gilman 14e, Cap. 14 pp. 495-496",
    ),
    _int(
        iid="INT-CH74-008",
        pages="2726-2727, 2736, 2739",
        section="Efectos sistémicos de betabloqueantes oftálmicos",
        drug_a_id="DRG-LEVOBUNOLOL",
        target_type="family",
        target_id="FAM-INSULINAS",
        interaction_type="pharmacodynamic",
        action_label="VIGILAR",
        action_condition_line="glucemia capilar frecuente y sudoración porque la absorción sistémica de levobunolol enmascara taquicardia/temblor de hipoglucemia y prolonga su recuperación.",
        clinical_consequence=(
            "Hipoglucemia inadvertida y recuperación glucémica retrasada en pacientes diabéticos "
            "insulinizados debido a bloqueo β2 hepático y simpático tras absorción nasolagrimal."
        ),
        onset_window="hours_days",
        monitoring_required="Automonitoreo glucémico frecuente y educación sobre sudoración como signo preservado.",
        patient_risk_modifiers=["Diabetes tipo 1", "Hipoglucemias inadvertidas previas", "Sin oclusión nasolagrimal"],
        mechanism=(
            "El bloqueo β no selectivo sistémico tras absorción nasolagrimal atenúa signos "
            "adrenérgicos de alerta e inhibe glucogenólisis mediada por receptores β2 (pp. 2726-2727, 2739; Cap. 14)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-LATANOPROST", "rationale": "No enmascara síntomas de hipoglucemia en diabéticos (p. 2737)."},
        ],
        bib_extra="Goodman & Gilman 14e, Cap. 14 p. 496",
    ),
    _int(
        iid="INT-CH74-009",
        pages="2726-2727, 2736, 2739",
        section="Efectos sistémicos de betabloqueantes oftálmicos",
        drug_a_id="DRG-LEVOBUNOLOL",
        target_type="family",
        target_id="FAM-SULFONILUREAS",
        interaction_type="pharmacodynamic",
        action_label="VIGILAR",
        action_condition_line="glucemia capilar por riesgo de enmascaramiento de taquicardia/temblor durante hipoglucemia inducida por sulfonilureas; aplicar oclusión nasolagrimal 2 min.",
        clinical_consequence=(
            "Atenuación de síntomas adrenérgicos de hipoglucemia y retraso en la recuperación "
            "glucémica por bloqueo β2 sistémico del betabloqueante oftálmico."
        ),
        onset_window="hours_days",
        monitoring_required="Glucemia capilar y síntomas neuroglucopénicos o diaforesis.",
        patient_risk_modifiers=["Ancianos", "Insuficiencia renal", "Glibenclamida"],
        mechanism=(
            "Absorción sistémica nasolagrimal de levobunolol (pp. 2726-2727, 2739) con bloqueo "
            "de respuesta simpática y glucogenólisis hepática β2 (Cap. 14)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-LATANOPROST", "rationale": "Primera línea sin interferencia metabólica en diabetes (p. 2737)."},
        ],
        bib_extra="Goodman & Gilman 14e, Cap. 14 p. 496",
    ),
    _int(
        iid="INT-CH74-010",
        pages="2726-2727, 2736, 2739",
        section="Efectos sistémicos de betabloqueantes oftálmicos",
        drug_a_id="DRG-LEVOBUNOLOL",
        target_type="drug",
        target_id="DRG-FLUOXETINA",
        interaction_type="pharmacokinetic",
        action_label="VIGILAR",
        action_condition_line="frecuencia cardiaca, presión arterial y fatiga por posible incremento de bloqueo β sistémico al inhibir CYP2D6; aplicar oclusión nasolagrimal 2 min o cambiar a latanoprost.",
        clinical_consequence=(
            "Mayor exposición sistémica a betabloqueantes oftálmicos con bradicardia, "
            "hipotensión o mareos en coadministración con inhibidores potentes de CYP2D6."
        ),
        onset_window="days_weeks",
        monitoring_required="Frecuencia cardiaca, presión arterial y síntomas de bloqueo β sistémico.",
        patient_risk_modifiers=["Ancianos", "Bradicardia basal", "Dosis bilaterales 2 veces/día"],
        mechanism=(
            "La absorción nasolagrimal de betabloqueantes tópicos produce exposición sistémica "
            "(pp. 2726-2727, 2739) cuya depuración hepática puede reducirse frente a inhibidores "
            "potentes de CYP2D6 como fluoxetina (Cap. 14 y Cap. 18)."
        ),
        aucr_or_magnitude=None,
        evidence_level="pharmacological",
        justified_alternatives=[
            {"drug_id": "DRG-LATANOPROST", "rationale": "Sin metabolismo CYP2D6 ni bradicardia sistémica (p. 2737)."},
        ],
        bib_extra="Goodman & Gilman 14e, Cap. 14 p. 496",
    ),
    _int(
        iid="INT-CH74-011",
        pages="2726-2727, 2736, 2739",
        section="Efectos sistémicos de betabloqueantes oftálmicos",
        drug_a_id="DRG-LEVOBUNOLOL",
        target_type="drug",
        target_id="DRG-PAROXETINA",
        interaction_type="pharmacokinetic",
        action_label="VIGILAR",
        action_condition_line="frecuencia cardiaca y presión arterial por inhibición potente de CYP2D6 que potencia el bloqueo β sistémico; usar oclusión nasolagrimal 2 min o cambiar a latanoprost.",
        clinical_consequence=(
            "Riesgo aumentado de bradicardia sinusal, hipotensión y astenia por reducción del "
            "aclaramiento sistémico del betabloqueante oftálmico absorbido por mucosa nasal."
        ),
        onset_window="days_weeks",
        monitoring_required="Frecuencia cardiaca, presión arterial y signos de bradicardia sintomática.",
        patient_risk_modifiers=["Ancianos", "Cardiopatía de conducción", "Dosis repetidas"],
        mechanism=(
            "Absorción nasolagrimal de levobunolol (pp. 2726-2727, 2739) combinada con "
            "inhibición potente de CYP2D6 por paroxetina (Cap. 14 y Cap. 18)."
        ),
        aucr_or_magnitude=None,
        evidence_level="pharmacological",
        justified_alternatives=[
            {"drug_id": "DRG-LATANOPROST", "rationale": "No requiere metabolismo CYP2D6 ni bloquea receptores β cardiacos (p. 2737)."},
        ],
        bib_extra="Goodman & Gilman 14e, Cap. 14 p. 496",
    ),
    # -------------------------------------------------------------------------
    # B. ANÁLOGOS DE LAS PROSTAGLANDINAS OCULARES (NO SIRVE / SEPARAR / VIGILAR)
    # -------------------------------------------------------------------------
    _int(
        iid="INT-CH74-012",
        pages="2736-2737",
        section="Glaucoma - Análogos de prostaglandinas",
        drug_a_id="DRG-LATANOPROST",
        target_type="drug",
        target_id="DRG-TRAVOPROST",
        interaction_type="pharmacodynamic",
        action_label="NO SIRVE",
        action_condition_line="combinar dos análogos PGF2α no suma eficacia y puede reducir paradójicamente la baja de PIO; dejar un solo análogo FP o asociar otra clase (β-bloqueante, CAI, α2 o ROCK).",
        clinical_consequence=(
            "Pérdida paradójica del efecto reductor de la presión intraocular y duplicación de "
            "hiperemia conjuntival, irritación corneal y toxicidad por conservadores."
        ),
        onset_window="days_weeks",
        monitoring_required="Tonometría (PIO) tras suspender la duplicación terapéutica.",
        patient_risk_modifiers=["Polifarmacia oftálmica en glaucoma no controlado"],
        mechanism=(
            "Ambos profármacos compiten por el mismo receptor FP del músculo ciliar (vía "
            "Gq/11-PLC-IP3-Ca2+, p. 2737); la sobreestimulación del receptor FP disminuye la "
            "respuesta hipotensora ocular (etiqueta FDA latanoprost set_id 113abcc6-6e5c-4a57-ad6a-d69508ee990e)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-NETARSUDIL", "rationale": "Mecanismo trabecular (ROCK) complementario a latanoprost (p. 2739)."},
            {"drug_id": "DRG-DORZOLAMIDA", "rationale": "Disminuye producción acuosa con efecto aditivo real (pp. 2738-2739)."},
        ],
        bib_extra="openFDA label latanoprost (set_id: 113abcc6-6e5c-4a57-ad6a-d69508ee990e, 2024-11-29)",
    ),
    _int(
        iid="INT-CH74-013",
        pages="2736-2737",
        section="Glaucoma - Análogos de prostaglandinas",
        drug_a_id="DRG-LATANOPROST",
        target_type="drug",
        target_id="DRG-BIMATOPROST",
        interaction_type="pharmacodynamic",
        action_label="NO SIRVE",
        action_condition_line="duplicar dos análogos PGF2α puede disminuir el efecto hipotensor sobre la PIO y aumenta hiperemia/atrofia orbitaria; usar un solo análogo FP y combinar otra clase.",
        clinical_consequence=(
            "Reducción paradójica del control de la PIO y aumento de efectos adversos locales "
            "(hiperemia conjuntival, pigmentación, irritación de superficie ocular)."
        ),
        onset_window="days_weeks",
        monitoring_required="Control de PIO y superficie ocular tras retirar uno de los dos análogos.",
        patient_risk_modifiers=["Glaucoma avanzado con múltiples colirios"],
        mechanism=(
            "Competencia y desensibilización en receptores FP oculares al coadministrar dos "
            "análogos de prostaglandina F2α (p. 2737; etiqueta FDA bimatoprost set_id 059a60ec-aee2-4c13-8307-05cd92e8729a)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-TIMOLOL", "rationale": "Reduce producción de humor acuoso con sinergia comprobada junto a un único análogo PG (p. 2739)."},
        ],
        bib_extra="openFDA label bimatoprost (set_id: 059a60ec-aee2-4c13-8307-05cd92e8729a, 2023-07-17)",
    ),
    _int(
        iid="INT-CH74-014",
        pages="2736-2737",
        section="Glaucoma - Análogos de prostaglandinas",
        drug_a_id="DRG-TRAVOPROST",
        target_type="drug",
        target_id="DRG-BIMATOPROST",
        interaction_type="pharmacodynamic",
        action_label="NO SIRVE",
        action_condition_line="coadministrar dos análogos de prostaglandinas no aumenta la caída de PIO y puede empeorarla; mantener solo un análogo FP y escalar a otra clase antiglaucomatosa.",
        clinical_consequence=(
            "Atenuación paradójica del efecto hipotensor ocular y mayor irritación conjuntival."
        ),
        onset_window="days_weeks",
        monitoring_required="Medición de PIO tras simplificar a un único análogo de prostaglandina.",
        patient_risk_modifiers=["Prescripción duplicada en transición de colirios"],
        mechanism=(
            "Sobreestimulación redundante de receptores FP del cuerpo ciliar y la vía "
            "uveoescleral (p. 2737; etiqueta FDA travoprost set_id 00dc284f-fd96-423b-bb8f-b90ee13439bf)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-BRINZOLAMIDA", "rationale": "Inhibidor tópico de anhidrasa carbónica con mecanismo complementario (p. 2738)."},
        ],
        bib_extra="openFDA label travoprost (set_id: 00dc284f-fd96-423b-bb8f-b90ee13439bf, 2026-01-15)",
    ),
    _int(
        iid="INT-CH74-015",
        pages="2736-2737",
        section="Glaucoma - Análogos de prostaglandinas",
        drug_a_id="DRG-LATANOPROST",
        target_type="drug",
        target_id="DRG-LATANOPROSTENO-BUNOD",
        interaction_type="pharmacodynamic",
        action_label="NO SIRVE",
        action_condition_line="latanoprosteno bunod ya libera ácido de latanoprost; coadministrarlo con latanoprost duplica la exposición FP y puede reducir la eficacia hipotensora.",
        clinical_consequence=(
            "Duplicación del mismo resto activo de latanoprost con riesgo de menor reducción "
            "de la PIO e hiperemia conjuntival acumulada."
        ),
        onset_window="days_weeks",
        monitoring_required="PIO y revisión de conciliación de colirios en consulta.",
        patient_risk_modifiers=["Cambio de esquema sin suspender colirio previo"],
        mechanism=(
            "Latanoprosteno bunod se hidroliza a ácido de latanoprost más fracción donadora de "
            "NO (p. 2737); asociarlo a latanoprost excede la posología máxima de 1 vez/día de "
            "análogos PGF2α (etiqueta FDA set_id 1beedfbd-5e2b-4ab1-ab8e-8320e69af1ea)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-NETARSUDIL", "rationale": "Si se busca vía trabecular adicional a latanoprost, netarsudil no duplica el agonismo FP (p. 2739)."},
        ],
        bib_extra="openFDA label latanoprostene bunod (set_id: 1beedfbd-5e2b-4ab1-ab8e-8320e69af1ea, 2025-05-02)",
    ),
    _int(
        iid="INT-CH74-016",
        pages="2726, 2739",
        section="Absorción precorneal y combinación antiglaucomatosa",
        drug_a_id="DRG-LATANOPROST",
        target_type="drug",
        target_id="DRG-NETARSUDIL",
        interaction_type="pharmacokinetic",
        action_label="SEPARAR HORARIOS",
        action_condition_line="espaciar al menos 5 minutos entre la instilación de latanoprost y netarsudil para evitar lavado lagrimal (o emplear la combinación fija latanoprost/netarsudil).",
        clinical_consequence=(
            "La instilación inmediata sucesiva diluye y barre el primer colirio por lagrimeo "
            "y drenaje nasolagrimal, disminuyendo su penetración transcorneal y control de PIO."
        ),
        onset_window="immediate_hours",
        monitoring_required="Técnica de instilación del paciente y control de PIO.",
        patient_risk_modifiers=["Regímenes con múltiples colirios nocturnos"],
        mechanism=(
            "El volumen limitado del fondo de saco conjuntival y el lagrimeo/drenaje "
            "nasolagrimal reducen el tiempo de residencia precorneal cuando se instilan dos "
            "colirios seguidos (pp. 2726, 2728, 2739; etiqueta FDA Rhopressa set_id 7d4f0e3a-5b86-4c43-982a-813b22ae7e22)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[],
        bib_extra="openFDA label Rhopressa/netarsudil (set_id: 7d4f0e3a-5b86-4c43-982a-813b22ae7e22, 2026-01-20)",
    ),
    _int(
        iid="INT-CH74-017",
        pages="2736-2737, 2744",
        section="Glaucoma y efectos adversos de glucocorticoides oftálmicos",
        drug_a_id="DRG-LATANOPROST",
        target_type="family",
        target_id="FAM-CORTICOESTEROIDES-OFTALMICOS",
        interaction_type="pharmacodynamic",
        action_label="VIGILAR",
        action_condition_line="presión intraocular seriada porque los glucocorticoides oftálmicos elevan la PIO (hasta 90% con antecedente familiar de glaucoma) y antagonizan el control hipotensor.",
        clinical_consequence=(
            "Descompensación de la presión intraocular y progresión de daño glaucomatoso "
            "durante tratamientos tópicos o intravítreos con glucocorticoides oculares."
        ),
        onset_window="days_weeks",
        monitoring_required="Tonometría periódica (especialmente a partir de los 10-14 días de esteroide) y evaluación de papila.",
        patient_risk_modifiers=["Glaucoma de ángulo abierto", "Antecedente familiar de glaucoma", "Uso prolongado de esteroide potente"],
        mechanism=(
            "Los glucocorticoides reducen el drenaje trabecular e inducen hipertensión ocular "
            "esteroidea que contrarresta el efecto hipotensor de los análogos de prostaglandinas "
            "(p. 2744)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-LOTEPREDNOL", "rationale": "Esteroide de inactivación metabólica intraocular con menor riesgo relativo de elevación de PIO (pp. 2728, 2744)."},
        ],
    ),
    # -------------------------------------------------------------------------
    # C. INHIBIDORES TÓPICOS DE LA ANHIDRASA CARBÓNICA (DORZOLAMIDA, BRINZOLAMIDA)
    # -------------------------------------------------------------------------
    _int(
        iid="INT-CH74-018",
        pages="2738-2739",
        section="Inhibidores de la anhidrasa carbónica para uso oftálmico",
        drug_a_id="DRG-DORZOLAMIDA",
        target_type="drug",
        target_id="DRG-BRINZOLAMIDA",
        interaction_type="pharmacodynamic",
        action_label="NO SIRVE",
        action_condition_line="duplicación terapéutica sobre la misma anhidrasa carbónica II ciliar sin beneficio adicional de PIO y con mayor irritación ocular; dejar un solo CAI tópico.",
        clinical_consequence=(
            "Sin beneficio hipotensor adicional; incrementa ardor ocular, visión borrosa, "
            "disgeusia metálica y exposición sistémica acumulativa a sulfonamidas."
        ),
        onset_window="days_weeks",
        monitoring_required="Conciliación de colirios y control de PIO.",
        patient_risk_modifiers=["Uso simultáneo de combinación fija + monoterapia CAI"],
        mechanism=(
            "Tanto dorzolamida como brinzolamida inhiben la misma isoforma II de la anhidrasa "
            "carbónica del epitelio ciliar (p. 2738)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-BRIMONIDINA", "rationale": "Agonista α2 combinable con brinzolamida o dorzolamida por mecanismo distinto (pp. 2738-2739)."},
        ],
    ),
    _int(
        iid="INT-CH74-019",
        pages="2726-2727, 2738-2740",
        section="Inhibidores de la anhidrasa carbónica tópicos y sistémicos",
        drug_a_id="DRG-DORZOLAMIDA",
        target_type="drug",
        target_id="DRG-ACETAZOLAMIDA",
        interaction_type="pharmacodynamic",
        action_label="EVITAR",
        action_condition_line="asociar CAI tópico y oral aporta escaso descenso adicional de PIO frente a mayor riesgo de acidosis metabólica, hipopotasemia, parestesias y nefrolitiasis; si se usa acetazolamida sistémica, suspender dorzolamida.",
        clinical_consequence=(
            "Efectos sistémicos aditivos de inhibición de anhidrasa carbónica (parestesias, "
            "malestar general, acidosis metabólica, hipopotasemia y cálculos renales) sin "
            "ventaja hipotensora ocular proporcional."
        ),
        onset_window="days_weeks",
        monitoring_required="Electrolitos séricos (K+, HCO3-), equilibrio ácido-base y síntomas sistémicos si coexisten transitoriamente.",
        patient_risk_modifiers=["Insuficiencia renal", "Ancianos", "Antecedente de nefrolitiasis"],
        mechanism=(
            "Inhibición redundante de la anhidrasa carbónica II ciliar y sistémica sumando la "
            "absorción nasolagrimal de dorzolamida a la exposición oral/IV de acetazolamida "
            "(pp. 2726-2727, 2738-2740)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-LATANOPROST", "rationale": "Mecanismo uveoescleral complementario a acetazolamida en hipertensión ocular refractaria (pp. 2737, 2739)."},
        ],
    ),
    _int(
        iid="INT-CH74-020",
        pages="2726-2727, 2738-2740",
        section="Inhibidores de la anhidrasa carbónica tópicos y sistémicos",
        drug_a_id="DRG-BRINZOLAMIDA",
        target_type="drug",
        target_id="DRG-ACETAZOLAMIDA",
        interaction_type="pharmacodynamic",
        action_label="EVITAR",
        action_condition_line="riesgo de acidosis metabólica, hipopotasemia, parestesias y nefrolitiasis por inhibición sistémica aditiva de anhidrasa carbónica sin ganancia real de PIO; suspender brinzolamida si se inicia acetazolamida.",
        clinical_consequence=(
            "Toxicidad sistémica aditiva de inhibidores de anhidrasa carbónica (alteraciones "
            "electrolíticas, fatiga, parestesias y litiasis renal)."
        ),
        onset_window="days_weeks",
        monitoring_required="Ionograma, bicarbonato sérico y creatinina si se requiere puente breve.",
        patient_risk_modifiers=["Insuficiencia renal", "Ancianos", "Deshidratación"],
        mechanism=(
            "Inhibición dual de anhidrasa carbónica por absorción nasolagrimal de brinzolamida "
            "más acetazolamida sistémica (pp. 2726-2727, 2738-2740)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-BRIMONIDINA", "rationale": "Reduce producción acuosa por vía α2 sin sumar inhibición de anhidrasa carbónica (p. 2738)."},
        ],
    ),
    _int(
        iid="INT-CH74-021",
        pages="2726-2727, 2738",
        section="Inhibidores de la anhidrasa carbónica - Interacciones sistémicas",
        drug_a_id="DRG-DORZOLAMIDA",
        target_type="family",
        target_id="FAM-SALICILATOS",
        interaction_type="mixed",
        action_label="AJUSTAR DOSIS",
        action_condition_line="evitar dosis altas antiinflamatorias de salicilatos (>1-2 g/día) o sustituir el analgésico durante uso de dorzolamida por riesgo de acidosis metabólica y toxicidad por salicilatos.",
        clinical_consequence=(
            "Acidosis metabólica y mayor penetración de salicilatos al SNC (tinnitus, letargo, "
            "hiperventilación) descritos con inhibidores de anhidrasa carbónica y dosis altas "
            "de salicilatos."
        ),
        onset_window="days_weeks",
        monitoring_required="Equilibrio ácido-base, signos de salicilismo y función renal si concurren.",
        patient_risk_modifiers=["Dosis altas de ácido acetilsalicílico", "Insuficiencia renal", "Ancianos"],
        mechanism=(
            "La fracción absorbida sistémicamente de dorzolamida (pp. 2726-2727, 2738) puede "
            "producir acidemia metabólica que aumenta la fracción no ionizada del salicilato "
            "capaz de cruzar al SNC (Cap. 29)."
        ),
        aucr_or_magnitude=None,
        evidence_level="pharmacological",
        justified_alternatives=[
            {"drug_id": "DRG-LATANOPROST", "rationale": "Sin interacción ácido-base con salicilatos (p. 2737)."},
        ],
        bib_extra="Goodman & Gilman 14e, Cap. 29 pp. 1055-1056",
    ),
    _int(
        iid="INT-CH74-022",
        pages="2726-2727, 2738",
        section="Inhibidores de la anhidrasa carbónica - Interacciones sistémicas",
        drug_a_id="DRG-BRINZOLAMIDA",
        target_type="family",
        target_id="FAM-SALICILATOS",
        interaction_type="mixed",
        action_label="AJUSTAR DOSIS",
        action_condition_line="evitar dosis altas de salicilatos (mantener solo dosis antiagregante baja si indicada) durante uso de brinzolamida por riesgo de alteraciones ácido-base y toxicidad por salicilatos.",
        clinical_consequence=(
            "Potencial acidosis metabólica y neurotoxicidad por salicilatos en pacientes que "
            "reciben dosis altas de ácido acetilsalicílico junto a inhibidores de anhidrasa carbónica."
        ),
        onset_window="days_weeks",
        monitoring_required="Signos clínicos de toxicidad por salicilatos y bicarbonato sérico en tratamientos crónicos.",
        patient_risk_modifiers=["Dosis altas de salicilatos", "Insuficiencia renal", "Ancianos"],
        mechanism=(
            "Absorción sistémica nasolagrimal de brinzolamida (pp. 2726-2727, 2738) sumada a "
            "la interacción clásica de inhibidores de anhidrasa carbónica con salicilatos en "
            "dosis altas (Cap. 29)."
        ),
        aucr_or_magnitude=None,
        evidence_level="pharmacological",
        justified_alternatives=[
            {"drug_id": "DRG-TRAVOPROST", "rationale": "Alternativa antiglaucomatosa sin inhibición de anhidrasa carbónica (p. 2737)."},
        ],
        bib_extra="Goodman & Gilman 14e, Cap. 29 pp. 1055-1056",
    ),
    _int(
        iid="INT-CH74-023",
        pages="2726-2728, 2738",
        section="Inhibidores de la anhidrasa carbónica - Metabolismo sistémico",
        drug_a_id="DRG-BRINZOLAMIDA",
        target_type="family",
        target_id="FAM-INHIBIDORES-CYP3A4",
        interaction_type="pharmacokinetic",
        action_label="AJUSTAR DOSIS",
        action_condition_line="no exceder 1 gota cada 8 h (o cambiar a dorzolamida) y aplicar oclusión nasolagrimal 2 min porque los inhibidores potentes de CYP3A4 elevan la exposición sistémica de brinzolamida.",
        clinical_consequence=(
            "Acumulación sistémica de brinzolamida absorbida por mucosa nasal con mayor riesgo "
            "de parestesias, fatiga, alteración del gusto y efectos adversos de sulfonamida."
        ),
        onset_window="days_weeks",
        monitoring_required="Síntomas sistémicos de CAI (parestesias, astenia, disgeusia) y función renal.",
        patient_risk_modifiers=["Uso simultáneo de ketoconazol, itraconazol, claritromicina o ritonavir", "Insuficiencia renal"],
        mechanism=(
            "La fracción de brinzolamida absorbida sistémicamente por vía nasolagrimal (pp. "
            "2726-2728) se metaboliza principalmente por CYP3A4; su inhibición reduce el "
            "aclaramiento sistémico (etiqueta FDA Azopt set_id 0afb6589-51ba-432c-aed1-20a12d5d3455)."
        ),
        aucr_or_magnitude=None,
        evidence_level="pharmacological",
        justified_alternatives=[
            {"drug_id": "DRG-LATANOPROST", "rationale": "Hidrólisis por esterasas independiente de CYP3A4 (p. 2728)."},
        ],
        bib_extra="openFDA label Azopt/brinzolamide (set_id: 0afb6589-51ba-432c-aed1-20a12d5d3455, 2023-11-24)",
    ),
    _int(
        iid="INT-CH74-024",
        pages="2726, 2738-2739",
        section="Administración concomitante de colirios antiglaucomatosos",
        drug_a_id="DRG-DORZOLAMIDA",
        target_type="drug",
        target_id="DRG-TIMOLOL",
        interaction_type="pharmacokinetic",
        action_label="SEPARAR HORARIOS",
        action_condition_line="espaciar al menos 5 minutos entre la instilación de dorzolamida y timolol (o usar la combinación fija dorzolamida 2%/timolol 0.5%) para evitar lavado precorneal.",
        clinical_consequence=(
            "Reducción de la absorción transcorneal y control subóptimo de la PIO cuando se "
            "instilan ambos colirios sin intervalo mínimo."
        ),
        onset_window="immediate_hours",
        monitoring_required="Adherencia a la separación de 5 min y tonometría de control.",
        patient_risk_modifiers=["Terapia combinada con frascos separados"],
        mechanism=(
            "El lavado lagrimal y el drenaje nasolagrimal eliminan el primer colirio del fondo "
            "de saco antes de completar su difusión transcorneal (pp. 2726, 2738-2739; etiqueta "
            "FDA dorzolamide set_id 0246463c-6c24-4611-8e22-2d5254ace66a)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[],
        bib_extra="openFDA label dorzolamide (set_id: 0246463c-6c24-4611-8e22-2d5254ace66a, 2026-01-09)",
    ),
    _int(
        iid="INT-CH74-025",
        pages="2726, 2738-2739",
        section="Administración concomitante de colirios antiglaucomatosos",
        drug_a_id="DRG-BRINZOLAMIDA",
        target_type="drug",
        target_id="DRG-BRIMONIDINA",
        interaction_type="pharmacokinetic",
        action_label="SEPARAR HORARIOS",
        action_condition_line="espaciar al menos 10 minutos entre brinzolamida suspensión oftálmica y brimonidina (o usar la combinación fija brinzolamida/brimonidina) para evitar lavado precorneal.",
        clinical_consequence=(
            "Pérdida de tiempo de residencia corneal de la suspensión oftálmica con menor "
            "reducción de la presión intraocular."
        ),
        onset_window="immediate_hours",
        monitoring_required="Verificar agitación previa de la suspensión, intervalo de 10 min y control de PIO.",
        patient_risk_modifiers=["Glaucoma con contraindicación a β-bloqueantes en terapia dual"],
        mechanism=(
            "Las suspensiones oftálmicas requieren mayor tiempo de residencia en la película "
            "lagrimal precorneal para su absorción transcorneal (pp. 2726, 2738-2739; etiqueta "
            "FDA Azopt set_id 0afb6589-51ba-432c-aed1-20a12d5d3455)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[],
        bib_extra="openFDA label Azopt/brinzolamide (set_id: 0afb6589-51ba-432c-aed1-20a12d5d3455, 2023-11-24)",
    ),
    # -------------------------------------------------------------------------
    # D. DESCONGESTIVOS α-ADRENÉRGICOS OFTÁLMICOS (NAFAZOLINA, TETRAHIDROZOLINA)
    # -------------------------------------------------------------------------
    _int(
        iid="INT-CH74-026",
        pages="2726-2727, 2735",
        section="Agonistas adrenérgicos α oftálmicos - Absorción sistémica",
        drug_a_id="DRG-NAFAZOLINA",
        target_type="family",
        target_id="FAM-IMAO",
        interaction_type="pharmacodynamic",
        action_label="NO DAR",
        action_condition_line="riesgo de crisis hipertensiva aguda por potenciación adrenérgica tras absorción nasolagrimal de nafazolina; sustituir por lágrimas artificiales sin vasoconstrictor.",
        clinical_consequence=(
            "Elevación grave de la presión arterial, cefalea pulsátil y arritmias al absorberse "
            "el simpaticomimético α por mucosa nasal en pacientes tratados con IMAO."
        ),
        onset_window="immediate_hours",
        monitoring_required="Presión arterial y frecuencia cardiaca si existió uso inadvertido.",
        patient_risk_modifiers=["Hipertensión arterial", "Uso frecuente o bilateral de colirio descongestivo"],
        mechanism=(
            "Absorción nasolagrimal directa sin primer paso hepático (pp. 2726-2727, 2735) "
            "con acumulación sináptica de catecolaminas por inhibición de MAO (Cap. 14 y Cap. 18)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-OLOPATADINA", "rationale": "Antihistamínico/estabilizador tópico para conjuntivitis alérgica sin efecto presor α (p. 2744)."},
        ],
        bib_extra="Goodman & Gilman 14e, Cap. 14 p. 478; Cap. 18",
    ),
    _int(
        iid="INT-CH74-027",
        pages="2726-2727, 2735-2736",
        section="Agonistas adrenérgicos α oftálmicos - Absorción sistémica",
        drug_a_id="DRG-TETRAHIDROZOLINA",
        target_type="family",
        target_id="FAM-IMAO",
        interaction_type="pharmacodynamic",
        action_label="NO DAR",
        action_condition_line="riesgo de crisis hipertensiva y arritmias por absorción nasolagrimal del simpaticomimético α; indicar lágrimas artificiales sin vasoconstrictor.",
        clinical_consequence=(
            "Hipertensión arterial severa y eventos cardiovasculares agudos en pacientes bajo "
            "tratamiento con inhibidores de la monoaminooxidasa."
        ),
        onset_window="immediate_hours",
        monitoring_required="Presión arterial y ECG si hubo exposición inadvertida.",
        patient_risk_modifiers=["Hipertensión arterial", "Arteriopatía coronaria", "Hipertiroidismo"],
        mechanism=(
            "Absorción sistémica de tetrahidrozolina por mucosa nasal (pp. 2726-2727, 2735-2736) "
            "potenciada por inhibición de MAO (Cap. 14 y Cap. 18)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-KETOTIFENO", "rationale": "Alivio de hiperemia alérgica sin agonismo α presor (p. 2744)."},
        ],
        bib_extra="Goodman & Gilman 14e, Cap. 14 p. 478; Cap. 18",
    ),
    _int(
        iid="INT-CH74-028",
        pages="2726-2727, 2735",
        section="Agonistas adrenérgicos α oftálmicos - Absorción sistémica",
        drug_a_id="DRG-NAFAZOLINA",
        target_type="family",
        target_id="FAM-ANTIDEPRESIVOS-TRICICLICOS",
        interaction_type="pharmacodynamic",
        action_label="EVITAR",
        action_condition_line="los tricíclicos potencian el efecto presor de nafazolina tras absorción nasolagrimal con riesgo de hipertensión y arritmias; usar lubricante ocular sin vasoconstrictor.",
        clinical_consequence=(
            "Respuesta hipertensiva exagerada, taquicardia y arritmias cardiacas por "
            "inhibición de la recaptación neuronal de noradrenalina junto a agonista α tópico."
        ),
        onset_window="immediate_hours",
        monitoring_required="Presión arterial y frecuencia cardiaca si se usó previamente.",
        patient_risk_modifiers=["Cardiopatía isquémica", "Hipertensión arterial", "Hipertiroidismo"],
        mechanism=(
            "Absorción nasolagrimal de nafazolina (pp. 2726-2727, 2735) con potenciación "
            "simpaticomimética por bloqueo del transportador NET por antidepresivos tricíclicos (Cap. 14 y Cap. 18)."
        ),
        aucr_or_magnitude=None,
        evidence_level="pharmacological",
        justified_alternatives=[
            {"drug_id": "DRG-OLOPATADINA", "rationale": "Controla hiperemia alérgica sin actividad simpaticomimética α (p. 2744)."},
        ],
        bib_extra="Goodman & Gilman 14e, Cap. 14 p. 478; Cap. 18",
    ),
    _int(
        iid="INT-CH74-029",
        pages="2726-2727, 2735-2736",
        section="Agonistas adrenérgicos α oftálmicos - Absorción sistémica",
        drug_a_id="DRG-TETRAHIDROZOLINA",
        target_type="family",
        target_id="FAM-ANTIDEPRESIVOS-TRICICLICOS",
        interaction_type="pharmacodynamic",
        action_label="EVITAR",
        action_condition_line="potenciación presora y riesgo de hipertensión/arritmias por absorción nasolagrimal del descongestivo α; preferir lágrimas artificiales o antihistamínico tópico.",
        clinical_consequence=(
            "Elevación de presión arterial y taquiarritmias en pacientes con antidepresivos "
            "tricíclicos que utilizan descongestivos oculares imidazólicos."
        ),
        onset_window="immediate_hours",
        monitoring_required="Presión arterial y síntomas cardiovasculares si ocurrió coadministración.",
        patient_risk_modifiers=["Arteriopatía coronaria", "Hipertensión", "Diabetes"],
        mechanism=(
            "Absorción sistémica nasolagrimal de tetrahidrozolina (pp. 2726-2727, 2735-2736) "
            "potenciada por bloqueo de recaptación de catecolaminas por tricíclicos."
        ),
        aucr_or_magnitude=None,
        evidence_level="pharmacological",
        justified_alternatives=[
            {"drug_id": "DRG-KETOTIFENO", "rationale": "Sin actividad vasoconstrictora α sistémica (p. 2744)."},
        ],
        bib_extra="Goodman & Gilman 14e, Cap. 14 p. 478; Cap. 18",
    ),
    _int(
        iid="INT-CH74-030",
        pages="2735",
        section="Agonistas adrenérgicos α oftálmicos",
        drug_a_id="DRG-NAFAZOLINA",
        target_type="family",
        target_id="FAM-BLOQUEADORES-ALFA1",
        interaction_type="pharmacodynamic",
        action_label="NO SIRVE",
        action_condition_line="el bloqueo α1 sistémico antagoniza la vasoconstricción conjuntival de nafazolina y favorece congestión de rebote; usar lubricante ocular o antihistamínico tópico.",
        clinical_consequence=(
            "Pérdida de efecto descongestivo conjuntival y tendencia a hiperemia de rebote "
            "o abuso de gotas vasoconstrictoras."
        ),
        onset_window="immediate_hours",
        monitoring_required="Evaluación de hiperemia conjuntival y descarte de causa infecciosa o alérgica.",
        patient_risk_modifiers=["Uso crónico de descongestivos OTC en pacientes tratados con prazosina o tamsulosina"],
        mechanism=(
            "Antagonismo farmacodinámico directo en receptores adrenérgicos α1 vasculares "
            "(Cuadro 74-7, p. 2735; Cap. 14)."
        ),
        aucr_or_magnitude=None,
        evidence_level="pharmacological",
        justified_alternatives=[
            {"drug_id": "DRG-OLOPATADINA", "rationale": "Trata conjuntivitis alérgica por bloqueo H1 y estabilización mastocitaria (p. 2744)."},
        ],
        bib_extra="Goodman & Gilman 14e, Cap. 14",
    ),
    # -------------------------------------------------------------------------
    # E. CICLOPLÉJICOS / MIDRIÁTICOS ANTIMUSCARÍNICOS OFTÁLMICOS
    # -------------------------------------------------------------------------
    _int(
        iid="INT-CH74-031",
        pages="2719, 2722, 2726-2727, 2735-2736",
        section="Sistema lagrimal, ángulo iridocorneal y antimuscarínicos oftálmicos",
        drug_a_id="DRG-CICLOPENTOLATO",
        target_type="family",
        target_id="FAM-ANTIDEPRESIVOS-TRICICLICOS",
        interaction_type="pharmacodynamic",
        action_label="VIGILAR",
        action_condition_line="signos de ataque agudo de glaucoma de ángulo cerrado, sequedad ocular intensa y delirio anticolinérgico; aplicar oclusión nasolagrimal 2 min y evaluar cámara anterior.",
        clinical_consequence=(
            "Carga anticolinérgica ocular y sistémica aditiva con riesgo de precipitación de "
            "glaucoma agudo de ángulo cerrado en ojos susceptibles, xerosis ocular y confusión."
        ),
        onset_window="immediate_hours",
        monitoring_required="Profundidad de cámara anterior antes de dilatar, PIO ante dolor ocular/halos y estado mental en ancianos.",
        patient_risk_modifiers=["Ancianos", "Cámara anterior estrecha / hipermetropía", "Instilaciones repetidas"],
        mechanism=(
            "Efecto antimuscarínico aditivo sobre glándula lagrimal (M2/M3), esfínter pupilar "
            "(M3) y SNC al sumarse absorción nasolagrimal de ciclopentolato con tricíclicos "
            "(pp. 2719-2720, 2722, 2726-2727, 2735-2736)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-TROPICAMIDA", "rationale": "Duración corta (~6 h) preferible para examen de consultorio (Cuadro 74-7, pp. 2735-2736)."},
        ],
    ),
    _int(
        iid="INT-CH74-032",
        pages="2719, 2722, 2726-2727, 2735-2736",
        section="Antagonistas muscarínicos oftálmicos",
        drug_a_id="DRG-HOMATROPINA",
        target_type="family",
        target_id="FAM-ANTIDEPRESIVOS-TRICICLICOS",
        interaction_type="pharmacodynamic",
        action_label="VIGILAR",
        action_condition_line="cierre angular, visión borrosa prolongada (1-3 días), ojo seco y toxicidad anticolinérgica central; comprimir saco lagrimal tras cada gota.",
        clinical_consequence=(
            "Potenciación de midriasis prolongada con riesgo de bloqueo pupilar en ángulos "
            "estrechos, sequedad ocular acentuada y efectos anticolinérgicos sistémicos."
        ),
        onset_window="immediate_hours",
        monitoring_required="Dolor ocular, visión de halos, PIO y signos anticolinérgicos sistémicos.",
        patient_risk_modifiers=["Ancianos", "Ángulo iridocorneal estrecho", "Solución al 5%"],
        mechanism=(
            "Bloqueo muscarínico M3 acumulativo entre homatropina oftálmica (duración 1-3 días) "
            "y antidepresivos tricíclicos (pp. 2719, 2722, 2735-2736)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-TROPICAMIDA", "rationale": "Acción mucho más breve (~6 h) cuando solo se requiere examen diagnóstico (p. 2736)."},
        ],
    ),
    _int(
        iid="INT-CH74-033",
        pages="2719, 2722, 2735-2736",
        section="Sistema lagrimal y dinámica del humor acuoso",
        drug_a_id="DRG-CICLOPENTOLATO",
        target_type="family",
        target_id="FAM-ANTAGONISTAS-H1-PRIMERA-GEN",
        interaction_type="pharmacodynamic",
        action_label="VIGILAR",
        action_condition_line="ojo seco, midriasis prolongada y riesgo de glaucoma de ángulo cerrado en ángulos estrechos por carga anticolinérgica aditiva; comprimir punto lagrimal 2 min.",
        clinical_consequence=(
            "Agravamiento de síntomas de ojo seco y mayor probabilidad de bloqueo pupilar "
            "agudo o somnolencia/confusión por efecto antimuscarínico combinado."
        ),
        onset_window="immediate_hours",
        monitoring_required="Evaluación de ángulo iridocorneal, PIO si hay dolor/enrojecimiento y estado neurológico en ancianos.",
        patient_risk_modifiers=["Ancianos", "Hipermetropía", "Ojo seco previo"],
        mechanism=(
            "Goodman 14e destaca el efecto anticolinérgico de antihistamínicos sobre glándula "
            "lagrimal y pupila (pp. 2719, 2722), aditivo con ciclopléjicos muscarínicos tópicos (pp. 2735-2736)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-TROPICAMIDA", "rationale": "Recuperación más rápida (~6 h) si se requiere midriasis breve (p. 2736)."},
        ],
    ),
    # -------------------------------------------------------------------------
    # F. GLUCOCORTICOIDES OFTÁLMICOS, AINEs TÓPICOS Y ANTIINFECCIOSOS OCULARES
    # -------------------------------------------------------------------------
    _int(
        iid="INT-CH74-034",
        pages="2732-2733, 2744",
        section="Infecciones micóticas y efectos adversos de glucocorticoides",
        drug_a_id="DRG-NATAMICINA",
        target_type="family",
        target_id="FAM-CORTICOESTEROIDES-OFTALMICOS",
        interaction_type="pharmacodynamic",
        action_label="NO DAR",
        action_condition_line="los corticoides tópicos empeoran gravemente la queratitis micótica, favorecen invasión estromal profunda y elevan el riesgo de perforación corneal y endoftalmitis.",
        clinical_consequence=(
            "Progresión acelerada de la queratitis fúngica, fracaso del tratamiento con "
            "natamicina, perforación corneal y pérdida visual irreversible."
        ),
        onset_window="days_weeks",
        monitoring_required="Suspender inmediatamente cualquier corticoide tópico y realizar seguimiento diario en lámpara de hendidura.",
        patient_risk_modifiers=["Queratitis filamentosa (Fusarium/Aspergillus)", "Trauma vegetal", "Uso previo de colirios combinados antibiótico-esteroide"],
        mechanism=(
            "La inmunosupresión local inducida por glucocorticoides tópicos suprime la defensa "
            "corneal antifúngica y agrava las queratitis micóticas (pp. 2732, 2744)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-VORICONAZOL", "rationale": "Complemento antifúngico sistémico o intrastromal/intravítreo en queratitis profunda sin esteroides (pp. 2732-2733)."},
        ],
    ),
    _int(
        iid="INT-CH74-035",
        pages="2729-2730, 2744",
        section="Queratitis bacteriana y uso juicioso de esteroides",
        drug_a_id="DRG-BESIFLOXACINA",
        target_type="family",
        target_id="FAM-CORTICOESTEROIDES-OFTALMICOS",
        interaction_type="pharmacodynamic",
        action_label="EVITAR",
        action_condition_line="no iniciar corticoide tópico en úlcera corneal bacteriana hasta confirmar control microbiológico tras varios días de antibiótico efectivo y bajo vigilancia estrecha.",
        clinical_consequence=(
            "Agravamiento de infección corneal no controlada (o micótica/herpética no "
            "descartada), retraso de reepitelización y riesgo de perforación corneal."
        ),
        onset_window="days_weeks",
        monitoring_required="Raspado corneal/cultivo en úlceras centrales, cierre epitelial y lámpara de hendidura seriada.",
        patient_risk_modifiers=["Úlcera corneal central", "Portadores de lentes de contacto", "Sin cultivo previo"],
        mechanism=(
            "Los esteroides tópicos inhiben la respuesta inmune local y la cicatrización; "
            "Goodman 14e restringe su adición únicamente a queratitis bacteriana comprobada por "
            "cultivo tras varios días de antibiótico adecuado (p. 2730)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[],
    ),
    _int(
        iid="INT-CH74-036",
        pages="2732, 2742, 2744",
        section="Queratitis viral por HSV y glucocorticoides tópicos",
        drug_a_id="DRG-DIFLUPREDNATO",
        target_type="drug",
        target_id="DRG-ACICLOVIR",
        interaction_type="pharmacodynamic",
        action_label="EVITAR",
        action_condition_line="contraindicado en queratitis epitelial herpética activa por replicación viral; reservar solo para queratitis disciforme/endotelial inmunitaria bajo cobertura antiviral y control oftalmológico.",
        clinical_consequence=(
            "Extensión geográfica de úlcera dendrítica por HSV, necrosis estromal y riesgo de "
            "perforación corneal si se aplica un corticoide potente durante replicación epitelial activa."
        ),
        onset_window="days_weeks",
        monitoring_required="Tinción corneal con fluoresceína para descartar defecto epitelial activo y control estricto de PIO.",
        patient_risk_modifiers=["Úlcera dendrítica o geográfica activa", "Esteroide tópico de alta potencia (difluprednato)"],
        mechanism=(
            "Goodman 14e establece que los glucocorticoides tópicos están contraindicados en "
            "queratitis epitelial herpética activa por replicación viral, pero aceleran la "
            "recuperación en queratitis disciforme/endotelial mediada por inmunidad celular (pp. 2732, 2744)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[
            {"drug_id": "DRG-LOTEPREDNOL", "rationale": "Si se requiere corticoide en queratitis disciforme bajo antiviral, loteprednol presenta menor potencia hipertensiva ocular que difluprednato (pp. 2728, 2744)."},
        ],
    ),
    _int(
        iid="INT-CH74-037",
        pages="2744",
        section="Antiinflamatorios no esteroideos tópicos oculares",
        drug_a_id="DRG-BROMFENACO",
        target_type="family",
        target_id="FAM-CORTICOESTEROIDES-OFTALMICOS",
        interaction_type="pharmacodynamic",
        action_label="VIGILAR",
        action_condition_line="integridad del epitelio corneal en controles seriados porque combinar AINE tópico y corticoide tópico retrasa la cicatrización y eleva el riesgo de melting/perforación corneal estéril.",
        clinical_consequence=(
            "Queratopatía punteada grave, adelgazamiento estromal, reblandecimiento corneal "
            "estéril (melting) y perforación ocular, especialmente en pacientes añosos."
        ),
        onset_window="days_weeks",
        monitoring_required="Examen corneal con fluoresceína en cada control posoperatorio y suspensión inmediata ante defecto epitelial persistente.",
        patient_risk_modifiers=["Edad avanzada", "Síndrome de ojo seco grave", "Artritis reumatoide o enfermedad autoinmune ocular", "Cirugías corneales repetidas"],
        mechanism=(
            "Tanto los AINE tópicos como los glucocorticoides inhiben la cicatrización "
            "epitelial corneal y modulan metaloproteinasas; su uso conjunto potencia el riesgo "
            "de reblandecimiento y perforación corneal estéril (p. 2744)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[],
    ),
    _int(
        iid="INT-CH74-038",
        pages="2744",
        section="Antiinflamatorios no esteroideos tópicos oculares",
        drug_a_id="DRG-NEPAFENACO",
        target_type="family",
        target_id="FAM-CORTICOESTEROIDES-OFTALMICOS",
        interaction_type="pharmacodynamic",
        action_label="VIGILAR",
        action_condition_line="epitelio y espesor corneal en controles seriados por mayor riesgo de retraso cicatrizal, reblandecimiento (melting) y perforación corneal estéril al asociar AINE y esteroide tópico.",
        clinical_consequence=(
            "Retraso en la cicatrización corneal, erosiones persistentes y queratólisis "
            "estéril con riesgo de perforación en pacientes vulnerables."
        ),
        onset_window="days_weeks",
        monitoring_required="Evaluación en lámpara de hendidura con fluoresceína y suspensión inmediata del AINE si aparece queratólisis.",
        patient_risk_modifiers=["Ancianos", "Ojo seco grave", "Enfermedad autoinmune de superficie ocular", "Denervación corneal"],
        mechanism=(
            "Inhibición sinérgica de la reparación epitelial corneal al combinar profármaco "
            "AINE tópico (nepafenaco -> amfenaco) con glucocorticoides oftálmicos (p. 2744)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[],
    ),
    _int(
        iid="INT-CH74-039",
        pages="2744",
        section="Antiinflamatorios no esteroideos tópicos oculares",
        drug_a_id="DRG-BROMFENACO",
        target_type="drug",
        target_id="DRG-WARFARINA",
        interaction_type="pharmacodynamic",
        action_label="VIGILAR",
        action_condition_line="sangrado ocular posquirúrgico (hifema, hemorragia conjuntival) por efecto antiplaquetario local de AINE tópico en cirugía oftálmica de pacientes anticoagulados.",
        clinical_consequence=(
            "Mayor tendencia a sangrado intraocular o periocular (hifema) tras cirugía de "
            "cataratas cuando se combina AINE oftálmico con anticoagulación oral."
        ),
        onset_window="days_weeks",
        monitoring_required="Inspección de cámara anterior (hifema) en controles posoperatorios e INR en rango terapéutico.",
        patient_risk_modifiers=["INR supraterapéutico", "Cirugía intraocular reciente", "Tendencia hemorrágica"],
        mechanism=(
            "Inhibición de COX-1 plaquetaria local por el AINE tópico (Cap. 42, citado en p. "
            "2744) sumada al efecto anticoagulante sistémico de warfarina."
        ),
        aucr_or_magnitude=None,
        evidence_level="pharmacological",
        justified_alternatives=[],
        bib_extra="Goodman & Gilman 14e, Cap. 42",
    ),
    # -------------------------------------------------------------------------
    # G. CÓRNEA NEUROTRÓFICA, TERAPIA FOTODINÁMICA Y ANTI-VEGF INTRAVÍTREOS
    # -------------------------------------------------------------------------
    _int(
        iid="INT-CH74-040",
        pages="2726, 2753",
        section="Tratamiento de la córnea neurotrófica",
        drug_a_id="DRG-CENEGERMIN",
        target_type="family",
        target_id="FAM-CORTICOESTEROIDES-OFTALMICOS",
        interaction_type="mixed",
        action_label="SEPARAR HORARIOS",
        action_condition_line="espaciar al menos 15 minutos entre cenegermin y otros colirios oftálmicos (pomadas al final) para evitar lavado del rhNGF y vigilar retraso epitelial por esteroides.",
        clinical_consequence=(
            "Dilución y lavado precorneal del factor de crecimiento nervioso recombinante "
            "(cenegermin) con pérdida de respuesta cicatrizal, además de interferencia de "
            "esteroides sobre la reepitelización."
        ),
        onset_window="immediate_hours",
        monitoring_required="Cierre del defecto epitelial corneal con fluoresceína y cumplimiento del intervalo de 15 min.",
        patient_risk_modifiers=["Queratopatía neurotrófica estadio 2-3", "Uso de pomadas o múltiples gotas"],
        mechanism=(
            "Lavado de película lagrimal precorneal (p. 2726) e interferencia potencial de "
            "corticoides sobre la proliferación epitelial estimulada por cenegermin (p. 2753; "
            "etiqueta FDA Oxervate set_id 89e4bfec-d710-40ed-8885-5d13ba46b1cd)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[],
        bib_extra="openFDA label Oxervate/cenegermin-bkbj (set_id: 89e4bfec-d710-40ed-8885-5d13ba46b1cd, 2026-10-11)",
    ),
    _int(
        iid="INT-CH74-041",
        pages="2751",
        section="Terapia fotodinámica ocular - Verteporfina",
        drug_a_id="DRG-VERTEPORFINA",
        target_type="family",
        target_id="FAM-TETRACICLINAS",
        interaction_type="pharmacodynamic",
        action_label="EVITAR",
        action_condition_line="evitar coadministración durante los 5 días posteriores a verteporfina por fotosensibilización aditiva con riesgo de quemaduras cutáneas y oculares graves.",
        clinical_consequence=(
            "Reacciones fototóxicas graves en piel y ojos ante exposición mínima a luz solar "
            "o iluminación interior intensa."
        ),
        onset_window="hours_days",
        monitoring_required="Fotoprotección estricta de piel y ojos durante al menos 5 días y vigilancia cutánea.",
        patient_risk_modifiers=["Exposición solar o luz brillante", "Insuficiencia hepática que prolonga depuración de verteporfina"],
        mechanism=(
            "Verteporfina genera radicales libres fotoactivados y produce fotosensibilización "
            "sistémica durante 5 días (p. 2751), efecto fototóxico aditivo con tetraciclinas (Cap. 60)."
        ),
        aucr_or_magnitude=None,
        evidence_level="pharmacological",
        justified_alternatives=[],
        bib_extra="Goodman & Gilman 14e, Cap. 60",
    ),
    _int(
        iid="INT-CH74-042",
        pages="2751",
        section="Terapia fotodinámica ocular - Verteporfina",
        drug_a_id="DRG-VERTEPORFINA",
        target_type="family",
        target_id="FAM-FLUOROQUINOLONAS",
        interaction_type="pharmacodynamic",
        action_label="EVITAR",
        action_condition_line="evitar fluoroquinolonas sistémicas durante los 5 días posteriores a verteporfina por fotosensibilización aditiva; si no puede diferirse, fotoprotección estricta.",
        clinical_consequence=(
            "Aumento del riesgo y gravedad de quemaduras fototóxicas cutáneas y oculares "
            "durante la ventana de 5 días tras la infusión de verteporfina."
        ),
        onset_window="hours_days",
        monitoring_required="Fotoprotección total (gafas oscuras y ropa cubriente) durante 5 días y control dermatológico.",
        patient_risk_modifiers=["Exposición a luz solar o lámparas halógenas/quirúrgicas", "Hepatopatía"],
        mechanism=(
            "Fotosensibilización aditiva entre verteporfina (p. 2751) y fluoroquinolonas "
            "sistémicas (Cap. 57)."
        ),
        aucr_or_magnitude=None,
        evidence_level="pharmacological",
        justified_alternatives=[],
        bib_extra="Goodman & Gilman 14e, Cap. 57",
    ),
    _int(
        iid="INT-CH74-043",
        pages="2751",
        section="Terapia fotodinámica ocular - Verteporfina",
        drug_a_id="DRG-VERTEPORFINA",
        target_type="drug",
        target_id="DRG-WARFARINA",
        interaction_type="pharmacodynamic",
        action_label="VIGILAR",
        action_condition_line="eficacia de la oclusión fototrombótica y riesgo de hemorragia coroidea/subretiniana porque verteporfina actúa mediante daño endotelial y trombosis vascular local.",
        clinical_consequence=(
            "Posible atenuación de la oclusión trombótica de la neovascularización coroidea "
            "o mayor riesgo de hemorragia subretiniana en pacientes anticoagulados."
        ),
        onset_window="days_weeks",
        monitoring_required="INR en rango terapéutico, agudeza visual y OCT/angiografía de seguimiento.",
        patient_risk_modifiers=["INR supraterapéutico", "Neovascularización coroidea extensa"],
        mechanism=(
            "La activación fotoquímica de verteporfina ocluye la neovascularización coroidea "
            "a través de activación plaquetaria y trombosis local (p. 2751), proceso "
            "contrarrestado farmacodinámicamente por anticoagulantes."
        ),
        aucr_or_magnitude=None,
        evidence_level="pharmacological",
        justified_alternatives=[],
    ),
    _int(
        iid="INT-CH74-044",
        pages="2751-2752",
        section="Antagonistas de VEGF intravítreos",
        drug_a_id="DRG-AFLIBERCEPT",
        target_type="drug",
        target_id="DRG-WARFARINA",
        interaction_type="pharmacodynamic",
        action_label="VIGILAR",
        action_condition_line="INR terapéutico y signos de hemorragia subconjuntival o vítrea tras inyección intravítrea; no suspender warfarina de alto riesgo tromboembólico de forma rutinaria.",
        clinical_consequence=(
            "Mayor incidencia de hemorragia subconjuntival y riesgo infrecuente de hemorragia "
            "vítrea o subretiniana asociada al procedimiento intravítreo en pacientes con INR elevado."
        ),
        onset_window="immediate_hours",
        monitoring_required="INR reciente antes del procedimiento, control de PIO y fondo de ojo posinyección.",
        patient_risk_modifiers=["INR >3.5", "Retinopatía diabética proliferativa", "Inyecciones repetidas"],
        mechanism=(
            "Trauma vascular menor de la inyección intravítrea (Cuadro 74-3, p. 2726) y "
            "modulación microvascular anti-VEGF (pp. 2751-2752) en presencia de anticoagulación sistémica."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[],
    ),
    _int(
        iid="INT-CH74-045",
        pages="2751-2752",
        section="Antagonistas de VEGF intravítreos",
        drug_a_id="DRG-RANIBIZUMAB",
        target_type="family",
        target_id="FAM-ANTIAGREGANTES-P2Y12",
        interaction_type="pharmacodynamic",
        action_label="VIGILAR",
        action_condition_line="signos de hemorragia ocular local posinyección y síntomas neurológicos agudos sin suspender antiagregación coronaria necesaria (anti-VEGF conlleva riesgo de ACV).",
        clinical_consequence=(
            "Hemorragia subconjuntival/intraocular menor posinyección intravítrea; por otro "
            "lado, la suspensión indebida del antiagregante P2Y12 elevaría el riesgo arterial "
            "que ya preocupa con anti-VEGF intravítreos."
        ),
        onset_window="immediate_hours",
        monitoring_required="Control oftalmológico posinyección (PIO, sangrado) y signos de evento cerebrovascular.",
        patient_risk_modifiers=["Stent coronario reciente", "ACV previo", "AMD exudativa con inyecciones mensuales"],
        mechanism=(
            "Riesgo hemorrágico local del procedimiento intravítreo frente al riesgo "
            "tromboembólico arterial/ACV documentado con ranibizumab (pp. 2726, 2752)."
        ),
        aucr_or_magnitude=None,
        evidence_level="clinical",
        justified_alternatives=[],
    ),
]


CONTEXT_RULES: list[dict] = [
    _ctx(
        cid="CTX-CH74-001",
        pages="2726-2727, 2736-2737, 2739",
        section="Antagonistas adrenérgicos β oftálmicos",
        applies_to_type="drug",
        target_id="DRG-LEVOBUNOLOL",
        context_domain="comorbidity",
        condition_key="levobunolol_asthma_copd_bronchospasm",
        condition_label_es="Asma bronquial o EPOC",
        threshold_spec="Antecedente de asma bronquial, hiperreactividad bronquial o EPOC grave",
        severity_tier="contraindicated",
        clinical_consequence="Exacerbación grave de asma o EPOC y broncoespasmo por bloqueo β2 tras absorción nasolagrimal sin primer paso hepático.",
        mechanism="Levobunolol bloquea receptores β1 y β2 y alcanza circulación sistémica a través de la mucosa nasal (pp. 2726-2727, 2736-2737, 2739).",
        dose_adjustment_rule="CONTRAINDICADO; no iniciar ni mantener levobunolol oftálmico en asma o EPOC grave.",
        action_now="Sustituir por un análogo de prostaglandinas (latanoprost, travoprost) o inhibidor tópico de anhidrasa carbónica.",
        monitoring_required="Disnea, sibilancias y función respiratoria si existió exposición.",
        cross_reactivity_evidence="not_applicable_non_allergic",
        justified_alternatives=[
            {"drug_id": "DRG-LATANOPROST", "rationale": "Primera línea sin bloqueo β2 bronquial (pp. 2736-2737)."},
            {"drug_id": "DRG-BETAXOLOL", "rationale": "Menor incidencia respiratoria (β1-selectivo) solo si no existen otras alternativas (pp. 2736-2737)."},
        ],
        evidence_level="clinical",
        rule_metric="cie10_prefix",
        rule_operator="any_match",
        match_clinical_flags=["asthma", "copd", "bronchospasm"],
        cie10_codes=["J44", "J45"],
    ),
    _ctx(
        cid="CTX-CH74-002",
        pages="2726-2727, 2736, 2739",
        section="Antagonistas adrenérgicos β oftálmicos",
        applies_to_type="drug",
        target_id="DRG-LEVOBUNOLOL",
        context_domain="comorbidity",
        condition_key="levobunolol_bradycardia_av_block_hf",
        condition_label_es="Bradicardia sinusal, bloqueo AV de 2°-3° grado o insuficiencia cardiaca descompensada",
        threshold_spec="Bradicardia sinusal, bloqueo AV >1° grado, shock cardiogénico o IC descompensada",
        severity_tier="contraindicated",
        clinical_consequence="Bradicardia severa, bloqueo cardiaco avanzado y descompensación de insuficiencia cardiaca por absorción sistémica del colirio.",
        mechanism="Absorción sistémica nasolagrimal de betabloqueante no selectivo con efecto cronotrópico e inotrópico negativo (pp. 2726-2727, 2736, 2739).",
        dose_adjustment_rule="CONTRAINDICADO; elegir antiglaucomatoso sin bloqueo β cardiaco.",
        action_now="Prescribir análogo de prostaglandinas, inhibidor tópico de anhidrasa carbónica o agonista α2 según perfil del paciente.",
        monitoring_required="Frecuencia cardiaca, presión arterial y ECG.",
        cross_reactivity_evidence="not_applicable_non_allergic",
        justified_alternatives=[
            {"drug_id": "DRG-LATANOPROST", "rationale": "Primera línea sin efecto depresor cardiaco (pp. 2736-2737)."},
        ],
        evidence_level="clinical",
        rule_metric="cie10_prefix",
        rule_operator="any_match",
        match_clinical_flags=["bradycardia", "av_block", "heart_failure"],
        cie10_codes=["I44", "I49.5", "I50"],
    ),
    _ctx(
        cid="CTX-CH74-003",
        pages="2735, 2739",
        section="Efectos secundarios de los fármacos para el glaucoma - Agonistas α2",
        applies_to_type="drug",
        target_id="DRG-BRIMONIDINA",
        context_domain="age_pediatric",
        condition_key="brimonidine_pediatric_lt_2y_apnea_contraindicated",
        condition_label_es="Recién nacidos y niños menores de 2 años",
        threshold_spec="Edad < 2 años",
        severity_tier="contraindicated",
        clinical_consequence="Depresión grave del SNC, somnolencia profunda, bradicardia, hipotensión y apnea potencialmente mortal.",
        mechanism="Brimonidina es lipófila y atraviesa fácilmente la barrera hematoencefálica inmadura tras absorción nasolagrimal (pp. 2735, 2738-2739).",
        dose_adjustment_rule="CONTRAINDICADA en menores de 2 años (p. 2739).",
        action_now="No prescribir brimonidina en lactantes ni niños <2 años; derivar manejo de glaucoma pediátrico a oftalmología especializada.",
        monitoring_required="Monitorización respiratoria y neurológica urgente ante exposición accidental.",
        cross_reactivity_evidence="not_applicable_non_allergic",
        justified_alternatives=[],
        evidence_level="clinical",
        rule_metric="age_years",
        rule_operator="<",
        rule_min_value=2.0,
        match_clinical_flags=["pediatric_lt_2y", "neonate"],
    ),
    _ctx(
        cid="CTX-CH74-004",
        pages="2722, 2735",
        section="Agonistas adrenérgicos α - Descongestivos oftálmicos",
        applies_to_type="drug",
        target_id="DRG-NAFAZOLINA",
        context_domain="comorbidity",
        condition_key="naphazoline_angle_closure_glaucoma",
        condition_label_es="Glaucoma de ángulo cerrado o ángulo estrecho",
        threshold_spec="Glaucoma de ángulo cerrado o predisposición anatómica a cierre angular",
        severity_tier="contraindicated",
        clinical_consequence="Dilatación pupilar parcial con bloqueo pupilar y ataque agudo de glaucoma de ángulo cerrado con elevación brusca de la PIO.",
        mechanism="Los simpaticomiméticos estimulan receptores α1 del músculo radial del iris causando midriasis y cierre del ángulo trabecular (Cuadro 74-7, pp. 2722, 2735).",
        dose_adjustment_rule="CONTRAINDICADA en glaucoma de ángulo cerrado (Cuadro 74-7, p. 2735).",
        action_now="No utilizar nafazolina; indicar lágrimas artificiales sin vasoconstrictor o tratamiento etiológico.",
        monitoring_required="Descartar dolor ocular agudo, halos visuales, cefalea y midriasis media arreactiva.",
        cross_reactivity_evidence="not_applicable_non_allergic",
        justified_alternatives=[
            {"drug_id": "DRG-OLOPATADINA", "rationale": "Alivia prurito e hiperemia alérgica sin actividad simpaticomimética midriática (p. 2744)."},
        ],
        evidence_level="clinical",
        rule_metric="cie10_prefix",
        rule_operator="any_match",
        match_clinical_flags=["angle_closure_glaucoma", "narrow_anterior_chamber"],
        cie10_codes=["H40.2"],
    ),
    _ctx(
        cid="CTX-CH74-005",
        pages="2735",
        section="Agonistas adrenérgicos α - Descongestivos oftálmicos",
        applies_to_type="drug",
        target_id="DRG-NAFAZOLINA",
        context_domain="age_pediatric",
        condition_key="naphazoline_infants_children_cns_depression",
        condition_label_es="Lactantes y población pediátrica (<6 años)",
        threshold_spec="Edad < 6 años (especialmente lactantes)",
        severity_tier="contraindicated",
        clinical_consequence="Depresión del SNC, coma y reducción marcada de la temperatura corporal (hipotermia) tras absorción mucosa o ingestión.",
        mechanism="Absorción sistémica y penetración central de derivado imidazólico α2/α1 en lactantes; seguridad/eficacia no establecida en jóvenes (Cuadro 74-7, p. 2735).",
        dose_adjustment_rule="EVITAR / CONTRAINDICADA en lactantes y niños pequeños (p. 2735).",
        action_now="No prescribir nafazolina oftálmica en lactantes ni niños pequeños; emplear higiene ocular y lubricantes sin vasoconstrictor.",
        monitoring_required="Nivel de conciencia, temperatura corporal, FC y respiración si hubo exposición.",
        cross_reactivity_evidence="not_applicable_non_allergic",
        justified_alternatives=[],
        evidence_level="clinical",
        rule_metric="age_years",
        rule_operator="<",
        rule_min_value=6.0,
        match_clinical_flags=["infant", "pediatric_lt_6y"],
    ),
    _ctx(
        cid="CTX-CH74-006",
        pages="2722, 2735-2736",
        section="Agonistas adrenérgicos α - Descongestivos oftálmicos",
        applies_to_type="drug",
        target_id="DRG-TETRAHIDROZOLINA",
        context_domain="comorbidity",
        condition_key="tetrahydrozoline_angle_closure_glaucoma",
        condition_label_es="Glaucoma de ángulo cerrado",
        threshold_spec="Glaucoma de ángulo cerrado o ángulo iridocorneal estrecho",
        severity_tier="contraindicated",
        clinical_consequence="Midriasis inducida por simpaticomimético α con precipitación de ataque agudo de glaucoma de ángulo cerrado.",
        mechanism="Estimulación α1 del dilatador pupilar que arquea el iris contra la red trabecular en ojos susceptibles (Cuadro 74-7, pp. 2722, 2735-2736).",
        dose_adjustment_rule="CONTRAINDICADA en glaucoma de ángulo cerrado (Cuadro 74-7, p. 2735).",
        action_now="Suspender o evitar tetrahidrozolina; indicar lágrimas artificiales sin vasoconstrictor.",
        monitoring_required="Signos de alarma de cierre angular (dolor ocular intenso, ojo rojo, halos, náuseas).",
        cross_reactivity_evidence="not_applicable_non_allergic",
        justified_alternatives=[],
        evidence_level="clinical",
        rule_metric="cie10_prefix",
        rule_operator="any_match",
        match_clinical_flags=["angle_closure_glaucoma", "narrow_anterior_chamber"],
        cie10_codes=["H40.2"],
    ),
    _ctx(
        cid="CTX-CH74-007",
        pages="2735-2736",
        section="Agonistas adrenérgicos α - Descongestivos oftálmicos",
        applies_to_type="drug",
        target_id="DRG-TETRAHIDROZOLINA",
        context_domain="age_pediatric",
        condition_key="tetrahydrozoline_pediatric_lt_6y",
        condition_label_es="Recién nacidos y niños menores de 6 años",
        threshold_spec="Edad < 6 años",
        severity_tier="contraindicated",
        clinical_consequence="Seguridad y eficacia no establecidas; riesgo de depresión del SNC, bradicardia e hipotermia por absorción sistémica o ingestión accidental.",
        mechanism="Efectos α-adrenérgicos centrales propios de derivados imidazólicos (Cuadro 74-7, pp. 2735-2736).",
        dose_adjustment_rule="NO ADMINISTRAR en recién nacidos ni niños <6 años (p. 2736).",
        action_now="Evitar tetrahidrozolina en <6 años y mantener envases fuera del alcance infantil.",
        monitoring_required="Estado neurológico y signos vitales ante ingestión o sobredosis.",
        cross_reactivity_evidence="not_applicable_non_allergic",
        justified_alternatives=[],
        evidence_level="clinical",
        rule_metric="age_years",
        rule_operator="<",
        rule_min_value=6.0,
        match_clinical_flags=["neonate", "pediatric_lt_6y"],
    ),
    _ctx(
        cid="CTX-CH74-008",
        pages="2735",
        section="Agonistas adrenérgicos α - Descongestivos oftálmicos",
        applies_to_type="drug",
        target_id="DRG-NAFAZOLINA",
        context_domain="comorbidity",
        condition_key="naphazoline_htn_cad_hyperthyroidism_diabetes",
        condition_label_es="Hipertensión arterial, cardiopatía, hipertiroidismo o diabetes",
        threshold_spec="Presencia de HTA, enfermedad cardiaca, hipertiroidismo o diabetes mellitus",
        severity_tier="precaution",
        clinical_consequence="Elevación de presión arterial, palpitaciones o descompensación cardiovascular por absorción sistémica nasolagrimal del simpaticomimético.",
        mechanism="Absorción mucosa nasal directa hacia circulación sistémica sin metabolismo hepático de primer paso (Cuadro 74-7, pp. 2726-2727, 2735).",
        dose_adjustment_rule="Utilizar con precaución, por tiempo breve y aplicando oclusión nasolagrimal (p. 2735).",
        action_now="Evitar uso crónico; preferir lubricantes oculares sin vasoconstrictor si no hay indicación clara.",
        monitoring_required="Presión arterial y frecuencia cardiaca ante síntomas adrenérgicos.",
        cross_reactivity_evidence="not_applicable_non_allergic",
        justified_alternatives=[],
        evidence_level="clinical",
        rule_metric="cie10_prefix",
        rule_operator="any_match",
        match_clinical_flags=["hypertension", "coronary_artery_disease", "hyperthyroidism", "diabetes"],
        cie10_codes=["I10", "I25", "E05", "E11"],
    ),
    _ctx(
        cid="CTX-CH74-009",
        pages="2722, 2735-2736",
        section="Dinámica del humor acuoso y antagonistas muscarínicos",
        applies_to_type="drug",
        target_id="DRG-CICLOPENTOLATO",
        context_domain="comorbidity",
        condition_key="cyclopentolate_angle_closure_glaucoma",
        condition_label_es="Glaucoma de ángulo cerrado o cámara anterior estrecha",
        threshold_spec="Glaucoma de ángulo cerrado no tratado con iridotomía o ángulo estrecho",
        severity_tier="contraindicated",
        clinical_consequence="Ataque agudo de glaucoma de ángulo cerrado con bloqueo pupilar, edema corneal y pérdida visual rápida.",
        mechanism="La dilatación pupilar antimuscarínica altera el vector iris-cristalino (mecanismo bola-válvula) y empuja la base del iris sobre la red trabecular (p. 2722).",
        dose_adjustment_rule="CONTRAINDICADO en glaucoma de ángulo cerrado sin iridotomía permeable (p. 2722).",
        action_now="Evaluar profundidad de cámara anterior antes de dilatar; no instilar ciclopentolato si existe riesgo de cierre angular.",
        monitoring_required="PIO posdilatación y vigilancia de dolor ocular, cefalea, náuseas o visión borrosa con halos.",
        cross_reactivity_evidence="not_applicable_non_allergic",
        justified_alternatives=[],
        evidence_level="clinical",
        rule_metric="cie10_prefix",
        rule_operator="any_match",
        match_clinical_flags=["angle_closure_glaucoma", "narrow_anterior_chamber"],
        cie10_codes=["H40.2"],
    ),
    _ctx(
        cid="CTX-CH74-010",
        pages="2722, 2735-2736",
        section="Dinámica del humor acuoso y antagonistas muscarínicos",
        applies_to_type="drug",
        target_id="DRG-TROPICAMIDA",
        context_domain="comorbidity",
        condition_key="tropicamide_angle_closure_glaucoma",
        condition_label_es="Glaucoma de ángulo cerrado o ángulo iridocorneal estrecho",
        threshold_spec="Glaucoma de ángulo cerrado sin iridotomía previa",
        severity_tier="contraindicated",
        clinical_consequence="Precipitación de glaucoma agudo de ángulo cerrado por bloqueo pupilar tras dilatación farmacológica.",
        mechanism="Midriasis antimuscarínica que oblitera la red trabecular en ojos anatómicamente susceptibles (p. 2722).",
        dose_adjustment_rule="CONTRAINDICADA en glaucoma de ángulo cerrado no tratado (p. 2722).",
        action_now="Comprobar cámara anterior antes del fondo de ojo; evitar dilatación si ángulo estrecho no evaluado por oftalmología.",
        monitoring_required="Síntomas de alarma y control de PIO tras dilatación diagnóstica en pacientes de riesgo.",
        cross_reactivity_evidence="not_applicable_non_allergic",
        justified_alternatives=[],
        evidence_level="clinical",
        rule_metric="cie10_prefix",
        rule_operator="any_match",
        match_clinical_flags=["angle_closure_glaucoma", "narrow_anterior_chamber"],
        cie10_codes=["H40.2"],
    ),
    _ctx(
        cid="CTX-CH74-011",
        pages="2732, 2744",
        section="Glucocorticoides oftálmicos - Contraindicaciones infecciosas",
        applies_to_type="family",
        target_id="FAM-CORTICOESTEROIDES-OFTALMICOS",
        context_domain="comorbidity",
        condition_key="ophthalmic_steroids_hsv_epithelial_fungal_acanthamoeba_keratitis",
        condition_label_es="Queratitis epitelial herpética activa, queratitis micótica o queratitis por Acanthamoeba",
        threshold_spec="Infección corneal activa por HSV epitelial, hongos o Acanthamoeba",
        severity_tier="contraindicated",
        clinical_consequence="Replicación viral descontrolada, invasión estromal profunda, ulceración grave y perforación corneal.",
        mechanism="Inmunosupresión local corneal que potencia la proliferación de HSV, hongos y Acanthamoeba (pp. 2732, 2744).",
        dose_adjustment_rule="CONTRAINDICADOS de forma absoluta en queratitis epitelial herpética activa y queratitis fúngica o por Acanthamoeba (pp. 2732, 2744).",
        action_now="No prescribir esteroides oftálmicos ante ojo rojo con defecto epitelial no diagnosticado; iniciar antiviral o antimicótico específico según etiología.",
        monitoring_required="Tinción con fluoresceína y derivación oftalmológica urgente.",
        cross_reactivity_evidence="not_applicable_non_allergic",
        justified_alternatives=[
            {"drug_id": "DRG-ACICLOVIR", "rationale": "Tratamiento específico de queratitis por HSV sin inmunosupresión epitelial (pp. 2731-2732)."},
            {"drug_id": "DRG-NATAMICINA", "rationale": "Tratamiento tópico de elección en queratitis micótica (pp. 2732-2733)."},
        ],
        evidence_level="clinical",
        rule_metric="cie10_prefix",
        rule_operator="any_match",
        match_clinical_flags=["herpetic_epithelial_keratitis", "fungal_keratitis", "acanthamoeba_keratitis"],
        cie10_codes=["B00.5", "H16.0"],
    ),
    _ctx(
        cid="CTX-CH74-012",
        pages="2728, 2744",
        section="Glucocorticoides oftálmicos - Riesgo de glaucoma esteroideo",
        applies_to_type="family",
        target_id="FAM-CORTICOESTEROIDES-OFTALMICOS",
        context_domain="comorbidity",
        condition_key="ophthalmic_steroids_glaucoma_family_history",
        condition_label_es="Glaucoma de ángulo abierto o antecedente familiar de glaucoma",
        threshold_spec="Glaucoma primario de ángulo abierto o antecedente familiar positivo",
        severity_tier="major_action_required",
        clinical_consequence="Elevaciones de moderadas a intensas de la PIO en hasta 90% de los pacientes con antecedente familiar positivo (frente a ~5% sin antecedente).",
        mechanism="Remodelación de la matriz extracelular de la red trabecular inducida por glucocorticoides con reducción del drenaje acuoso (p. 2744).",
        dose_adjustment_rule="Limitar duración a lo mínimo necesario y preferir esteroide de menor impacto en PIO como loteprednol o fluorometolona (pp. 2728, 2744).",
        action_now="Monitorizar PIO periódicamente durante todo tratamiento oftálmico con corticoides y escalar hipotensores oculares si la PIO sube.",
        monitoring_required="Tonometría basal y cada 1-2 semanas durante tratamientos prolongados.",
        cross_reactivity_evidence="not_applicable_non_allergic",
        justified_alternatives=[
            {"drug_id": "DRG-LOTEPREDNOL", "rationale": "Inactivación metabólica intraocular que reduce (sin eliminar) el riesgo de elevación de PIO (pp. 2728, 2744)."},
        ],
        evidence_level="clinical",
        rule_metric="cie10_prefix",
        rule_operator="any_match",
        match_clinical_flags=["open_angle_glaucoma", "family_history_glaucoma"],
        cie10_codes=["H40.1", "Z83.5"],
    ),
    _ctx(
        cid="CTX-CH74-013",
        pages="2743-2744",
        section="Glucocorticoides intravítreos - Acetónido de fluocinolona",
        applies_to_type="drug",
        target_id="DRG-FLUOCINOLONA",
        context_domain="comorbidity",
        condition_key="fluocinolone_implant_prior_steroid_iop_responder",
        condition_label_es="Respuesta hipertensiva ocular previa a corticoesteroides",
        threshold_spec="Aumento clínicamente significativo de la PIO con tratamiento previo con corticoesteroides",
        severity_tier="contraindicated",
        clinical_consequence="Glaucoma secundario refractario de difícil manejo debido a la liberación sostenida prolongada del implante intravítreo.",
        mechanism="Exposición intraocular crónica al implante de acetónido de fluocinolona en pacientes respondedores a esteroides (Cuadro 74-12, pp. 2743-2744).",
        dose_adjustment_rule="NO IMPLANTAR (0.18 mg en EMD reservado explícitamente a pacientes sin elevación previa significativa de PIO por corticoides, Cuadro 74-12, p. 2743).",
        action_now="Seleccionar antagonista anti-VEGF intravítreo (aflibercept o ranibizumab) en lugar de implante esteroideo.",
        monitoring_required="Historia de prueba previa con esteroides y tonometría seriada.",
        cross_reactivity_evidence="not_applicable_non_allergic",
        justified_alternatives=[
            {"drug_id": "DRG-AFLIBERCEPT", "rationale": "Aprobado en edema macular diabético sin inducir glaucoma esteroideo (pp. 2751-2752)."},
        ],
        evidence_level="clinical",
        rule_metric="boolean_flag",
        rule_operator="any_match",
        match_clinical_flags=["steroid_iop_responder", "uncontrolled_glaucoma"],
    ),
    _ctx(
        cid="CTX-CH74-014",
        pages="2744",
        section="Antiinflamatorios no esteroideos tópicos oculares",
        applies_to_type="drug",
        target_id="DRG-BROMFENACO",
        context_domain="age_elderly",
        condition_key="bromfenac_elderly_dry_eye_autoimmune_corneal_melt",
        condition_label_es="Adulto mayor con síndrome de ojo seco o afección autoinmune de superficie ocular",
        threshold_spec="Edad >= 65 años con enfermedad de superficie ocular (ojo seco grave, artritis reumatoide/Sjögren)",
        severity_tier="major_action_required",
        clinical_consequence="Reblandecimiento estéril (melting) y perforación de la córnea asociados a AINE tópicos oculares.",
        mechanism="Inhibición de cicatrización epitelial y activación de colagenasas corneales en córneas con compromiso trófico o autoinmune (p. 2744).",
        dose_adjustment_rule="Limitar a la duración mínima aprobada (<=14 días) y suspender inmediatamente ante erosión epitelial o adelgazamiento corneal.",
        action_now="Evaluar superficie corneal antes de prescribir y realizar controles seriados con fluoresceína; evitar uso prolongado.",
        monitoring_required="Examen corneal con fluoresceína y espesor estromal.",
        cross_reactivity_evidence="not_applicable_non_allergic",
        justified_alternatives=[],
        evidence_level="clinical",
        rule_metric="age_years",
        rule_operator=">=",
        rule_min_value=65.0,
        match_clinical_flags=["elderly", "dry_eye_syndrome", "autoimmune_ocular_surface_disease"],
        cie10_codes=["H04.12", "M35.0", "M06"],
    ),
    _ctx(
        cid="CTX-CH74-015",
        pages="2744",
        section="Antiinflamatorios no esteroideos tópicos oculares",
        applies_to_type="drug",
        target_id="DRG-NEPAFENACO",
        context_domain="age_elderly",
        condition_key="nepafenac_elderly_dry_eye_autoimmune_corneal_melt",
        condition_label_es="Adulto mayor con ojo seco grave o afección autoinmune de superficie ocular",
        threshold_spec="Edad >= 65 años con ojo seco o patología autoinmune corneal",
        severity_tier="major_action_required",
        clinical_consequence="Reblandecimiento (melting) y perforación estéril de la córnea.",
        mechanism="Toxicidad epitelial y queratólisis asociada a AINE tópicos oculares en pacientes de edad avanzada con superficie ocular comprometida (p. 2744).",
        dose_adjustment_rule="No exceder 14 días posoperatorios y suspender de inmediato si aparece defecto epitelial persistente.",
        action_now="Examinar superficie ocular antes de iniciar y vigilar estrechamente en lámpara de hendidura.",
        monitoring_required="Tinción corneal con fluoresceína y signos de adelgazamiento estromal.",
        cross_reactivity_evidence="not_applicable_non_allergic",
        justified_alternatives=[],
        evidence_level="clinical",
        rule_metric="age_years",
        rule_operator=">=",
        rule_min_value=65.0,
        match_clinical_flags=["elderly", "dry_eye_syndrome", "autoimmune_ocular_surface_disease"],
        cie10_codes=["H04.12", "M35.0", "M06"],
    ),
    _ctx(
        cid="CTX-CH74-016",
        pages="2726-2727, 2738",
        section="Inhibidores tópicos de la anhidrasa carbónica",
        applies_to_type="drug",
        target_id="DRG-DORZOLAMIDA",
        context_domain="renal",
        condition_key="dorzolamide_severe_renal_impairment_crcl_lt_30",
        condition_label_es="Insuficiencia renal grave (CLcr < 30 mL/min)",
        threshold_spec="CLcr < 30 mL/min",
        severity_tier="major_action_required",
        clinical_consequence="Acumulación sistémica de dorzolamida y su metabolito N-desetilado absorbidos vía nasolagrimal con riesgo de acidosis metabólica y efectos de sulfonamida.",
        mechanism="Excreción predominantemente renal de la fracción absorbida por mucosa nasal (pp. 2726-2727, 2738; etiqueta FDA dorzolamide set_id 0246463c-6c24-4611-8e22-2d5254ace66a).",
        dose_adjustment_rule="No recomendada cuando CLcr < 30 mL/min; sustituir por análogo de prostaglandinas.",
        action_now="Elegir latanoprost, travoprost o brimonidina en pacientes con insuficiencia renal grave.",
        monitoring_required="Función renal y electrolitos si se requiere uso excepcional.",
        cross_reactivity_evidence="not_applicable_non_allergic",
        justified_alternatives=[
            {"drug_id": "DRG-LATANOPROST", "rationale": "Sin dependencia de excreción renal (p. 2737)."},
        ],
        evidence_level="clinical",
        rule_metric="crcl_ml_min",
        rule_operator="<",
        rule_min_value=30.0,
        match_clinical_flags=["severe_renal_impairment", "ckd"],
        cie10_codes=["N18.4", "N18.5"],
        bib_extra="openFDA label dorzolamide (set_id: 0246463c-6c24-4611-8e22-2d5254ace66a, 2026-01-09)",
    ),
    _ctx(
        cid="CTX-CH74-017",
        pages="2726-2727, 2738",
        section="Inhibidores tópicos de la anhidrasa carbónica - Alergia a sulfonamidas",
        applies_to_type="drug",
        target_id="DRG-BRINZOLAMIDA",
        context_domain="allergy_cross_reactivity",
        condition_key="brinzolamide_sulfonamide_hypersensitivity",
        condition_label_es="Antecedente de hipersensibilidad grave a sulfonamidas",
        threshold_spec="Reacción alérgica grave previa (anafilaxia, SSJ/NET, erupción extensa) a sulfonamidas",
        severity_tier="major_action_required",
        clinical_consequence="Reacciones de hipersensibilidad ocular o sistémica (erupción alérgica, urticaria o reacciones cutáneas graves) por absorción nasolagrimal de sulfonamida.",
        mechanism="Brinzolamida es una sulfonamida inhibidora de anhidrasa carbónica que alcanza la circulación sistémica por drenaje nasolagrimal (pp. 2726-2727, 2738).",
        dose_adjustment_rule="Evitar en alergia grave a sulfonamidas; suspender de inmediato ante signos de hipersensibilidad.",
        action_now="Utilizar un antiglaucomatoso no sulfonamídico (análogo de prostaglandinas, betabloqueante o inhibidor de Rho cinasa).",
        monitoring_required="Signos mucocutáneos y oculares de hipersensibilidad.",
        cross_reactivity_evidence="partial_or_possible_cross_reactivity",
        justified_alternatives=[
            {"drug_id": "DRG-LATANOPROST", "rationale": "Estructura prostanoide no sulfonamídica (p. 2737)."},
            {"drug_id": "DRG-NETARSUDIL", "rationale": "Inhibidor de Rho cinasa no sulfonamídico (p. 2739)."},
        ],
        evidence_level="clinical",
        rule_metric="allergy_class",
        rule_operator="any_match",
        match_allergy_classes=["sulfonamide", "sulfonamides"],
    ),
    _ctx(
        cid="CTX-CH74-018",
        pages="2751-2752",
        section="Antagonistas de VEGF intravítreos",
        applies_to_type="family",
        target_id="FAM-ANTAGONISTAS-VEGF-OCULARES",
        context_domain="comorbidity",
        condition_key="anti_vegf_active_ocular_infection_or_inflammation",
        condition_label_es="Infección o inflamación ocular/periocular activa",
        threshold_spec="Conjuntivitis infecciosa, blefaritis purulenta, queratitis, endoftalmitis o uveítis activa",
        severity_tier="contraindicated",
        clinical_consequence="Endoftalmitis bacteriana devastadora o agravamiento de inflamación intraocular grave tras inyección intravítrea.",
        mechanism="La inoculación intravítrea a través de una superficie infectada o en un ojo inflamado precipita infección/inflamación del segmento posterior (pp. 2726, 2752).",
        dose_adjustment_rule="CONTRAINDICADOS hasta la resolución completa de la infección o inflamación ocular activa (p. 2752).",
        action_now="Diferir la inyección intravítrea, tratar la infección/inflamación activa y reevaluar antes de reprogramar.",
        monitoring_required="Lámpara de hendidura, agudeza visual y signos de endoftalmitis.",
        cross_reactivity_evidence="not_applicable_non_allergic",
        justified_alternatives=[],
        evidence_level="clinical",
        rule_metric="cie10_prefix",
        rule_operator="any_match",
        match_clinical_flags=["active_ocular_infection", "active_intraocular_inflammation", "endophthalmitis"],
        cie10_codes=["H10", "H16", "H20", "H44.0"],
    ),
    _ctx(
        cid="CTX-CH74-019",
        pages="2752",
        section="Anestésicos en procedimientos oftálmicos",
        applies_to_type="drug",
        target_id="DRG-KETAMINA",
        context_domain="comorbidity",
        condition_key="ketamine_glaucoma_or_open_globe_injury",
        condition_label_es="Glaucoma descompensado o traumatismo con rotura del globo ocular",
        threshold_spec="Presencia de hipertensión ocular/glaucoma agudo o lesión penetrante con globo ocular abierto",
        severity_tier="major_action_required",
        clinical_consequence="Elevación de la presión intraocular con riesgo de daño del nervio óptico o expulsión del contenido intraocular en globo abierto.",
        mechanism="A diferencia de la mayoría de los anestésicos inhalados y depresores del SNC que reducen la PIO, la ketamina se asocia con elevación de la presión intraocular (p. 2752).",
        dose_adjustment_rule="Evitar ketamina en cirugía o sedación de urgencia ante rotura del globo ocular o PIO gravemente elevada (p. 2752).",
        action_now="Seleccionar un inductor anestésico alternativo que reduzca o no eleve la PIO y evitar agentes que despolaricen músculos extraoculares.",
        monitoring_required="Presión intraocular y protección rígida del globo ocular en trauma penetrante.",
        cross_reactivity_evidence="not_applicable_non_allergic",
        justified_alternatives=[],
        evidence_level="clinical",
        rule_metric="cie10_prefix",
        rule_operator="any_match",
        match_clinical_flags=["open_globe_injury", "acute_glaucoma", "elevated_iop"],
        cie10_codes=["S05.3", "H40.2"],
    ),
    _ctx(
        cid="CTX-CH74-020",
        pages="2751",
        section="Terapia fotodinámica ocular - Verteporfina",
        applies_to_type="drug",
        target_id="DRG-VERTEPORFINA",
        context_domain="hepatic",
        condition_key="verteporfin_moderate_severe_hepatic_impairment",
        condition_label_es="Insuficiencia hepática moderada a grave u obstrucción biliar",
        threshold_spec="Child-Pugh B o C / obstrucción biliar",
        severity_tier="major_action_required",
        clinical_consequence="Aclaramiento reducido de verteporfina con prolongación de la fotosensibilización cutánea y ocular más allá de 5 días.",
        mechanism="Verteporfina (t1/2 5-6 h) se elimina principalmente por vía fecal/biliar (p. 2751).",
        dose_adjustment_rule="Evaluar cuidadosamente riesgo-beneficio; evitar en hepatopatía grave o extender estrictamente la fotoprotección.",
        action_now="Considerar anti-VEGF intravítreo (aflibercept o ranibizumab) como alternativa preferente en neovascularización coroidea.",
        monitoring_required="Pruebas hepáticas basales y vigilancia de reacciones de fotosensibilidad.",
        cross_reactivity_evidence="not_applicable_non_allergic",
        justified_alternatives=[
            {"drug_id": "DRG-AFLIBERCEPT", "rationale": "Administración intravítrea sin dependencia de depuración biliar ni fotosensibilización (pp. 2751-2752)."},
        ],
        evidence_level="clinical",
        rule_metric="hepatic_child_pugh",
        rule_operator="any_match",
        match_clinical_flags=["hepatic_impairment_moderate", "hepatic_impairment_severe", "biliary_obstruction"],
        cie10_codes=["K72", "K74", "K83.1"],
    ),
]


ADVERSE_REACTIONS: list[dict] = [
    _adr(
        aid="ADR-CH74-001",
        pages="2736-2737",
        applies_to_type="family",
        target_id="FAM-ANALOGOS-PROSTAGLANDINAS-OCULARES",
        organ_system="Ocular / Periocular",
        reaction_name_es="Hiperpigmentación permanente del iris, crecimiento de pestañas, hiperemia conjuntival y atrofia de la grasa orbitaria",
        guardia_alert_tier="common_manageable",
        clinical_presentation="Oscurecimiento gradual e irreversible del iris (más notorio en iris mixtos), hipertricosis/oscurecimiento de pestañas, ojo rojo alérgico y surco palpebral profundo por atrofia grasa periorbitaria.",
        mechanism="Estimulación de melanogénesis iridiana y remodelación tisular mediada por receptores FP con dosificación cada 24 h (Cuadro 74-8, pp. 2722, 2736).",
        predisposing_factors=["Iris heterocromáticos o de color mixto", "Tratamiento unilateral", "Uso crónico con conservador benzalconio"],
        action_now="Informar previamente al paciente el carácter permanente de la pigmentación del iris; si hay irritación epitelial importante, considerar travoprost o tafluprost sin conservadores.",
        evidence_level="clinical",
    ),
    _adr(
        aid="ADR-CH74-002",
        pages="2726-2727, 2736, 2739",
        applies_to_type="drug",
        target_id="DRG-LEVOBUNOLOL",
        organ_system="Cardiovascular / Respiratorio",
        reaction_name_es="Broncoespasmo grave, bradicardia sinusal, depresión e impotencia por absorción sistémica nasolagrimal",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Disnea aguda, sibilancias, exacerbación de asma o EPOC, bradicardia sintomática, fatiga, síntomas depresivos o disfunción eréctil tras uso crónico del colirio.",
        mechanism="Absorción directa de betabloqueante no selectivo (β1/β2) por la mucosa nasal evitando el metabolismo hepático de primer paso (Cuadro 74-7, pp. 2726-2727, 2736, 2739).",
        predisposing_factors=["Asma o EPOC", "Bloqueo AV o bradicardia", "Ausencia de oclusión nasolagrimal"],
        action_now="Suspender inmediatamente levobunolol ante broncoespasmo o bradicardia sintomática, estabilizar vía aérea/hemodinamia y cambiar a latanoprost.",
        evidence_level="clinical",
    ),
    _adr(
        aid="ADR-CH74-003",
        pages="2735, 2739",
        applies_to_type="drug",
        target_id="DRG-BRIMONIDINA",
        organ_system="Sistema nervioso central / Respiratorio",
        reaction_name_es="Depresión del SNC y apnea potencialmente mortal en recién nacidos y niños menores de 2 años",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Somnolencia extrema, letargo, hipotonía, bradicardia, hipotensión y pausas respiratorias/apnea tras instilación tópica o exposición accidental.",
        mechanism="Alta lipofilia de brimonidina (agonista α2 central) que atraviesa la barrera hematoencefálica tras absorción nasolagrimal (pp. 2735, 2738-2739).",
        predisposing_factors=["Edad < 2 años", "Recién nacidos y lactantes", "Sobredosis o ingestión accidental"],
        action_now="Suspender de inmediato y trasladar a urgencias pediátricas para soporte ventilatorio y monitorización cardiorrespiratoria.",
        evidence_level="clinical",
    ),
    _adr(
        aid="ADR-CH74-004",
        pages="2735",
        applies_to_type="drug",
        target_id="DRG-NAFAZOLINA",
        organ_system="Sistema nervioso central / Cardiovascular",
        reaction_name_es="Depresión del SNC, coma e hipotermia marcada en lactantes",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Sedación profunda, bradicardia, descenso marcado de la temperatura corporal y coma tras uso tópico o ingestión accidental en lactantes.",
        mechanism="Absorción sistémica y estimulación α2 central de derivado imidazólico en el SNC inmaduro (Cuadro 74-7, p. 2735).",
        predisposing_factors=["Lactantes y niños pequeños", "Instilación repetida o ingestión accidental"],
        action_now="Suspender inmediatamente y acudir a urgencias para soporte de vía aérea, monitorización hemodinámica y recalentamiento controlado.",
        evidence_level="clinical",
    ),
    _adr(
        aid="ADR-CH74-005",
        pages="2739-2740",
        applies_to_type="family",
        target_id="FAM-INHIBIDORES-RHO-CINASA",
        organ_system="Ocular",
        reaction_name_es="Hiperemia conjuntival, hemorragia subconjuntival, córnea verticillata y raro edema epitelial reticular",
        guardia_alert_tier="common_manageable",
        clinical_presentation="Enrojecimiento conjuntival frecuente, pequeñas hemorragias subconjuntivales, blefaritis, epífora y depósito de pigmento pardo-dorado verticilado en el epitelio corneal; rara vez edema epitelial corneal reticular.",
        mechanism="Efecto vasodilatador conjuntival de la inhibición ROCK y depósito fosfolipídico/pigmentario reversible en epitelio corneal (Cuadro 74-10, pp. 2739-2740).",
        predisposing_factors=["Uso crónico diario", "Patología endotelial corneal previa (para edema reticular)"],
        action_now="Tranquilizar respecto a córnea verticillata asintomática; reevaluar y suspender si aparece edema epitelial reticular con baja de visión o hiperemia intolerable.",
        evidence_level="clinical",
    ),
    _adr(
        aid="ADR-CH74-006",
        pages="2738",
        applies_to_type="drug",
        target_id="DRG-DORZOLAMIDA",
        organ_system="Ocular / Gustativo",
        reaction_name_es="Ardor ocular urente, prurito y disgeusia (sabor metálico)",
        guardia_alert_tier="common_manageable",
        clinical_presentation="Escozor inmediato tras la instilación, prurito conjuntival y sabor amargo o metálico posterior al drenaje nasolagrimal hacia la nasofaringe.",
        mechanism="pH ácido de la solución tópica al 2% y drenaje del inhibidor de anhidrasa carbónica por el conducto nasolagrimal hacia la faringe (Cuadro 74-9, pp. 2720, 2738).",
        predisposing_factors=["Superficie ocular seca", "Ausencia de oclusión nasolagrimal"],
        action_now="Recomendar oclusión nasolagrimal de 2 min tras instilar; si la intolerancia local persiste, cambiar a brinzolamida suspensión al 1%.",
        evidence_level="clinical",
    ),
    _adr(
        aid="ADR-CH74-007",
        pages="2724, 2744",
        applies_to_type="family",
        target_id="FAM-CORTICOESTEROIDES-OFTALMICOS",
        organ_system="Ocular",
        reaction_name_es="Glaucoma secundario de ángulo abierto, cataratas subcapsulares posteriores e infecciones oculares secundarias",
        guardia_alert_tier="serious_monitor",
        clinical_presentation="Elevación silente de la presión intraocular (hasta 90% con antecedente familiar de glaucoma), opacificación progresiva subcapsular posterior del cristalino y sobreinfección corneal herpética o micótica.",
        mechanism="Disminución del flujo de salida trabecular, alteración de fibras del cristalino e inmunosupresión local (pp. 2724, 2744).",
        predisposing_factors=["Antecedente familiar de glaucoma", "Uso tópico o intravítreo prolongado", "Glucocorticoides de alta potencia"],
        action_now="Controlar PIO y cristalino periódicamente; descender o cambiar a loteprednol/AINE según indicación y descartar infección corneal si empeora el ojo rojo.",
        evidence_level="clinical",
    ),
    _adr(
        aid="ADR-CH74-008",
        pages="2744",
        applies_to_type="drug",
        target_id="DRG-BROMFENACO",
        organ_system="Ocular",
        reaction_name_es="Reblandecimiento (melting) y perforación estéril de la córnea",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Dolor ocular, disminución visual, defecto epitelial persistente, adelgazamiento estromal corneal y riesgo inminente de perforación ocular.",
        mechanism="Inhibición de la reepitelización y activación de proteólisis estromal asociada a AINE tópicos en córneas vulnerables (p. 2744).",
        predisposing_factors=["Edad avanzada", "Síndrome de ojo seco grave", "Enfermedades autoinmunes de superficie ocular", "Coadministración con esteroide tópico"],
        action_now="Suspender inmediatamente bromfenaco y derivar de urgencia a oftalmología para manejo protector corneal.",
        evidence_level="clinical",
    ),
    _adr(
        aid="ADR-CH74-009",
        pages="2744",
        applies_to_type="drug",
        target_id="DRG-NEPAFENACO",
        organ_system="Ocular",
        reaction_name_es="Reblandecimiento (melting) y perforación estéril de la córnea",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Defecto epitelial que no cicatriza, adelgazamiento corneal progresivo y perforación corneal no infecciosa.",
        mechanism="Efecto de clase de los AINE oftálmicos tópicos sobre epitelio y estroma corneal en pacientes con compromiso trófico o autoinmune (p. 2744).",
        predisposing_factors=["Ancianos", "Ojo seco severo", "Artritis reumatoide/Sjögren", "Cirugías oculares repetidas"],
        action_now="Interrumpir inmediatamente nepafenaco y derivar de urgencia a evaluación oftalmológica.",
        evidence_level="clinical",
    ),
    _adr(
        aid="ADR-CH74-010",
        pages="2751",
        applies_to_type="drug",
        target_id="DRG-VERTEPORFINA",
        organ_system="Dermatológico / Ocular",
        reaction_name_es="Fotosensibilización intensa y propensión a quemaduras solares graves durante 5 días",
        guardia_alert_tier="serious_monitor",
        clinical_presentation="Eritema intenso, edema, ampollas cutáneas o fototoxicidad ocular tras exposición a luz solar directa o luces interiores brillantes (lámparas halógenas, odontológicas o quirúrgicas), además de cefalea y alteraciones visuales.",
        mechanism="Generación fotoquímica de radicales libres por verteporfina circulante (t1/2 5-6 h) depositada en piel y tejidos oculares (Cuadro 74-15, p. 2751).",
        predisposing_factors=["Exposición a luz solar o brillante dentro de los 5 días posinfusión", "Insuficiencia hepática", "Otros fármacos fotosensibilizantes"],
        action_now="Indicar fotoprotección estricta de piel y ojos durante 5 días completos tras la perfusión y evitar luz solar directa o focos brillantes.",
        evidence_level="clinical",
    ),
    _adr(
        aid="ADR-CH74-011",
        pages="2726, 2751-2752",
        applies_to_type="family",
        target_id="FAM-ANTAGONISTAS-VEGF-OCULARES",
        organ_system="Ocular / Neurológico vascular",
        reaction_name_es="Endoftalmitis posinyección, elevación aguda de la PIO y accidentes vasculares cerebrales",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Dolor ocular agudo, hiperemia intensa, fotofobia y caída rápida de agudeza visual (endoftalmitis/hipertensión ocular), o déficit neurológico focal agudo (parestesias unilaterales, confusión, alteración del lenguaje o equilibrio).",
        mechanism="Inoculación microbiana/aumento de volumen intravítreo y supresión sistémica residual de VEGF endotelial (Cuadros 74-3 y 74-15, pp. 2726, 2751-2752).",
        predisposing_factors=["Infección periocular activa", "Factores de riesgo cerebrovascular", "Inyecciones intravítreas seriadas"],
        action_now="Ante signos de endoftalmitis derivar de urgencia a punción vítrea y antibióticos intravítreos; ante signos neurológicos focales activar código ACV de inmediato.",
        evidence_level="clinical",
    ),
    _adr(
        aid="ADR-CH74-012",
        pages="2751-2752",
        applies_to_type="drug",
        target_id="DRG-BROLUCIZUMAB",
        organ_system="Ocular",
        reaction_name_es="Reacción inflamatoria intraocular grave y uveítis",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Miodesopsias nuevas, dolor ocular, hiperemia, fotofobia y pérdida visual por inflamación intraocular/uveítis (con mayor incidencia documentada que aflibercept).",
        mechanism="Respuesta inmunoinflamatoria intraocular frente al fragmento de anticuerpo de cadena única scFv anti-VEGF-A (Cuadro 74-15, pp. 2751-2752).",
        predisposing_factors=["Inflamación ocular previa", "Tratamiento intravítreo repetido"],
        action_now="Suspender brolucizumab, evaluar urgentemente en lámpara de hendidura/fondo de ojo e iniciar tratamiento antiinflamatorio; considerar cambio a aflibercept.",
        evidence_level="clinical",
    ),
    _adr(
        aid="ADR-CH74-013",
        pages="2751",
        applies_to_type="drug",
        target_id="DRG-PEGAPTANIB",
        organ_system="Inmunitario / Sistémico",
        reaction_name_es="Anafilaxia y reacciones anafilactoides raras",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Urticaria generalizada, angioedema, broncoespasmo o hipotensión aguda tras la administración intravítrea.",
        mechanism="Reacción de hipersensibilidad inmediata frente al aptámero pegilado o excipientes (p. 2751).",
        predisposing_factors=["Antecedentes de reacciones alérgicas graves"],
        action_now="Manejo inmediato de anafilaxia (adrenalina IM, vía aérea, fluidos) y contraindicación de nuevas dosis de pegaptanib.",
        evidence_level="clinical",
    ),
    _adr(
        aid="ADR-CH74-014",
        pages="2752",
        applies_to_type="drug",
        target_id="DRG-OCRIPLASMINA",
        organ_system="Ocular",
        reaction_name_es="Subluxación del cristalino por dehiscencia zonular",
        guardia_alert_tier="red_flag_stop_immediately",
        clinical_presentation="Disminución aguda de agudeza visual, diplopía monocular o desplazamiento del cristalino tras la inyección intravítrea.",
        mechanism="Actividad proteolítica no limitada a la interfase vitreorretiniana que debilita las fibras zonulares ciliares que sostienen el cristalino (p. 2752).",
        predisposing_factors=["Debilidad zonular previa", "Pseudoexfoliación o miopía alta"],
        action_now="Evaluación oftalmológica urgente con lámpara de hendidura y valoración quirúrgica si hay luxación o elevación de PIO.",
        evidence_level="clinical",
    ),
    _adr(
        aid="ADR-CH74-015",
        pages="2749",
        applies_to_type="drug",
        target_id="DRG-AMIODARONA",
        organ_system="Ocular (Córnea)",
        reaction_name_es="Córnea verticillata (depósitos epiteliales corneales en patrón verticilado)",
        guardia_alert_tier="common_manageable",
        clinical_presentation="Depósitos finos de pigmento pardo o marrón en patrón en remolino en la córnea inferior y central; rara vez afectan la visión.",
        mechanism="Acumulación lipídica/fosfolipídica del fármaco sistémico en el epitelio corneal; desaparecen lentamente al suspender amiodarona (p. 2749).",
        predisposing_factors=["Tratamiento crónico sistémico con amiodarona"],
        action_now="No suspender amiodarona por córnea verticillata aislada (raramente es motivo de retiro); derivar a oftalmología solo si hay disminución visual para descartar neuropatía óptica.",
        evidence_level="clinical",
    ),
    _adr(
        aid="ADR-CH74-016",
        pages="2748",
        applies_to_type="drug",
        target_id="DRG-SILDENAFIL",
        organ_system="Ocular (Retina)",
        reaction_name_es="Halo azuloso (cianopsia) y fotosensibilidad transitoria por inhibición de PDE6 retiniana",
        guardia_alert_tier="common_manageable",
        clinical_presentation="Percepción transitoria de tinte azulado en la visión, mayor brillo luminoso o sensibilidad a la luz tras la toma sistémica.",
        mechanism="Inhibición leve cruzada de la fosfodiesterasa 6 (PDE6) retiniana que regula los niveles de GMP cíclico en los fotorreceptores (p. 2748, Fig. 74-9).",
        predisposing_factors=["Dosis altas de sildenafilo", "Trastornos retinianos hereditarios"],
        action_now="Explicar la naturaleza transitoria y dosis-dependiente; considerar reducir dosis o cambiar a tadalafilo si resulta molesto (derivar de urgencia solo ante pérdida visual súbita).",
        evidence_level="clinical",
    ),
    _adr(
        aid="ADR-CH74-017",
        pages="2749",
        applies_to_type="drug",
        target_id="DRG-DUPILUMAB",
        organ_system="Ocular (Superficie ocular)",
        reaction_name_es="Conjuntivitis, queratitis, blefaritis y síndrome de ojo seco",
        guardia_alert_tier="serious_monitor",
        clinical_presentation="Enrojecimiento ocular persistente, prurito, lagrimeo, sensación de cuerpo extraño, inflamación palpebral o compromiso corneal durante terapia biológica.",
        mechanism="Efecto asociado al bloqueo de la señalización de IL-4 e IL-13 sobre la superficie conjuntival y células caliciformes (p. 2749).",
        predisposing_factors=["Dermatitis atópica moderada a grave", "Antecedente de conjuntivitis alérgica o queratoconjuntivitis atópica"],
        action_now="Indicar lubricantes sin conservadores y derivar a oftalmología si persiste hiperemia, dolor o afectación visual para descartar queratitis.",
        evidence_level="clinical",
    ),
    _adr(
        aid="ADR-CH74-018",
        pages="2749",
        applies_to_type="drug",
        target_id="DRG-MINOCICLINA",
        organ_system="Ocular (Esclerótica / Conjuntiva)",
        reaction_name_es="Pigmentación azul-grisácea de la esclerótica interpalpebral",
        guardia_alert_tier="common_manageable",
        clinical_presentation="Coloración azul-grisácea más prominente en la zona interpalpebral de la esclerótica durante tratamientos sistémicos prolongados (las tetraciclinas pueden causar además coloración amarillenta conjuntival fotoexpuesta).",
        mechanism="Depósito tisular de metabolitos pigmentados de minociclina en tejido escleral expuesto (p. 2749).",
        predisposing_factors=["Tratamiento sistémico prolongado (p. ej., blefaritis crónica o acné)", "Exposición solar"],
        action_now="Evaluar cambio a doxiciclina si se requiere tetraciclina crónica y el cambio pigmentario es progresivo o cosméticamente inaceptable.",
        evidence_level="clinical",
    ),
]


THERAPEUTIC_ALTERNATIVES: list[dict] = [
    _alt(
        alid="ALT-CH74-001",
        pages="2736-2737",
        problematic_drug_id="DRG-TIMOLOL",
        scenario_key="beta_blocker_contraindicated_asthma_copd_bradycardia",
        scenario_es="Glaucoma en paciente con asma, EPOC, bradicardia o bloqueo AV",
        alternative_drug_id="DRG-LATANOPROST",
        justification="Goodman 14e señala que los análogos de prostaglandinas han sustituido a los betabloqueantes como primera línea por su potente reducción de PIO, posología 1 vez/día y baja incidencia de efectos sistémicos (pp. 2736-2737).",
        advantage="Evita por completo el bloqueo β1/β2 cardiaco y bronquial tras absorción nasolagrimal.",
        cross_rx="not_applicable_non_allergic",
        residual_risks="Puede causar hiperpigmentación permanente del iris, crecimiento de pestañas, hiperemia conjuntival y atrofia de grasa orbitaria.",
    ),
    _alt(
        alid="ALT-CH74-002",
        pages="2736-2737",
        problematic_drug_id="DRG-TIMOLOL",
        scenario_key="beta_blocker_pulmonary_risk_when_bb_needed",
        scenario_es="Necesidad de betabloqueante oftálmico en paciente con riesgo respiratorio",
        alternative_drug_id="DRG-BETAXOLOL",
        justification="Betaxolol es un antagonista β1-selectivo con menor probabilidad de provocar dificultad respiratoria por bloqueo de receptores β2 pulmonares que timolol (Cuadro 74-7, pp. 2736-2737).",
        advantage="Menor incidencia de broncoespasmo frente a betabloqueantes no selectivos (timolol, levobunolol, carteolol).",
        cross_rx="not_applicable_non_allergic",
        residual_risks="Menor eficacia reductora de PIO (porque 75%-90% de los receptores β oculares son β2) y la selectividad β1 no es absoluta en asma grave.",
    ),
    _alt(
        alid="ALT-CH74-003",
        pages="2736-2737, 2739",
        problematic_drug_id="DRG-LEVOBUNOLOL",
        scenario_key="nonselective_beta_blocker_systemic_contraindication",
        scenario_es="Contraindicación o efecto adverso sistémico por levobunolol oftálmico",
        alternative_drug_id="DRG-LATANOPROST",
        justification="Levobunolol comparte el perfil de toxicidad sistémica de timolol (asma/EPOC, bradicardia, depresión, impotencia); latanoprost ofrece primera línea eficaz sin bloqueo β sistémico (pp. 2736-2737, 2739).",
        advantage="Administración nocturna única y perfil cardiovascular/respiratorio seguro.",
        cross_rx="not_applicable_non_allergic",
        residual_risks="Efectos cosméticos locales propios de análogos PGF2α (pigmentación del iris y pestañas).",
    ),
    _alt(
        alid="ALT-CH74-004",
        pages="2728, 2736-2737",
        problematic_drug_id="DRG-LATANOPROST",
        scenario_key="benzalkonium_chloride_preservative_keratopathy",
        scenario_es="Queratopatía punteada o alergia al conservador cloruro de benzalconio",
        alternative_drug_id="DRG-TAFLUPROST",
        justification="Goodman 14e advierte que el cloruro de benzalconio causa queratopatía punteada o ulcerosa tóxica (p. 2728) y destaca tafluprost en goteros de dosis única sin conservadores (Cuadro 74-8, p. 2736).",
        advantage="Conserva eficacia de primera línea de clase PGF2α eliminando la toxicidad corneal del benzalconio.",
        cross_rx="no_cross_reactivity_documented_with_evidence",
        residual_risks="Mantiene efectos locales de clase (hiperemia, pigmentación del iris, crecimiento de pestañas) y mayor costo de monodosis.",
    ),
    _alt(
        alid="ALT-CH74-005",
        pages="2736",
        problematic_drug_id="DRG-LATANOPROST",
        scenario_key="latanoprost_corneal_epithelium_irritation",
        scenario_es="Irritación epitelial corneal con solución de latanoprost",
        alternative_drug_id="DRG-TRAVOPROST",
        justification="Cuadro 74-8 (p. 2736) señala que travoprost tiene perfil similar a latanoprost pero por lo general resulta menos irritante para el epitelio corneal.",
        advantage="Mejor tolerabilidad epitelial corneal manteniendo dosificación cada 24 h.",
        cross_rx="not_applicable_non_allergic",
        residual_risks="Mantiene riesgo de hiperpigmentación permanente del iris, crecimiento de pestañas y atrofia de grasa orbitaria.",
    ),
    _alt(
        alid="ALT-CH74-006",
        pages="2738",
        problematic_drug_id="DRG-DORZOLAMIDA",
        scenario_key="dorzolamide_burning_pruritus_metallic_taste",
        scenario_es="Intolerancia local a dorzolamida (ardor urente, prurito o sabor metálico)",
        alternative_drug_id="DRG-BRINZOLAMIDA",
        justification="Cuadro 74-9 (p. 2738) establece que brinzolamida 1% provoca menos sensación urente, prurito y sabor metálico que dorzolamida 2%.",
        advantage="Mejor confort ocular manteniendo inhibición tópica selectiva de anhidrasa carbónica II.",
        cross_rx="partial_or_possible_cross_reactivity",
        residual_risks="Visión borrosa transitoria posinstilación por ser suspensión; comparte precaución de alergia a sulfonamidas.",
    ),
    _alt(
        alid="ALT-CH74-007",
        pages="2738, 2740",
        problematic_drug_id="DRG-ACETAZOLAMIDA",
        scenario_key="oral_cai_systemic_intolerance_paresthesias_nephrolithiasis",
        scenario_es="Intolerancia sistémica a CAI oral (parestesias, fatiga, depresión, nefrolitiasis)",
        alternative_drug_id="DRG-DORZOLAMIDA",
        justification="Goodman 14e destaca que el desarrollo de los CAI tópicos fue impulsado por el mal perfil sistémico de los CAI orales y reducen fatiga, parestesias, depresión y nefrolitiasis (pp. 2738, 2740).",
        advantage="Minimiza marcadamente los efectos adversos sistémicos crónicos en glaucoma ambulatorio.",
        cross_rx="partial_or_possible_cross_reactivity",
        residual_risks="Menor potencia hipotensora que acetazolamida sistémica en crisis agudas; ardor y sabor metálico locales.",
    ),
    _alt(
        alid="ALT-CH74-008",
        pages="2739",
        problematic_drug_id="DRG-APRACLONIDINA",
        scenario_key="apraclonidine_high_ocular_allergy_rate",
        scenario_es="Alergia ocular/cutánea frecuente o necesidad de agonista α2 crónico",
        alternative_drug_id="DRG-BRIMONIDINA",
        justification="Goodman 14e indica explícitamente que brimonidina tiene menos probabilidades de causar alergia ocular que apraclonidina y por ello se utiliza con mayor frecuencia en tratamiento crónico (p. 2739).",
        advantage="Menor incidencia de conjuntivitis alérgica y dermatitis periocular en uso prolongado.",
        cross_rx="partial_or_possible_cross_reactivity",
        residual_risks="Atraviesa barrera hematoencefálica: somnolencia, sequedad bucal y contraindicación absoluta en niños <2 años.",
    ),
    _alt(
        alid="ALT-CH74-009",
        pages="2728, 2742, 2744",
        problematic_drug_id="DRG-DEXAMETASONA",
        scenario_key="steroid_induced_ocular_hypertension_risk",
        scenario_es="Necesidad de corticoide tópico en paciente con riesgo de elevación de PIO",
        alternative_drug_id="DRG-LOTEPREDNOL",
        justification="Etabonato de loteprednol fue diseñado para inactivación metabólica rápida dentro del ojo, lo que limita efectos sistémicos y reduce el riesgo de hipertensión ocular inducida por esteroides (pp. 2728, 2744).",
        advantage="Menor probabilidad de elevación marcada de PIO en respondedores a esteroides.",
        cross_rx="not_applicable_non_allergic",
        residual_risks="Reduce pero no elimina el riesgo de glaucoma esteroideo ni cataratas; sigue contraindicado en queratitis epitelial herpética y fúngica.",
    ),
    _alt(
        alid="ALT-CH74-010",
        pages="2734-2736",
        problematic_drug_id="DRG-ATROPINA",
        scenario_key="office_mydriasis_need_short_recovery",
        scenario_es="Examen oftalmológico de consultorio que requiere midriasis de recuperación rápida",
        alternative_drug_id="DRG-TROPICAMIDA",
        justification="Atropina produce midriasis y cicloplejía prolongadas (7-12 días); tropicamida logra midriasis máxima en 20-40 min con recuperación en ~6 h y se utiliza para exámenes en consultorio (Cuadro 74-7, pp. 2734-2736).",
        advantage="Recuperación visual y pupilar en ~6 horas frente a más de una semana con atropina.",
        cross_rx="not_applicable_non_allergic",
        residual_risks="Mantiene contraindicación en ángulos iridocorneales cerrados/estrechos sin iridotomía y menor cicloplejía que atropina en uveítis grave.",
    ),
    _alt(
        alid="ALT-CH74-011",
        pages="2739",
        problematic_drug_id="DRG-GLICERINA",
        scenario_key="acute_angle_closure_nausea_oral_intolerance",
        scenario_es="Glaucoma agudo con náuseas o intolerancia a agentes osmóticos orales",
        alternative_drug_id="DRG-MANITOL",
        justification="Goodman 14e señala que muchos pacientes con glaucoma agudo no toleran glicerina oral debido a las náuseas, por lo que manitol IV (o acetazolamida IV) resulta preferible (p. 2739).",
        advantage="Descenso rápido y confiable de la PIO y deshidratación vítrea evitando emesis e intolerancia oral.",
        cross_rx="not_applicable_non_allergic",
        residual_risks="Sobrecarga de volumen; utilizar con precaución en insuficiencia cardiaca congestiva o insuficiencia renal (p. 2739).",
    ),
    _alt(
        alid="ALT-CH74-012",
        pages="2751-2752",
        problematic_drug_id="DRG-BROLUCIZUMAB",
        scenario_key="brolucizumab_higher_intraocular_uveitis_risk",
        scenario_es="Inflamación intraocular o uveítis asociada a brolucizumab en AMD neovascular",
        alternative_drug_id="DRG-AFLIBERCEPT",
        justification="Brolucizumab demostró no inferioridad frente a aflibercept pero con mayor incidencia de uveítis e inflamación intraocular grave (Cuadro 74-15, pp. 2751-2752).",
        advantage="Perfil de seguridad inflamatoria intraocular superior manteniendo alta eficacia anti-VEGF-A.",
        cross_rx="not_applicable_non_allergic",
        residual_risks="Requiere vigilancia de PIO, endoftalmitis y eventos vasculares, además de inyecciones cada 8 semanas tras carga inicial.",
    ),
]
