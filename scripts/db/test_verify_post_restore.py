"""Unit tests for isolated post-restore verification guards (Ref #1054)."""
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest import mock

import verify_post_restore as vpr


def base_inputs():
    return {
        "table_counts": [
            {"table": "app_private.ops_backup_runs", "row_count": 2},
            {"table": "public.patients", "row_count": 10},
        ],
        "storage_info": {
            "storage_schema_present": True,
            "buckets": [
                {
                    "bucket_id": "medical-documents",
                    "public": False,
                    "object_count": 3,
                    "total_bytes": 4096,
                    "missing_size_metadata_count": 0,
                    "missing_etag_metadata_count": 0,
                }
            ],
            "orphan_objects_without_bucket": 0,
        },
        "security_info": {
            "dangerous_table_privileges": [],
            "exposed_private_tables": [],
            "tables_without_rls_public": [],
            "tables_without_rls_private": [],
            "storage_objects_rls_enabled": True,
            "ops_backup_runs_present": True,
            "ops_backup_runs_locked_down": True,
            "anon_executable_functions": [
                "public.cancel_pharmacy_consultation_request(uuid, text)"
            ],
        },
        "fk_info": {"validated_fks": [{"schema": "public", "table": "appointments"}], "not_valid_fk_count": 0},
        "fk_violations": 0,
        "migrations_info": {"table_present": True, "versions": ["20261219220000", "20261220100000"]},
        "repo_versions": ["20261219220000", "20261220100000"],
    }


class VerifyPostRestoreTests(unittest.TestCase):
    def test_blocks_production_and_hosted_supabase_dsns(self):
        for forbidden in (
            "postgresql://postgres:secret@db.qxjjrpksmwwrmubhvjew.supabase.co:5432/postgres",
            "postgresql://postgres.qxjjrpksmwwrmubhvjew:secret@aws-1-sa-east-1.pooler.supabase.com:5432/postgres",
            "postgresql://postgres:secret@db.otherproject.supabase.co:5432/postgres",
            "postgresql://postgres:secret@10.0.0.5:5432/postgres",
        ):
            with self.assertRaises(ValueError):
                vpr.validate_isolated_dsn(forbidden)
        self.assertEqual(
            vpr.validate_isolated_dsn("postgresql://postgres:postgres@127.0.0.1:54322/postgres"),
            "127.0.0.1",
        )
        # Even with --allow-isolated-host, production and supabase.co stay blocked.
        with self.assertRaises(ValueError):
            vpr.validate_isolated_dsn(
                "postgresql://postgres:secret@db.qxjjrpksmwwrmubhvjew.supabase.co:5432/postgres",
                allow_isolated_host=True,
            )

    def test_passing_evaluation_reports_zero_divergences(self):
        report = vpr.evaluate_report(
            **base_inputs(),
            expected_manifest={
                "tables": {"app_private.ops_backup_runs": 2, "public.patients": 10},
                "storage_buckets": {"medical-documents": {"object_count": 3, "total_bytes": 4096}},
            },
            anon_allowlist=["public.cancel_pharmacy_consultation_request(uuid, text)"],
            require_all_public_rls=True,
            require_ops_ledger=True,
        )
        self.assertTrue(report["passed"])
        self.assertEqual(report["failures"], [])
        self.assertEqual(report["divergences_count"], 0)
        self.assertTrue(report["pii_redacted"])

    def test_detects_migration_drift_orphan_storage_and_anon_rpc_outside_allowlist(self):
        data = base_inputs()
        data["storage_info"]["orphan_objects_without_bucket"] = 1
        data["migrations_info"]["versions"] = ["20261219220000"]
        data["security_info"]["anon_executable_functions"].append("public.unexpected_rpc(uuid)")
        data["security_info"]["ops_backup_runs_locked_down"] = False

        report = vpr.evaluate_report(
            **data,
            anon_allowlist=["public.cancel_pharmacy_consultation_request(uuid, text)"],
            require_ops_ledger=True,
        )
        self.assertFalse(report["passed"])
        self.assertIn("orphan_storage_objects", report["failures"])
        self.assertIn("migration_ledger_drift", report["failures"])
        self.assertIn("anon_executable_functions_outside_allowlist", report["failures"])
        self.assertIn("ops_backup_runs_not_locked_down", report["failures"])
        self.assertEqual(report["migrations"]["missing_in_db"], ["20261220100000"])

    def test_blocks_app_private_and_critical_rpcs_executable_by_anon_even_without_allowlist(self):
        data = base_inputs()
        data["security_info"]["anon_executable_functions"] = [
            "app_private.secret_helper()",
            "public.drain_notification_queue(integer)",
        ]
        report = vpr.evaluate_report(**data)
        self.assertFalse(report["passed"])
        self.assertIn("anon_executable_app_private_functions", report["failures"])
        self.assertIn("anon_executable_critical_rpcs", report["failures"])

    def test_reads_repo_migration_versions(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "20261219220000_first.sql").write_text("-- a", encoding="utf-8")
            (root / "20261220100000_second.sql").write_text("-- b", encoding="utf-8")
            (root / "README.md").write_text("ignore", encoding="utf-8")
            self.assertEqual(
                vpr.read_repo_migration_versions(root),
                ["20261219220000", "20261220100000"],
            )

    def test_table_counts_sql_quotes_identifiers_and_rejects_foreign_schema(self):
        sql = vpr.table_counts_sql([{"schema": "public", "name": 'weird"table'}])
        self.assertIn('"public"."weird""table"', sql)
        with self.assertRaises(ValueError):
            vpr.table_counts_sql([{"schema": "vault", "name": "secrets"}])

    def test_storage_reconciliation_sql_avoids_nested_aggregates(self):
        sql = vpr.storage_reconciliation_sql()
        agg_idx = sql.index("jsonb_agg(")
        derived_idx = sql.index("FROM (", agg_idx)
        agg_expr = sql[agg_idx:derived_idx]
        self.assertNotIn("count(", agg_expr)
        self.assertNotIn("sum(", agg_expr)
        self.assertIn("GROUP BY b.id, b.public", sql[derived_idx:])
        self.assertIn(") bs", sql[derived_idx:])

    def test_foreign_key_catalog_sql_aggregates_over_derived_table(self):
        sql = vpr.foreign_key_catalog_sql()
        agg_idx = sql.index("jsonb_agg(")
        derived_idx = sql.index("FROM (", agg_idx)
        agg_expr = sql[agg_idx:derived_idx]
        self.assertNotIn("array_agg(", agg_expr)
        self.assertNotIn("json_agg(", agg_expr)
        self.assertIn(") fk", sql[derived_idx:])

    def test_run_readonly_sql_reports_stage_and_sqlstate_without_leaking_stderr(self):
        fake = subprocess.CompletedProcess(
            args=["psql"],
            returncode=3,
            stdout="",
            stderr="ERROR:  42803: aggregate function calls cannot be nested\nDETAIL:  sensitive_patient_name\n",
        )
        with mock.patch.object(vpr.subprocess, "run", return_value=fake) as run_mock:
            with self.assertRaises(RuntimeError) as ctx:
                vpr.run_readonly_sql(
                    "SELECT 1;",
                    dsn="postgresql://postgres:postgres@127.0.0.1:54322/postgres",
                    stage="storage_reconciliation",
                )
        called_cmd = run_mock.call_args.args[0]
        self.assertIn("VERBOSITY=verbose", called_cmd)
        msg = str(ctx.exception)
        self.assertIn("storage_reconciliation", msg)
        self.assertIn("SQLSTATE=42803", msg)
        self.assertNotIn("sensitive_patient_name", msg)


if __name__ == "__main__":
    unittest.main()
