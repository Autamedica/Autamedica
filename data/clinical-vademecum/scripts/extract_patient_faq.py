#!/usr/bin/env python3
"""
Generate patient FAQ table JSON, audit artifact, and idempotent Supabase migration
for the first 10 chronic drugs (Group 1 + Group 2, 80 rows), then run validate_vademecum.
"""

from __future__ import annotations

import json
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
FAQ_DIR = SCRIPTS_DIR / "faq"
DATA_DIR = SCRIPTS_DIR.parent
TABLES_DIR = DATA_DIR / "tables"
CHAPTERS_DIR = DATA_DIR / "chapters"
ROOT_DIR = DATA_DIR.parent.parent
MIGRATION_PATH = ROOT_DIR / "supabase" / "migrations" / "20261209100000_create_vademecum_patient_faq.sql"
FAQ_TABLE_PATH = TABLES_DIR / "patient_faq.json"
AUDIT_PATH = CHAPTERS_DIR / "FASE-PREGUNTAS-PACIENTE.audit.json"

for p in (str(SCRIPTS_DIR), str(FAQ_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

import validate_vademecum as vv  # noqa: E402
from labels import LABELS  # noqa: E402
from rows_g1 import ROWS as ROWS_G1  # noqa: E402
from rows_g2 import ROWS_G2  # noqa: E402

GROUP_1_DRUGS = [
    "DRG-ENALAPRIL",
    "DRG-LOSARTAN",
    "DRG-VALSARTAN",
    "DRG-AMLODIPINO",
    "DRG-HIDROCLOROTIAZIDA",
]
GROUP_2_DRUGS = [
    "DRG-FUROSEMIDA",
    "DRG-ATENOLOL",
    "DRG-METFORMINA",
    "DRG-GLIBENCLAMIDA",
    "DRG-DAPAGLIFLOZINA",
]
EXPECTED_DRUGS = GROUP_1_DRUGS + GROUP_2_DRUGS

QUESTIONS: list[tuple[str, str, str]] = [
    ("alcohol", "¿Puedo tomar alcohol con este fármaco?", "Posso tomar álcool com este medicamento?"),
    ("food", "¿Con comida o en ayunas?", "Com comida ou em jejum?"),
    ("missed_dose", "¿Qué hago si olvido una dosis?", "O que faço se esquecer uma dose?"),
    (
        "pregnancy_lactation",
        "¿Puedo tomarlo en el embarazo o la lactancia?",
        "Posso tomar na gravidez ou amamentação?",
    ),
    ("driving", "¿Puedo manejar u operar máquinas?", "Posso dirigir ou operar máquinas?"),
    ("sun", "¿Debo cuidarme del sol?", "Devo me proteger do sol?"),
    (
        "crush_split",
        "¿Se puede partir o triturar la pastilla?",
        "Posso partir ou triturar o comprimido?",
    ),
    ("warning_signs", "¿Cuándo debo consultar urgente?", "Quando devo procurar atendimento urgente?"),
]
QUESTION_MAP = {k: (es, pt) for k, es, pt in QUESTIONS}
QUESTION_ORDER = {k: i for i, (k, _, _) in enumerate(QUESTIONS)}
DRUG_ORDER = {d: i for i, d in enumerate(EXPECTED_DRUGS)}


def build_faq_rows(ingredients: list[dict]) -> list[dict]:
    """Validate source tuples and return canonical sorted FAQ records."""
    by_id = {row["id"]: row for row in ingredients}
    for did in EXPECTED_DRUGS:
        if did not in LABELS:
            raise KeyError(f"Missing pinned FDA label metadata for {did}")
        ing = by_id.get(did)
        if not ing:
            raise KeyError(f"Missing active ingredient {did} in active_ingredients.json")
        if ing["monograph_status"] != "validated_monograph" or ing["validation_status"] != "validated":
            raise ValueError(f"Ingredient {did} is not a validated monograph")

    raw_rows = list(ROWS_G1) + list(ROWS_G2)
    seen_pairs: set[tuple[str, str]] = set()
    rows: list[dict] = []

    for drug_id, qkey, tier, ans_es, ans_pt, label_section in raw_rows:
        if drug_id not in DRUG_ORDER:
            raise ValueError(f"Unexpected drug_id {drug_id} in FAQ rows")
        if qkey not in QUESTION_MAP:
            raise ValueError(f"Invalid question_key {qkey}")
        if tier not in vv.VALID_FAQ_TIERS:
            raise ValueError(f"Invalid action_tier {tier} for {drug_id}/{qkey}")

        pair = (drug_id, qkey)
        if pair in seen_pairs:
            raise ValueError(f"Duplicate FAQ pair {pair}")
        seen_pairs.add(pair)

        if tier == "no_data":
            if ans_es is not None or ans_pt is not None:
                raise ValueError(f"no_data row {pair} must keep NULL answers")
            if not str(label_section or "").strip():
                raise ValueError(f"no_data row {pair} requires a non-empty gap description")
        else:
            if not str(ans_es or "").strip() or not str(ans_pt or "").strip():
                raise ValueError(f"Answered row {pair} requires non-empty ES and PT answers")
            if not str(label_section or "").strip():
                raise ValueError(f"Answered row {pair} requires specific label_section citation")

        set_id, eff_date, product = LABELS[drug_id]
        q_es, q_pt = QUESTION_MAP[qkey]
        src_ref = (
            f"FDA label checked (no coverage): {product} (setid {set_id}, eff. {eff_date}; {label_section})"
            if tier == "no_data"
            else f"FDA label: {product} (setid {set_id}, eff. {eff_date}, section: {label_section})"
        )
        rows.append({
            "id": f"FAQ-{drug_id}-{qkey}",
            "drug_id": drug_id,
            "question_key": qkey,
            "question_es": q_es,
            "question_pt": q_pt,
            "answer_es": ans_es,
            "answer_pt": ans_pt,
            "action_tier": tier,
            "source": "FDA label",
            "source_ref": src_ref,
            "label_section": label_section,
            "validation_status": "extracted_pending_review",
            "publication_status": "pending_clinical_approval",
        })

    expected_count = len(EXPECTED_DRUGS) * len(QUESTIONS)
    if len(rows) != expected_count:
        raise ValueError(f"Expected {expected_count} FAQ rows, got {len(rows)}")

    rows.sort(key=lambda r: (DRUG_ORDER[r["drug_id"]], QUESTION_ORDER[r["question_key"]]))
    return rows


def render_migration_sql(rows: list[dict]) -> str:
    """Build idempotent SQL DDL + RLS + pending-approval upserts for vademecum_patient_faq."""
    lines = [
        "-- ============================================================================",
        "-- Migration: 20261209100000_create_vademecum_patient_faq.sql",
        "-- Purpose: Patient-facing Clinical FAQ per Active Ingredient (ES + pt-BR)",
        "-- Scope: Groups 1 & 2 (10 chronic-use drugs x 8 questions = 80 rows)",
        "-- Sources: Pinned single-ingredient oral openFDA labels only (0 ANVISA quota spent)",
        "-- Note: DRG-METFORMINA verified immediate-release (32d6c5f4-0116-4e38-b179-e1967ae63e66).",
        "-- GOVERNANCE GUARD: Every row seeds as validation_status='extracted_pending_review'",
        "-- and publication_status='pending_clinical_approval' (0 rows approved_published).",
        "-- ============================================================================",
        "",
        "BEGIN;",
        "",
        "SET LOCAL lock_timeout = '5s';",
        "SET LOCAL statement_timeout = '60s';",
        "",
        "CREATE TABLE IF NOT EXISTS public.vademecum_patient_faq (",
        "    id                  text PRIMARY KEY,",
        "    drug_id             text NOT NULL REFERENCES public.vademecum_active_ingredients(id) ON DELETE CASCADE,",
        "    question_key        text NOT NULL CHECK (question_key IN (",
        "                            'alcohol',",
        "                            'food',",
        "                            'missed_dose',",
        "                            'pregnancy_lactation',",
        "                            'driving',",
        "                            'sun',",
        "                            'crush_split',",
        "                            'warning_signs'",
        "                        )),",
        "    question_es         text NOT NULL CHECK (NULLIF(pg_catalog.btrim(question_es), '') IS NOT NULL),",
        "    question_pt         text NOT NULL CHECK (NULLIF(pg_catalog.btrim(question_pt), '') IS NOT NULL),",
        "    answer_es           text,",
        "    answer_pt           text,",
        "    action_tier         text NOT NULL CHECK (action_tier IN (",
        "                            'avoid',",
        "                            'caution',",
        "                            'safe',",
        "                            'seek_care_urgent',",
        "                            'no_data'",
        "                        )),",
        "    source              text CHECK (source IS NULL OR source IN (",
        "                            'Goodman 14e',",
        "                            'FDA label',",
        "                            'DailyMed',",
        "                            'ANVISA bula',",
        "                            'ANMAT prospecto'",
        "                        )),",
        "    source_ref          text,",
        "    validation_status   text NOT NULL DEFAULT 'extracted_pending_review' CHECK (validation_status IN (",
        "                            'validated',",
        "                            'extracted_pending_review'",
        "                        )),",
        "    publication_status  text NOT NULL DEFAULT 'pending_clinical_approval' CHECK (publication_status IN (",
        "                            'draft_extracted',",
        "                            'pending_clinical_approval',",
        "                            'approved_published',",
        "                            'archived'",
        "                        )),",
        "    approved_by         uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,",
        "    approved_at         timestamptz,",
        "    approval_notes      text,",
        "    content_hash        text,",
        "    created_at          timestamptz NOT NULL DEFAULT now(),",
        "    updated_at          timestamptz NOT NULL DEFAULT now(),",
        "    UNIQUE (drug_id, question_key),",
        "    CONSTRAINT chk_vademecum_patient_faq_answer_consistency CHECK (",
        "        (action_tier = 'no_data' AND answer_es IS NULL AND answer_pt IS NULL)",
        "        OR (",
        "            action_tier <> 'no_data'",
        "            AND NULLIF(pg_catalog.btrim(answer_es), '') IS NOT NULL",
        "            AND NULLIF(pg_catalog.btrim(answer_pt), '') IS NOT NULL",
        "            AND NULLIF(pg_catalog.btrim(source), '') IS NOT NULL",
        "            AND NULLIF(pg_catalog.btrim(source_ref), '') IS NOT NULL",
        "        )",
        "    )",
        ");",
        "",
        "CREATE INDEX IF NOT EXISTS idx_vademecum_patient_faq_drug",
        "    ON public.vademecum_patient_faq (drug_id, publication_status);",
        "",
        "CREATE INDEX IF NOT EXISTS idx_vademecum_patient_faq_tier",
        "    ON public.vademecum_patient_faq (action_tier, question_key, publication_status);",
        "",
        "DROP TRIGGER IF EXISTS trg_vademecum_patient_faq_updated_at ON public.vademecum_patient_faq;",
        "CREATE TRIGGER trg_vademecum_patient_faq_updated_at",
        "    BEFORE UPDATE ON public.vademecum_patient_faq",
        "    FOR EACH ROW EXECUTE FUNCTION public.set_vademecum_updated_at();",
        "",
        "ALTER TABLE public.vademecum_patient_faq ENABLE ROW LEVEL SECURITY;",
        "",
        "REVOKE ALL ON TABLE public.vademecum_patient_faq FROM PUBLIC, anon, authenticated;",
        "GRANT SELECT ON TABLE public.vademecum_patient_faq TO authenticated;",
        "GRANT ALL ON TABLE public.vademecum_patient_faq TO service_role;",
        "",
        'DROP POLICY IF EXISTS "vademecum_patient_faq_select_published_or_admin" ON public.vademecum_patient_faq;',
        'CREATE POLICY "vademecum_patient_faq_select_published_or_admin"',
        "    ON public.vademecum_patient_faq",
        "    FOR SELECT",
        "    TO authenticated",
        "    USING (",
        "        (publication_status = 'approved_published')",
        "        OR (SELECT public.is_platform_or_org_admin((SELECT auth.uid())))",
        "    );",
        "",
        'DROP POLICY IF EXISTS "vademecum_patient_faq_service_role_all" ON public.vademecum_patient_faq;',
        'CREATE POLICY "vademecum_patient_faq_service_role_all"',
        "    ON public.vademecum_patient_faq",
        "    FOR ALL",
        "    TO service_role",
        "    USING (true)",
        "    WITH CHECK (true);",
        "",
        "-- Seed / idempotent upsert of Group 1 + Group 2 patient FAQ rows (80 rows).",
    ]

    for row in rows:
        faq_hash = vv.compute_patient_faq_hash(row)
        lines.append(
            "INSERT INTO public.vademecum_patient_faq "
            "(id, drug_id, question_key, question_es, question_pt, answer_es, answer_pt, "
            "action_tier, source, source_ref, validation_status, publication_status, content_hash) VALUES ("
            f"{vv.sql_str(row['id'])}, {vv.sql_str(row['drug_id'])}, {vv.sql_str(row['question_key'])}, "
            f"{vv.sql_str(row['question_es'])}, {vv.sql_str(row['question_pt'])}, "
            f"{vv.sql_str(row['answer_es'])}, {vv.sql_str(row['answer_pt'])}, "
            f"{vv.sql_str(row['action_tier'])}, {vv.sql_str(row['source'])}, {vv.sql_str(row['source_ref'])}, "
            f"{vv.sql_str(row['validation_status'])}, 'pending_clinical_approval', {vv.sql_str(faq_hash)}) "
            "ON CONFLICT (id) DO UPDATE SET drug_id = EXCLUDED.drug_id, question_key = EXCLUDED.question_key, "
            "question_es = EXCLUDED.question_es, question_pt = EXCLUDED.question_pt, "
            "answer_es = EXCLUDED.answer_es, answer_pt = EXCLUDED.answer_pt, "
            "action_tier = EXCLUDED.action_tier, source = EXCLUDED.source, source_ref = EXCLUDED.source_ref, "
            f"validation_status = EXCLUDED.validation_status, {vv.sql_pub_guard('vademecum_patient_faq')}, updated_at = now();"
        )

    lines.extend(["", "COMMIT;", ""])
    return "\n".join(lines)


def build_audit(rows: list[dict]) -> dict:
    """Build deterministic audit report JSON with tier breakdown and explicit no_data gaps."""
    g1_rows = [r for r in rows if r["drug_id"] in GROUP_1_DRUGS]
    g2_rows = [r for r in rows if r["drug_id"] in GROUP_2_DRUGS]

    def _tier_counts(subset: list[dict]) -> dict[str, int]:
        counts = Counter(r["action_tier"] for r in subset)
        return {tier: counts.get(tier, 0) for tier in ("no_data", "caution", "seek_care_urgent", "avoid", "safe")}

    drugs_summary = []
    for did in EXPECTED_DRUGS:
        set_id, eff_date, product = LABELS[did]
        drows = [r for r in rows if r["drug_id"] == did]
        drugs_summary.append({
            "drug_id": did,
            "group": "group_1" if did in GROUP_1_DRUGS else "group_2",
            "fda_set_id": set_id,
            "effective_date": eff_date,
            "label_product": product,
            "answered_questions": sum(1 for r in drows if r["action_tier"] != "no_data"),
            "no_data_questions": [r["question_key"] for r in drows if r["action_tier"] == "no_data"],
            "tier_counts": _tier_counts(drows),
        })

    return {
        "phase": "vademecum_patient_faq_groups_1_2",
        "executed_at": datetime.now(timezone.utc).isoformat(),
        "governance": {
            "validation_status": "extracted_pending_review",
            "publication_status": "pending_clinical_approval",
            "approved_published_count": 0,
            "anvisa_quota_spent": 0,
            "metformin_ir_verified": {
                "drug_id": "DRG-METFORMINA",
                "set_id": LABELS["DRG-METFORMINA"][0],
                "effective_date": LABELS["DRG-METFORMINA"][1],
                "confirmed_immediate_release": True,
                "evidence": "Metformin Hydrochloride Tablets, USP 500/625/750/850/1000 mg film-coated immediate release (crospovidone disintegrant, 500 mg BID or 850 mg QD up to 2550 mg/day divided TID with meals, pediatric >=10y, 0 extended-release formulations).",
            },
        },
        "before": {"patient_faq_rows": 0, "covered_drugs": 0},
        "after": {
            "patient_faq_rows": len(rows),
            "covered_drugs": len(EXPECTED_DRUGS),
            "total_tier_counts": _tier_counts(rows),
            "group_1_tier_counts": _tier_counts(g1_rows),
            "group_2_tier_counts": _tier_counts(g2_rows),
        },
        "drugs": drugs_summary,
        "no_data_gaps": [
            {"id": r["id"], "drug_id": r["drug_id"], "question_key": r["question_key"], "gap_reason": r["label_section"]}
            for r in rows
            if r["action_tier"] == "no_data"
        ],
    }


def main() -> int:
    ingredients = json.loads((TABLES_DIR / "active_ingredients.json").read_text(encoding="utf-8"))
    rows = build_faq_rows(ingredients)
    FAQ_TABLE_PATH.write_text(json.dumps(rows, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    MIGRATION_PATH.write_text(render_migration_sql(rows), encoding="utf-8")

    audit = build_audit(rows)
    AUDIT_PATH.write_text(json.dumps(audit, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    vv.ROOT = ROOT_DIR
    vv.DATA_DIR = DATA_DIR
    vv.TABLES_DIR = TABLES_DIR
    vv.SEED_SQL = ROOT_DIR / "supabase" / "seed_clinical_vademecum.sql"
    vv.INVENTORY_JSON = DATA_DIR / "master_inventory.json"
    vv.INVENTORY_MD = DATA_DIR / "MASTER_INVENTORY.md"

    rc = vv.validate_and_export()
    if rc != 0:
        return rc

    print(json.dumps(audit["after"], indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
