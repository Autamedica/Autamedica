#!/usr/bin/env python3
"""Offline unit tests for scripts/farmalink/load_ar_presentations_pvp.py (synthetic data only)."""

from __future__ import annotations

from decimal import Decimal
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import load_ar_presentations_pvp as pvp_loader


def synthetic_raw() -> list[dict[str, str]]:
    return [
        {"codProducto": "246", "pvp_referencia": "$ 12450.50"},
        {"cod_producto": "61265", "pvp_referencia": "$ 100.00"},
        {"cod_producto": "50635", "pvp_referencia": "$ 200.00"},
        {"cod_producto": "00999", "pvp_referencia": "$ 1.234,56"},
    ]


class LoadArPresentationsPvpOfflineTest(unittest.TestCase):
    def test_parse_pvp_accepts_master_and_argentine_formats(self) -> None:
        self.assertEqual(pvp_loader.parse_pvp("$ 12450.50"), Decimal("12450.50"))
        self.assertEqual(pvp_loader.parse_pvp("$ 1.234,56"), Decimal("1234.56"))
        self.assertEqual(pvp_loader.parse_pvp("12345,67"), Decimal("12345.67"))
        self.assertEqual(pvp_loader.parse_pvp("999"), Decimal("999"))
        self.assertEqual(pvp_loader.parse_pvp(10.5), Decimal("10.5"))

    def test_parse_pvp_rejects_missing_zero_negative_and_garbage(self) -> None:
        for invalid in (None, "", "  ", "$ 0", "$ 0.00", "-10", "sin precio", "12a34", True):
            self.assertIsNone(pvp_loader.parse_pvp(invalid), invalid)

    def test_prepare_rows_excludes_blocked_codes_and_keeps_exact_pvp(self) -> None:
        prepared, stats = pvp_loader.prepare_rows(
            synthetic_raw(),
            excluded_codes=set(pvp_loader.DEFAULT_EXCLUDED_COD_PRODUCTO),
        )
        self.assertEqual(stats["raw_count"], 4)
        self.assertEqual(stats["excluded_count"], 2)
        self.assertEqual(stats["prepared_count"], 2)
        self.assertEqual(
            prepared,
            [
                {"cod_producto": "00246", "pvp_referencia": Decimal("12450.50")},
                {"cod_producto": "00999", "pvp_referencia": Decimal("1234.56")},
            ],
        )

    def test_prepare_rows_rejects_row_without_positive_pvp(self) -> None:
        for bad_pvp in ("", "$ 0", "-5"):
            with self.assertRaises(ValueError):
                pvp_loader.prepare_rows(
                    [{"cod_producto": "00246", "pvp_referencia": bad_pvp}],
                    excluded_codes=set(),
                )

    def test_prepare_rows_rejects_conflicting_duplicate_and_dedupes_identical(self) -> None:
        prepared, stats = pvp_loader.prepare_rows(
            [
                {"cod_producto": "00246", "pvp_referencia": "$ 10.00"},
                {"cod_producto": "00246", "pvp_referencia": "$ 10.00"},
            ],
            excluded_codes=set(),
        )
        self.assertEqual(len(prepared), 1)
        self.assertEqual(stats["duplicate_identical_count"], 1)
        with self.assertRaises(ValueError):
            pvp_loader.prepare_rows(
                [
                    {"cod_producto": "00246", "pvp_referencia": "$ 10.00"},
                    {"cod_producto": "00246", "pvp_referencia": "$ 11.00"},
                ],
                excluded_codes=set(),
            )

    def test_repo_path_guard_blocks_paths_inside_repo_and_allows_external(self) -> None:
        repo_root = Path(__file__).resolve().parents[2]
        self.assertTrue(
            pvp_loader.is_path_inside_repo(repo_root / "scripts" / "farmalink" / "dummy.csv", repo_root)
        )
        with tempfile.TemporaryDirectory() as tmpdir:
            self.assertFalse(pvp_loader.is_path_inside_repo(Path(tmpdir) / "outside.csv", repo_root))

    def test_main_dry_run_validates_external_csv_without_network(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            csv_path = Path(tmpdir) / "master.csv"
            csv_path.write_text(
                "codProducto,pvp_referencia\n"
                "00246,$ 12450.50\n"
                "61265,$ 100.00\n"
                "50635,$ 200.00\n"
                "00999,$ 999.99\n",
                encoding="utf-8",
            )
            exit_code = pvp_loader.main(
                ["--input", str(csv_path), "--expected-count", "2"]
            )
            self.assertEqual(exit_code, 0)
            # Wrong expected count aborts before anything else.
            exit_code = pvp_loader.main(
                ["--input", str(csv_path), "--expected-count", "8809"]
            )
            self.assertEqual(exit_code, 1)

    def test_main_refuses_input_inside_repo(self) -> None:
        inside = Path(__file__).resolve().parent / "master.csv"
        self.assertEqual(pvp_loader.main(["--input", str(inside)]), 2)

    def test_update_batches_send_only_cod_producto_and_pvp_referencia(self) -> None:
        captured: list[tuple[str, str, dict[str, str], list[dict[str, object]]]] = []

        def fake_transport(method: str, url: str, headers: dict[str, str], body: bytes | None, _timeout: int):
            captured.append((method, url, headers, json.loads((body or b"[]").decode("utf-8"))))
            return 201, {}, b""

        rows = [
            {"cod_producto": "00246", "pvp_referencia": Decimal("12450.50")},
            {"cod_producto": "00999", "pvp_referencia": Decimal("999.99")},
            {"cod_producto": "01000", "pvp_referencia": Decimal("10")},
        ]
        result = pvp_loader.update_pvp_batches(
            rows,
            supabase_url="https://synthetic.invalid",
            service_role_key="synthetic-key",
            batch_size=2,
            transport=fake_transport,
        )
        self.assertEqual(result, {"batches": 2, "updated": 3})
        self.assertEqual(captured[0][0], "POST")
        self.assertIn("on_conflict=cod_producto", captured[0][1])
        self.assertEqual(captured[0][2]["Prefer"], "resolution=merge-duplicates,return=minimal")
        for _method, _url, _headers, payload in captured:
            for row in payload:
                self.assertEqual(set(row.keys()), {"cod_producto", "pvp_referencia"})
        self.assertEqual(captured[0][3][0], {"cod_producto": "00246", "pvp_referencia": 12450.5})

    def test_preverify_requires_exact_total_and_existence(self) -> None:
        prepared, _stats = pvp_loader.prepare_rows(
            synthetic_raw(),
            excluded_codes=set(pvp_loader.DEFAULT_EXCLUDED_COD_PRODUCTO),
        )

        def fake_transport(_method: str, url: str, _headers: dict[str, str], _body: bytes | None, _timeout: int):
            if "limit=1" in url and "offset=" not in url:
                return 200, {"content-range": "0-0/2"}, b'[{"cod_producto":"00246"}]'
            if "order=cod_producto.asc" in url:
                return 200, {}, b'[{"cod_producto":"00246"},{"cod_producto":"00999"}]'
            raise AssertionError(f"Unexpected URL: {url}")

        report = pvp_loader.preverify_remote_table(
            prepared,
            supabase_url="https://synthetic.invalid",
            service_role_key="synthetic-key",
            expected_count=2,
            transport=fake_transport,
        )
        self.assertTrue(report["ok"])
        self.assertEqual(report["missing_in_remote_count"], 0)
        self.assertEqual(report["extra_in_remote_count"], 0)

        def mismatch_transport(_method: str, url: str, _headers: dict[str, str], _body: bytes | None, _timeout: int):
            if "limit=1" in url and "offset=" not in url:
                return 200, {"content-range": "0-0/2"}, b'[{"cod_producto":"00246"}]'
            return 200, {}, b'[{"cod_producto":"00246"},{"cod_producto":"61265"}]'

        report = pvp_loader.preverify_remote_table(
            prepared,
            supabase_url="https://synthetic.invalid",
            service_role_key="synthetic-key",
            expected_count=2,
            transport=mismatch_transport,
        )
        self.assertFalse(report["ok"])
        self.assertEqual(report["missing_in_remote_count"], 1)
        self.assertEqual(report["extra_in_remote_count"], 1)

    def test_verify_remote_pvp_requires_all_non_null_and_excluded_absent(self) -> None:
        def fake_transport(_method: str, url: str, _headers: dict[str, str], _body: bytes | None, _timeout: int):
            if "pvp_referencia=not.is.null" in url:
                return 200, {"content-range": "0-0/8809"}, b'[{"cod_producto":"00246"}]'
            if "cod_producto=in." in url:
                return 200, {"content-range": "*/0"}, b"[]"
            return 200, {"content-range": "0-0/8809"}, b'[{"cod_producto":"00246"}]'

        report = pvp_loader.verify_remote_pvp(
            supabase_url="https://synthetic.invalid",
            service_role_key="synthetic-key",
            expected_count=8809,
            excluded_codes={"61265", "50635"},
            transport=fake_transport,
        )
        self.assertTrue(report["ok"])
        self.assertEqual(report["pvp_non_null_count"], 8809)
        self.assertEqual(report["excluded_present_count"], 0)


if __name__ == "__main__":
    unittest.main()
