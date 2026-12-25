"""Unit tests for non-secret configuration manifest capture and verification (Ref #1054)."""
import json
from pathlib import Path
import tempfile
import unittest

import config_manifest as cm

SAMPLE_CONFIG = """
[api]
enabled = true
schemas = ["public", "storage", "auth"]
max_rows = 1000

[auth]
enabled = true
site_url = "https://www.autamedica.com"
jwt_expiry = 3600
enable_refresh_token_rotation = true
enable_anonymous_sign_ins = false
minimum_password_length = 12

[auth.email]
enable_confirmations = true

[db]
major_version = 17

[storage]
enabled = true

[realtime]
enabled = true

[functions.memed-mobile-preflight]
verify_jwt = true

[functions.mobile-payments-webhook]
verify_jwt = false
""".lstrip()


class ConfigManifestTests(unittest.TestCase):
    def _make_repo(self, root, config_text=SAMPLE_CONFIG):
        (root / "supabase").mkdir(parents=True, exist_ok=True)
        (root / "supabase" / "config.toml").write_text(config_text, encoding="utf-8")
        (root / "supabase" / "functions" / "memed-mobile-preflight").mkdir(parents=True, exist_ok=True)
        (root / "supabase" / "functions" / "_shared").mkdir(parents=True, exist_ok=True)

    def test_capture_and_verify_roundtrip_passes_without_secrets(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._make_repo(root)
            manifest = cm.capture_manifest(root)
            self.assertFalse(manifest["secrets_included"])
            self.assertEqual(manifest["supabase_config"]["db"]["major_version"], 17)
            self.assertEqual(manifest["edge_function_directories"], ["memed-mobile-preflight"])
            self.assertEqual(
                manifest["supabase_config"]["functions"],
                {
                    "memed-mobile-preflight": {"verify_jwt": True},
                    "mobile-payments-webhook": {"verify_jwt": False},
                },
            )
            report = cm.verify_manifest(root, manifest)
            self.assertTrue(report["passed"])
            self.assertEqual(report["divergences_count"], 0)
            self.assertFalse(report["secrets_included"])

    def test_detects_config_drift_and_anonymous_signin_regression(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._make_repo(root)
            manifest = cm.capture_manifest(root)
            drifted = SAMPLE_CONFIG.replace(
                "enable_anonymous_sign_ins = false",
                "enable_anonymous_sign_ins = true",
            )
            (root / "supabase" / "config.toml").write_text(drifted, encoding="utf-8")
            report = cm.verify_manifest(root, manifest)
            self.assertFalse(report["passed"])
            self.assertIn("supabase_config_checksum_mismatch", report["failures"])
            self.assertIn("anonymous_sign_ins_enabled", report["failures"])

    def test_rejects_secret_like_values_and_secret_filenames(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            fake_key_header = "-----BEGIN " + "PRIVATE KEY-----"
            self._make_repo(root, SAMPLE_CONFIG + f'\n# {fake_key_header}\n')
            with self.assertRaisesRegex(ValueError, "Secret-like material"):
                cm.capture_manifest(root)

        with self.assertRaisesRegex(ValueError, "Secret-like material"):
            cm.assert_no_secrets_in_text("https://user:pass@example.invalid/db")

        with self.assertRaisesRegex(ValueError, "secret-bearing file"):
            cm.sha256_file("/tmp/.env.production")

        with self.assertRaisesRegex(ValueError, "secret-bearing file"):
            cm.sha256_file("/tmp/cert.p12")

    def test_cli_capture_and_verify(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._make_repo(root)
            manifest_path = root / "manifest.json"
            report_path = root / "report.json"
            self.assertEqual(
                cm.main(["capture", "--repo-root", str(root), "--output", str(manifest_path)]),
                0,
            )
            self.assertEqual(
                cm.main([
                    "verify",
                    "--repo-root",
                    str(root),
                    "--manifest",
                    str(manifest_path),
                    "--output",
                    str(report_path),
                ]),
                0,
            )
            report = json.loads(report_path.read_text(encoding="utf-8"))
            self.assertTrue(report["passed"])


if __name__ == "__main__":
    unittest.main()
