#!/usr/bin/env python3
"""Offline unit tests for scripts/farmalink/load_ar_presentations.py (synthetic data only)."""

from __future__ import annotations

import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import load_ar_presentations as loader


class LoadArPresentationsOfflineTest(unittest.TestCase):
    def test_normalize_code_preserves_leading_zeroes_and_rejects_invalid(self) -> None:
        self.assertEqual(loader.normalize_code("00246"), "00246")
        self.assertEqual(loader.normalize_code("246"), "00246")
        self.assertEqual(loader.normalize_code("07804"), "07804")
        self.assertIsNone(loader.normalize_code("00000"))
        self.assertIsNone(loader.normalize_code("12-34"))
        self.assertIsNone(loader.normalize_code(""))
        self.assertIsNone(loader.normalize_code(None))

    def test_prepare_rows_excludes_blocked_codes_and_detects_conflicts(self) -> None:
        raw = [
            {
                "codProducto": "246",
                "codDroga": "7804",
                "principio_activo": "FIXTURE_A",
                "marca": "BRAND_A",
                "presentacion": "COMP X 10",
                "laboratorio": "LAB_A",
            },
            {
                "cod_producto": "61265",
                "cod_droga": "01000",
                "principio_activo": "EXCLUDED_ONE",
                "presentacion": "COMP X 10",
            },
            {
                "cod_producto": "50635",
                "cod_droga": "01001",
                "principio_activo": "EXCLUDED_TWO",
                "presentacion": "COMP X 10",
            },
            {
                "cod_producto": "00999",
                "cod_droga": "07788",
                "principio_activo": "PREDNISOLONA",
                "presentacion": "GOTAS X 15 ML",
            },
        ]
        prepared, stats = loader.prepare_rows(
            raw,
            excluded_codes=set(loader.DEFAULT_EXCLUDED_COD_PRODUCTO),
            default_fuente="fixture_source",
            default_catalog_version="2026.12-AR",
            default_estado_match="matched",
            updated_at="2026-12-30T00:00:00+00:00",
        )
        self.assertEqual(stats["excluded_count"], 2)
        self.assertEqual(stats["prepared_count"], 2)
        self.assertEqual([row["cod_producto"] for row in prepared], ["00246", "00999"])
        self.assertEqual(prepared[0]["cod_droga"], "07804")
        self.assertEqual(prepared[1]["cod_droga"], "07788")

    def test_prepare_rows_rejects_conflicting_duplicate_cod_producto(self) -> None:
        raw = [
            {
                "cod_producto": "00246",
                "cod_droga": "07804",
                "principio_activo": "FIXTURE_A",
                "presentacion": "COMP X 10",
            },
            {
                "cod_producto": "00246",
                "cod_droga": "09999",
                "principio_activo": "FIXTURE_A",
                "presentacion": "COMP X 10",
            },
        ]
        with self.assertRaises(ValueError):
            loader.prepare_rows(
                raw,
                excluded_codes=set(),
                default_fuente="fixture_source",
                default_catalog_version="2026.12-AR",
                default_estado_match="matched",
                updated_at="2026-12-30T00:00:00+00:00",
            )

    def test_upsert_batches_uses_idempotent_merge_duplicates_header(self) -> None:
        captured: list[tuple[str, str, dict[str, str], list[dict[str, object]]]] = []

        def fake_transport(method: str, url: str, headers: dict[str, str], body: bytes | None, _timeout: int):
            captured.append((method, url, headers, json.loads((body or b"[]").decode("utf-8"))))
            return 201, {}, b""

        rows = [
            {"cod_producto": "00246", "cod_droga": "07804", "principio_activo": "A", "presentacion": "P"},
            {"cod_producto": "00247", "cod_droga": "07788", "principio_activo": "B", "presentacion": "P"},
            {"cod_producto": "00248", "cod_droga": "07788", "principio_activo": "C", "presentacion": "P"},
        ]
        result = loader.upsert_batches(
            rows,
            supabase_url="https://synthetic.invalid",
            service_role_key="synthetic-key",
            batch_size=2,
            transport=fake_transport,
        )
        self.assertEqual(result, {"batches": 2, "upserted": 3})
        self.assertEqual(captured[0][0], "POST")
        self.assertIn("on_conflict=cod_producto", captured[0][1])
        self.assertEqual(captured[0][2]["Prefer"], "resolution=merge-duplicates,return=minimal")
        self.assertEqual(len(captured[0][3]), 2)
        self.assertEqual(len(captured[1][3]), 1)

    def test_verify_remote_table_checks_count_exclusions_and_spot_pairs(self) -> None:
        def fake_transport(_method: str, url: str, _headers: dict[str, str], _body: bytes | None, _timeout: int):
            if "limit=1" in url and "prednisolona" not in url:
                return 200, {"content-range": "0-0/8732"}, b'[{"cod_producto":"00246"}]'
            if "cod_producto=in." in url:
                return 200, {}, b"[]"
            if "cod_producto=eq.00246" in url:
                return 200, {}, b'[{"cod_producto":"00246","cod_droga":"07804"}]'
            if "prednisolona" in url:
                return 200, {}, b'[{"cod_producto":"01234","cod_droga":"07788","principio_activo":"PREDNISOLONA"}]'
            raise AssertionError(f"Unexpected URL: {url}")

        report = loader.verify_remote_table(
            supabase_url="https://synthetic.invalid",
            service_role_key="synthetic-key",
            expected_count=8732,
            excluded_codes={"61265", "50635"},
            transport=fake_transport,
        )
        self.assertTrue(report["ok"])
        self.assertEqual(report["actual_count"], 8732)
        self.assertTrue(report["excluded_ok"])
        self.assertTrue(report["spot_00246_to_07804_ok"])
        self.assertTrue(report["spot_prednisolona_to_07788_ok"])

    def test_repo_path_guard_blocks_paths_inside_repo_and_allows_external(self) -> None:
        repo_root = Path(__file__).resolve().parents[2]
        self.assertTrue(loader.is_path_inside_repo(repo_root / "scripts" / "farmalink" / "dummy.csv", repo_root))
        with tempfile.TemporaryDirectory() as tmpdir:
            self.assertFalse(loader.is_path_inside_repo(Path(tmpdir) / "outside.csv", repo_root))


if __name__ == "__main__":
    unittest.main()
