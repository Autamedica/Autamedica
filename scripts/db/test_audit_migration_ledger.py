#!/usr/bin/env python3
"""Unit tests for scripts/db/audit_migration_ledger.py (#1052)."""

from __future__ import annotations

import pathlib
import sys
import tempfile
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

from audit_migration_ledger import (
    assert_readonly_sql,
    audit_migrations,
    extract_ddl_objects,
    has_divergence,
    render_markdown,
    LEDGER_AND_CATALOG_SQL,
)


def _base_snapshot(ledger_rows: list[dict], **overrides) -> dict:
    snap = {
        "ledger_rows": ledger_rows,
        "ledger_lockdown": {
            "table_present": True,
            "anon_any_priv": False,
            "authenticated_any_priv": False,
        },
        "tables": ["public.patients", "app_private.ops_backup_runs"],
        "views": ["public.v_public_summary"],
        "columns": ["public.patients.id", "public.patients.care_country"],
        "functions": ["public.can_self_assign_care_team", "app_private.guard_patient_care_country"],
        "policies": ["public.patients::patients_select_own"],
        "indexes": ["idx_patients_care_country"],
        "triggers": ["public.patients::trg_guard_patient_care_country"],
    }
    snap.update(overrides)
    return snap


class TestAuditMigrationLedger(unittest.TestCase):
    def test_builtin_catalog_query_passes_readonly_guard(self) -> None:
        assert_readonly_sql(LEDGER_AND_CATALOG_SQL)

    def test_readonly_guard_rejects_mutations(self) -> None:
        for bad in (
            "DELETE FROM supabase_migrations.schema_migrations;",
            "INSERT INTO public.patients VALUES (1);",
            "UPDATE public.patients SET active = false;",
            "DROP TABLE public.patients;",
            "ALTER TABLE public.patients ADD COLUMN x text;",
        ):
            with self.assertRaises(ValueError):
                assert_readonly_sql(bad)

    def test_extract_ddl_objects_ignores_comments_and_dollar_bodies(self) -> None:
        sql = """
        -- CREATE TABLE public.commented_out (id int);
        /* CREATE FUNCTION public.also_commented() RETURNS void */
        CREATE TABLE IF NOT EXISTS app_private.ops_backup_runs (id uuid primary key);
        ALTER TABLE public.patients ADD COLUMN IF NOT EXISTS care_country text;
        CREATE OR REPLACE FUNCTION public.can_self_assign_care_team(a uuid, b uuid)
        RETURNS boolean LANGUAGE plpgsql AS $$
        BEGIN
          -- CREATE TABLE inside body must be ignored
          PERFORM 1;
          RETURN true;
        END;
        $$;
        CREATE POLICY "patients_select_own" ON public.patients FOR SELECT USING (true);
        CREATE INDEX IF NOT EXISTS idx_patients_care_country ON public.patients(care_country);
        CREATE TRIGGER trg_guard_patient_care_country BEFORE UPDATE ON public.patients
          FOR EACH ROW EXECUTE FUNCTION app_private.guard_patient_care_country();
        """
        created, dropped = extract_ddl_objects(sql)
        self.assertEqual(dropped, set())
        self.assertIn("table:app_private.ops_backup_runs", created)
        self.assertIn("column:public.patients.care_country", created)
        self.assertIn("function:public.can_self_assign_care_team", created)
        self.assertIn("policy:public.patients::patients_select_own", created)
        self.assertIn("index:idx_patients_care_country", created)
        self.assertIn("trigger:public.patients::trg_guard_patient_care_country", created)
        self.assertNotIn("table:public.commented_out", created)
        self.assertNotIn("function:public.also_commented", created)

    def test_clean_repo_and_ledger_has_zero_divergence(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            mdir = pathlib.Path(tmp)
            (mdir / "20261220100000_ops_backup_runs_ledger.sql").write_text(
                "CREATE TABLE IF NOT EXISTS app_private.ops_backup_runs (id uuid);\n",
                encoding="utf-8",
            )
            snap = _base_snapshot(
                [{"version": "20261220100000", "name": "ops_backup_runs_ledger", "statement_count": 3}]
            )
            report = audit_migrations(mdir, snap, environment="test_local")
            self.assertFalse(has_divergence(report))
            self.assertEqual(report["counts"]["only_in_repo"], 0)
            self.assertEqual(report["counts"]["only_in_ledger"], 0)
            self.assertEqual(report["last_common_version"], "20261220100000")

    def test_detects_only_in_repo_and_only_in_ledger_and_fails_closed(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            mdir = pathlib.Path(tmp)
            (mdir / "20261220100000_ops_backup_runs_ledger.sql").write_text(
                "CREATE TABLE IF NOT EXISTS app_private.ops_backup_runs (id uuid);\n",
                encoding="utf-8",
            )
            (mdir / "20261225100000_missing_table_migration.sql").write_text(
                "CREATE TABLE public.never_applied_table (id uuid);\n",
                encoding="utf-8",
            )
            snap = _base_snapshot(
                [
                    {"version": "20261220100000", "name": "ops_backup_runs_ledger", "statement_count": 0},
                    {"version": "20260101000000", "name": "orphan_ledger_entry", "statement_count": 1},
                ]
            )
            report = audit_migrations(mdir, snap, environment="qx_test")
            self.assertTrue(has_divergence(report))
            self.assertEqual(report["counts"]["only_in_repo"], 1)
            self.assertEqual(report["counts"]["only_in_ledger"], 1)
            self.assertEqual(report["counts"]["zero_statement_count"], 1)

            by_ver = {c["version"]: c for c in report["object_checks"]}
            self.assertEqual(by_ver["20261220100000"]["verdict"], "VERIFIED_ALL_OBJECTS_PRESENT")
            self.assertEqual(by_ver["20261225100000"]["verdict"], "MISSING_OBJECTS")
            self.assertEqual(by_ver["20261225100000"]["missing_objects"], ["table:public.never_applied_table"])

            md = render_markdown(report)
            self.assertIn("20261225100000_missing_table_migration.sql", md)
            self.assertIn("orphan_ledger_entry", md)

    def test_superseded_policy_dropped_by_later_migration_is_not_missing(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            mdir = pathlib.Path(tmp)
            (mdir / "20261201000000_old_policy.sql").write_text(
                'CREATE POLICY "legacy_policy" ON public.patients FOR SELECT USING (true);\n',
                encoding="utf-8",
            )
            (mdir / "20261225000000_replace_policy.sql").write_text(
                'DROP POLICY IF EXISTS "legacy_policy" ON public.patients;\n'
                'CREATE POLICY "patients_select_own" ON public.patients FOR SELECT USING (true);\n',
                encoding="utf-8",
            )
            snap = _base_snapshot(
                [
                    {"version": "20261201000000", "name": "old_policy", "statement_count": 0},
                    {"version": "20261225000000", "name": "replace_policy", "statement_count": 0},
                ]
            )
            report = audit_migrations(mdir, snap, environment="qx_test")
            by_ver = {c["version"]: c for c in report["object_checks"]}
            self.assertEqual(by_ver["20261201000000"]["verdict"], "VERIFIED_ALL_OBJECTS_PRESENT")
            self.assertEqual(by_ver["20261201000000"]["superseded_count"], 1)
            self.assertEqual(by_ver["20261225000000"]["verdict"], "VERIFIED_ALL_OBJECTS_PRESENT")

    def test_unlocked_ledger_triggers_divergence(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            mdir = pathlib.Path(tmp)
            (mdir / "20261220100000_ops_backup_runs_ledger.sql").write_text(
                "CREATE TABLE IF NOT EXISTS app_private.ops_backup_runs (id uuid);\n",
                encoding="utf-8",
            )
            snap = _base_snapshot(
                [{"version": "20261220100000", "name": "ops_backup_runs_ledger", "statement_count": 1}],
                ledger_lockdown={
                    "table_present": True,
                    "anon_any_priv": True,
                    "authenticated_any_priv": False,
                },
            )
            report = audit_migrations(mdir, snap, environment="test_local")
            self.assertFalse(report["ledger_locked_down"])
            self.assertTrue(has_divergence(report))


if __name__ == "__main__":
    unittest.main()
