"""Unit tests for isolated synthetic restore smoke harness guards (Ref #1054)."""
import tempfile
import unittest

import isolated_restore_smoke as smoke


class IsolatedRestoreSmokeTests(unittest.TestCase):
    def test_refuses_to_run_when_production_credentials_are_present(self):
        smoke.check_no_production_credentials({})
        for var in ("SUPABASE_DB_URL", "SUPABASE_SERVICE_ROLE_KEY", "R2_ACCESS_KEY_ID", "PGPASSWORD"):
            with self.assertRaisesRegex(RuntimeError, "Production-like credentials"):
                smoke.check_no_production_credentials({var: "synthetic-placeholder"})

    def test_prepare_source_config_sets_project_id_and_pg17(self):
        raw = '[api]\nenabled = true\n\n[db]\nmajor_version = 15\n'
        updated = smoke.prepare_source_config(raw, project_id="autamedica-recovery-drill")
        self.assertTrue(updated.startswith('project_id = "autamedica-recovery-drill"\n'))
        self.assertIn("major_version = 17", updated)

        with_id = 'project_id = "old"\n[db]\nmajor_version = 17\n'
        replaced = smoke.prepare_source_config(with_id, project_id="autamedica-recovery-drill")
        self.assertIn('project_id = "autamedica-recovery-drill"', replaced)
        self.assertNotIn('project_id = "old"', replaced)

    def test_include_migrations_ledger_strips_supabase_migrations_exclusions(self):
        script = (
            'pg_dump \\\n'
            '  --exclude-schema "extensions|supabase_migrations|vault" \\\n'
            '  --exclude-table "supabase_migrations.schema_migrations" \\\n'
            '  | sed "s/extensions|supabase_migrations|vault//"\n'
        )
        updated = smoke.include_migrations_ledger(script)
        self.assertNotIn("supabase_migrations", updated)
        self.assertIn('--exclude-schema "extensions|vault"', updated)
        self.assertIn('sed "s/extensions|vault//"', updated)

    def test_build_expected_verification_manifest_excludes_object_names_and_pii(self):
        manifest = smoke.build_expected_verification_manifest(
            [["public.patients", 0, "d41d8cd98f00b204e9800998ecf8427e"]],
            [{"bucket_id": "synthetic-restore-smoke", "name": "private/secret.pdf", "bytes": 42}],
        )
        self.assertEqual(manifest["tables"], {"public.patients": 0})
        self.assertEqual(manifest["storage_files"], [{"bucket_id": "synthetic-restore-smoke", "bytes": 42}])
        self.assertNotIn("secret.pdf", str(manifest))

    def test_exercise_retention_and_alerts_verifies_promotion_prune_and_alerts(self):
        with tempfile.TemporaryDirectory() as tmp:
            res = smoke.exercise_retention_and_alerts(
                tmp,
                "syn-001",
                "f" * 64,
                8192,
                {"passed": True, "verified_tables": 10},
            )
            self.assertTrue(res["registry_verified_promotion"])
            self.assertTrue(res["protected_last_valid"])
            self.assertTrue(res["simulated_failure_alert_fired"])
            self.assertTrue(res["simulated_rpo_delay_alert_fired"])
            self.assertEqual(res["expired_candidate_count"], 1)


if __name__ == "__main__":
    unittest.main()
