"""Unit tests for GFS backup retention and RPO staleness guards (Ref #1054)."""
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import backup_retention as br


def make_record(
    rec_id,
    started_at,
    *,
    status="completed",
    environment="production",
    retention_until=None,
    pinned=False,
    checksum=None,
    location=None,
):
    finished = started_at + timedelta(minutes=12)
    return {
        "id": rec_id,
        "environment": environment,
        "backup_tier": "daily",
        "started_at": br.format_utc(started_at),
        "finished_at": br.format_utc(finished) if status != "running" else None,
        "status": status,
        "size_bytes": 1024 if status in br.VALID_STATUSES else None,
        "checksum": checksum if checksum is not None else ("a" * 64 if status in br.VALID_STATUSES else None),
        "retention_until": br.format_utc(retention_until) if retention_until else None,
        "storage_location": location or f"r2://autamedica-recovery-offsite-2026/scheduled/{rec_id}",
        "pinned": pinned,
    }


class BackupRetentionTests(unittest.TestCase):
    def test_never_expires_last_valid_backup_even_when_ancient(self):
        now = datetime(2026, 12, 20, 10, 0, tzinfo=timezone.utc)
        ancient = now - timedelta(days=500)
        records = [
            make_record("ancient-valid", ancient, retention_until=ancient + timedelta(days=7)),
            make_record("recent-failed", now - timedelta(hours=2), status="failed", checksum=None),
        ]
        plan = br.evaluate_retention(records, now=now, keep_daily=7, keep_weekly=4, keep_monthly=12)
        self.assertEqual(plan["protected_last_valid_id"], "ancient-valid")
        self.assertEqual(plan["expire"], [])
        self.assertFalse(plan["rpo_ok"])
        self.assertEqual(plan["rpo_reason"], "rpo_threshold_exceeded")

    def test_zero_valid_backups_triggers_rpo_alert_and_refuses_prune(self):
        now = datetime(2026, 12, 20, 10, 0, tzinfo=timezone.utc)
        records = [
            make_record("failed-old", now - timedelta(days=30), status="failed", checksum=None),
        ]
        plan = br.evaluate_retention(records, now=now)
        self.assertFalse(plan["rpo_ok"])
        self.assertEqual(plan["rpo_reason"], "no_valid_backups")
        self.assertEqual(plan["expire"], [])
        with tempfile.TemporaryDirectory() as tmp:
            idx = Path(tmp) / "index.json"
            idx.write_text(json.dumps(records), encoding="utf-8")
            with self.assertRaisesRegex(RuntimeError, "protected last valid"):
                br.apply_prune(
                    plan,
                    idx,
                    r2_endpoint="https://example.r2.cloudflarestorage.com",
                    bucket="autamedica-recovery-offsite-2026",
                    prefix_root="scheduled",
                    apply_changes=True,
                )

    def test_gfs_daily_weekly_monthly_prunes_expired_without_touching_active_tiers(self):
        now = datetime(2026, 12, 20, 10, 0, tzinfo=timezone.utc)
        # Generate 400 days of daily valid backups.
        records = []
        for day_offset in range(400):
            ts = now - timedelta(days=day_offset, hours=4)
            records.append(make_record(f"b-{day_offset:03d}", ts))

        plan = br.evaluate_retention(
            records,
            now=now,
            keep_daily=7,
            keep_weekly=4,
            keep_monthly=12,
            max_rpo_hours=26.0,
        )
        self.assertTrue(plan["rpo_ok"])
        self.assertEqual(plan["protected_last_valid_id"], "b-000")
        kept_ids = {item["id"] for item in plan["keep"]}
        expired_ids = {item["id"] for item in plan["expire"]}
        self.assertIn("b-000", kept_ids)
        self.assertNotIn("b-000", expired_ids)
        # Most recent 7 days are all kept.
        for d in range(7):
            self.assertIn(f"b-{d:03d}", kept_ids)
        # Should keep between 12 and 23 unique backups (7 daily + up to 4 weekly + up to 12 monthly, overlapping).
        self.assertGreaterEqual(len(kept_ids), 12)
        self.assertLessEqual(len(kept_ids), 23)
        self.assertEqual(len(kept_ids) + len(expired_ids), 400)
        self.assertTrue(len(expired_ids) > 370)

    def test_running_and_pinned_backups_are_never_expired(self):
        now = datetime(2026, 12, 20, 10, 0, tzinfo=timezone.utc)
        records = [
            make_record("newest", now - timedelta(hours=1)),
            make_record("old-pinned", now - timedelta(days=450), pinned=True),
            make_record("active-run", now - timedelta(minutes=5), status="running", checksum=None),
        ]
        plan = br.evaluate_retention(records, now=now, keep_daily=1, keep_weekly=1, keep_monthly=1)
        expired_ids = {item["id"] for item in plan["expire"]}
        self.assertEqual(expired_ids, set())

    def test_rejects_credentials_in_storage_location(self):
        now = datetime(2026, 12, 20, 10, 0, tzinfo=timezone.utc)
        bad = make_record(
            "bad-loc",
            now - timedelta(hours=1),
            location="https://user:pass@r2.example.invalid/bucket/run",
        )
        with self.assertRaisesRegex(ValueError, "without credentials"):
            br.evaluate_retention([bad], now=now)

    def test_classify_tier_daily_weekly_monthly(self):
        # 2026-12-01 is 1st of month -> monthly
        monthly = br.classify_tier(datetime(2026, 12, 1, 3, 15, tzinfo=timezone.utc))
        self.assertEqual(monthly["backup_tier"], "monthly")
        # 2026-12-20 is Sunday -> weekly
        weekly = br.classify_tier(datetime(2026, 12, 20, 3, 15, tzinfo=timezone.utc))
        self.assertEqual(weekly["backup_tier"], "weekly")
        # 2026-12-21 is Monday -> daily
        daily = br.classify_tier(datetime(2026, 12, 21, 3, 15, tzinfo=timezone.utc))
        self.assertEqual(daily["backup_tier"], "daily")

    @patch.object(br.subprocess, "run")
    def test_apply_prune_marks_expired_in_index_and_calls_aws_only_for_expired(self, run_mock):
        run_mock.return_value = SimpleNamespace(returncode=0, stdout="", stderr="")
        now = datetime(2026, 12, 20, 10, 0, tzinfo=timezone.utc)
        records = [
            make_record("keep-new", now - timedelta(hours=1)),
            make_record("expire-old", now - timedelta(days=400)),
        ]
        with tempfile.TemporaryDirectory() as tmp:
            idx = Path(tmp) / "index.json"
            idx.write_text(json.dumps({"schema_version": 1, "backups": records}), encoding="utf-8")
            plan = br.evaluate_retention(records, now=now, keep_daily=1, keep_weekly=1, keep_monthly=1)
            self.assertEqual([x["id"] for x in plan["expire"]], ["expire-old"])
            res = br.apply_prune(
                plan,
                idx,
                r2_endpoint="https://example.r2.cloudflarestorage.com",
                bucket="autamedica-recovery-offsite-2026",
                prefix_root="scheduled",
                apply_changes=True,
            )
            self.assertTrue(res["applied"])
            self.assertEqual(res["expired_ids"], ["expire-old"])
            self.assertEqual(run_mock.call_count, 1)
            called_cmd = run_mock.call_args.args[0]
            self.assertIn("s3://autamedica-recovery-offsite-2026/scheduled/expire-old", called_cmd)
            updated = json.loads(idx.read_text(encoding="utf-8"))["backups"]
            status_map = {r["id"]: r["status"] for r in updated}
            self.assertEqual(status_map["keep-new"], "completed")
            self.assertEqual(status_map["expire-old"], "expired")

    def test_check_rpo_cli_exit_codes(self):
        now = datetime(2026, 12, 20, 10, 0, tzinfo=timezone.utc)
        with tempfile.TemporaryDirectory() as tmp:
            fresh_idx = Path(tmp) / "fresh.json"
            fresh_idx.write_text(
                json.dumps([make_record("fresh", now - timedelta(hours=5))]),
                encoding="utf-8",
            )
            stale_idx = Path(tmp) / "stale.json"
            stale_idx.write_text(
                json.dumps([make_record("stale", now - timedelta(hours=30))]),
                encoding="utf-8",
            )
            self.assertEqual(
                br.main(["check-rpo", "--index", str(fresh_idx), "--now", br.format_utc(now), "--max-rpo-hours", "26"]),
                0,
            )
            self.assertEqual(
                br.main(["check-rpo", "--index", str(stale_idx), "--now", br.format_utc(now), "--max-rpo-hours", "26"]),
                2,
            )

    def test_record_restore_test_updates_registry_and_promotes_to_verified(self):
        now = datetime(2026, 12, 25, 10, 0, tzinfo=timezone.utc)
        rec = make_record("b-restore", now - timedelta(hours=2))
        with tempfile.TemporaryDirectory() as tmp:
            idx = Path(tmp) / "index.json"
            idx.write_text(json.dumps({"schema_version": 1, "backups": [rec]}), encoding="utf-8")
            outcome = br.record_restore_test(
                idx,
                "b-restore",
                tested_at=br.format_utc(now),
                restore_result={"passed": True, "verified_tables": 228, "verified_storage_objects": 2},
            )
            self.assertEqual(outcome["status"], "verified")
            self.assertTrue(outcome["passed"])
            saved = json.loads(idx.read_text(encoding="utf-8"))["backups"][0]
            self.assertEqual(saved["restore_tested_at"], br.format_utc(now))
            self.assertEqual(saved["restore_result"]["verified_tables"], 228)
            # Re-evaluating retention with restore_tested_at + restore_result succeeds.
            plan = br.evaluate_retention([saved], now=now)
            self.assertTrue(plan["rpo_ok"])

    def test_rejects_missing_or_credential_bearing_restore_result(self):
        now = datetime(2026, 12, 25, 10, 0, tzinfo=timezone.utc)
        bad_missing = make_record("b-missing", now - timedelta(hours=1))
        bad_missing["restore_tested_at"] = br.format_utc(now)
        with self.assertRaisesRegex(ValueError, "requires restore_result"):
            br.evaluate_retention([bad_missing], now=now)

        bad_cred = make_record("b-cred", now - timedelta(hours=1))
        bad_cred["restore_tested_at"] = br.format_utc(now)
        bad_cred["restore_result"] = {"note": "https://user:pass@db.example.invalid/postgres"}
        with self.assertRaisesRegex(ValueError, "must not contain credentials"):
            br.evaluate_retention([bad_cred], now=now)

    def test_check_alert_fires_on_simulated_backup_failure_or_rpo_delay(self):
        now = datetime(2026, 12, 25, 10, 0, tzinfo=timezone.utc)
        with tempfile.TemporaryDirectory() as tmp:
            # Healthy: latest run succeeded within RPO.
            ok_idx = Path(tmp) / "ok.json"
            ok_idx.write_text(
                json.dumps([make_record("ok-1", now - timedelta(hours=3))]),
                encoding="utf-8",
            )
            self.assertEqual(
                br.main(["check-alert", "--index", str(ok_idx), "--now", br.format_utc(now)]),
                0,
            )

            # Simulated failure: even when an older valid backup is within RPO,
            # a failed latest run MUST trigger alert exit code 2.
            fail_records = [
                make_record("valid-prev", now - timedelta(hours=6)),
                make_record("failed-now", now - timedelta(minutes=15), status="failed", checksum=None),
            ]
            alert = br.evaluate_alert(fail_records, now=now, max_rpo_hours=26.0)
            self.assertTrue(alert["alert_required"])
            self.assertIn("latest_backup_failed", alert["reasons"])
            self.assertTrue(alert["pii_redacted"])
            fail_idx = Path(tmp) / "fail.json"
            fail_idx.write_text(json.dumps(fail_records), encoding="utf-8")
            self.assertEqual(
                br.main(["check-alert", "--index", str(fail_idx), "--now", br.format_utc(now)]),
                2,
            )

            # RPO delay without failure also triggers alert exit code 2.
            stale_records = [make_record("stale-valid", now - timedelta(hours=30))]
            stale_alert = br.evaluate_alert(stale_records, now=now, max_rpo_hours=26.0)
            self.assertTrue(stale_alert["alert_required"])
            self.assertIn("rpo_threshold_exceeded", stale_alert["reasons"])


if __name__ == "__main__":
    unittest.main()
