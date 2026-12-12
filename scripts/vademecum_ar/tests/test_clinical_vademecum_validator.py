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


if __name__ == "__main__":
    unittest.main()
