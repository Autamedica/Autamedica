#!/usr/bin/env python3
"""
Consolidates the 4 exclusive cardiovascular active ingredients (and their
evidence-linked interactions, context rules, and serious ADRs) from
`docs/clinical/vademecum-ar-goodman14/pilot-master-draft.json` into
`data/clinical-vademecum/tables/` without duplicating existing drugs or
auto-approving extracted content.

Every consolidated record keeps `validation_status = "extracted_pending_review"`
and exports to `supabase/seed_clinical_vademecum.sql` with
`publication_status = "pending_clinical_approval"`.
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path("/root/Autamedica-src/.vademecum-worktree")
WINDOWS_MASTER = ROOT / "docs" / "clinical" / "vademecum-ar-goodman14" / "pilot-master-draft.json"
TABLES_DIR = ROOT / "data" / "clinical-vademecum" / "tables"


def _load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def _upsert_by_id(existing: list[dict], incoming: list[dict]) -> list[dict]:
    by_id = {row["id"]: row for row in existing}
    for row in incoming:
        by_id[row["id"]] = row
    return sorted(by_id.values(), key=lambda r: r["id"])


def _require_evidence(ev_by_id: dict[str, dict], ev_ids: list[str]) -> str:
    missing = [eid for eid in ev_ids if eid not in ev_by_id]
    if missing:
        raise RuntimeError(f"Missing Windows evidence IDs: {missing}")
    for eid in ev_ids:
        if ev_by_id[eid].get("status") != "EXTRACTED_REVIEW_REQUIRED":
            raise RuntimeError(f"Unexpected status on evidence {eid}: {ev_by_id[eid].get('status')}")
    pages = sorted({str(ev_by_id[eid]["pdf_page"]) for eid in ev_ids})
    return f"pp. PDF {', '.join(pages)} (evidencias: {', '.join(ev_ids)})"


def main() -> int:
    master = _load_json(WINDOWS_MASTER)
    ev_by_id = {row["evidence_id"]: row for row in master["evidence"]}
    win_ing_by_id = {row["id"]: row for row in master["ingredients"]}

    for req_id in ("eplerenone", "carvedilol", "diltiazem", "nitroglycerin"):
        if req_id not in win_ing_by_id:
            raise RuntimeError(f"Missing Windows ingredient {req_id}")
        if win_ing_by_id[req_id].get("status") != "EXTRACTED_REVIEW_REQUIRED":
            raise RuntimeError(f"Ingredient {req_id} status must remain EXTRACTED_REVIEW_REQUIRED")

    families_new = [
        {
            "id": "FAM-ANTAGONISTAS-CALCIO-NO-DHP",
            "name_es": "Antagonistas de canales de calcio no dihidropiridínicos",
            "parent_family_id": None,
            "source_chapter_id": "CH-31",
            "source_pages": _require_evidence(
                ev_by_id, ["GG14-CH31-PDF1136-E056", "GG14-CH31-PDF1142-E060", "GG14-CH31-PDF1143-E062"]
            ),
            "category": "Cardiovascular - Calcioantagonistas benzotiazepínicos / fenilalquilaminas",
            "clinical_domain": "cardiovascular",
            "mechanism_of_action": "Bloqueo de canales de calcio tipo L con depresión nodal SA/AV y efecto inotrópico negativo diferenciado respecto de dihidropiridinas (GG14-CH31-PDF1136-E056).",
            "class_guardia_alerts": [
                "Evitar en disfunción ventricular, trastorno de conducción SA/AV o PAS < 90 mmHg (especialmente IV)",
                "Restringidos en HFrEF; precaución estrecha o evitar combinación con betabloqueantes por bradicardia/bloqueo AV",
            ],
            "cross_reactivity_notes": "Sin reactividad cruzada alérgica inmune con dihidropiridinas; difieren en tropismo nodal y perfil inotrópico negativo.",
            "evidence_level": "clinical",
            "bibliographic_ref": "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., Cap. 31–32 (piloto Windows EXTRACTED_REVIEW_REQUIRED).",
            "validation_status": "extracted_pending_review",
        },
        {
            "id": "FAM-NITRATOS-ORGANICOS",
            "name_es": "Nitratos orgánicos vasodilatadores",
            "parent_family_id": None,
            "source_chapter_id": "CH-31",
            "source_pages": _require_evidence(
                ev_by_id, ["GG14-CH31-PDF1130-E082", "GG14-CH31-PDF1134-E084", "GG14-CH31-PDF1135-E085"]
            ),
            "category": "Cardiovascular - Antianginosos donantes de óxido nítrico",
            "clinical_domain": "cardiovascular",
            "mechanism_of_action": "Vasodilatación mediada por óxido nítrico y aumento de GMPc en músculo liso vascular.",
            "class_guardia_alerts": [
                "Contraindicados con inhibidores de PDE5 por hipotensión extrema potencialmente fatal",
                "Hipotensión postural, síncope y cefalea frecuente; verificar intervalo libre según formulación/producto",
            ],
            "cross_reactivity_notes": "Contraindicación farmacodinámica absoluta de clase con inhibidores PDE5.",
            "evidence_level": "clinical",
            "bibliographic_ref": "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., Cap. 31 (piloto Windows EXTRACTED_REVIEW_REQUIRED).",
            "validation_status": "extracted_pending_review",
        },
    ]

    epl_ev = _require_evidence(
        ev_by_id,
        [
            "GG14-CH29-PDF1050-E012",
            "GG14-CH29-PDF1052-E014",
            "GG14-CH29-PDF1053-E015",
            "GG14-CH29-PDF1053-E016",
            "GG14-CH29-PDF1053-E017",
        ],
    )
    car_ev = _require_evidence(ev_by_id, ["GG14-CH33-PDF1213-E030", "GG14-CH33-PDF1214-E032"])
    dil_ev = _require_evidence(
        ev_by_id,
        [
            "GG14-CH31-PDF1136-E056",
            "GG14-CH31-PDF1142-E060",
            "GG14-CH31-PDF1143-E061",
            "GG14-CH31-PDF1143-E062",
            "GG14-CH32-PDF1194-E064",
            "GG14-CH34-PDF1272-E069",
        ],
    )
    nit_ev = _require_evidence(
        ev_by_id,
        [
            "GG14-CH31-PDF1130-E082",
            "GG14-CH31-PDF1134-E084",
            "GG14-CH31-PDF1135-E083",
            "GG14-CH31-PDF1135-E085",
        ],
    )

    ingredients_new = [
        {
            "id": "DRG-EPLERENONA",
            "inn_es": "Eplerenona",
            "inn_en": "Eplerenone",
            "dcb_pt": "Eplerenona",
            "synonyms": ["Eplerenona", "Eplerenone"],
            "family_id": "FAM-AHORRADORES-POTASIO",
            "category": win_ing_by_id["eplerenone"]["class"],
            "primary_chapter_id": "CH-29",
            "source_pages": epl_ev,
            "monograph_status": "validated_monograph",
            "guardia_priority": "high",
            "guardia_clinical_indications": win_ing_by_id["eplerenone"]["indications"],
            "mechanism_of_action": "Antagonista esteroideo selectivo del receptor mineralocorticoide (MR), con menor afinidad por receptores de progesterona/andrógenos que espironolactona (GG14-CH29-PDF1050-E012, E013).",
            "pk_oral_bioavailability": None,
            "pk_half_life": None,
            "pk_protein_binding": None,
            "metabolism_pathway": "Metabolismo principalmente por CYP3A4 (GG14-CH29-PDF1052-E014).",
            "elimination_route": "Metabolismo hepático CYP3A4; requiere control de función renal y potasio sérico (GG14-CH29-PDF1052-E014, E016).",
            "guardia_adult_dosing": None,
            "renal_adjustment_summary": "La fuente describe umbrales de depuración de creatinina y contraindicación en hiperpotasemia o riesgo elevado; revisar umbrales regulatorios AR antes de aprobar (GG14-CH29-PDF1053-E015, E016).",
            "hepatic_adjustment_summary": "Metabolismo principal por CYP3A4; pendiente de revisión clínica específica de ajuste hepático.",
            "pregnancy_lactation_summary": "Pendiente de revisión clínica específica en embarazo y lactancia; no extrapolar sin aprobación médica.",
            "evidence_level": "clinical",
            "bibliographic_ref": f"Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., Cap. 29, {epl_ev} [Windows pilot: EXTRACTED_REVIEW_REQUIRED].",
            "validation_status": "extracted_pending_review",
        },
        {
            "id": "DRG-CARVEDILOL",
            "inn_es": "Carvedilol",
            "inn_en": "Carvedilol",
            "dcb_pt": "Carvedilol",
            "synonyms": ["Carvedilol"],
            "family_id": "FAM-BETABLOQUEANTES",
            "category": win_ing_by_id["carvedilol"]["class"],
            "primary_chapter_id": "CH-33",
            "source_pages": car_ev,
            "monograph_status": "validated_monograph",
            "guardia_priority": "high",
            "guardia_clinical_indications": win_ing_by_id["carvedilol"]["indications"],
            "mechanism_of_action": "Betabloqueador no selectivo beta con bloqueo adrenérgico alfa-1 vasodilatador (piloto Cap. 33; pendiente de revisión clínica).",
            "pk_oral_bioavailability": None,
            "pk_half_life": None,
            "pk_protein_binding": None,
            "metabolism_pathway": "Metabolismo hepático; pendiente de extracción completa de detalles PK en Cap. 14/33.",
            "elimination_route": "Pendiente de revisión clínica específica de eliminación en fuente.",
            "guardia_adult_dosing": "HFrEF (adultos, titulación individual supervisada): inicio 3,125 mg dos veces al día; objetivo 25 mg dos veces al día (GG14-CH33-PDF1213-E030).",
            "renal_adjustment_summary": "Vigilar retención de líquidos, hipotensión y tolerancia hemodinámica durante la titulación (GG14-CH33-PDF1214-E032).",
            "hepatic_adjustment_summary": "Pendiente de revisión clínica de ajuste hepático en fuente.",
            "pregnancy_lactation_summary": "Pendiente de revisión clínica específica en embarazo y lactancia.",
            "evidence_level": "clinical",
            "bibliographic_ref": f"Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., Cap. 33, {car_ev} [Windows pilot: EXTRACTED_REVIEW_REQUIRED].",
            "validation_status": "extracted_pending_review",
        },
        {
            "id": "DRG-DILTIAZEM",
            "inn_es": "Diltiazem",
            "inn_en": "Diltiazem",
            "dcb_pt": "Diltiazem",
            "synonyms": ["Diltiazem"],
            "family_id": "FAM-ANTAGONISTAS-CALCIO-NO-DHP",
            "category": win_ing_by_id["diltiazem"]["class"],
            "primary_chapter_id": "CH-31",
            "source_pages": dil_ev,
            "monograph_status": "validated_monograph",
            "guardia_priority": "high",
            "guardia_clinical_indications": win_ing_by_id["diltiazem"]["indications"],
            "mechanism_of_action": "Antagonista de canales de calcio benzotiazepínico; deprime conducción SA/AV y reduce poscarga/frecuencia cardíaca; inhibidor de P-gp (GG14-CH31-PDF1136-E056, CH34-PDF1272-E069).",
            "pk_oral_bioavailability": None,
            "pk_half_life": None,
            "pk_protein_binding": None,
            "metabolism_pathway": "Inhibidor de P-glicoproteína; metabolismo hepático (pendiente de revisión PK detallada).",
            "elimination_route": "Pendiente de revisión específica de eliminación en Cap. 31–32.",
            "guardia_adult_dosing": None,
            "renal_adjustment_summary": "Pendiente de revisión clínica específica de ajuste renal; vigilar hipotensión y bloqueo nodal.",
            "hepatic_adjustment_summary": "Pendiente de revisión clínica específica de ajuste hepático.",
            "pregnancy_lactation_summary": "Pendiente de revisión clínica específica en embarazo y lactancia.",
            "evidence_level": "clinical",
            "bibliographic_ref": f"Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., Cap. 31–34, {dil_ev} [Windows pilot: EXTRACTED_REVIEW_REQUIRED].",
            "validation_status": "extracted_pending_review",
        },
        {
            "id": "DRG-NITROGLICERINA",
            "inn_es": "Nitroglicerina",
            "inn_en": "Nitroglycerin",
            "dcb_pt": "Nitroglicerina",
            "synonyms": ["Nitroglicerina", "Trinitrato de glicerilo", "Nitroglycerin"],
            "family_id": "FAM-NITRATOS-ORGANICOS",
            "category": win_ing_by_id["nitroglycerin"]["class"],
            "primary_chapter_id": "CH-31",
            "source_pages": nit_ev,
            "monograph_status": "validated_monograph",
            "guardia_priority": "critical",
            "guardia_clinical_indications": win_ing_by_id["nitroglycerin"]["indications"],
            "mechanism_of_action": "Nitrato orgánico donante de óxido nítrico (NO) con activación de guanilato ciclasa soluble y relajación vascular dependiente de GMPc (GG14-CH31-PDF1135-E085).",
            "pk_oral_bioavailability": None,
            "pk_half_life": None,
            "pk_protein_binding": None,
            "metabolism_pathway": "Desnitración vascular/hepática (pendiente de revisión PK detallada en Cap. 31).",
            "elimination_route": "Pendiente de revisión clínica específica de eliminación.",
            "guardia_adult_dosing": "Alivio rápido de angina (formulación sublingual; confirmar producto/prospecto AR y no extrapolar entre vías): comprimido sublingual 0,3–0,6 mg PRN (inicio 1–2 min con 0,3 mg) o aerosol lingual 0,4 mg PRN (GG14-CH31-PDF1130-E082, E083).",
            "renal_adjustment_summary": "Pendiente de revisión clínica específica; vigilar hipotensión postural y síncope.",
            "hepatic_adjustment_summary": "Pendiente de revisión clínica específica en fuente.",
            "pregnancy_lactation_summary": "Pendiente de revisión clínica específica en embarazo y lactancia.",
            "evidence_level": "clinical",
            "bibliographic_ref": f"Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., Cap. 31, {nit_ev} [Windows pilot: EXTRACTED_REVIEW_REQUIRED].",
            "validation_status": "extracted_pending_review",
        },
    ]

    interactions_new = [
        {
            "id": "INT-WIN-001",
            "source_chapter_id": "CH-29",
            "source_pages": _require_evidence(ev_by_id, ["GG14-CH29-PDF1053-E015", "GG14-CH33-PDF1210-E028"]),
            "source_section": "Piloto Goodman Cap. 29/33 — Antagonistas MR + IECA",
            "drug_a_id": "DRG-EPLERENONA",
            "target_type": "family",
            "target_drug_id": None,
            "target_family_id": "FAM-IECA",
            "interaction_type": "pharmacodynamic",
            "severity_tier": "major_action_required",
            "clinical_consequence": "Riesgo aditivo de hiperpotasemia clínicamente significativa al combinar antagonista mineralocorticoide con IECA.",
            "onset_window": "days_weeks",
            "action_now": "Verificar potasemia basal y función renal; evitar si K+ elevado o alto riesgo de hiperpotasemia según fuente.",
            "monitoring_required": "Potasio sérico y creatinina/eGFR seriados tras inicio o ajuste.",
            "patient_risk_modifiers": ["Enfermedad renal crónica", "Suplementos de potasio"],
            "mechanism": "Bloqueo secuencial del eje renina-angiotensina-aldosterona con reducción combinada de excreción renal de potasio.",
            "aucr_or_magnitude": None,
            "evidence_level": "clinical",
            "justified_alternatives": [],
            "bibliographic_ref": "Goodman & Gilman 14ª ed., Cap. 29 p. 1053 (E015) y Cap. 33 p. 1210 (E028) [EXTRACTED_REVIEW_REQUIRED].",
            "validation_status": "extracted_pending_review",
        },
        {
            "id": "INT-WIN-002",
            "source_chapter_id": "CH-29",
            "source_pages": _require_evidence(ev_by_id, ["GG14-CH29-PDF1052-E014", "GG14-CH29-PDF1053-E017"]),
            "source_section": "Piloto Goodman Cap. 29 — Eplerenona + inhibidores potentes CYP3A4",
            "drug_a_id": "DRG-EPLERENONA",
            "target_type": "family",
            "target_drug_id": None,
            "target_family_id": "FAM-INHIBIDORES-CYP3A4",
            "interaction_type": "pharmacokinetic",
            "severity_tier": "contraindicated",
            "clinical_consequence": "Elevación marcada de concentraciones sistémicas de eplerenona con riesgo de hiperpotasemia grave.",
            "onset_window": "hours",
            "action_now": "Evitar coadministración de eplerenona con inhibidores potentes de CYP3A4.",
            "monitoring_required": "Potasio sérico si existió exposición reciente.",
            "patient_risk_modifiers": ["ERC", "Uso de IECA/ARA2"],
            "mechanism": "Eplerenona se metaboliza principalmente por CYP3A4; inhibidores potentes bloquean su depuración.",
            "aucr_or_magnitude": "Confirmar potencia específica en ficha aprobada",
            "evidence_level": "clinical",
            "justified_alternatives": [],
            "bibliographic_ref": "Goodman & Gilman 14ª ed., Cap. 29 pp. 1052–1053 (E014, E017) [EXTRACTED_REVIEW_REQUIRED].",
            "validation_status": "extracted_pending_review",
        },
        {
            "id": "INT-WIN-003",
            "source_chapter_id": "CH-29",
            "source_pages": _require_evidence(ev_by_id, ["GG14-CH29-PDF1053-E017"]),
            "source_section": "Piloto Goodman Cap. 29 — Eplerenona + ketoconazol",
            "drug_a_id": "DRG-EPLERENONA",
            "target_type": "drug",
            "target_drug_id": "DRG-KETOCONAZOL",
            "target_family_id": None,
            "interaction_type": "pharmacokinetic",
            "severity_tier": "contraindicated",
            "clinical_consequence": "Ketoconazol eleva concentraciones de eplerenona por inhibición potente de CYP3A4 (riesgo de hiperpotasemia).",
            "onset_window": "hours",
            "action_now": "Evitar coadministración de eplerenona con ketoconazol.",
            "monitoring_required": "Potasio sérico y función renal.",
            "patient_risk_modifiers": ["ERC"],
            "mechanism": "Inhibición potente de CYP3A4 sobre el metabolismo principal de eplerenona.",
            "aucr_or_magnitude": None,
            "evidence_level": "clinical",
            "justified_alternatives": [],
            "bibliographic_ref": "Goodman & Gilman 14ª ed., Cap. 29 p. 1053 (GG14-CH29-PDF1053-E017) [EXTRACTED_REVIEW_REQUIRED].",
            "validation_status": "extracted_pending_review",
        },
        {
            "id": "INT-WIN-004",
            "source_chapter_id": "CH-29",
            "source_pages": _require_evidence(ev_by_id, ["GG14-CH29-PDF1053-E017"]),
            "source_section": "Piloto Goodman Cap. 29 — Eplerenona + itraconazol",
            "drug_a_id": "DRG-EPLERENONA",
            "target_type": "drug",
            "target_drug_id": "DRG-ITRACONAZOL",
            "target_family_id": None,
            "interaction_type": "pharmacokinetic",
            "severity_tier": "contraindicated",
            "clinical_consequence": "Itraconazol eleva concentraciones de eplerenona por inhibición potente de CYP3A4 (riesgo de hiperpotasemia).",
            "onset_window": "hours",
            "action_now": "Evitar coadministración de eplerenona con itraconazol.",
            "monitoring_required": "Potasio sérico y función renal.",
            "patient_risk_modifiers": ["ERC"],
            "mechanism": "Inhibición potente de CYP3A4 sobre el metabolismo principal de eplerenona.",
            "aucr_or_magnitude": None,
            "evidence_level": "clinical",
            "justified_alternatives": [],
            "bibliographic_ref": "Goodman & Gilman 14ª ed., Cap. 29 p. 1053 (GG14-CH29-PDF1053-E017) [EXTRACTED_REVIEW_REQUIRED].",
            "validation_status": "extracted_pending_review",
        },
        {
            "id": "INT-WIN-005",
            "source_chapter_id": "CH-32",
            "source_pages": _require_evidence(ev_by_id, ["GG14-CH32-PDF1194-E064"]),
            "source_section": "Piloto Goodman Cap. 32 — Diltiazem + betabloqueadores",
            "drug_a_id": "DRG-DILTIAZEM",
            "target_type": "family",
            "target_drug_id": None,
            "target_family_id": "FAM-BETABLOQUEANTES",
            "interaction_type": "pharmacodynamic",
            "severity_tier": "major_action_required",
            "clinical_consequence": "Depresión aditiva de conducción SA/AV y frecuencia cardíaca con riesgo de bradicardia grave o bloqueo AV.",
            "onset_window": "hours",
            "action_now": "La síntesis terapéutica de la fuente aconseja evitar combinar rutinariamente diltiazem con betabloqueantes; verificar indicación y monitoreo ECG.",
            "monitoring_required": "Frecuencia cardíaca, presión arterial y PR/ECG.",
            "patient_risk_modifiers": ["Trastorno de conducción SA/AV", "Disfunción ventricular"],
            "mechanism": "Bloqueo combinado de nodos SA/AV por calcioantagonista no-DHP y bloqueo beta-adrenérgico.",
            "aucr_or_magnitude": None,
            "evidence_level": "clinical",
            "justified_alternatives": [],
            "bibliographic_ref": "Goodman & Gilman 14ª ed., Cap. 32 p. 1194 (GG14-CH32-PDF1194-E064) [EXTRACTED_REVIEW_REQUIRED].",
            "validation_status": "extracted_pending_review",
        },
        {
            "id": "INT-WIN-006",
            "source_chapter_id": "CH-34",
            "source_pages": _require_evidence(ev_by_id, ["GG14-CH31-PDF1141-E058", "GG14-CH34-PDF1272-E069"]),
            "source_section": "Piloto Goodman Cap. 34 — Diltiazem + digoxina",
            "drug_a_id": "DRG-DILTIAZEM",
            "target_type": "drug",
            "target_drug_id": "DRG-DIGOXINA",
            "target_family_id": None,
            "interaction_type": "pharmacokinetic",
            "severity_tier": "moderate_monitor",
            "clinical_consequence": "Aumento de concentraciones de digoxina con riesgo de toxicidad digitálica y bradiarritmias.",
            "onset_window": "days_weeks",
            "action_now": "Monitorear estrechamente digoxinemia, ECG y síntomas de toxicidad digitálica si se coadministran.",
            "monitoring_required": "Digoxina sérica, frecuencia cardíaca, electrolitos.",
            "patient_risk_modifiers": ["Insuficiencia renal", "Hipokalemia"],
            "mechanism": "Inhibición de P-glicoproteína con reducción de eliminación renal/no renal de digoxina.",
            "aucr_or_magnitude": None,
            "evidence_level": "clinical",
            "justified_alternatives": [],
            "bibliographic_ref": "Goodman & Gilman 14ª ed., Cap. 34 p. 1272 (GG14-CH34-PDF1272-E069) [EXTRACTED_REVIEW_REQUIRED].",
            "validation_status": "extracted_pending_review",
        },
        {
            "id": "INT-WIN-007",
            "source_chapter_id": "CH-31",
            "source_pages": _require_evidence(ev_by_id, ["GG14-CH31-PDF1135-E085"]),
            "source_section": "Piloto Goodman Cap. 31 — Nitroglicerina + inhibidores PDE5",
            "drug_a_id": "DRG-NITROGLICERINA",
            "target_type": "drug",
            "target_drug_id": "DRG-SILDENAFIL",
            "target_family_id": None,
            "interaction_type": "pharmacodynamic",
            "severity_tier": "contraindicated",
            "clinical_consequence": "Sinergia NO-cGMP con riesgo de hipotensión arterial extrema potencialmente peligrosa.",
            "onset_window": "immediate",
            "action_now": "Contraindicado combinar nitratos con inhibidores PDE5; respetar intervalo mínimo de 24 h (mayor con tadalafilo).",
            "monitoring_required": "Presión arterial y antecedentes de uso de PDE5 en últimas 24-48 h.",
            "patient_risk_modifiers": ["Angina inestable", "Hipovolemia"],
            "mechanism": "Aporte de NO/GMPc por nitroglicerina combinado con inhibición de degradación de GMPc por PDE5.",
            "aucr_or_magnitude": None,
            "evidence_level": "clinical",
            "justified_alternatives": [],
            "bibliographic_ref": "Goodman & Gilman 14ª ed., Cap. 31 p. 1135 (GG14-CH31-PDF1135-E085) [EXTRACTED_REVIEW_REQUIRED].",
            "validation_status": "extracted_pending_review",
        },
        {
            "id": "INT-WIN-008",
            "source_chapter_id": "CH-31",
            "source_pages": _require_evidence(ev_by_id, ["GG14-CH31-PDF1135-E085"]),
            "source_section": "Piloto Goodman Cap. 31 — Nitroglicerina + vardenafilo",
            "drug_a_id": "DRG-NITROGLICERINA",
            "target_type": "drug",
            "target_drug_id": "DRG-VARDENAFIL",
            "target_family_id": None,
            "interaction_type": "pharmacodynamic",
            "severity_tier": "contraindicated",
            "clinical_consequence": "Sinergia NO-cGMP con riesgo de hipotensión arterial extrema potencialmente peligrosa.",
            "onset_window": "immediate",
            "action_now": "Contraindicado combinar nitratos con vardenafilo; respetar separación mínima >=24 h antes de nitratos.",
            "monitoring_required": "Presión arterial e historia de PDE5.",
            "patient_risk_modifiers": ["Isquemia miocárdica aguda"],
            "mechanism": "Aporte de NO/GMPc combinado con inhibición de PDE5.",
            "aucr_or_magnitude": None,
            "evidence_level": "clinical",
            "justified_alternatives": [],
            "bibliographic_ref": "Goodman & Gilman 14ª ed., Cap. 31 p. 1135 (GG14-CH31-PDF1135-E085) [EXTRACTED_REVIEW_REQUIRED].",
            "validation_status": "extracted_pending_review",
        },
    ]

    context_rules_new = [
        {
            "id": "CTX-WIN-001",
            "source_chapter_id": "CH-29",
            "source_pages": _require_evidence(ev_by_id, ["GG14-CH29-PDF1053-E015", "GG14-CH29-PDF1053-E016"]),
            "source_section": "Piloto Goodman Cap. 29 — Eplerenona en disfunción renal / hiperpotasemia",
            "applies_to_type": "drug",
            "drug_id": "DRG-EPLERENONA",
            "family_id": None,
            "context_domain": "renal",
            "condition_key": "crcl_lt_30_contraindicated",
            "condition_label_es": "Insuficiencia renal avanzada / riesgo elevado de hiperpotasemia (eplerenona)",
            "threshold_spec": "Umbrales de depuración de creatinina e hiperpotasemia descritos en fuente según contexto regulatorio",
            "severity_tier": "major_action_required",
            "clinical_consequence": "Acumulación/riesgo elevado de hiperpotasemia con antagonistas mineralocorticoides en deterioro renal.",
            "mechanism": "Reducción de excreción renal de potasio agravada por bloqueo del receptor mineralocorticoide.",
            "dose_adjustment_rule": "Verificar umbrales exactos de ClCr y potasio sérico en prospecto argentino antes de prescribir.",
            "action_now": "Controlar K+ sérico y depuración de creatinina; evitar si hiperpotasemia o ClCr debajo del umbral autorizado.",
            "monitoring_required": "Potasio sérico y creatinina seriados.",
            "cross_reactivity_evidence": None,
            "justified_alternatives": [],
            "evidence_level": "clinical",
            "bibliographic_ref": "Goodman & Gilman 14ª ed., Cap. 29 p. 1053 (E015, E016) [EXTRACTED_REVIEW_REQUIRED].",
            "validation_status": "extracted_pending_review",
        },
        {
            "id": "CTX-WIN-002",
            "source_chapter_id": "CH-31",
            "source_pages": _require_evidence(ev_by_id, ["GG14-CH31-PDF1142-E060"]),
            "source_section": "Piloto Goodman Cap. 31 — Diltiazem en trastornos de conducción o hipotensión",
            "applies_to_type": "drug",
            "drug_id": "DRG-DILTIAZEM",
            "family_id": None,
            "context_domain": "comorbidity",
            "condition_key": "cardiovascular_disease_or_hf",
            "condition_label_es": "Disfunción ventricular, trastorno de conducción SA/AV o PAS < 90 mmHg",
            "threshold_spec": "PAS < 90 mmHg, disfunción ventricular o trastorno SA/AV (especialmente vía IV)",
            "severity_tier": "major_action_required",
            "clinical_consequence": "Empeoramiento hemodinámico, hipotensión grave o bloqueo AV de alto grado.",
            "mechanism": "Efecto inotrópico negativo y cronotrópico/dromotrópico negativo nodal.",
            "dose_adjustment_rule": "No administrar en disfunción ventricular, trastorno SA/AV o PAS < 90 mmHg, especialmente por vía IV.",
            "action_now": "Confirmar ECG, función ventricular y presión arterial sistólica antes de indicar diltiazem.",
            "monitoring_required": "ECG, PAS y signos de bajo gasto o congestión.",
            "cross_reactivity_evidence": None,
            "justified_alternatives": [],
            "evidence_level": "clinical",
            "bibliographic_ref": "Goodman & Gilman 14ª ed., Cap. 31 p. 1142 (GG14-CH31-PDF1142-E060) [EXTRACTED_REVIEW_REQUIRED].",
            "validation_status": "extracted_pending_review",
        },
        {
            "id": "CTX-WIN-003",
            "source_chapter_id": "CH-31",
            "source_pages": _require_evidence(ev_by_id, ["GG14-CH31-PDF1143-E062"]),
            "source_section": "Piloto Goodman Cap. 31 — Antagonistas de calcio no-DHP en HFrEF",
            "applies_to_type": "drug",
            "drug_id": "DRG-DILTIAZEM",
            "family_id": None,
            "context_domain": "comorbidity",
            "condition_key": "hfref_non_dhp_ccb_avoid",
            "condition_label_es": "Insuficiencia cardíaca con fracción de eyección reducida (HFrEF)",
            "threshold_spec": "HFrEF documentada en paciente",
            "severity_tier": "contraindicated",
            "clinical_consequence": "Restricción clínica de antagonistas de canales de calcio no-DHP en HFrEF por empeoramiento pronóstico.",
            "mechanism": "Depresión contráctil miocárdica sin beneficio pronóstico frente a terapias estándar de HFrEF.",
            "dose_adjustment_rule": "Evitar diltiazem en HFrEF; evaluar alternativas aprobadas si existe indicación coexistente.",
            "action_now": "Sustituir o evitar diltiazem en pacientes con insuficiencia cardíaca sistólica (HFrEF).",
            "monitoring_required": "Fracción de eyección y síntomas de descompensación.",
            "cross_reactivity_evidence": None,
            "justified_alternatives": [],
            "evidence_level": "clinical",
            "bibliographic_ref": "Goodman & Gilman 14ª ed., Cap. 31 p. 1143 (GG14-CH31-PDF1143-E062) [EXTRACTED_REVIEW_REQUIRED].",
            "validation_status": "extracted_pending_review",
        },
    ]

    adrs_new = [
        {
            "id": "ADR-WIN-001",
            "source_chapter_id": "CH-29",
            "source_pages": _require_evidence(ev_by_id, ["GG14-CH29-PDF1053-E015"]),
            "applies_to_type": "drug",
            "drug_id": "DRG-EPLERENONA",
            "family_id": None,
            "organ_system": "Metabólico / Cardiovascular",
            "reaction_name_es": "Hiperpotasemia por antagonista mineralocorticoide",
            "guardia_alert_tier": "serious_monitor",
            "clinical_presentation": "Elevación de potasio sérico con riesgo arritmogénico.",
            "mechanism": "Bloqueo del receptor mineralocorticoide en túbulo colector con retención de potasio.",
            "predisposing_factors": ["ERC", "Uso concomitante de IECA/ARA2 o inhibidores CYP3A4"],
            "action_now": "Controlar K+ sérico antes de iniciar y periódicamente; suspender si hiperpotasemia significativa.",
            "evidence_level": "clinical",
            "bibliographic_ref": "Goodman & Gilman 14ª ed., Cap. 29 p. 1053 (GG14-CH29-PDF1053-E015) [EXTRACTED_REVIEW_REQUIRED].",
            "validation_status": "extracted_pending_review",
        },
        {
            "id": "ADR-WIN-002",
            "source_chapter_id": "CH-33",
            "source_pages": _require_evidence(ev_by_id, ["GG14-CH33-PDF1214-E032"]),
            "applies_to_type": "drug",
            "drug_id": "DRG-CARVEDILOL",
            "family_id": None,
            "organ_system": "Cardiovascular",
            "reaction_name_es": "Hipotensión, retención de líquidos y mareos con titulación rápida",
            "guardia_alert_tier": "serious_monitor",
            "clinical_presentation": "Hipotensión sintomática, mareo o empeoramiento congestivo inicial; vigilar enfermedad arterial periférica y Raynaud.",
            "mechanism": "Bloqueo beta + bloqueo alfa-1 adrenérgico durante fase de inicio o ascenso rápido de dosis.",
            "predisposing_factors": ["Titulación rápida en HFrEF", "Arteriopatía periférica / Raynaud"],
            "action_now": "Iniciar a dosis bajas con titulación gradual y vigilar peso, presión arterial y signos congestivos.",
            "evidence_level": "clinical",
            "bibliographic_ref": "Goodman & Gilman 14ª ed., Cap. 33 p. 1214 (GG14-CH33-PDF1214-E032) [EXTRACTED_REVIEW_REQUIRED].",
            "validation_status": "extracted_pending_review",
        },
        {
            "id": "ADR-WIN-003",
            "source_chapter_id": "CH-31",
            "source_pages": _require_evidence(ev_by_id, ["GG14-CH31-PDF1134-E084"]),
            "applies_to_type": "drug",
            "drug_id": "DRG-NITROGLICERINA",
            "family_id": None,
            "organ_system": "Cardiovascular / Neurológico",
            "reaction_name_es": "Hipotensión postural, síncope y cefalea por nitratos",
            "guardia_alert_tier": "serious_monitor",
            "clinical_presentation": "Cefalea pulsátil frecuente, mareo ortostático, hipotensión postural y posible síncope.",
            "mechanism": "Venodilatación y vasodilatación arterial mediadas por NO-cGMP.",
            "predisposing_factors": ["Bipedestación rápida", "Depleción de volumen", "Uso previo de inhibidores PDE5"],
            "action_now": "Indicar administración sentado/en reposo y descartar uso reciente de inhibidores PDE5.",
            "evidence_level": "clinical",
            "bibliographic_ref": "Goodman & Gilman 14ª ed., Cap. 31 p. 1134 (GG14-CH31-PDF1134-E084) [EXTRACTED_REVIEW_REQUIRED].",
            "validation_status": "extracted_pending_review",
        },
    ]

    updates = [
        ("families.json", families_new),
        ("active_ingredients.json", ingredients_new),
        ("interactions.json", interactions_new),
        ("patient_context_rules.json", context_rules_new),
        ("adverse_reactions.json", adrs_new),
    ]
    for fname, inc in updates:
        path = TABLES_DIR / fname
        merged = _upsert_by_id(_load_json(path), inc)
        path.write_text(json.dumps(merged, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"Consolidated {fname}: +{len(inc)} records (total={len(merged)})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
