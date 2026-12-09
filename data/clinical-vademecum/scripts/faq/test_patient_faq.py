#!/usr/bin/env python3
"""Unit tests for vademecum patient FAQ schema validation and dataset invariants."""

from __future__ import annotations

import copy
import json
import sys
import unittest
from collections import Counter
from pathlib import Path

FAQ_DIR = Path(__file__).resolve().parent
SCRIPTS_DIR = FAQ_DIR.parent
DATA_DIR = SCRIPTS_DIR.parent
TABLES_DIR = DATA_DIR / "tables"

if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import validate_vademecum as vv  # noqa: E402


class TestPatientFaqValidation(unittest.TestCase):
    def setUp(self) -> None:
        self.base = vv._make_baseline_fixture()

    def test_builtin_negative_schema_suite_passes(self) -> None:
        failures = vv.run_negative_schema_tests()
        self.assertEqual(failures, [], f"Negative schema test failures: {failures}")

    def test_rejects_invalid_action_tier(self) -> None:
        fx = copy.deepcopy(self.base)
        fx["patient_faq"][0]["action_tier"] = "optional"
        errs = vv.validate_records(**fx)
        self.assertTrue(any("Invalid action_tier optional" in e for e in errs), errs)

    def test_rejects_answer_without_source(self) -> None:
        fx = copy.deepcopy(self.base)
        fx["patient_faq"][0]["source"] = None
        errs = vv.validate_records(**fx)
        self.assertTrue(any("Non-empty source and source_ref required" in e for e in errs), errs)

    def test_rejects_no_data_with_non_null_answer(self) -> None:
        fx = copy.deepcopy(self.base)
        fx["patient_faq"][1]["answer_pt"] = "Texto inventado"
        errs = vv.validate_records(**fx)
        self.assertTrue(any("no_data FAQ row must keep answer_es and answer_pt NULL" in e for e in errs), errs)

    def test_rejects_duplicate_drug_question_pair(self) -> None:
        fx = copy.deepcopy(self.base)
        dup = copy.deepcopy(fx["patient_faq"][0])
        dup["id"] = "FAQ-DRG-TEST-A-alcohol-dup"
        fx["patient_faq"].append(dup)
        errs = vv.validate_records(**fx)
        self.assertTrue(any("Duplicate FAQ pair" in e for e in errs), errs)

    def test_generated_dataset_invariants(self) -> None:
        faq_path = TABLES_DIR / "patient_faq.json"
        if not faq_path.exists():
            self.skipTest("patient_faq.json not generated yet")
        rows = json.loads(faq_path.read_text(encoding="utf-8"))
        self.assertEqual(len(rows), 80)

        drugs = {r["drug_id"] for r in rows}
        self.assertEqual(len(drugs), 10)
        for did in drugs:
            keys = {r["question_key"] for r in rows if r["drug_id"] == did}
            self.assertEqual(keys, vv.VALID_FAQ_QUESTION_KEYS)

        counts = Counter(r["action_tier"] for r in rows)
        self.assertEqual(counts["no_data"], 38)
        self.assertEqual(counts["caution"], 20)
        self.assertEqual(counts["seek_care_urgent"], 9)
        self.assertEqual(counts["avoid"], 7)
        self.assertEqual(counts["safe"], 6)

        for r in rows:
            self.assertEqual(r["validation_status"], "extracted_pending_review")
            self.assertEqual(r["publication_status"], "pending_clinical_approval")
            self.assertEqual(r["source"], "FDA label")
            if r["action_tier"] == "no_data":
                self.assertIsNone(r["answer_es"])
                self.assertIsNone(r["answer_pt"])
            else:
                self.assertTrue(r["answer_es"] and r["answer_es"].strip())
                self.assertTrue(r["answer_pt"] and r["answer_pt"].strip())
                self.assertIn("setid", r["source_ref"])


if __name__ == "__main__":
    unittest.main()
