#!/usr/bin/env python3
"""
Strict validator, coverage auditor, and deterministic SQL seed exporter
for AutaMedica's Guardia Clinical Vademécum (Goodman & Gilman 14e).
"""

from __future__ import annotations

import hashlib
import json
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
DATA_DIR = ROOT / "data" / "clinical-vademecum"
TABLES_DIR = DATA_DIR / "tables"
SEED_SQL = ROOT / "supabase" / "seed_clinical_vademecum.sql"
INVENTORY_JSON = DATA_DIR / "master_inventory.json"
INVENTORY_MD = DATA_DIR / "MASTER_INVENTORY.md"

VALID_EVIDENCE = {"clinical", "pharmacological", "theoretical"}
VALID_DOSING_SOURCES = {
    "Goodman 14e",
    "FDA label",
    "DailyMed",
    "ANVISA bula",
    "ANMAT prospecto",
    "EMA SmPC",
}
VALID_CHAPTER_STATUS = {"pending", "in_progress", "completed_validated", "incomplete"}
VALID_GUARDIA_WAVE = {
    "wave_0_appendices",
    "wave_1_guardia_critical",
    "wave_2_specialty_clinical",
    "wave_3_foundational_pk_pd",
}
VALID_CLINICAL_DOMAINS = {
    "cardiovascular",
    "hematology",
    "analgesia_inflammation",
    "renal",
    "pk_classifier",
    "endocrine_metabolic",
    "infectious_disease",
    "neurology_psychiatry",
    "immunology",
    "general",
}
VALID_MONOGRAPH_STATUS = {"validated_monograph", "stub_from_cross_reference", "interaction_trigger"}
VALID_GUARDIA_PRIORITY = {"critical", "high", "medium", "low"}
VALID_VALIDATION_STATUS_WITH_STUB = {"validated", "extracted_pending_review", "cross_ref_stub"}
VALID_VALIDATION_STATUS_NO_STUB = {"validated", "extracted_pending_review"}
VALID_APPLIES_TO = {"drug", "family"}
VALID_TARGET_TYPE = {"drug", "family"}
VALID_SEVERITY_INT = {"contraindicated", "major_action_required", "moderate_monitor", "minor"}
VALID_SEVERITY_CTX = {"contraindicated", "major_action_required", "moderate_monitor", "precaution"}
VALID_CONTEXT_DOMAINS = {
    "renal",
    "hepatic",
    "pregnancy",
    "lactation",
    "age_elderly",
    "age_pediatric",
    "allergy_cross_reactivity",
    "comorbidity",
}
VALID_RULE_METRICS = {
    "egfr_ml_min",
    "crcl_ml_min",
    "age_years",
    "weight_kg",
    "gestational_weeks",
    "hepatic_child_pugh",
    "boolean_flag",
    "allergy_class",
    "cie10_prefix",
    "manual_key",
}
VALID_RULE_OPERATORS = {"<", "<=", ">", ">=", "between", "equals", "any_match", "manual_key"}
VALID_INT_TYPE = {"pharmacodynamic", "pharmacokinetic", "mixed"}
VALID_ADR_TIER = {"red_flag_stop_immediately", "serious_monitor", "common_manageable"}
VALID_CROSS_RX = {
    "no_cross_reactivity_documented_with_evidence",
    "partial_or_possible_cross_reactivity",
    "cross_reactivity_not_ruled_out_in_source",
    "not_applicable_non_allergic",
}
VALID_PRESENTATION_COUNTRIES = {"AR", "BR"}
VALID_PRICE_CURRENCIES = {"ARS", "BRL"}
VALID_FAQ_QUESTION_KEYS = {
    "alcohol",
    "food",
    "missed_dose",
    "pregnancy_lactation",
    "driving",
    "sun",
    "crush_split",
    "warning_signs",
}
VALID_FAQ_TIERS = {"avoid", "caution", "safe", "seek_care_urgent", "no_data"}
VALID_FAQ_SOURCES = {"Goodman 14e", "FDA label", "DailyMed", "ANVISA bula", "ANMAT prospecto"}
ACTUAL_ADULT_DOSE_RE = re.compile(
    r"\b\d+(?:[.,]\d+)?\s*(?:mcg|µg|μg|ug|mg|g|kg|ml|l|ui|iu|u|meq|mmol|mui|"
    r"inhalaciones|comprimidos|gotas?|tabletas|unidades)\b",
    re.IGNORECASE,
)


def has_actual_adult_dose(value: object) -> bool:
    return isinstance(value, str) and ACTUAL_ADULT_DOSE_RE.search(value) is not None

FAMILY_DOMAIN_MAP: dict[str, str] = {
    "FAM-ACIDOS-SEUDOMONICOS": "infectious_disease",
    "FAM-ACTIVADORES-KATP": "endocrine_metabolic",
    "FAM-AGONISTAS-ALFA1": "cardiovascular",
    "FAM-AGONISTAS-ALFA2": "cardiovascular",
    "FAM-AGONISTAS-BETA-CARDIACOS": "cardiovascular",
    "FAM-AGONISTAS-BETA3": "general",
    "FAM-AGONISTAS-GLUCAGON": "endocrine_metabolic",
    "FAM-AGONISTAS-GNRH": "endocrine_metabolic",
    "FAM-AGONISTAS-MELATONINA": "neurology_psychiatry",
    "FAM-AGONISTAS-VASOPRESINA": "renal",
    "FAM-AHORRADORES-POTASIO": "cardiovascular",
    "FAM-AMINOGLUCOSIDOS": "infectious_disease",
    "FAM-ANALOGOS-AMILINA": "endocrine_metabolic",
    "FAM-ANALOGOS-PROSTAGLANDINAS-OCULARES": "general",
    "FAM-ANESTESICOS-LOCALES-ESTER": "neurology_psychiatry",
    "FAM-ANESTESICOS-LOCALES-TOPICOS-NO-ESTER": "neurology_psychiatry",
    "FAM-ANTAGONISTAS-BRADICININA-B2": "immunology",
    "FAM-ANTAGONISTAS-GNRH": "endocrine_metabolic",
    "FAM-ANTAGONISTAS-CALCIO-NO-DHP": "cardiovascular",
    "FAM-ANTAGONISTAS-H3": "neurology_psychiatry",
    "FAM-ANTAGONISTAS-OREXINA": "neurology_psychiatry",
    "FAM-ANTAGONISTAS-RECEPTOR-GLUCOCORTICOIDES": "endocrine_metabolic",
    "FAM-ANTAGONISTAS-VASOPRESINA": "renal",
    "FAM-ANTAGONISTAS-VEGF-OCULARES": "general",
    "FAM-ANTAGONISTAS-VITAMINA-K": "hematology",
    "FAM-ANTIAGREGANTES-GPIIB-IIIA": "hematology",
    "FAM-ANTIAGREGANTES-P2Y12": "hematology",
    "FAM-ANTIAGREGANTES-PAR1": "hematology",
    "FAM-ANTIAGREGANTES-PDE": "hematology",
    "FAM-ANTIANDROGENOS-AR": "endocrine_metabolic",
    "FAM-ANTIANGIOGENICOS-VEGF": "immunology",
    "FAM-ANTICONVULSIVOS-INDUCTORES": "pk_classifier",
    "FAM-ANTICOLINERGICOS-INHALADOS": "general",
    "FAM-ANTIDEPRESIVOS-ISRS-IRSN": "neurology_psychiatry",
    "FAM-ANTIDOTOS-ANTICOAGULANTES": "hematology",
    "FAM-ANTIFIBRINOLITICOS": "hematology",
    "FAM-ANTIGOTOSOS-XO": "analgesia_inflammation",
    "FAM-ANTIMICROBIANOS-DERM-TOPICOS": "infectious_disease",
    "FAM-ANTIRRETROVIRALES-IP": "infectious_disease",
    "FAM-ANTISEPTICOS-URINARIOS": "infectious_disease",
    "FAM-ARA2": "cardiovascular",
    "FAM-ARNI": "cardiovascular",
    "FAM-ASPARAGINASAS": "immunology",
    "FAM-AZOLES": "infectious_disease",
    "FAM-BARBITURICOS": "neurology_psychiatry",
    "FAM-BETABLOQUEANTES": "cardiovascular",
    "FAM-BETALACTAMICOS": "infectious_disease",
    "FAM-BIOLOGICOS-ASMA": "immunology",
    "FAM-BIOLOGICOS-DERM-IL17-IL13": "immunology",
    "FAM-BLOQUEADORES-ACIDO-POTASIO": "general",
    "FAM-BLOQUEADORES-ALFA-NO-SELECTIVOS": "cardiovascular",
    "FAM-BLOQUEADORES-ALFA2": "cardiovascular",
    "FAM-CARBAPENEMICOS": "infectious_disease",
    "FAM-CATIONES-ANTIACIDOS": "general",
    "FAM-CEFALOSPORINAS": "infectious_disease",
    "FAM-CITOCINAS-INMUNO-ONCO": "immunology",
    "FAM-CITOTOXICOS-TOPICOS-DERM": "general",
    "FAM-CONJUGADOS-ADC-INMUNOTOXINAS": "immunology",
    "FAM-CORTICOESTEROIDES": "endocrine_metabolic",
    "FAM-CORTICOESTEROIDES-OFTALMICOS": "endocrine_metabolic",
    "FAM-CORTICOESTEROIDES-TOPICOS-DERM": "endocrine_metabolic",
    "FAM-COXIB": "analgesia_inflammation",
    "FAM-CROMONAS": "immunology",
    "FAM-DESPIGMENTANTES-DERM": "general",
    "FAM-DIURETICOS-ASA-TIAZIDA": "cardiovascular",
    "FAM-DIURETICOS-OSMOTICOS": "renal",
    "FAM-DOAC-ANTI-IIA": "hematology",
    "FAM-DOAC-ANTI-XA": "hematology",
    "FAM-ECTOPARASITICIDAS-DERM": "infectious_disease",
    "FAM-ESTATINAS": "cardiovascular",
    "FAM-ESTIMULANTES-RESPIRATORIOS": "general",
    "FAM-ESTREPTOGRAMINAS": "infectious_disease",
    "FAM-FENICOLES": "infectious_disease",
    "FAM-FIBRINOLITICOS": "hematology",
    "FAM-FLUOROQUINOLONAS": "infectious_disease",
    "FAM-FOTOQUIMIOTERAPIA-DERM": "general",
    "FAM-GLUCOPEPTIDOS": "infectious_disease",
    "FAM-HEPARINAS-PENTASACARIDOS": "hematology",
    "FAM-HIPNOTICOS-Z": "neurology_psychiatry",
    "FAM-IECA": "cardiovascular",
    "FAM-IMIDS-CEREBLON": "hematology",
    "FAM-INDUCTORES-FUERTES-CYP": "pk_classifier",
    "FAM-INHIBIDORES-ALFA-GLUCOSIDASA": "endocrine_metabolic",
    "FAM-INHIBIDORES-ANHIDRASA-CARBONICA": "renal",
    "FAM-INHIBIDORES-AROMATASA": "endocrine_metabolic",
    "FAM-INHIBIDORES-BTK": "hematology",
    "FAM-INHIBIDORES-C1-ESTERASA": "immunology",
    "FAM-INHIBIDORES-CALICREINA": "immunology",
    "FAM-INHIBIDORES-CDK4-6": "general",
    "FAM-INHIBIDORES-CHECKPOINT-INMUNE": "immunology",
    "FAM-INHIBIDORES-CYP17A1": "endocrine_metabolic",
    "FAM-INHIBIDORES-CYP3A4": "pk_classifier",
    "FAM-INHIBIDORES-DPP4": "endocrine_metabolic",
    "FAM-INHIBIDORES-ESTEROIDOGENESIS": "endocrine_metabolic",
    "FAM-INHIBIDORES-FXIIA": "immunology",
    "FAM-INHIBIDORES-HEDGEHOG": "general",
    "FAM-INHIBIDORES-JAK-ONCO": "hematology",
    "FAM-INHIBIDORES-LFA1-OCULARES": "immunology",
    "FAM-INHIBIDORES-PARP": "general",
    "FAM-INHIBIDORES-PDE4": "general",
    "FAM-INHIBIDORES-PGP": "pk_classifier",
    "FAM-INHIBIDORES-PI3K": "hematology",
    "FAM-INHIBIDORES-PROTEASOMA": "hematology",
    "FAM-INHIBIDORES-RAS-RAF-MEK": "general",
    "FAM-INHIBIDORES-RENINA": "cardiovascular",
    "FAM-INHIBIDORES-RHO-CINASA": "general",
    "FAM-INHIBIDORES-SECRECION-ACTH": "endocrine_metabolic",
    "FAM-INHIBIDORES-TROMBINA-PARENTERALES": "hematology",
    "FAM-INHIBIDORES-TYK2-DERM": "immunology",
    "FAM-INMUNOMODULADORES-TOPICOS-DERM": "immunology",
    "FAM-INMUNOSUPRESORES-CNI-MTOR": "immunology",
    "FAM-ISRS": "neurology_psychiatry",
    "FAM-LIPOPEPTIDOS": "infectious_disease",
    "FAM-MAB-ANTI-EGFR-HER2-PDGFR": "immunology",
    "FAM-MAB-CITOLITICOS-ONCO": "immunology",
    "FAM-MEGLITINIDAS": "endocrine_metabolic",
    "FAM-MINERALOCORTICOIDES": "endocrine_metabolic",
    "FAM-MODULADORES-EPIGENETICOS-ONCO": "hematology",
    "FAM-MONOBACTAMICOS": "infectious_disease",
    "FAM-MUCOLITICOS-EXPECTORANTES": "general",
    "FAM-NITRATOS-ORGANICOS": "cardiovascular",
    "FAM-NITROIMIDAZOLES": "infectious_disease",
    "FAM-NSAID": "analgesia_inflammation",
    "FAM-NSAID-ACETICOS": "analgesia_inflammation",
    "FAM-NSAID-FENAMATOS": "analgesia_inflammation",
    "FAM-NSAID-OXICAMS": "analgesia_inflammation",
    "FAM-NSAID-PROPIONICOS": "analgesia_inflammation",
    "FAM-OXAZOLIDINONAS": "infectious_disease",
    "FAM-PARAAMINOFENOL": "analgesia_inflammation",
    "FAM-PENICILINAS": "infectious_disease",
    "FAM-PEPTIDOS-EJE-HPA": "endocrine_metabolic",
    "FAM-PEPTIDOS-NATRIURETICOS": "cardiovascular",
    "FAM-PLEUROMUTILINAS": "infectious_disease",
    "FAM-POLIMIXINAS": "infectious_disease",
    "FAM-PROTECTORES-MUCOSA-GASTRICA": "general",
    "FAM-QUELANTES-COBRE": "general",
    "FAM-QUELANTES-HIERRO": "hematology",
    "FAM-QUELANTES-METALES-PESADOS": "general",
    "FAM-RETINOIDES-SISTEMICOS": "general",
    "FAM-RETINOIDES-TOPICOS": "general",
    "FAM-SALICILATOS": "analgesia_inflammation",
    "FAM-SERD": "endocrine_metabolic",
    "FAM-SERM-ONCOLOGICOS": "endocrine_metabolic",
    "FAM-SIMPATICOMIMETICOS-SNC-MIXTOS": "neurology_psychiatry",
    "FAM-SULFONAMIDAS": "infectious_disease",
    "FAM-SULFONILUREAS": "endocrine_metabolic",
    "FAM-TERAPIA-FOTODINAMICA-OCULAR": "general",
    "FAM-TERAPIAS-CELULARES-CAR-T": "immunology",
    "FAM-TIAZOLIDINEDIONAS": "endocrine_metabolic",
    "FAM-TKI-ALK-ROS1-TRK": "general",
    "FAM-TKI-BCR-ABL": "hematology",
    "FAM-TKI-EGFR-HER2": "general",
    "FAM-TKI-FGFR-MET-RET-KIT": "general",
    "FAM-TKI-VEGFR-MULTICINASA": "general",
    "FAM-TOPICOS-DERM-DIVERSOS": "general",
    "FAM-URICASAS": "analgesia_inflammation",
    "FAM-URICOSURICOS": "analgesia_inflammation",
}

# Declarative mapping from Goodman & Gilman condition_keys to structured computable SQL predicates
CONTEXT_PREDICATE_MAP: dict[str, dict] = {
    "third_trimester_ge_28w": {
        "metric": "gestational_weeks", "op": ">=", "min": 28.0,
        "cie10": ["O09", "Z34"], "flags": ["third_trimester_pregnancy"],
    },
    "third_trimester_gt_32w": {
        "metric": "gestational_weeks", "op": ">", "min": 32.0,
        "cie10": ["O09", "Z34"], "flags": ["third_trimester_pregnancy"],
    },
    "nsaid_pregnancy_ge_30w_ductus_contraindicated": {
        "metric": "gestational_weeks", "op": ">=", "min": 30.0,
        "cie10": ["O09", "Z34"], "flags": ["third_trimester_pregnancy", "pregnancy_ge_30w"],
    },
    "nsaid_pregnancy_20_to_30w_oligohydramnios": {
        "metric": "gestational_weeks", "op": ">=", "min": 20.0, "max": 30.0,
        "cie10": ["O09", "O41.0", "Z34"], "flags": ["pregnancy_20_30w", "second_trimester_pregnancy"],
    },
    "citalopram_age_gt_60_or_cyp2c19_max_20mg": {
        "metric": "age_years", "op": ">", "min": 60.0,
        "flags": ["elderly", "cyp2c19_poor_metabolizer", "cyp2c19_inhibitor", "hepatic_impairment"],
    },
    "finerenone_egfr_lt_25_not_recommended": {
        "metric": "egfr_ml_min", "op": "<", "min": 25.0,
        "cie10": ["N18.4", "N18.5"], "flags": ["hyperkalemia", "ckd"],
    },
    "finerenone_egfr_25_to_60_start_10mg": {
        "metric": "egfr_ml_min", "op": "between", "min": 25.0, "max": 59.9,
        "cie10": ["N18.3", "E11.2"], "flags": ["diabetic_nephropathy"],
    },
    "eptifibatide_crcl_lt_50_halve_infusion": {
        "metric": "crcl_ml_min", "op": "<", "min": 50.0,
        "cie10": ["N18.3", "N18.4", "N18.5"], "flags": ["ckd"],
    },
    "eptifibatide_dialysis_contraindicated": {
        "metric": "boolean_flag", "op": "any_match",
        "cie10": ["Z99.2", "N18.6"], "flags": ["dialysis", "renal_dialysis"],
    },
    "edoxaban_renal_weight_pgp_adjust": {
        "metric": "crcl_ml_min", "op": "<", "min": 50.0,
        "cie10": ["N18.3", "N18.4", "N18.5"], "flags": ["weight_le_60kg", "pgp_inhibitor", "dialysis"],
    },
    "edoxaban_nvaf_crcl_gt_95_avoid": {
        "metric": "crcl_ml_min", "op": ">", "min": 95.0,
        "cie10": ["I48"], "flags": ["crcl_gt_95", "nvaf", "atrial_fibrillation"],
    },
    "prasugrel_prior_stroke_or_tia_contraindicated": {
        "metric": "boolean_flag", "op": "any_match",
        "cie10": ["I63", "I64", "G45", "Z86.73"], "flags": ["prior_stroke", "prior_tia"],
    },
    "prasugrel_age_ge_75_avoid": {
        "metric": "age_years", "op": ">=", "min": 75.0,
        "flags": ["elderly", "age_ge_75"],
    },
    "prasugrel_weight_lt_60kg_reduce": {
        "metric": "weight_kg", "op": "<", "min": 60.0,
        "flags": ["weight_lt_60kg"],
    },
    "pregnancy_fetopathy_contraindicated": {"metric": "boolean_flag", "op": "equals", "flags": ["pregnancy"]},
    "pregnancy_contraindicated": {"metric": "boolean_flag", "op": "equals", "flags": ["pregnancy"]},
    "pregnancy_avoid": {"metric": "boolean_flag", "op": "equals", "flags": ["pregnancy"]},
    "pregnancy_and_lactation_avoid": {"metric": "boolean_flag", "op": "equals", "flags": ["pregnancy", "lactation"]},
    "pregnancy_teratogenic_fetal_bleed": {"metric": "boolean_flag", "op": "equals", "flags": ["pregnancy"]},
    "lactation_contraindicated": {"metric": "boolean_flag", "op": "equals", "flags": ["lactation"]},
    "viral_fever_under_20y": {
        "metric": "age_years", "op": "<", "min": 20.0,
        "flags": ["viral_fever", "influenza", "varicella", "reye_risk"],
    },
    "under_14_years_avoid": {"metric": "age_years", "op": "<", "min": 14.0, "flags": ["pediatric"]},
    "children_avoid": {"metric": "age_years", "op": "<", "min": 18.0, "flags": ["pediatric"]},
    "children_only_malignancy_or_lesch_nyhan": {"metric": "age_years", "op": "<", "min": 18.0, "flags": ["pediatric"]},
    "neonates_dosing_interval": {"metric": "age_years", "op": "<", "min": 0.1, "flags": ["neonate"]},
    "neonatal_pda_oliguria": {"metric": "age_years", "op": "<", "min": 0.1, "flags": ["neonate", "oliguria"]},
    "elderly_ge_65y_double_exposure": {"metric": "age_years", "op": ">=", "min": 65.0, "flags": ["elderly"]},
    "high_cns_gi_toxicity_elderly": {"metric": "age_years", "op": ">=", "min": 65.0, "flags": ["elderly"]},
    "stroke_tia_history_or_age_gt_75": {
        "metric": "age_years", "op": ">", "min": 75.0,
        "cie10": ["I63", "I64", "G45"], "flags": ["prior_stroke", "prior_tia", "age_gt_75"],
    },
    "apixaban_2_of_3_criteria_dose_reduction": {
        "metric": "age_years", "op": ">=", "min": 80.0,
        "flags": ["weight_le_60kg", "creatinine_ge_1_5", "elderly_ge_80y"],
    },
    "crcl_lt_30_accumulation": {"metric": "crcl_ml_min", "op": "<", "min": 30.0, "cie10": ["N18.4", "N18.5"]},
    "crcl_lt_30_contraindicated": {"metric": "crcl_ml_min", "op": "<", "min": 30.0, "cie10": ["N18.4", "N18.5"]},
    "crcl_15_30_adjust_lt_15_contra": {"metric": "crcl_ml_min", "op": "<", "min": 30.0, "cie10": ["N18.4", "N18.5"]},
    "crcl_15_50_adjust_food_required": {"metric": "crcl_ml_min", "op": "<", "min": 50.0, "cie10": ["N18.3", "N18.4", "N18.5"]},
    "edoxaban_crcl_15_50_and_gt_95": {"metric": "crcl_ml_min", "op": "<", "min": 50.0, "flags": ["crcl_gt_95", "nvaf"]},
    "crcl_le_60_halve_infusion": {"metric": "crcl_ml_min", "op": "<=", "min": 60.0, "cie10": ["N18.3", "N18.4", "N18.5"]},
    "crcl_lt_60_or_diabetic_nephropathy": {
        "metric": "crcl_ml_min", "op": "<", "min": 60.0,
        "cie10": ["E10.2", "E11.2", "N18"], "flags": ["diabetic_nephropathy"],
    },
    "clcr_lt_45_contraindicated_no_monotherapy": {"metric": "crcl_ml_min", "op": "<", "min": 45.0, "cie10": ["N18.3", "N18.4", "N18.5"]},
    "clcr_lt_50_ineffective": {"metric": "crcl_ml_min", "op": "<", "min": 50.0, "cie10": ["N18", "N20"]},
    "ckd_oxipurinol_accumulation_start_dose": {"metric": "egfr_ml_min", "op": "<", "min": 40.0, "cie10": ["N18"]},
    "advanced_renal_impairment_or_risk": {"metric": "egfr_ml_min", "op": "<", "min": 30.0, "cie10": ["N17", "N18.4", "N18.5"], "flags": ["hypovolemia", "ckd"]},
    "renal_impairment_contraindicated": {"metric": "egfr_ml_min", "op": "<", "min": 30.0, "cie10": ["N18"]},
    "renal_impairment_and_dialysis_dosing": {"metric": "egfr_ml_min", "op": "<", "min": 30.0, "cie10": ["N18.5", "Z99.2"], "flags": ["dialysis"]},
    "ckd_and_hematuria_clot_risk": {"metric": "boolean_flag", "op": "any_match", "cie10": ["N18", "R31"], "flags": ["gross_hematuria", "ckd"]},
    "ckd_hypovolemia_triple_whammy": {"metric": "boolean_flag", "op": "any_match", "cie10": ["N17", "N18", "E86"], "flags": ["ckd", "hypovolemia"]},
    "bilateral_renal_artery_stenosis_or_hypovolemia": {"metric": "boolean_flag", "op": "any_match", "cie10": ["I70.1"], "flags": ["renal_artery_stenosis", "hypovolemia"]},
    "renal_artery_stenosis_or_severe_ckd": {"metric": "egfr_ml_min", "op": "<", "min": 30.0, "cie10": ["I70.1", "N18.4", "N18.5"], "flags": ["renal_artery_stenosis"]},
    "severe_chronic_liver_disease": {"metric": "hepatic_child_pugh", "op": "any_match", "cie10": ["K72", "K74"], "flags": ["hepatic_impairment", "cirrhosis"]},
    "chronic_ethanol_or_hepatic_disease": {"metric": "hepatic_child_pugh", "op": "any_match", "cie10": ["K70", "K72", "K74"], "flags": ["chronic_ethanol", "hepatic_impairment"]},
    "mild_to_moderate_hepatic_impairment": {"metric": "hepatic_child_pugh", "op": "any_match", "cie10": ["K74", "K76"], "flags": ["hepatic_impairment"]},
    "hepatic_impairment_dose_reduction": {"metric": "hepatic_child_pugh", "op": "any_match", "cie10": ["K72", "K74"], "flags": ["hepatic_impairment"]},
    "hepatic_impairment_accumulation": {"metric": "hepatic_child_pugh", "op": "any_match", "cie10": ["K72", "K74"], "flags": ["hepatic_impairment"]},
    "hepatic_impairment_and_cyp3a4": {"metric": "hepatic_child_pugh", "op": "any_match", "cie10": ["K72", "K74"], "flags": ["hepatic_impairment"]},
    "hepatic_or_biliary_impairment": {"metric": "hepatic_child_pugh", "op": "any_match", "cie10": ["K72", "K74", "K83"], "flags": ["hepatic_impairment", "biliary_obstruction"]},
    "fulminant_hepatitis_risk": {"metric": "hepatic_child_pugh", "op": "any_match", "cie10": ["K72"], "flags": ["hepatic_impairment"]},
    "hepatotoxicity_transaminase_monitoring": {"metric": "hepatic_child_pugh", "op": "any_match", "cie10": ["K71", "R74.0"], "flags": ["hepatic_impairment"]},
    "lft_elevation_monitoring": {"metric": "hepatic_child_pugh", "op": "any_match", "cie10": ["K71", "R74.0"], "flags": ["hepatic_impairment"]},
    "nerd_erea_asthma_urticaria": {"metric": "allergy_class", "op": "any_match", "allergy": ["nsaid", "salicylate", "aspirin", "nerd", "erea", "aine"], "cie10": ["J45"], "flags": ["nsaid_hypersensitivity", "asthma_nasal_polyps"]},
    "salicylate_or_nsaid_hypersensitivity": {"metric": "allergy_class", "op": "any_match", "allergy": ["nsaid", "salicylate", "aspirin", "paracetamol", "aine"], "flags": ["nsaid_hypersensitivity"]},
    "sulfonamide_allergy": {"metric": "allergy_class", "op": "any_match", "allergy": ["sulfonamide", "sulfa", "sulfonamida"], "flags": ["sulfonamide_allergy"]},
    "hla_b5801_sjs_ten_ahs": {"metric": "allergy_class", "op": "any_match", "allergy": ["allopurinol", "alopurinol"], "flags": ["hla_b5801"]},
    "acei_angioedema_history": {"metric": "allergy_class", "op": "any_match", "allergy": ["acei", "ieca", "enalapril", "lisinopril", "angioedema"], "cie10": ["T78.3"], "flags": ["prior_angioedema"]},
    "prior_acei_or_arb_angioedema": {"metric": "allergy_class", "op": "any_match", "allergy": ["acei", "ieca", "arb", "ara2", "angioedema"], "cie10": ["T78.3"], "flags": ["prior_angioedema"]},
    "heparin_induced_thrombocytopenia_hit": {"metric": "allergy_class", "op": "any_match", "allergy": ["heparin", "heparina", "hit", "tih"], "cie10": ["D69.5"], "flags": ["hit_history"]},
    "gi_ulcer_bleeding_history": {"metric": "boolean_flag", "op": "any_match", "cie10": ["K25", "K26", "K27", "K92.2"], "flags": ["gi_ulcer_history", "gi_bleeding"]},
    "gi_cancer_bleeding_risk": {"metric": "boolean_flag", "op": "any_match", "cie10": ["C15", "C16", "C18", "K92.2"], "flags": ["gi_cancer", "active_bleeding"]},
    "coronary_artery_disease_hypertension": {"metric": "boolean_flag", "op": "any_match", "cie10": ["I10", "I20", "I21", "I25"], "flags": ["cardiovascular_disease", "hypertension"]},
    "established_cv_disease": {"metric": "boolean_flag", "op": "any_match", "cie10": ["I20", "I21", "I25", "I50", "I63"], "flags": ["cardiovascular_disease"]},
    "post_cabg_perioperative": {"metric": "boolean_flag", "op": "any_match", "cie10": ["Z95.1"], "flags": ["recent_cabg", "post_cabg"]},
    "cardiovascular_disease_or_hf": {"metric": "boolean_flag", "op": "any_match", "cie10": ["I10", "I20", "I21", "I25", "I50"], "flags": ["heart_failure", "cardiovascular_disease"]},
    "hfref_non_dhp_ccb_avoid": {"metric": "boolean_flag", "op": "any_match", "cie10": ["I50"], "flags": ["heart_failure", "hfref"]},
    "mechanical_valves_or_antiphospholipid_syndrome": {"metric": "boolean_flag", "op": "any_match", "cie10": ["Z95.2", "D68.6"], "flags": ["mechanical_heart_valve", "antiphospholipid_syndrome"]},
    "mechanical_valves_or_aps_triple_pos": {"metric": "boolean_flag", "op": "any_match", "cie10": ["Z95.2", "D68.6"], "flags": ["mechanical_heart_valve", "antiphospholipid_syndrome"]},
    "prior_intracranial_hemorrhage": {"metric": "boolean_flag", "op": "any_match", "cie10": ["I60", "I61", "I62"], "flags": ["prior_ich", "active_bleeding"]},
    "prior_ich_stroke_or_tia": {"metric": "boolean_flag", "op": "any_match", "cie10": ["I60", "I61", "I62", "I63", "I64", "G45"], "flags": ["prior_ich", "prior_stroke", "prior_tia"]},
    "cuadro_36_3_absolute_contraindications": {"metric": "boolean_flag", "op": "any_match", "cie10": ["I60", "I61", "I62", "I71.0"], "flags": ["active_bleeding", "prior_ich", "recent_major_surgery"]},
    "preoperative_bleeding_risk": {"metric": "boolean_flag", "op": "any_match", "flags": ["upcoming_surgery", "preoperative"]},
    "g6pd_deficiency": {"metric": "boolean_flag", "op": "any_match", "cie10": ["D55.0"], "flags": ["g6pd_deficiency"]},
    "g6pd_deficiency_and_infusion_anaphylaxis": {"metric": "boolean_flag", "op": "any_match", "cie10": ["D55.0"], "flags": ["g6pd_deficiency"]},
    "g6pd_deficiency_methemoglobinemia": {"metric": "boolean_flag", "op": "any_match", "cie10": ["D55.0"], "flags": ["g6pd_deficiency"]},
}


def load_json(path: Path, default):
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def sql_str(val) -> str:
    if val is None:
        return "NULL"
    s = str(val).replace("'", "''")
    return f"'{s}'"


def sql_num(val) -> str:
    if val is None:
        return "NULL"
    return str(val)


def sql_text_array(arr: list[str] | None) -> str:
    if not arr:
        return "'{}'::text[]"
    escaped = ", ".join(sql_str(x) for x in arr)
    return f"ARRAY[{escaped}]::text[]"


def sql_jsonb(obj) -> str:
    dumped = json.dumps(obj if obj is not None else [], ensure_ascii=False).replace("'", "''")
    return f"'{dumped}'::jsonb"


def compute_content_hash(payload: dict) -> str:
    serialized = json.dumps(payload, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()[:16]


def compute_ingredient_hash(d: dict) -> str:
    """Compute a deterministic content hash for an active ingredient row."""
    payload: dict = {
        "inn_es": d["inn_es"],
        "dcb_pt": d.get("dcb_pt"),
        "family": d.get("family_id"),
        "status": d["monograph_status"],
        "moa": d["mechanism_of_action"],
        "dosing": d.get("guardia_adult_dosing"),
        "renal": d["renal_adjustment_summary"],
        "hep": d["hepatic_adjustment_summary"],
        "preg": d["pregnancy_lactation_summary"],
        "val": d["validation_status"],
    }
    pk_fams = d.get("pk_classifier_families") or []
    if pk_fams:
        payload["pk_fams"] = pk_fams
    return compute_content_hash(payload)


def compute_patient_faq_hash(faq: dict) -> str:
    """Compute a deterministic content hash for a patient FAQ row."""
    return compute_content_hash({
        "drug_id": faq["drug_id"],
        "question_key": faq["question_key"],
        "question_es": faq["question_es"],
        "question_pt": faq["question_pt"],
        "answer_es": faq.get("answer_es"),
        "answer_pt": faq.get("answer_pt"),
        "action_tier": faq["action_tier"],
        "source": faq.get("source"),
        "source_ref": faq.get("source_ref"),
        "val": faq["validation_status"],
    })


def sql_pub_guard(tbl: str) -> str:
    return (
        f"publication_status = CASE "
        f"WHEN public.{tbl}.content_hash IS DISTINCT FROM EXCLUDED.content_hash "
        f"AND public.{tbl}.publication_status = 'approved_published' THEN 'pending_clinical_approval' "
        f"ELSE public.{tbl}.publication_status END, "
        f"approved_by = CASE "
        f"WHEN public.{tbl}.content_hash IS DISTINCT FROM EXCLUDED.content_hash "
        f"AND public.{tbl}.publication_status = 'approved_published' THEN NULL "
        f"ELSE public.{tbl}.approved_by END, "
        f"approved_at = CASE "
        f"WHEN public.{tbl}.content_hash IS DISTINCT FROM EXCLUDED.content_hash "
        f"AND public.{tbl}.publication_status = 'approved_published' THEN NULL "
        f"ELSE public.{tbl}.approved_at END, "
        f"content_hash = EXCLUDED.content_hash"
    )


def derive_context_predicate(cr: dict) -> dict:
    spec = CONTEXT_PREDICATE_MAP.get(cr["condition_key"], {})
    metric = cr.get("rule_metric") or spec.get("metric") or "manual_key"
    op = cr.get("rule_operator") or spec.get("op") or "manual_key"
    min_val = cr.get("rule_min_value") if cr.get("rule_min_value") is not None else spec.get("min")
    max_val = cr.get("rule_max_value") if cr.get("rule_max_value") is not None else spec.get("max")
    flags = list(cr.get("match_clinical_flags") or spec.get("flags") or [])
    allergy = list(cr.get("match_allergy_classes") or spec.get("allergy") or [])
    cie10 = list(cr.get("cie10_codes") or spec.get("cie10") or [])
    snomed = list(cr.get("snomed_concept_ids") or [])
    return {
        "rule_metric": metric,
        "rule_operator": op,
        "rule_min_value": min_val,
        "rule_max_value": max_val,
        "match_clinical_flags": flags,
        "match_allergy_classes": allergy,
        "cie10_codes": cie10,
        "snomed_concept_ids": snomed,
    }


def check_unique_ids(rows: list[dict], label: str, errors: list[str]) -> set[str]:
    counts = Counter(r.get("id") for r in rows)
    for k, v in counts.items():
        if not k:
            errors.append(f"[{label}] Empty id detected")
        elif v > 1:
            errors.append(f"[{label}] Duplicate id detected: {k} ({v}x)")
    return set(counts.keys())


VALID_PUBLICATION_STATUSES = {
    "draft_extracted",
    "pending_clinical_approval",
    "approved_published",
    "archived",
}
SEED_PUBLICATION_STATUS = "pending_clinical_approval"


def _check_pub_status(row: dict, label: str, errors: list[str]) -> None:
    pub = row.get("publication_status")
    if pub is not None and pub not in VALID_PUBLICATION_STATUSES:
        errors.append(
            f"[{label}:{row.get('id', '?')}] Invalid publication_status {pub}"
        )
    elif pub is not None and pub != SEED_PUBLICATION_STATUS:
        errors.append(
            f"[{label}:{row.get('id', '?')}] Seed publication_status must be '{SEED_PUBLICATION_STATUS}', got {pub}"
        )


def _validate_patient_faq(faq_rows: list[dict], ingredient_ids: set[str], errors: list[str]) -> None:
    """Validate schema, bilingual coverage, tier values, and source attribution on FAQ rows."""
    _ = check_unique_ids(faq_rows, "patient_faq", errors)
    seen_pairs: set[tuple[str, str]] = set()
    for faq in faq_rows:
        fid = faq.get("id", "?")
        drug_id = faq.get("drug_id")
        qkey = faq.get("question_key")
        tier = faq.get("action_tier")
        src = faq.get("source")
        src_ref = faq.get("source_ref")
        ans_es = faq.get("answer_es")
        ans_pt = faq.get("answer_pt")

        if drug_id not in ingredient_ids:
            errors.append(f"[patient_faq:{fid}] Invalid drug_id {drug_id}")
        if qkey not in VALID_FAQ_QUESTION_KEYS:
            errors.append(f"[patient_faq:{fid}] Invalid question_key {qkey}")
        if tier not in VALID_FAQ_TIERS:
            errors.append(f"[patient_faq:{fid}] Invalid action_tier {tier}")
        if faq.get("validation_status") not in VALID_VALIDATION_STATUS_NO_STUB:
            errors.append(f"[patient_faq:{fid}] Invalid validation_status {faq.get('validation_status')}")
        _check_pub_status(faq, "patient_faq", errors)
        if faq.get("publication_status") != SEED_PUBLICATION_STATUS:
            errors.append(f"[patient_faq:{fid}] Seed publication_status must be {SEED_PUBLICATION_STATUS}")

        for req in ("question_es", "question_pt"):
            if not str(faq.get(req, "")).strip():
                errors.append(f"[patient_faq:{fid}] Empty required field {req}")

        pair = (str(drug_id), str(qkey))
        if pair in seen_pairs:
            errors.append(f"[patient_faq:{fid}] Duplicate FAQ pair {pair}")
        seen_pairs.add(pair)

        if src is not None and src not in VALID_FAQ_SOURCES:
            errors.append(f"[patient_faq:{fid}] Invalid source {src}")

        if tier == "no_data":
            if ans_es is not None or ans_pt is not None:
                errors.append(f"[patient_faq:{fid}] no_data FAQ row must keep answer_es and answer_pt NULL")
        elif tier in VALID_FAQ_TIERS:
            if not str(ans_es or "").strip() or not str(ans_pt or "").strip():
                errors.append(f"[patient_faq:{fid}] Non-empty answer_es and answer_pt required for tier {tier}")
            if not str(src or "").strip() or not str(src_ref or "").strip():
                errors.append(f"[patient_faq:{fid}] Non-empty source and source_ref required for tier {tier}")


def validate_records(
    inventory: dict,
    families: list[dict],
    ingredients: list[dict],
    interactions: list[dict],
    context_rules: list[dict],
    adrs: list[dict],
    alternatives: list[dict],
    presentations: list[dict],
    patient_faq: list[dict] | None = None,
) -> list[str]:
    errors: list[str] = []
    units = inventory.get("units", [])
    unit_ids = check_unique_ids(units, "chapters", errors)
    for u in units:
        if u.get("status") not in VALID_CHAPTER_STATUS:
            errors.append(f"[chapters:{u.get('id', '?')}] Invalid status {u.get('status')}")
        if u.get("guardia_wave") not in VALID_GUARDIA_WAVE:
            errors.append(f"[chapters:{u.get('id', '?')}] Invalid guardia_wave {u.get('guardia_wave')}")
        _check_pub_status(u, "chapters", errors)
        if not isinstance(u.get("pdf_page_start"), int) or u["pdf_page_start"] < 1:
            errors.append(f"[chapters:{u.get('id', '?')}] Invalid pdf_page_start {u.get('pdf_page_start')}")
        elif not isinstance(u.get("pdf_page_end"), int) or u["pdf_page_end"] < u["pdf_page_start"]:
            errors.append(f"[chapters:{u.get('id', '?')}] Invalid pdf_page_end {u.get('pdf_page_end')}")

    family_ids = check_unique_ids(families, "families", errors)
    ingredient_ids = check_unique_ids(ingredients, "active_ingredients", errors)
    _ = check_unique_ids(interactions, "interactions", errors)
    _ = check_unique_ids(context_rules, "patient_context_rules", errors)
    _ = check_unique_ids(adrs, "adverse_reactions", errors)
    _ = check_unique_ids(alternatives, "therapeutic_alternatives", errors)
    _ = check_unique_ids(presentations, "presentations", errors)

    inn_counts = Counter(r["inn_es"].strip().lower() for r in ingredients)
    for k, v in inn_counts.items():
        if v > 1:
            errors.append(f"[active_ingredients] Duplicate inn_es: {k} ({v}x)")

    for f in families:
        _check_pub_status(f, "families", errors)
        if f["source_chapter_id"] not in unit_ids:
            errors.append(f"[families:{f['id']}] Invalid source_chapter_id {f['source_chapter_id']}")
        if f.get("parent_family_id") and f["parent_family_id"] not in family_ids:
            errors.append(f"[families:{f['id']}] Invalid parent_family_id {f['parent_family_id']}")
        fam_domain = f.get("clinical_domain") or FAMILY_DOMAIN_MAP.get(f["id"])
        if fam_domain not in VALID_CLINICAL_DOMAINS:
            errors.append(f"[families:{f['id']}] Invalid or unmapped clinical_domain {fam_domain}")
        if f.get("validation_status") not in VALID_VALIDATION_STATUS_WITH_STUB:
            errors.append(f"[families:{f['id']}] Invalid validation_status {f.get('validation_status')}")
        if f.get("evidence_level") not in VALID_EVIDENCE:
            errors.append(f"[families:{f['id']}] Invalid evidence_level {f.get('evidence_level')}")
        if not f.get("source_pages") or not f.get("bibliographic_ref"):
            errors.append(f"[families:{f['id']}] Missing source_pages or bibliographic_ref")

    family_domain_by_id = {
        f["id"]: (f.get("clinical_domain") or FAMILY_DOMAIN_MAP.get(f["id"], "general"))
        for f in families
    }

    for d in ingredients:
        _check_pub_status(d, "ingredients", errors)
        if d["primary_chapter_id"] not in unit_ids:
            errors.append(f"[ingredients:{d['id']}] Invalid primary_chapter_id {d['primary_chapter_id']}")
        if d.get("family_id") and d["family_id"] not in family_ids:
            errors.append(f"[ingredients:{d['id']}] Invalid family_id {d['family_id']}")
        pk_fams = d.get("pk_classifier_families")
        if pk_fams is not None:
            if not isinstance(pk_fams, list) or any(not isinstance(x, str) or not x.strip() for x in pk_fams):
                errors.append(f"[ingredients:{d['id']}] pk_classifier_families must be a list of non-empty family IDs")
            else:
                for pfid in pk_fams:
                    if pfid not in family_ids:
                        errors.append(f"[ingredients:{d['id']}] Invalid pk_classifier_family {pfid}")
                    elif family_domain_by_id.get(pfid) != "pk_classifier":
                        errors.append(f"[ingredients:{d['id']}] pk_classifier_family {pfid} must have clinical_domain='pk_classifier'")
        if d.get("monograph_status") not in VALID_MONOGRAPH_STATUS:
            errors.append(f"[ingredients:{d['id']}] Invalid monograph_status {d.get('monograph_status')}")
        if d.get("guardia_priority") not in VALID_GUARDIA_PRIORITY:
            errors.append(f"[ingredients:{d['id']}] Invalid guardia_priority {d.get('guardia_priority')}")
        if d.get("validation_status") not in VALID_VALIDATION_STATUS_WITH_STUB:
            errors.append(f"[ingredients:{d['id']}] Invalid validation_status {d.get('validation_status')}")
        is_stub = d.get("monograph_status") == "stub_from_cross_reference"
        is_trigger = d.get("monograph_status") == "interaction_trigger"
        if is_stub and d.get("validation_status") != "cross_ref_stub":
            errors.append(f"[ingredients:{d['id']}] Stub monograph must have validation_status='cross_ref_stub'")
        if not is_stub and d.get("validation_status") == "cross_ref_stub":
            errors.append(f"[ingredients:{d['id']}] Validated/extracted monograph cannot have validation_status='cross_ref_stub'")
        if is_stub and (d.get("guardia_adult_dosing") or "").strip():
            errors.append(f"[ingredients:{d['id']}] Stub monograph must not define guardia_adult_dosing")
        if is_trigger:
            if d.get("validation_status") != "validated":
                errors.append(f"[ingredients:{d['id']}] interaction_trigger must have validation_status='validated'")
            if (d.get("guardia_adult_dosing") or "").strip():
                errors.append(f"[ingredients:{d['id']}] interaction_trigger must not define guardia_adult_dosing")
            if d.get("dosing_source") is not None:
                errors.append(f"[ingredients:{d['id']}] interaction_trigger must keep dosing_source NULL")
        if d.get("monograph_status") == "validated_monograph" and d.get("validation_status") == "validated":
            for req in (
                "inn_es", "inn_en", "category", "mechanism_of_action",
                "metabolism_pathway", "elimination_route", "renal_adjustment_summary",
                "hepatic_adjustment_summary", "pregnancy_lactation_summary",
            ):
                val_txt = str(d.get(req) or "").strip()
                if not val_txt:
                    errors.append(f"[ingredients:{d['id']}] Empty required monograph field {req}")
                elif "pendiente de extracc" in val_txt.lower():
                    errors.append(f"[ingredients:{d['id']}] Placeholder text retained in {req}")
            if not (d.get("guardia_clinical_indications") or []):
                errors.append(f"[ingredients:{d['id']}] Empty guardia_clinical_indications on validated monograph")
        has_dose = bool((d.get("guardia_adult_dosing") or "").strip())
        dsrc = d.get("dosing_source")
        if has_dose:
            eff_dsrc = dsrc or "Goodman 14e"
            if eff_dsrc not in VALID_DOSING_SOURCES:
                errors.append(f"[ingredients:{d['id']}] Invalid dosing_source {eff_dsrc}")
        elif dsrc is not None:
            errors.append(f"[ingredients:{d['id']}] dosing_source must be NULL when guardia_adult_dosing is empty")
        if d.get("evidence_level") not in VALID_EVIDENCE:
            errors.append(f"[ingredients:{d['id']}] Invalid evidence_level {d.get('evidence_level')}")
        if not d.get("source_pages") or not d.get("bibliographic_ref"):
            errors.append(f"[ingredients:{d['id']}] Missing source_pages or bibliographic_ref")

    seen_pairs: set[tuple[str, str, str]] = set()
    for it in interactions:
        _check_pub_status(it, "interactions", errors)
        if it["source_chapter_id"] not in unit_ids:
            errors.append(f"[interactions:{it['id']}] Invalid source_chapter_id")
        if it["drug_a_id"] not in ingredient_ids:
            errors.append(f"[interactions:{it['id']}] Missing drug_a_id {it['drug_a_id']}")
        if it.get("target_type") not in VALID_TARGET_TYPE:
            errors.append(f"[interactions:{it['id']}] Invalid target_type {it.get('target_type')}")
            pair = ("", "", "")
        elif it["target_type"] == "drug":
            if it.get("target_drug_id") not in ingredient_ids or it.get("target_family_id") is not None:
                errors.append(f"[interactions:{it['id']}] Invalid drug target")
            if it["drug_a_id"] == it.get("target_drug_id"):
                errors.append(f"[interactions:{it['id']}] Self-interaction drug_a_id == target_drug_id")
            t_key = it["target_drug_id"]
            pair = tuple(sorted([it["drug_a_id"], t_key])) + (it["interaction_type"],)
        elif it["target_type"] == "family":
            if it.get("target_family_id") not in family_ids or it.get("target_drug_id") is not None:
                errors.append(f"[interactions:{it['id']}] Invalid family target")
            t_key = it["target_family_id"]
            pair = (it["drug_a_id"], t_key, it["interaction_type"])
        else:
            errors.append(f"[interactions:{it['id']}] Invalid target_type {it['target_type']}")
            pair = ("", "", "")
        if pair in seen_pairs:
            errors.append(f"[interactions:{it['id']}] Duplicate semantic interaction pair {pair}")
        seen_pairs.add(pair)

        if it.get("severity_tier") not in VALID_SEVERITY_INT:
            errors.append(f"[interactions:{it['id']}] Invalid severity_tier {it.get('severity_tier')}")
        if it.get("interaction_type") not in VALID_INT_TYPE:
            errors.append(f"[interactions:{it['id']}] Invalid interaction_type {it.get('interaction_type')}")
        if it.get("evidence_level") not in VALID_EVIDENCE:
            errors.append(f"[interactions:{it['id']}] Invalid evidence_level {it.get('evidence_level')}")
        if it.get("validation_status") not in VALID_VALIDATION_STATUS_NO_STUB:
            errors.append(f"[interactions:{it['id']}] Invalid validation_status {it.get('validation_status')}")
        for req in ("clinical_consequence", "action_now", "monitoring_required", "mechanism", "source_pages", "bibliographic_ref"):
            if not str(it.get(req, "")).strip():
                errors.append(f"[interactions:{it['id']}] Empty required field {req}")

    seen_ctx: set[tuple[str, str, str]] = set()
    for cr in context_rules:
        _check_pub_status(cr, "context", errors)
        if cr["source_chapter_id"] not in unit_ids:
            errors.append(f"[context:{cr['id']}] Invalid source_chapter_id")
        if cr.get("applies_to_type") not in VALID_APPLIES_TO:
            errors.append(f"[context:{cr['id']}] Invalid applies_to_type {cr.get('applies_to_type')}")
            tgt = ""
        elif cr["applies_to_type"] == "drug":
            if cr.get("drug_id") not in ingredient_ids or cr.get("family_id") is not None:
                errors.append(f"[context:{cr['id']}] Invalid drug target")
            tgt = cr["drug_id"]
        else:
            if cr.get("family_id") not in family_ids or cr.get("drug_id") is not None:
                errors.append(f"[context:{cr['id']}] Invalid family target")
            tgt = cr["family_id"]
        ck = (tgt, cr["context_domain"], cr["condition_key"])
        if ck in seen_ctx:
            errors.append(f"[context:{cr['id']}] Duplicate context rule {ck}")
        seen_ctx.add(ck)

        if cr.get("context_domain") not in VALID_CONTEXT_DOMAINS:
            errors.append(f"[context:{cr['id']}] Invalid context_domain {cr.get('context_domain')}")
        pred_chk = derive_context_predicate(cr)
        if pred_chk["rule_metric"] not in VALID_RULE_METRICS:
            errors.append(f"[context:{cr['id']}] Invalid rule_metric {pred_chk['rule_metric']}")
        if pred_chk["rule_operator"] not in VALID_RULE_OPERATORS:
            errors.append(f"[context:{cr['id']}] Invalid rule_operator {pred_chk['rule_operator']}")
        if cr.get("severity_tier") not in VALID_SEVERITY_CTX:
            errors.append(f"[context:{cr['id']}] Invalid severity_tier {cr.get('severity_tier')}")
        if cr.get("evidence_level") not in VALID_EVIDENCE:
            errors.append(f"[context:{cr['id']}] Invalid evidence_level")
        if cr.get("validation_status") not in VALID_VALIDATION_STATUS_NO_STUB:
            errors.append(f"[context:{cr['id']}] Invalid validation_status {cr.get('validation_status')}")
        if cr.get("context_domain") == "allergy_cross_reactivity" and not str(cr.get("cross_reactivity_evidence", "")).strip():
            errors.append(f"[context:{cr['id']}] Missing cross_reactivity_evidence for allergy rule")
        if not str(cr.get("threshold_spec", "")).strip():
            errors.append(f"[context:{cr['id']}] Missing threshold_spec (use explicit 'threshold_not_specified_in_source' if absent)")

    for adr in adrs:
        _check_pub_status(adr, "adr", errors)
        if adr["source_chapter_id"] not in unit_ids:
            errors.append(f"[adr:{adr['id']}] Invalid source_chapter_id")
        if adr.get("applies_to_type") not in VALID_APPLIES_TO:
            errors.append(f"[adr:{adr['id']}] Invalid applies_to_type {adr.get('applies_to_type')}")
        elif adr["applies_to_type"] == "drug" and (adr.get("drug_id") not in ingredient_ids or adr.get("family_id") is not None):
            errors.append(f"[adr:{adr['id']}] Invalid drug target")
        elif adr["applies_to_type"] == "family" and (adr.get("family_id") not in family_ids or adr.get("drug_id") is not None):
            errors.append(f"[adr:{adr['id']}] Invalid family target")
        if adr.get("guardia_alert_tier") not in VALID_ADR_TIER:
            errors.append(f"[adr:{adr['id']}] Invalid guardia_alert_tier {adr.get('guardia_alert_tier')}")
        if adr.get("evidence_level") not in VALID_EVIDENCE:
            errors.append(f"[adr:{adr['id']}] Invalid evidence_level")
        if adr.get("validation_status") not in VALID_VALIDATION_STATUS_NO_STUB:
            errors.append(f"[adr:{adr['id']}] Invalid validation_status {adr.get('validation_status')}")

    seen_alt: set[tuple[str, str, str]] = set()
    for alt in alternatives:
        _check_pub_status(alt, "alt", errors)
        if alt["source_chapter_id"] not in unit_ids:
            errors.append(f"[alt:{alt['id']}] Invalid source_chapter_id")
        if alt["problematic_drug_id"] not in ingredient_ids or alt["alternative_drug_id"] not in ingredient_ids:
            errors.append(f"[alt:{alt['id']}] Invalid drug FK")
        if alt["problematic_drug_id"] == alt["alternative_drug_id"]:
            errors.append(f"[alt:{alt['id']}] problematic_drug_id equals alternative_drug_id")
        ak = (alt["problematic_drug_id"], alt["blocking_scenario_key"], alt["alternative_drug_id"])
        if ak in seen_alt:
            errors.append(f"[alt:{alt['id']}] Duplicate alternative mapping {ak}")
        seen_alt.add(ak)
        if alt.get("cross_reactivity_status") not in VALID_CROSS_RX:
            errors.append(f"[alt:{alt['id']}] Invalid cross_reactivity_status")
        if alt.get("evidence_level") not in VALID_EVIDENCE:
            errors.append(f"[alt:{alt['id']}] Invalid evidence_level")
        if alt.get("validation_status") not in VALID_VALIDATION_STATUS_NO_STUB:
            errors.append(f"[alt:{alt['id']}] Invalid validation_status {alt.get('validation_status')}")
        for req in ("clinical_justification", "metabolic_or_safety_advantage", "residual_risks_and_limits", "source_pages", "bibliographic_ref"):
            if not str(alt.get(req, "")).strip():
                errors.append(f"[alt:{alt['id']}] Missing required field {req}")

    seen_pres_nat: set[tuple[str, str, str, str | None]] = set()
    for pres in presentations:
        pid = pres.get("id", "?")
        if pres.get("drug_id") not in ingredient_ids:
            errors.append(f"[pres:{pid}] Invalid drug_id {pres.get('drug_id')}")
        country = pres.get("country")
        if country not in VALID_PRESENTATION_COUNTRIES:
            errors.append(f"[pres:{pid}] Invalid country {country}")
        if pres.get("validation_status") not in VALID_VALIDATION_STATUS_NO_STUB:
            errors.append(f"[pres:{pid}] Invalid validation_status {pres.get('validation_status')}")
        _check_pub_status(pres, "pres", errors)
        if pres.get("publication_status") != SEED_PUBLICATION_STATUS:
            errors.append(f"[pres:{pid}] Seed publication_status must be {SEED_PUBLICATION_STATUS}")
        for req in ("brand_name", "form", "presentation_raw", "registration", "source", "source_url"):
            if not str(pres.get(req, "")).strip():
                errors.append(f"[pres:{pid}] Empty required field {req}")
        nat_key = (str(pres.get("drug_id")), str(country), str(pres.get("registration")), pres.get("package_code"))
        if nat_key in seen_pres_nat:
            errors.append(f"[pres:{pid}] Duplicate presentation natural key {nat_key}")
        seen_pres_nat.add(nat_key)
        if country == "BR":
            if not re.fullmatch(r"\d{9}", str(pres.get("registration", ""))):
                errors.append(f"[pres:{pid}] BR registration must be 9 digits: {pres.get('registration')}")
            if pres.get("package_code") and not re.fullmatch(r"\d{15}", str(pres.get("package_code"))):
                errors.append(f"[pres:{pid}] BR package_code must be 15 digits: {pres.get('package_code')}")
            if pres.get("price_currency") != "BRL":
                errors.append(f"[pres:{pid}] BR presentation price_currency must be BRL")
            if pres.get("source") != "medicamentos.api.br" or not str(pres.get("source_url", "")).startswith("https://medicamentos.api.br/api/v1/medicamentos/"):
                errors.append(f"[pres:{pid}] Unexpected BR source metadata")
        elif pres.get("price_currency") is not None and pres.get("price_currency") not in VALID_PRICE_CURRENCIES:
            errors.append(f"[pres:{pid}] Invalid price_currency {pres.get('price_currency')}")
        for price_col in ("price_pf", "price_pmc", "price_pmvg"):
            pv = pres.get(price_col)
            if pv is not None and (not isinstance(pv, (int, float)) or pv < 0):
                errors.append(f"[pres:{pid}] Invalid {price_col}: {pv}")
        for ean in pres.get("ean_codes") or []:
            if not re.fullmatch(r"\d{8,14}", str(ean)):
                errors.append(f"[pres:{pid}] Invalid EAN code {ean}")
    _validate_patient_faq(patient_faq or [], ingredient_ids, errors)
    return errors


def _make_baseline_fixture() -> dict:
    chapter = {
        "id": "CH-30", "chapter_number": 30, "is_appendix": False,
        "title": "Test", "pdf_page_start": 1082, "pdf_page_end": 1123,
        "page_count": 42, "guardia_wave": "wave_1_guardia_critical",
        "guardia_domains": ["cardio"], "status": "in_progress",
        "drugs_extracted": 1, "interactions_count": 0,
        "context_rules_count": 0, "adverse_rx_count": 0, "alternatives_count": 0,
        "bibliographic_ref": "GG14 CH-30",
    }
    family = {
        "id": "FAM-TEST", "name_es": "Familia Test", "parent_family_id": None,
        "source_chapter_id": "CH-30", "source_pages": "p. 1082",
        "category": "Test", "clinical_domain": "cardiovascular",
        "mechanism_of_action": "MOA", "class_guardia_alerts": ["alert"],
        "cross_reactivity_notes": "none", "evidence_level": "clinical",
        "bibliographic_ref": "GG14 CH-30", "validation_status": "validated",
    }
    drug_a = {
        "id": "DRG-TEST-A", "inn_es": "Fármaco A", "inn_en": "Drug A",
        "dcb_pt": None, "synonyms": [], "family_id": "FAM-TEST",
        "category": "Cat", "primary_chapter_id": "CH-30", "source_pages": "p. 1082",
        "monograph_status": "validated_monograph", "guardia_priority": "high",
        "guardia_clinical_indications": ["HTA"], "mechanism_of_action": "MOA",
        "metabolism_pathway": "CYP", "elimination_route": "Renal",
        "guardia_adult_dosing": "10 mg VO c/24h", "dosing_source": "Goodman 14e",
        "renal_adjustment_summary": "Ajustar", "hepatic_adjustment_summary": "No",
        "pregnancy_lactation_summary": "Contraindicado", "evidence_level": "clinical",
        "bibliographic_ref": "GG14 CH-30", "validation_status": "validated",
    }
    drug_b = {**drug_a, "id": "DRG-TEST-B", "inn_es": "Fármaco B", "inn_en": "Drug B"}
    return {
        "inventory": {"units": [chapter]},
        "families": [family],
        "ingredients": [drug_a, drug_b],
        "interactions": [{
            "id": "INT-TEST-1", "source_chapter_id": "CH-30", "source_pages": "p. 1083",
            "source_section": "Sec", "drug_a_id": "DRG-TEST-A", "target_type": "drug",
            "target_drug_id": "DRG-TEST-B", "target_family_id": None,
            "interaction_type": "pharmacokinetic", "severity_tier": "minor",
            "clinical_consequence": "cons", "onset_window": "days_weeks",
            "action_now": "act", "monitoring_required": "mon",
            "mechanism": "mech", "evidence_level": "clinical",
            "bibliographic_ref": "GG14", "validation_status": "validated",
        }],
        "context_rules": [{
            "id": "CTX-TEST-1", "source_chapter_id": "CH-30", "source_pages": "p. 1083",
            "source_section": "Sec", "applies_to_type": "drug",
            "drug_id": "DRG-TEST-A", "family_id": None,
            "context_domain": "age_pediatric", "condition_key": "age_pediatric_test",
            "condition_label_es": "Pediatría", "threshold_spec": "<18 años",
            "rule_metric": "age_years", "rule_operator": "<",
            "severity_tier": "precaution", "clinical_consequence": "cons",
            "mechanism": "mech", "dose_adjustment_rule": "adj",
            "action_now": "act", "monitoring_required": "mon",
            "evidence_level": "clinical", "bibliographic_ref": "GG14",
            "validation_status": "validated",
        }],
        "adrs": [{
            "id": "ADR-TEST-1", "source_chapter_id": "CH-30", "source_pages": "p. 1084",
            "applies_to_type": "drug", "drug_id": "DRG-TEST-A", "family_id": None,
            "organ_system": "Renal", "reaction_name_es": "Tos",
            "guardia_alert_tier": "common_manageable",
            "clinical_presentation": "pres", "mechanism": "mech",
            "action_now": "act", "evidence_level": "clinical",
            "bibliographic_ref": "GG14", "validation_status": "validated",
        }],
        "alternatives": [{
            "id": "ALT-TEST-1", "source_chapter_id": "CH-30", "source_pages": "p. 1085",
            "problematic_drug_id": "DRG-TEST-A", "blocking_scenario_key": "cough",
            "blocking_scenario_es": "Tos", "alternative_drug_id": "DRG-TEST-B",
            "clinical_justification": "just", "metabolic_or_safety_advantage": "adv",
            "cross_reactivity_status": "not_applicable_non_allergic",
            "residual_risks_and_limits": "lim", "evidence_level": "clinical",
            "bibliographic_ref": "GG14", "validation_status": "validated",
        }],
        "presentations": [],
        "patient_faq": [
            {
                "id": "FAQ-DRG-TEST-A-alcohol",
                "drug_id": "DRG-TEST-A",
                "question_key": "alcohol",
                "question_es": "¿Puedo tomar alcohol con este fármaco?",
                "question_pt": "Posso tomar álcool com este medicamento?",
                "answer_es": "Evitá el alcohol durante el tratamiento.",
                "answer_pt": "Evite álcool durante o tratamento.",
                "action_tier": "caution",
                "source": "FDA label",
                "source_ref": "FDA label: Test (setid 00000000-0000-0000-0000-000000000001)",
                "validation_status": "extracted_pending_review",
                "publication_status": "pending_clinical_approval",
            },
            {
                "id": "FAQ-DRG-TEST-A-driving",
                "drug_id": "DRG-TEST-A",
                "question_key": "driving",
                "question_es": "¿Puedo manejar u operar máquinas?",
                "question_pt": "Posso dirigir ou operar máquinas?",
                "answer_es": None,
                "answer_pt": None,
                "action_tier": "no_data",
                "source": "FDA label",
                "source_ref": "FDA label: Test (setid 00000000-0000-0000-0000-000000000001)",
                "validation_status": "extracted_pending_review",
                "publication_status": "pending_clinical_approval",
            },
        ],
    }


def run_negative_schema_tests() -> list[str]:
    """Verify validate_records rejects every invalid schema enum/status/guard."""
    import copy

    base = _make_baseline_fixture()
    baseline_errs = validate_records(**base)
    if baseline_errs:
        return [f"Baseline positive fixture failed unexpectedly: {baseline_errs}"]

    failures: list[str] = []

    def _expect_rejected(name: str, mutator, expected_substr: str) -> None:
        fx = copy.deepcopy(base)
        mutator(fx)
        errs = validate_records(**fx)
        if not any(expected_substr in e for e in errs):
            failures.append(f"[{name}] expected rejection containing {expected_substr!r}, got {errs}")

    # Traps highlighted post-PR #1020 and strict schema CHECK constraints
    _expect_rejected("ctx_domain_pediatric", lambda x: x["context_rules"][0].__setitem__("context_domain", "pediatric"), "Invalid context_domain pediatric")
    _expect_rejected("ctx_domain_elderly", lambda x: x["context_rules"][0].__setitem__("context_domain", "elderly"), "Invalid context_domain elderly")
    _expect_rejected("ctx_severity_minor", lambda x: x["context_rules"][0].__setitem__("severity_tier", "minor"), "Invalid severity_tier minor")
    _expect_rejected("int_severity_precaution", lambda x: x["interactions"][0].__setitem__("severity_tier", "precaution"), "Invalid severity_tier precaution")
    _expect_rejected("int_stub_status", lambda x: x["interactions"][0].__setitem__("validation_status", "cross_ref_stub"), "Invalid validation_status cross_ref_stub")
    _expect_rejected("ctx_stub_status", lambda x: x["context_rules"][0].__setitem__("validation_status", "cross_ref_stub"), "Invalid validation_status cross_ref_stub")
    _expect_rejected("adr_stub_status", lambda x: x["adrs"][0].__setitem__("validation_status", "cross_ref_stub"), "Invalid validation_status cross_ref_stub")
    _expect_rejected("alt_stub_status", lambda x: x["alternatives"][0].__setitem__("validation_status", "cross_ref_stub"), "Invalid validation_status cross_ref_stub")
    _expect_rejected("ctx_rule_metric", lambda x: x["context_rules"][0].__setitem__("rule_metric", "gfr_approx"), "Invalid rule_metric gfr_approx")
    _expect_rejected("ctx_rule_operator", lambda x: x["context_rules"][0].__setitem__("rule_operator", "~="), "Invalid rule_operator ~=")
    _expect_rejected("stub_validated_mismatch", lambda x: (x["ingredients"][0].__setitem__("monograph_status", "stub_from_cross_reference"), x["ingredients"][0].__setitem__("guardia_adult_dosing", None)), "Stub monograph must have validation_status='cross_ref_stub'")
    _expect_rejected("stub_with_dosing", lambda x: (x["ingredients"][0].__setitem__("monograph_status", "stub_from_cross_reference"), x["ingredients"][0].__setitem__("validation_status", "cross_ref_stub")), "Stub monograph must not define guardia_adult_dosing")
    _expect_rejected("monograph_with_stub_val", lambda x: x["ingredients"][0].__setitem__("validation_status", "cross_ref_stub"), "cannot have validation_status='cross_ref_stub'")
    _expect_rejected("trigger_with_dosing", lambda x: x["ingredients"][0].__setitem__("monograph_status", "interaction_trigger"), "interaction_trigger must not define guardia_adult_dosing")
    _expect_rejected("pk_classifier_unknown", lambda x: x["ingredients"][0].__setitem__("pk_classifier_families", ["FAM-MISSING"]), "Invalid pk_classifier_family FAM-MISSING")
    _expect_rejected("pk_classifier_non_pk", lambda x: x["ingredients"][0].__setitem__("pk_classifier_families", ["FAM-TEST"]), "must have clinical_domain='pk_classifier'")
    _expect_rejected("ing_bad_dosing_source", lambda x: x["ingredients"][0].__setitem__("dosing_source", "Medscape"), "Invalid dosing_source Medscape")
    _expect_rejected("ing_null_dose_with_source", lambda x: x["ingredients"][0].__setitem__("guardia_adult_dosing", None), "dosing_source must be NULL")
    _expect_rejected("ing_bad_priority", lambda x: x["ingredients"][0].__setitem__("guardia_priority", "urgent"), "Invalid guardia_priority urgent")
    _expect_rejected("fam_bad_domain", lambda x: x["families"][0].__setitem__("clinical_domain", "pediatrics"), "Invalid or unmapped clinical_domain pediatrics")
    _expect_rejected("adr_bad_tier", lambda x: x["adrs"][0].__setitem__("guardia_alert_tier", "minor"), "Invalid guardia_alert_tier minor")
    _expect_rejected("alt_bad_cross_rx", lambda x: x["alternatives"][0].__setitem__("cross_reactivity_status", "safe"), "Invalid cross_reactivity_status")
    _expect_rejected("ch_bad_status", lambda x: x["inventory"]["units"][0].__setitem__("status", "done"), "Invalid status done")
    _expect_rejected("ch_bad_wave", lambda x: x["inventory"]["units"][0].__setitem__("guardia_wave", "wave_9"), "Invalid guardia_wave wave_9")
    _expect_rejected("bad_evidence_level", lambda x: x["ingredients"][0].__setitem__("evidence_level", "anecdotal"), "Invalid evidence_level anecdotal")
    _expect_rejected("approved_in_seed_ing", lambda x: x["ingredients"][0].__setitem__("publication_status", "approved_published"), "Seed publication_status must be 'pending_clinical_approval'")
    _expect_rejected("approved_in_seed_ctx", lambda x: x["context_rules"][0].__setitem__("publication_status", "approved_published"), "Seed publication_status must be 'pending_clinical_approval'")
    _expect_rejected("publication_status_outside_enum", lambda x: x["ingredients"][0].__setitem__("publication_status", "published_unverified"), "Invalid publication_status published_unverified")
    _expect_rejected("removed_pending_validation_status", lambda x: x["ingredients"][0].__setitem__("publication_status", "published_pending_validation"), "Invalid publication_status published_pending_validation")
    _expect_rejected("faq_bad_tier", lambda x: x["patient_faq"][0].__setitem__("action_tier", "maybe"), "Invalid action_tier maybe")
    _expect_rejected("faq_bad_key", lambda x: x["patient_faq"][0].__setitem__("question_key", "coffee"), "Invalid question_key coffee")
    _expect_rejected("faq_bad_drug", lambda x: x["patient_faq"][0].__setitem__("drug_id", "DRG-MISSING"), "Invalid drug_id DRG-MISSING")
    _expect_rejected("faq_missing_source", lambda x: x["patient_faq"][0].__setitem__("source", None), "Non-empty source and source_ref required")
    _expect_rejected("faq_missing_source_ref", lambda x: x["patient_faq"][0].__setitem__("source_ref", "  "), "Non-empty source and source_ref required")
    _expect_rejected("faq_bad_source", lambda x: x["patient_faq"][0].__setitem__("source", "Wikipedia"), "Invalid source Wikipedia")
    _expect_rejected("faq_missing_pt", lambda x: x["patient_faq"][0].__setitem__("answer_pt", None), "Non-empty answer_es and answer_pt required")
    _expect_rejected("faq_no_data_non_null", lambda x: x["patient_faq"][1].__setitem__("answer_es", "algo"), "no_data FAQ row must keep answer_es and answer_pt NULL")
    _expect_rejected("faq_approved_in_seed", lambda x: x["patient_faq"][0].__setitem__("publication_status", "approved_published"), "Seed publication_status must be pending_clinical_approval")
    return failures


def validate_and_export() -> int:
    neg_failures = run_negative_schema_tests()
    if neg_failures:
        print(f"NEGATIVE SCHEMA TESTS FAILED ({len(neg_failures)} failures):")
        for f in neg_failures:
            print("  -", f)
        return 1

    inventory = load_json(INVENTORY_JSON, {})
    units = inventory.get("units", [])
    families = load_json(TABLES_DIR / "families.json", [])
    ingredients = load_json(TABLES_DIR / "active_ingredients.json", [])
    interactions = load_json(TABLES_DIR / "interactions.json", [])
    context_rules = load_json(TABLES_DIR / "patient_context_rules.json", [])
    adrs = load_json(TABLES_DIR / "adverse_reactions.json", [])
    alternatives = load_json(TABLES_DIR / "therapeutic_alternatives.json", [])
    presentations = load_json(TABLES_DIR / "presentations.json", [])
    patient_faq = load_json(TABLES_DIR / "patient_faq.json", [])

    errors = validate_records(
        inventory, families, ingredients, interactions,
        context_rules, adrs, alternatives, presentations, patient_faq,
    )

    if errors:
        print(f"VALIDATION FAILED ({len(errors)} errors):")
        for e in errors:
            print("  -", e)
        return 1

    # Recompute exact chapter counts & real coverage (excluding cross-ref stubs)
    for u in units:
        uid = u["id"]
        u["drugs_extracted"] = sum(
            1 for d in ingredients
            if d["primary_chapter_id"] == uid and d["monograph_status"] == "validated_monograph"
        )
        u["interactions_count"] = sum(1 for it in interactions if it["source_chapter_id"] == uid)
        u["context_rules_count"] = sum(1 for cr in context_rules if cr["source_chapter_id"] == uid)
        u["adverse_rx_count"] = sum(1 for adr in adrs if adr["source_chapter_id"] == uid)
        u["alternatives_count"] = sum(1 for alt in alternatives if alt["source_chapter_id"] == uid)

    completed_units = [u for u in units if u["status"] == "completed_validated"]
    total_indexed_pages = sum(u["page_count"] for u in units)
    completed_pages = sum(u["page_count"] for u in completed_units)
    wave_1_units = [u for u in units if u["guardia_wave"] == "wave_1_guardia_critical"]

    inventory["coverage"] = {
        "completed_units": len(completed_units),
        "pending_units": len(units) - len(completed_units),
        "completed_pages": completed_pages,
        "indexed_chapter_pages": total_indexed_pages,
        "unit_coverage_pct": round((len(completed_units) / len(units)) * 100, 2) if units else 0.0,
        "page_coverage_pct": round((completed_pages / total_indexed_pages) * 100, 2) if total_indexed_pages else 0.0,
        "wave_1_completed": sum(1 for u in wave_1_units if u["status"] == "completed_validated"),
        "wave_1_total": len(wave_1_units),
        "validated_monograph_drugs": sum(
            1 for d in ingredients
            if d["monograph_status"] == "validated_monograph" and d["validation_status"] == "validated"
        ),
        "interaction_trigger_drugs": sum(
            1 for d in ingredients
            if d["monograph_status"] == "interaction_trigger" and d["validation_status"] == "validated"
        ),
        "extracted_pending_review_drugs": sum(
            1 for d in ingredients if d["validation_status"] == "extracted_pending_review"
        ),
        "cross_ref_stub_drugs": sum(1 for d in ingredients if d["monograph_status"] == "stub_from_cross_reference"),
        "publication_approved_published": sum(
            1 for d in ingredients
            if (
                d["monograph_status"] == "validated_monograph"
                and d["validation_status"] == "validated"
                and has_actual_adult_dose(d.get("guardia_adult_dosing"))
            ) or (
                d["monograph_status"] == "interaction_trigger"
                and d["validation_status"] == "validated"
            )
        ),
        "publication_pending_no_adult_dosing": sum(
            1 for d in ingredients
            if d["monograph_status"] == "validated_monograph"
            and d["validation_status"] == "validated"
            and not has_actual_adult_dose(d.get("guardia_adult_dosing"))
        ),
        "publication_pending_extracted_review": sum(
            1 for d in ingredients if d["validation_status"] == "extracted_pending_review"
        ),
        "publication_pending_total": sum(
            1 for d in ingredients
            if d["validation_status"] == "extracted_pending_review"
            or (
                d["monograph_status"] == "validated_monograph"
                and d["validation_status"] == "validated"
                and not has_actual_adult_dose(d.get("guardia_adult_dosing"))
            )
        ),
        "publication_appendix_only_pending": sum(
            1 for d in ingredients
            if d["id"] in {"DRG-PRIDOPIDINA", "DRG-DASABUVIR", "DRG-TELAPREVIR"}
        ),
        "publication_curator": "Eduardo Marques",
        "families_count": len(families),
        "interactions_count": len(interactions),
        "patient_context_rules_count": len(context_rules),
        "adverse_reactions_count": len(adrs),
        "therapeutic_alternatives_count": len(alternatives),
        "presentations_count": len(presentations),
        "patient_faq_count": len(patient_faq),
    }
    inventory["validated_at"] = datetime.now(timezone.utc).isoformat()
    INVENTORY_JSON.write_text(json.dumps(inventory, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    # Write human-readable MASTER_INVENTORY.md
    cov = inventory["coverage"]
    md_lines = [
        "# Inventario Maestro — Vademécum Clínico de Guardia (Goodman & Gilman 14ª ed.)",
        "",
        f"- **Última validación:** `{inventory['validated_at']}`",
        f"- **Unidades completadas y validadas:** `{cov['completed_units']} / {len(units)}` (`{cov['unit_coverage_pct']}%`)",
        f"- **Cobertura real por páginas:** `{cov['completed_pages']} / {cov['indexed_chapter_pages']}` págs (`{cov['page_coverage_pct']}%`)",
        f"- **Oleada 1 (Guardia Crítica):** `{cov['wave_1_completed']} / {cov['wave_1_total']}` capítulos",
        f"- **Principios activos:** `{cov['validated_monograph_drugs']}` completos + `{cov['extracted_pending_review_drugs']}` extraídos pendientes de revisión + `{cov['cross_ref_stub_drugs']}` stubs de referencia cruzada",
        f"- **Cobertura de dosis** — `{cov['publication_approved_published']}` registros con dosis adulta cuantificada o clasificados como disparadores de interacción (`{cov['interaction_trigger_drugs']}`) y `{cov['publication_pending_total']}` pendientes (`{cov['publication_pending_no_adult_dosing']}` sin dosis cuantificada, incluidos `{cov['publication_appendix_only_pending']}` solo de apéndice, y `{cov['publication_pending_extracted_review']}` en revisión). La aprobación clínica se controla por separado.",
        f"- **Curador de la publicación:** `{cov['publication_curator']}`",
        f"- **Registros clínicos activos:** `{cov['families_count']}` familias · `{cov['interactions_count']}` interacciones · `{cov['patient_context_rules_count']}` reglas de contexto paciente · `{cov['adverse_reactions_count']}` RAM · `{cov['therapeutic_alternatives_count']}` alternativas justificadas · `{cov['presentations_count']}` presentaciones comerciales · `{cov['patient_faq_count']}` preguntas frecuentes paciente",
        "",
        "## Estado por Oleada y Capítulo",
        "",
        "| ID | Oleada | Págs PDF | Estado | Fármacos | Interacc. | Contexto | RAM | Alt. | Título |",
        "|---|---|---:|---|---:|---:|---:|---:|---:|---|",
    ]
    for u in sorted(units, key=lambda x: (x["guardia_wave"], x["pdf_page_start"])):
        md_lines.append(
            f"| `{u['id']}` | `{u['guardia_wave']}` | {u['pdf_page_start']}–{u['pdf_page_end']} ({u['page_count']}p) | "
            f"`{u['status']}` | {u['drugs_extracted']} | {u['interactions_count']} | {u['context_rules_count']} | "
            f"{u['adverse_rx_count']} | {u['alternatives_count']} | {u['title']} |"
        )
    INVENTORY_MD.write_text("\n".join(md_lines) + "\n", encoding="utf-8")

    # Topological sort for families so parent_family_id always inserts before children
    fam_by_id = {f["id"]: f for f in families}
    ordered_families: list[dict] = []
    visited_fams: set[str] = set()

    def _visit_fam(fid: str) -> None:
        if fid in visited_fams:
            return
        row = fam_by_id[fid]
        parent = row.get("parent_family_id")
        if parent and parent in fam_by_id:
            _visit_fam(parent)
        visited_fams.add(fid)
        ordered_families.append(row)

    for f in families:
        _visit_fam(f["id"])

    # Export deterministic idempotent SQL seed (ALL clinical content defaults to pending_clinical_approval!)
    sql_lines = [
        "-- Auto-generated by data/clinical-vademecum/scripts/validate_vademecum.py",
        "-- Validated against Goodman & Gilman 14e PDF.",
        "-- GOVERNANCE GUARD: Every row is seeded with publication_status = 'pending_clinical_approval'.",
        "-- Nothing is exposed as publishable clinical content until explicitly approved via",
        "-- public.approve_vademecum_publication(chapter_id, 'approved_published', ...).",
        "BEGIN;",
        "",
    ]

    for u in units:
        ch_hash = compute_content_hash({
            "id": u["id"], "status": u["status"], "drugs": u["drugs_extracted"],
            "int": u["interactions_count"], "ctx": u["context_rules_count"],
            "adr": u["adverse_rx_count"], "alt": u["alternatives_count"],
        })
        sql_lines.append(
            "INSERT INTO public.vademecum_chapters "
            "(id, chapter_number, is_appendix, title, pdf_page_start, pdf_page_end, guardia_wave, guardia_domains, status, "
            "drugs_extracted, interactions_count, context_rules_count, adverse_rx_count, alternatives_count, validation_notes, bibliographic_ref, "
            "publication_status, content_hash) VALUES ("
            f"{sql_str(u['id'])}, {u['chapter_number'] if u['chapter_number'] is not None else 'NULL'}, "
            f"{'true' if u['is_appendix'] else 'false'}, {sql_str(u['title'])}, {u['pdf_page_start']}, {u['pdf_page_end']}, "
            f"{sql_str(u['guardia_wave'])}, {sql_text_array(u['guardia_domains'])}, {sql_str(u['status'])}, "
            f"{u['drugs_extracted']}, {u['interactions_count']}, {u['context_rules_count']}, {u['adverse_rx_count']}, {u['alternatives_count']}, "
            f"{sql_str(u.get('validation_notes'))}, {sql_str(u['bibliographic_ref'])}, "
            f"'pending_clinical_approval', {sql_str(ch_hash)}) "
            "ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, drugs_extracted = EXCLUDED.drugs_extracted, "
            "interactions_count = EXCLUDED.interactions_count, context_rules_count = EXCLUDED.context_rules_count, "
            "adverse_rx_count = EXCLUDED.adverse_rx_count, alternatives_count = EXCLUDED.alternatives_count, "
            f"validation_notes = EXCLUDED.validation_notes, {sql_pub_guard('vademecum_chapters')}, updated_at = now();"
        )

    for f in ordered_families:
        domain = f.get("clinical_domain") or FAMILY_DOMAIN_MAP.get(f["id"], "general")
        fam_hash = compute_content_hash({
            "name_es": f["name_es"], "parent": f.get("parent_family_id"), "domain": domain,
            "moa": f["mechanism_of_action"], "alerts": f["class_guardia_alerts"],
            "cross": f["cross_reactivity_notes"], "val": f["validation_status"],
        })
        sql_lines.append(
            "INSERT INTO public.vademecum_drug_families "
            "(id, name_es, parent_family_id, source_chapter_id, source_pages, category, clinical_domain, mechanism_of_action, "
            "class_guardia_alerts, cross_reactivity_notes, evidence_level, bibliographic_ref, validation_status, publication_status, content_hash) VALUES ("
            f"{sql_str(f['id'])}, {sql_str(f['name_es'])}, {sql_str(f.get('parent_family_id'))}, "
            f"{sql_str(f['source_chapter_id'])}, {sql_str(f['source_pages'])}, {sql_str(f['category'])}, {sql_str(domain)}, "
            f"{sql_str(f['mechanism_of_action'])}, {sql_text_array(f['class_guardia_alerts'])}, "
            f"{sql_str(f['cross_reactivity_notes'])}, {sql_str(f['evidence_level'])}, "
            f"{sql_str(f['bibliographic_ref'])}, {sql_str(f['validation_status'])}, 'pending_clinical_approval', {sql_str(fam_hash)}) "
            "ON CONFLICT (id) DO UPDATE SET name_es = EXCLUDED.name_es, parent_family_id = EXCLUDED.parent_family_id, "
            "source_pages = EXCLUDED.source_pages, category = EXCLUDED.category, "
            "clinical_domain = EXCLUDED.clinical_domain, mechanism_of_action = EXCLUDED.mechanism_of_action, "
            "class_guardia_alerts = EXCLUDED.class_guardia_alerts, cross_reactivity_notes = EXCLUDED.cross_reactivity_notes, "
            "evidence_level = EXCLUDED.evidence_level, bibliographic_ref = EXCLUDED.bibliographic_ref, "
            f"validation_status = EXCLUDED.validation_status, {sql_pub_guard('vademecum_drug_families')}, updated_at = now();"
        )

    for d in ingredients:
        d_has_dose = bool((d.get("guardia_adult_dosing") or "").strip())
        d_dosing_src = (d.get("dosing_source") or "Goodman 14e") if d_has_dose else None
        ing_hash = compute_ingredient_hash(d)
        sql_lines.append(
            "INSERT INTO public.vademecum_active_ingredients "
            "(id, inn_es, inn_en, dcb_pt, synonyms, family_id, pk_classifier_families, category, primary_chapter_id, source_pages, "
            "monograph_status, guardia_priority, guardia_clinical_indications, mechanism_of_action, "
            "atc_code, snomed_concept_id, pk_oral_bioavailability, pk_half_life, pk_protein_binding, metabolism_pathway, elimination_route, "
            "guardia_adult_dosing, dosing_source, renal_adjustment_summary, hepatic_adjustment_summary, pregnancy_lactation_summary, "
            "evidence_level, bibliographic_ref, validation_status, publication_status, content_hash) VALUES ("
            f"{sql_str(d['id'])}, {sql_str(d['inn_es'])}, {sql_str(d['inn_en'])}, {sql_str(d.get('dcb_pt'))}, "
            f"{sql_text_array(d.get('synonyms'))}, {sql_str(d.get('family_id'))}, {sql_text_array(d.get('pk_classifier_families'))}, {sql_str(d['category'])}, "
            f"{sql_str(d['primary_chapter_id'])}, {sql_str(d['source_pages'])}, {sql_str(d['monograph_status'])}, "
            f"{sql_str(d['guardia_priority'])}, {sql_text_array(d.get('guardia_clinical_indications'))}, "
            f"{sql_str(d['mechanism_of_action'])}, {sql_str(d.get('atc_code'))}, {sql_str(d.get('snomed_concept_id'))}, "
            f"{sql_str(d.get('pk_oral_bioavailability'))}, {sql_str(d.get('pk_half_life'))}, "
            f"{sql_str(d.get('pk_protein_binding'))}, {sql_str(d['metabolism_pathway'])}, {sql_str(d['elimination_route'])}, "
            f"{sql_str(d.get('guardia_adult_dosing'))}, {sql_str(d_dosing_src)}, {sql_str(d['renal_adjustment_summary'])}, "
            f"{sql_str(d['hepatic_adjustment_summary'])}, {sql_str(d['pregnancy_lactation_summary'])}, "
            f"{sql_str(d['evidence_level'])}, {sql_str(d['bibliographic_ref'])}, {sql_str(d['validation_status'])}, "
            f"'pending_clinical_approval', {sql_str(ing_hash)}) "
            "ON CONFLICT (id) DO UPDATE SET inn_es = EXCLUDED.inn_es, inn_en = EXCLUDED.inn_en, "
            "dcb_pt = EXCLUDED.dcb_pt, synonyms = EXCLUDED.synonyms, "
            "monograph_status = EXCLUDED.monograph_status, family_id = EXCLUDED.family_id, "
            "pk_classifier_families = EXCLUDED.pk_classifier_families, "
            "category = EXCLUDED.category, source_pages = EXCLUDED.source_pages, "
            "guardia_priority = EXCLUDED.guardia_priority, guardia_clinical_indications = EXCLUDED.guardia_clinical_indications, "
            "atc_code = EXCLUDED.atc_code, snomed_concept_id = EXCLUDED.snomed_concept_id, "
            "mechanism_of_action = EXCLUDED.mechanism_of_action, pk_oral_bioavailability = EXCLUDED.pk_oral_bioavailability, "
            "pk_half_life = EXCLUDED.pk_half_life, pk_protein_binding = EXCLUDED.pk_protein_binding, "
            "metabolism_pathway = EXCLUDED.metabolism_pathway, elimination_route = EXCLUDED.elimination_route, "
            "guardia_adult_dosing = EXCLUDED.guardia_adult_dosing, "
            "dosing_source = CASE WHEN EXCLUDED.monograph_status = 'interaction_trigger' THEN NULL ELSE COALESCE(EXCLUDED.dosing_source, public.vademecum_active_ingredients.dosing_source) END, "
            "renal_adjustment_summary = EXCLUDED.renal_adjustment_summary, "
            "hepatic_adjustment_summary = EXCLUDED.hepatic_adjustment_summary, pregnancy_lactation_summary = EXCLUDED.pregnancy_lactation_summary, "
            "evidence_level = EXCLUDED.evidence_level, bibliographic_ref = EXCLUDED.bibliographic_ref, "
            f"validation_status = EXCLUDED.validation_status, {sql_pub_guard('vademecum_active_ingredients')}, updated_at = now();"
        )

    for it in interactions:
        int_hash = compute_content_hash({
            "sev": it["severity_tier"], "cons": it["clinical_consequence"],
            "act": it["action_now"], "mon": it["monitoring_required"],
            "mech": it["mechanism"], "alt": it.get("justified_alternatives", []),
            "val": it["validation_status"],
        })
        sql_lines.append(
            "INSERT INTO public.vademecum_drug_interactions "
            "(id, source_chapter_id, source_pages, source_section, drug_a_id, target_type, target_drug_id, target_family_id, "
            "interaction_type, severity_tier, clinical_consequence, onset_window, action_now, monitoring_required, "
            "patient_risk_modifiers, mechanism, aucr_or_magnitude, evidence_level, justified_alternatives, bibliographic_ref, "
            "validation_status, publication_status, content_hash) VALUES ("
            f"{sql_str(it['id'])}, {sql_str(it['source_chapter_id'])}, {sql_str(it['source_pages'])}, {sql_str(it['source_section'])}, "
            f"{sql_str(it['drug_a_id'])}, {sql_str(it['target_type'])}, {sql_str(it.get('target_drug_id'))}, {sql_str(it.get('target_family_id'))}, "
            f"{sql_str(it['interaction_type'])}, {sql_str(it['severity_tier'])}, {sql_str(it['clinical_consequence'])}, "
            f"{sql_str(it['onset_window'])}, {sql_str(it['action_now'])}, {sql_str(it['monitoring_required'])}, "
            f"{sql_text_array(it.get('patient_risk_modifiers'))}, {sql_str(it['mechanism'])}, {sql_str(it.get('aucr_or_magnitude'))}, "
            f"{sql_str(it['evidence_level'])}, {sql_jsonb(it.get('justified_alternatives', []))}, "
            f"{sql_str(it['bibliographic_ref'])}, {sql_str(it['validation_status'])}, 'pending_clinical_approval', {sql_str(int_hash)}) "
            "ON CONFLICT (id) DO UPDATE SET severity_tier = EXCLUDED.severity_tier, clinical_consequence = EXCLUDED.clinical_consequence, "
            "action_now = EXCLUDED.action_now, monitoring_required = EXCLUDED.monitoring_required, mechanism = EXCLUDED.mechanism, "
            "justified_alternatives = EXCLUDED.justified_alternatives, validation_status = EXCLUDED.validation_status, "
            f"{sql_pub_guard('vademecum_drug_interactions')}, updated_at = now();"
        )

    for cr in context_rules:
        pred = derive_context_predicate(cr)
        cr_hash = compute_content_hash({
            "sev": cr["severity_tier"], "thresh": cr["threshold_spec"],
            "dose": cr["dose_adjustment_rule"], "act": cr["action_now"],
            "pred": pred, "val": cr["validation_status"],
        })
        sql_lines.append(
            "INSERT INTO public.vademecum_patient_context_rules "
            "(id, source_chapter_id, source_pages, source_section, applies_to_type, drug_id, family_id, context_domain, "
            "condition_key, condition_label_es, threshold_spec, rule_metric, rule_operator, rule_min_value, rule_max_value, "
            "match_clinical_flags, match_allergy_classes, cie10_codes, snomed_concept_ids, "
            "severity_tier, clinical_consequence, mechanism, dose_adjustment_rule, action_now, monitoring_required, "
            "cross_reactivity_evidence, justified_alternatives, evidence_level, bibliographic_ref, validation_status, publication_status, content_hash) VALUES ("
            f"{sql_str(cr['id'])}, {sql_str(cr['source_chapter_id'])}, {sql_str(cr['source_pages'])}, {sql_str(cr['source_section'])}, "
            f"{sql_str(cr['applies_to_type'])}, {sql_str(cr.get('drug_id'))}, {sql_str(cr.get('family_id'))}, {sql_str(cr['context_domain'])}, "
            f"{sql_str(cr['condition_key'])}, {sql_str(cr['condition_label_es'])}, {sql_str(cr['threshold_spec'])}, "
            f"{sql_str(pred['rule_metric'])}, {sql_str(pred['rule_operator'])}, {sql_num(pred['rule_min_value'])}, {sql_num(pred['rule_max_value'])}, "
            f"{sql_text_array(pred['match_clinical_flags'])}, {sql_text_array(pred['match_allergy_classes'])}, "
            f"{sql_text_array(pred['cie10_codes'])}, {sql_text_array(pred['snomed_concept_ids'])}, "
            f"{sql_str(cr['severity_tier'])}, {sql_str(cr['clinical_consequence'])}, {sql_str(cr['mechanism'])}, "
            f"{sql_str(cr['dose_adjustment_rule'])}, {sql_str(cr['action_now'])}, {sql_str(cr['monitoring_required'])}, "
            f"{sql_str(cr.get('cross_reactivity_evidence'))}, {sql_jsonb(cr.get('justified_alternatives', []))}, "
            f"{sql_str(cr['evidence_level'])}, {sql_str(cr['bibliographic_ref'])}, {sql_str(cr['validation_status'])}, "
            f"'pending_clinical_approval', {sql_str(cr_hash)}) "
            "ON CONFLICT (id) DO UPDATE SET rule_metric = EXCLUDED.rule_metric, rule_operator = EXCLUDED.rule_operator, "
            "rule_min_value = EXCLUDED.rule_min_value, rule_max_value = EXCLUDED.rule_max_value, "
            "match_clinical_flags = EXCLUDED.match_clinical_flags, match_allergy_classes = EXCLUDED.match_allergy_classes, "
            "cie10_codes = EXCLUDED.cie10_codes, snomed_concept_ids = EXCLUDED.snomed_concept_ids, "
            "severity_tier = EXCLUDED.severity_tier, threshold_spec = EXCLUDED.threshold_spec, "
            "dose_adjustment_rule = EXCLUDED.dose_adjustment_rule, action_now = EXCLUDED.action_now, "
            f"validation_status = EXCLUDED.validation_status, {sql_pub_guard('vademecum_patient_context_rules')}, updated_at = now();"
        )

    for adr in adrs:
        adr_hash = compute_content_hash({
            "tier": adr["guardia_alert_tier"], "act": adr["action_now"], "val": adr["validation_status"],
        })
        sql_lines.append(
            "INSERT INTO public.vademecum_adverse_reactions "
            "(id, source_chapter_id, source_pages, applies_to_type, drug_id, family_id, organ_system, reaction_name_es, "
            "guardia_alert_tier, clinical_presentation, mechanism, predisposing_factors, action_now, evidence_level, "
            "bibliographic_ref, validation_status, publication_status, content_hash) VALUES ("
            f"{sql_str(adr['id'])}, {sql_str(adr['source_chapter_id'])}, {sql_str(adr['source_pages'])}, {sql_str(adr['applies_to_type'])}, "
            f"{sql_str(adr.get('drug_id'))}, {sql_str(adr.get('family_id'))}, {sql_str(adr['organ_system'])}, {sql_str(adr['reaction_name_es'])}, "
            f"{sql_str(adr['guardia_alert_tier'])}, {sql_str(adr['clinical_presentation'])}, {sql_str(adr['mechanism'])}, "
            f"{sql_text_array(adr.get('predisposing_factors'))}, {sql_str(adr['action_now'])}, {sql_str(adr['evidence_level'])}, "
            f"{sql_str(adr['bibliographic_ref'])}, {sql_str(adr['validation_status'])}, 'pending_clinical_approval', {sql_str(adr_hash)}) "
            "ON CONFLICT (id) DO UPDATE SET guardia_alert_tier = EXCLUDED.guardia_alert_tier, action_now = EXCLUDED.action_now, "
            f"validation_status = EXCLUDED.validation_status, {sql_pub_guard('vademecum_adverse_reactions')}, updated_at = now();"
        )

    for alt in alternatives:
        alt_hash = compute_content_hash({
            "just": alt["clinical_justification"], "adv": alt["metabolic_or_safety_advantage"],
            "cross": alt["cross_reactivity_status"], "val": alt["validation_status"],
        })
        sql_lines.append(
            "INSERT INTO public.vademecum_therapeutic_alternatives "
            "(id, source_chapter_id, source_pages, problematic_drug_id, blocking_scenario_key, blocking_scenario_es, "
            "alternative_drug_id, clinical_justification, metabolic_or_safety_advantage, cross_reactivity_status, "
            "residual_risks_and_limits, evidence_level, bibliographic_ref, validation_status, publication_status, content_hash) VALUES ("
            f"{sql_str(alt['id'])}, {sql_str(alt['source_chapter_id'])}, {sql_str(alt['source_pages'])}, "
            f"{sql_str(alt['problematic_drug_id'])}, {sql_str(alt['blocking_scenario_key'])}, {sql_str(alt['blocking_scenario_es'])}, "
            f"{sql_str(alt['alternative_drug_id'])}, {sql_str(alt['clinical_justification'])}, {sql_str(alt['metabolic_or_safety_advantage'])}, "
            f"{sql_str(alt['cross_reactivity_status'])}, {sql_str(alt['residual_risks_and_limits'])}, "
            f"{sql_str(alt['evidence_level'])}, {sql_str(alt['bibliographic_ref'])}, {sql_str(alt['validation_status'])}, "
            f"'pending_clinical_approval', {sql_str(alt_hash)}) "
            "ON CONFLICT (id) DO UPDATE SET clinical_justification = EXCLUDED.clinical_justification, "
            "metabolic_or_safety_advantage = EXCLUDED.metabolic_or_safety_advantage, cross_reactivity_status = EXCLUDED.cross_reactivity_status, "
            f"validation_status = EXCLUDED.validation_status, {sql_pub_guard('vademecum_therapeutic_alternatives')}, updated_at = now();"
        )

    for pres in presentations:
        pres_hash = compute_content_hash({
            "drug_id": pres["drug_id"], "country": pres["country"], "brand": pres["brand_name"],
            "form": pres["form"], "strength": pres.get("strength"), "raw": pres["presentation_raw"],
            "reg": pres["registration"], "pkg": pres.get("package_code"), "pf": pres.get("price_pf"),
            "pmc": pres.get("price_pmc"), "pmvg": pres.get("price_pmvg"), "val": pres["validation_status"],
        })
        sql_lines.append(
            "INSERT INTO public.vademecum_presentations "
            "(id, drug_id, country, brand_name, manufacturer, classification, form, strength, presentation_raw, "
            "registration, package_code, ean_codes, cmed_vigencia, price_currency, price_regime, price_pf, price_pmc, "
            "price_pmvg, source, source_url, validation_status, publication_status, content_hash) VALUES ("
            f"{sql_str(pres['id'])}, {sql_str(pres['drug_id'])}, {sql_str(pres['country'])}, {sql_str(pres['brand_name'])}, "
            f"{sql_str(pres.get('manufacturer'))}, {sql_str(pres.get('classification'))}, {sql_str(pres['form'])}, "
            f"{sql_str(pres.get('strength'))}, {sql_str(pres['presentation_raw'])}, {sql_str(pres['registration'])}, "
            f"{sql_str(pres.get('package_code'))}, {sql_text_array(pres.get('ean_codes'))}, "
            f"{sql_str(pres.get('cmed_vigencia'))}, {sql_str(pres.get('price_currency'))}, {sql_str(pres.get('price_regime'))}, "
            f"{sql_num(pres.get('price_pf'))}, {sql_num(pres.get('price_pmc'))}, {sql_num(pres.get('price_pmvg'))}, "
            f"{sql_str(pres['source'])}, {sql_str(pres['source_url'])}, {sql_str(pres['validation_status'])}, "
            f"'pending_clinical_approval', {sql_str(pres_hash)}) "
            "ON CONFLICT (id) DO UPDATE SET brand_name = EXCLUDED.brand_name, manufacturer = EXCLUDED.manufacturer, "
            "classification = EXCLUDED.classification, form = EXCLUDED.form, strength = EXCLUDED.strength, "
            "presentation_raw = EXCLUDED.presentation_raw, ean_codes = EXCLUDED.ean_codes, "
            "cmed_vigencia = EXCLUDED.cmed_vigencia, price_regime = EXCLUDED.price_regime, "
            "price_pf = EXCLUDED.price_pf, price_pmc = EXCLUDED.price_pmc, price_pmvg = EXCLUDED.price_pmvg, "
            f"source = EXCLUDED.source, source_url = EXCLUDED.source_url, validation_status = EXCLUDED.validation_status, "
            f"{sql_pub_guard('vademecum_presentations')}, updated_at = now();"
        )

    for faq in patient_faq:
        faq_hash = compute_patient_faq_hash(faq)
        sql_lines.append(
            "INSERT INTO public.vademecum_patient_faq "
            "(id, drug_id, question_key, question_es, question_pt, answer_es, answer_pt, "
            "action_tier, source, source_ref, validation_status, publication_status, content_hash) VALUES ("
            f"{sql_str(faq['id'])}, {sql_str(faq['drug_id'])}, {sql_str(faq['question_key'])}, "
            f"{sql_str(faq['question_es'])}, {sql_str(faq['question_pt'])}, "
            f"{sql_str(faq.get('answer_es'))}, {sql_str(faq.get('answer_pt'))}, "
            f"{sql_str(faq['action_tier'])}, {sql_str(faq.get('source'))}, {sql_str(faq.get('source_ref'))}, "
            f"{sql_str(faq['validation_status'])}, 'pending_clinical_approval', {sql_str(faq_hash)}) "
            "ON CONFLICT (id) DO UPDATE SET drug_id = EXCLUDED.drug_id, question_key = EXCLUDED.question_key, "
            "question_es = EXCLUDED.question_es, question_pt = EXCLUDED.question_pt, "
            "answer_es = EXCLUDED.answer_es, answer_pt = EXCLUDED.answer_pt, "
            "action_tier = EXCLUDED.action_tier, source = EXCLUDED.source, source_ref = EXCLUDED.source_ref, "
            f"validation_status = EXCLUDED.validation_status, {sql_pub_guard('vademecum_patient_faq')}, updated_at = now();"
        )

    sql_lines.extend(["", "COMMIT;", ""])
    SEED_SQL.write_text("\n".join(sql_lines), encoding="utf-8")
    print(
        f"VALIDATION PASSED: {cov['completed_units']}/{len(units)} units "
        f"({cov['page_coverage_pct']}% pages), {cov['validated_monograph_drugs']} drugs "
        f"(+{cov['extracted_pending_review_drugs']} pending review, +{cov['cross_ref_stub_drugs']} stubs), "
        f"{cov['interactions_count']} interactions, {cov['patient_context_rules_count']} context rules, "
        f"{cov['adverse_reactions_count']} ADRs, {cov['therapeutic_alternatives_count']} alternatives, "
        f"{cov['presentations_count']} presentations, {cov['patient_faq_count']} patient FAQ rows. "
        "Seed exported with publication_status='pending_clinical_approval'."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(validate_and_export())
