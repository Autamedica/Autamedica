"""Negative and positive schema contract unit tests for validate_vademecum.py."""

from __future__ import annotations

import importlib.util
from pathlib import Path
import unittest

_VALIDATOR_PATH = (
    Path(__file__).resolve().parents[3]
    / "data"
    / "clinical-vademecum"
    / "scripts"
    / "validate_vademecum.py"
)
_SPEC = importlib.util.spec_from_file_location("validate_vademecum", _VALIDATOR_PATH)
assert _SPEC and _SPEC.loader
_VALIDATOR = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(_VALIDATOR)


class ClinicalVademecumValidatorTests(unittest.TestCase):
    def test_negative_schema_guards_reject_out_of_schema_values(self) -> None:
        failures = _VALIDATOR.run_negative_schema_tests()
        self.assertEqual(failures, [], f"Negative schema guard failures: {failures}")


if __name__ == "__main__":
    unittest.main()
