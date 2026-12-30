"""Negative and positive schema contract unit tests for validate_vademecum.py."""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path
import unittest

_ROOT = Path(__file__).resolve().parents[3]
_VALIDATOR_PATH = _ROOT / "data" / "clinical-vademecum" / "scripts" / "validate_vademecum.py"
_CONTEXT_RULES_PATH = _ROOT / "data" / "clinical-vademecum" / "tables" / "patient_context_rules.json"
_SPEC = importlib.util.spec_from_file_location("validate_vademecum", _VALIDATOR_PATH)
assert _SPEC and _SPEC.loader
_VALIDATOR = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(_VALIDATOR)


def _matches_pregnancy_weeks(predicate: dict, *, is_pregnant: bool, gestational_weeks: int | float) -> bool:
    if not is_pregnant:
        return False
    if predicate["rule_metric"] != "gestational_weeks":
        return True
    op = predicate["rule_operator"]
    min_val = predicate["rule_min_value"]
    if op == ">":
        return gestational_weeks > min_val
    if op == ">=":
        return gestational_weeks >= min_val
    return False


class ClinicalVademecumValidatorTests(unittest.TestCase):
    def test_negative_schema_guards_reject_out_of_schema_values(self) -> None:
        failures = _VALIDATOR.run_negative_schema_tests()
        self.assertEqual(failures, [], f"Negative schema guard failures: {failures}")

    def test_dipirona_third_trimester_rule_starts_at_week_28_without_flag(self) -> None:
        rules = json.loads(_CONTEXT_RULES_PATH.read_text(encoding="utf-8"))
        dipirona_rule = next(r for r in rules if r["id"] == "CTX-FASEA-DIP-001")
        self.assertEqual(dipirona_rule["drug_id"], "DRG-DIPIRONA")
        self.assertEqual(dipirona_rule["condition_key"], "third_trimester_ge_28w")

        pred = _VALIDATOR.derive_context_predicate(dipirona_rule)
        self.assertEqual(pred["rule_metric"], "gestational_weeks")
        self.assertEqual(pred["rule_operator"], ">=")
        self.assertEqual(pred["rule_min_value"], 28.0)

        self.assertFalse(_matches_pregnancy_weeks(pred, is_pregnant=True, gestational_weeks=27))
        for week in (28, 32, 33):
            self.assertTrue(
                _matches_pregnancy_weeks(pred, is_pregnant=True, gestational_weeks=week),
                f"Expected CTX-FASEA-DIP-001 to trigger at gestational_weeks={week}",
            )

    def test_pr1_pk_classifiers_triggers_and_zero_orphan_target_families(self) -> None:
        tables = _ROOT / "data" / "clinical-vademecum" / "tables"
        ings = json.loads((tables / "active_ingredients.json").read_text(encoding="utf-8"))
        ints = json.loads((tables / "interactions.json").read_text(encoding="utf-8"))
        fams = json.loads((tables / "families.json").read_text(encoding="utf-8"))
        by_id = {r["id"]: r for r in ings}
        parent_by_fam = {f["id"]: f.get("parent_family_id") for f in fams}

        # Interaction triggers remain non-prescribable (NULL dosing & NULL dosing_source)
        for tid in ("DRG-ETANOL", "DRG-JUGO-TORONJA"):
            row = by_id[tid]
            self.assertEqual(row["monograph_status"], "interaction_trigger")
            self.assertEqual(row["validation_status"], "validated")
            self.assertIsNone(row.get("guardia_adult_dosing"))
            self.assertIsNone(row.get("dosing_source"))
        self.assertIn("FAM-INHIBIDORES-CYP3A4", by_id["DRG-JUGO-TORONJA"]["pk_classifier_families"])

        # Verified strong CYP3A4 inhibitors and CYP inducers assigned to pk_classifier_families
        for did in ("DRG-ITRACONAZOL", "DRG-CLARITROMICINA", "DRG-RITONAVIR", "DRG-VORICONAZOL", "DRG-POSACONAZOL", "DRG-KETOCONAZOL"):
            self.assertIn("FAM-INHIBIDORES-CYP3A4", by_id[did]["pk_classifier_families"])
        self.assertIn("FAM-INHIBIDORES-PGP", by_id["DRG-ITRACONAZOL"]["pk_classifier_families"])
        for did in ("DRG-RIFAMPICINA", "DRG-CARBAMAZEPINA", "DRG-FENITOINA", "DRG-FENOBARBITAL"):
            self.assertIn("FAM-INDUCTORES-FUERTES-CYP", by_id[did]["pk_classifier_families"])

        # Check family closure across numeric-dose monographs and interaction triggers.
        # This includes pending rows. The SQL publication guard still requires 299 approved ingredients.
        covered_ids = {
            r["id"]
            for r in ings
            if r["validation_status"] == "validated"
            and (
                (r["monograph_status"] == "validated_monograph" and _VALIDATOR.has_actual_adult_dose(r.get("guardia_adult_dosing")))
                or r["monograph_status"] == "interaction_trigger"
            )
        }
        # Part A (#1384) adds 10 doses from 20261226163000 (P2-01) and reteplasa (P1-31)
        # and removes metanfetamina and dexmetilfenidato (P1-04/05): 517 + 10 + 1 - 2 = 526.
        # CH-51 (#1333) adds 28 numeric-dose monographs (26 Goodman 14e + 2 FDA label): 526 + 28 = 554.
        # CH-74 (#1471) adds 29 numeric-dose monographs (9 Goodman 14e + 20 FDA label): 554 + 29 = 583.
        # CH-75 (#1472) adds 24 numeric-dose monographs (10 Goodman 14e + 14 FDA label): 583 + 24 = 607.
        # CH-73 (#1469) adds 20 numeric-dose monographs (12 Goodman 14e + 8 FDA label): 607 + 20 = 627.
        # CH-72 (#1470) adds 44 numeric-dose monographs (5 Goodman 14e + 39 FDA label): 627 + 44 = 671.
        # CH-71 (#1468) adds 82 numeric-dose monographs (7 Goodman 14e + 75 FDA label): 671 + 82 = 753.
        # CH-76 (#1473) adds 7 numeric-dose monographs (3 Goodman 14e + 3 FDA label + 1 DailyMed): 753 + 7 = 760.
        self.assertEqual(len(covered_ids), 760)
        covered_fams: set[str] = set()
        for did in covered_ids:
            row = by_id[did]
            stack = ([row["family_id"]] if row.get("family_id") else []) + list(row.get("pk_classifier_families") or [])
            while stack:
                cur = stack.pop()
                if cur in covered_fams:
                    continue
                covered_fams.add(cur)
                if parent_by_fam.get(cur):
                    stack.append(parent_by_fam[cur])
        for required_fam in ("FAM-INHIBIDORES-CYP3A4", "FAM-INDUCTORES-FUERTES-CYP", "FAM-INHIBIDORES-PGP", "FAM-CATIONES-ANTIACIDOS"):
            self.assertIn(required_fam, covered_fams)
        orphan = {
            it["target_family_id"]
            for it in ints
            if it.get("validation_status") == "validated"
            and it.get("drug_a_id") in covered_ids
            and it.get("target_family_id")
            and it["target_family_id"] not in covered_fams
        }
        self.assertEqual(orphan, set(), f"Orphan target families: {orphan}")

    def test_pr1_seed_and_migration_ingredient_hashes_and_pk_families_match(self) -> None:
        import re

        seed_text = (_ROOT / "supabase" / "seed_clinical_vademecum.sql").read_text(encoding="utf-8")
        migrations = _ROOT / "supabase" / "migrations"
        pr1 = migrations / "20261212150000_vademecum_pk_engine_and_blockers.sql"
        part_a = migrations / "20261228138401_vademecum_auditoria_clinica_parte_a.sql"

        seed_hashes: dict[str, str] = {}
        seed_has_pk_col: dict[str, bool] = {}
        for line in seed_text.splitlines():
            if not line.startswith("INSERT INTO public.vademecum_active_ingredients "):
                continue
            m_id = re.search(r"VALUES \('([^']+)'", line)
            m_hash = re.search(r"'pending_clinical_approval', '([0-9a-f]{16})'\)", line)
            self.assertIsNotNone(m_id)
            self.assertIsNotNone(m_hash)
            assert m_id and m_hash
            did = m_id.group(1)
            seed_hashes[did] = m_hash.group(1)
            seed_has_pk_col[did] = (
                "pk_classifier_families, category" in line
                and "pk_classifier_families = EXCLUDED.pk_classifier_families" in line
            )

        self.assertEqual(len(seed_hashes), 942)
        self.assertTrue(all(seed_has_pk_col.values()), "All seed ingredient rows must export pk_classifier_families")

        ingredient_update = re.compile(
            r"^UPDATE public\.vademecum_active_ingredients SET .*?content_hash = '([0-9a-f]{16})'.*?WHERE id = '([^']+)'",
            re.MULTILINE,
        )
        pr1_updates = ingredient_update.findall(pr1.read_text(encoding="utf-8"))
        self.assertGreaterEqual(len(pr1_updates), 28)

        # P0-15 supersedes only PR1's enoxaparin dose. Derive its current hash from the JSON table.
        part_a_hashes = {did: h for h, did in ingredient_update.findall(part_a.read_text(encoding="utf-8"))}
        self.assertEqual({did for _, did in pr1_updates if did in part_a_hashes}, {"DRG-ENOXAPARINA"})
        ingredients = json.loads((_VALIDATOR.TABLES_DIR / "active_ingredients.json").read_text(encoding="utf-8"))
        enoxaparin = next(row for row in ingredients if row["id"] == "DRG-ENOXAPARINA")
        self.assertEqual(part_a_hashes[enoxaparin["id"]], _VALIDATOR.compute_ingredient_hash(enoxaparin))

        for pr1_hash, did in pr1_updates:
            expected_hash = part_a_hashes.get(did, pr1_hash)
            self.assertEqual(
                seed_hashes[did],
                expected_hash,
                f"Seed vs migration content_hash mismatch for {did}: seed={seed_hashes[did]} mig={expected_hash}",
            )


if __name__ == "__main__":
    unittest.main()
