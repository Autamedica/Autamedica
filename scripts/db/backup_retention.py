"""GFS backup retention engine and RPO staleness checker (Ref #1054).

Pure standard-library implementation with fail-closed invariants:
- Retention tiers: daily (default 7), weekly (default 4), monthly (default 12).
- NEVER expires or deletes the last valid backup, regardless of age.
- NEVER deletes running/in-progress or pinned backups.
- NEVER prunes when the backup index has zero valid backups or malformed entries.
- NEVER logs credentials, tokens, or clinical/PII data.
"""
import argparse
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import urlsplit

VALID_STATUSES = frozenset({"completed", "verified"})
PROTECTED_STATUSES = frozenset({"running"})
ALL_STATUSES = frozenset({"running", "completed", "verified", "failed", "expired"})
SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
CREDENTIAL_URL_RE = re.compile(
    r"(://[^/\s]+:[^/\s]+@|[?&](?:token|key|secret|signature|password)=|secret_access_key|service_role)",
    re.IGNORECASE,
)


def parse_utc(value, field_name="timestamp"):
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"Missing or invalid {field_name}")
    text = value.strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    dt = datetime.fromisoformat(text)
    if dt.tzinfo is None:
        raise ValueError(f"{field_name} must include timezone offset")
    return dt.astimezone(timezone.utc)


def format_utc(dt):
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def validate_storage_location(location):
    if not isinstance(location, str) or not location.strip():
        raise ValueError("storage_location is required")
    if CREDENTIAL_URL_RE.search(location):
        raise ValueError("storage_location must be a logical path without credentials")
    if ".." in location.split("/"):
        raise ValueError("storage_location must not contain path traversal")
    return location.strip()


def classify_tier(timestamp_utc, *, keep_daily=7, keep_weekly=4, keep_monthly=12):
    """Assign GFS tier and retention_until for a backup timestamp."""
    if keep_daily < 1 or keep_weekly < 1 or keep_monthly < 1:
        raise ValueError("Retention counts must be >= 1")
    ts = timestamp_utc.astimezone(timezone.utc)
    if ts.day == 1:
        tier = "monthly"
        retention_until = ts + timedelta(days=31 * keep_monthly)
    elif ts.weekday() == 6:  # Sunday UTC
        tier = "weekly"
        retention_until = ts + timedelta(days=7 * keep_weekly)
    else:
        tier = "daily"
        retention_until = ts + timedelta(days=keep_daily)
    return {
        "backup_tier": tier,
        "retention_until": format_utc(retention_until),
    }


def _validate_record(raw):
    if not isinstance(raw, dict):
        raise ValueError("Backup index record must be a JSON object")
    rec_id = raw.get("id")
    if not isinstance(rec_id, str) or not rec_id.strip():
        raise ValueError("Backup record missing id")
    status = raw.get("status")
    if status not in ALL_STATUSES:
        raise ValueError(f"Backup record {rec_id} has invalid status")
    started_at = parse_utc(raw.get("started_at"), "started_at")
    finished_at = parse_utc(raw["finished_at"], "finished_at") if raw.get("finished_at") else None
    if finished_at is not None and finished_at < started_at:
        raise ValueError(f"Backup record {rec_id} has finished_at < started_at")
    location = validate_storage_location(raw.get("storage_location"))
    checksum = raw.get("checksum")
    if status in VALID_STATUSES:
        if not isinstance(checksum, str) or not SHA256_RE.fullmatch(checksum):
            raise ValueError(f"Valid backup record {rec_id} requires 64-char hex sha256 checksum")
    elif checksum is not None and (not isinstance(checksum, str) or not SHA256_RE.fullmatch(checksum)):
        raise ValueError(f"Backup record {rec_id} has invalid checksum format")
    retention_until = parse_utc(raw["retention_until"], "retention_until") if raw.get("retention_until") else None
    restore_tested_at = (
        parse_utc(raw["restore_tested_at"], "restore_tested_at")
        if raw.get("restore_tested_at")
        else None
    )
    restore_result = raw.get("restore_result")
    if restore_tested_at is not None and restore_result is None:
        raise ValueError(f"Backup record {rec_id} requires restore_result when restore_tested_at is set")
    if restore_result is not None:
        if not isinstance(restore_result, dict):
            raise ValueError(f"Backup record {rec_id} restore_result must be a JSON object")
        serialized_result = json.dumps(restore_result, sort_keys=True)
        if CREDENTIAL_URL_RE.search(serialized_result):
            raise ValueError(f"Backup record {rec_id} restore_result must not contain credentials")
    return {
        "id": rec_id.strip(),
        "environment": str(raw.get("environment") or "production"),
        "backup_tier": str(raw.get("backup_tier") or "daily"),
        "started_at": started_at,
        "finished_at": finished_at,
        "status": status,
        "checksum": checksum,
        "size_bytes": raw.get("size_bytes"),
        "retention_until": retention_until,
        "storage_location": location,
        "restore_tested_at": restore_tested_at,
        "restore_result": restore_result,
        "pinned": bool(raw.get("pinned", False)),
    }


def evaluate_retention(
    records,
    *,
    now=None,
    keep_daily=7,
    keep_weekly=4,
    keep_monthly=12,
    max_rpo_hours=26.0,
    environment=None,
):
    """Compute keep/expire retention plan and RPO freshness state.

    Guarantees:
    - Never marks the last valid backup for expiration.
    - Never marks running or pinned backups for expiration.
    - Never expires anything if there are zero valid backups.
    """
    if keep_daily < 1 or keep_weekly < 1 or keep_monthly < 1:
        raise ValueError("Retention counts must be >= 1")
    if max_rpo_hours <= 0:
        raise ValueError("max_rpo_hours must be > 0")
    if not isinstance(records, list):
        raise ValueError("Backup index must be a JSON list")

    now_utc = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    validated = [_validate_record(r) for r in records]
    seen_ids = set()
    for rec in validated:
        if rec["id"] in seen_ids:
            raise ValueError(f"Duplicate backup id in index: {rec['id']}")
        seen_ids.add(rec["id"])

    if environment is not None:
        validated = [r for r in validated if r["environment"] == environment]

    valid = [r for r in validated if r["status"] in VALID_STATUSES]
    valid.sort(key=lambda r: (r["started_at"], r["id"]), reverse=True)

    if not valid:
        return {
            "evaluated_at": format_utc(now_utc),
            "environment": environment or "all",
            "total_records": len(validated),
            "valid_count": 0,
            "protected_last_valid_id": None,
            "latest_valid_started_at": None,
            "latest_valid_age_hours": None,
            "max_rpo_hours": max_rpo_hours,
            "rpo_ok": False,
            "rpo_reason": "no_valid_backups",
            "keep": [
                {"id": r["id"], "status": r["status"], "reasons": ["no_valid_backup_safety_hold"]}
                for r in validated
                if r["status"] != "expired"
            ],
            "expire": [],
        }

    last_valid = valid[0]
    last_valid_id = last_valid["id"]
    age_hours = max(0.0, (now_utc - last_valid["started_at"]).total_seconds() / 3600.0)
    rpo_ok = age_hours <= max_rpo_hours
    rpo_reason = "within_rpo" if rpo_ok else "rpo_threshold_exceeded"

    reasons_by_id = {r["id"]: [] for r in validated}
    reasons_by_id[last_valid_id].append("last_valid_protected")

    for rec in validated:
        if rec["pinned"]:
            reasons_by_id[rec["id"]].append("pinned")
        if rec["status"] in PROTECTED_STATUSES:
            reasons_by_id[rec["id"]].append("in_progress")

    # Select GFS slots from valid backups (already sorted newest-first).
    daily_days = set()
    weekly_keys = set()
    monthly_keys = set()

    for rec in valid:
        ts = rec["started_at"]
        day_key = (ts.year, ts.month, ts.day)
        iso_year, iso_week, _ = ts.isocalendar()
        week_key = (iso_year, iso_week)
        month_key = (ts.year, ts.month)

        if len(daily_days) < keep_daily and day_key not in daily_days:
            daily_days.add(day_key)
            reasons_by_id[rec["id"]].append("daily")

        if len(weekly_keys) < keep_weekly and week_key not in weekly_keys:
            weekly_keys.add(week_key)
            reasons_by_id[rec["id"]].append("weekly")

        if len(monthly_keys) < keep_monthly and month_key not in monthly_keys:
            monthly_keys.add(month_key)
            reasons_by_id[rec["id"]].append("monthly")

        if rec["retention_until"] is not None and rec["retention_until"] > now_utc:
            reasons_by_id[rec["id"]].append("retention_window_active")

    keep = []
    expire = []
    for rec in sorted(validated, key=lambda r: (r["started_at"], r["id"]), reverse=True):
        if rec["status"] == "expired":
            continue
        reasons = reasons_by_id[rec["id"]]
        if reasons:
            keep.append({
                "id": rec["id"],
                "started_at": format_utc(rec["started_at"]),
                "status": rec["status"],
                "storage_location": rec["storage_location"],
                "reasons": reasons,
            })
        elif rec["status"] in VALID_STATUSES:
            # Explicit defense-in-depth assertion: last valid backup is NEVER expired.
            if rec["id"] == last_valid_id:
                raise RuntimeError("Invariant violation: attempted to expire last valid backup")
            expire.append({
                "id": rec["id"],
                "started_at": format_utc(rec["started_at"]),
                "status": rec["status"],
                "storage_location": rec["storage_location"],
                "reason": "retention_expired",
            })
        else:
            # Failed runs older than keep_daily days are eligible for cleanup
            # only because at least one valid backup exists (checked above).
            failed_age_days = (now_utc - rec["started_at"]).total_seconds() / 86400.0
            if failed_age_days > keep_daily:
                expire.append({
                    "id": rec["id"],
                    "started_at": format_utc(rec["started_at"]),
                    "status": rec["status"],
                    "storage_location": rec["storage_location"],
                    "reason": "failed_artifact_expired",
                })
            else:
                keep.append({
                    "id": rec["id"],
                    "started_at": format_utc(rec["started_at"]),
                    "status": rec["status"],
                    "storage_location": rec["storage_location"],
                    "reasons": ["recent_failed_diagnostic_window"],
                })

    return {
        "evaluated_at": format_utc(now_utc),
        "environment": environment or "all",
        "total_records": len(validated),
        "valid_count": len(valid),
        "protected_last_valid_id": last_valid_id,
        "latest_valid_started_at": format_utc(last_valid["started_at"]),
        "latest_valid_age_hours": round(age_hours, 2),
        "max_rpo_hours": max_rpo_hours,
        "rpo_ok": rpo_ok,
        "rpo_reason": rpo_reason,
        "keep_count": len(keep),
        "expire_count": len(expire),
        "keep": keep,
        "expire": expire,
    }


def parse_r2_prefix(storage_location, expected_bucket, allowed_root_prefix):
    """Extract and validate an S3 key prefix from logical storage_location."""
    parsed = urlsplit(storage_location)
    if parsed.scheme not in ("r2", "s3"):
        raise ValueError("Unsupported logical storage scheme for R2 prune")
    if parsed.netloc != expected_bucket:
        raise ValueError("Backup storage_location bucket mismatch")
    key_prefix = parsed.path.lstrip("/")
    if not key_prefix or ".." in key_prefix.split("/"):
        raise ValueError("Unsafe backup storage prefix")
    root = allowed_root_prefix.strip("/")
    if root and not (key_prefix == root or key_prefix.startswith(root + "/")):
        raise ValueError("Backup prefix outside allowed root prefix")
    return key_prefix


def load_index(path):
    raw = json.loads(Path(path).read_text(encoding="utf-8"))
    if isinstance(raw, dict) and isinstance(raw.get("backups"), list):
        return raw, raw["backups"]
    if isinstance(raw, list):
        return None, raw
    raise ValueError("Backup index must be a JSON list or an object with a 'backups' list")


def save_index(path, wrapper, records):
    payload = dict(wrapper, backups=records) if isinstance(wrapper, dict) else records
    Path(path).write_text(json.dumps(payload, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def record_index_entry(index_path, entry):
    _validate_record(entry)
    path = Path(index_path)
    if path.exists():
        wrapper, records = load_index(path)
    else:
        wrapper, records = {"schema_version": 1, "backups": []}, []

    updated = False
    for idx, existing in enumerate(records):
        if existing.get("id") == entry["id"]:
            old_checksum = existing.get("checksum")
            new_checksum = entry.get("checksum")
            if old_checksum and new_checksum and old_checksum != new_checksum:
                raise ValueError(f"Conflicting checksum for existing backup id {entry['id']}")
            records[idx] = entry
            updated = True
            break
    if not updated:
        records.append(entry)
    save_index(path, wrapper, records)
    return {"recorded_id": entry["id"], "total_records": len(records), "updated": updated}


def record_restore_test(
    index_path,
    backup_id,
    *,
    tested_at,
    restore_result,
    promote_verified=True,
):
    """Record isolated restore verification outcome on an existing backup record."""
    if not isinstance(backup_id, str) or not backup_id.strip():
        raise ValueError("backup_id is required")
    tested_dt = parse_utc(tested_at, "restore_tested_at") if isinstance(tested_at, str) else tested_at.astimezone(timezone.utc)
    if not isinstance(restore_result, dict):
        raise ValueError("restore_result must be a JSON object")
    if CREDENTIAL_URL_RE.search(json.dumps(restore_result, sort_keys=True)):
        raise ValueError("restore_result must not contain credentials")

    path = Path(index_path)
    wrapper, records = load_index(path)
    target = None
    for rec in records:
        if rec.get("id") == backup_id.strip():
            target = rec
            break
    if target is None:
        raise ValueError(f"Backup id not found in index: {backup_id}")

    updated_entry = dict(target)
    updated_entry["restore_tested_at"] = format_utc(tested_dt)
    updated_entry["restore_result"] = restore_result
    if promote_verified and restore_result.get("passed") is True and updated_entry.get("status") == "completed":
        updated_entry["status"] = "verified"
    _validate_record(updated_entry)

    for idx, rec in enumerate(records):
        if rec.get("id") == backup_id.strip():
            records[idx] = updated_entry
            break
    save_index(path, wrapper, records)
    return {
        "backup_id": updated_entry["id"],
        "status": updated_entry["status"],
        "restore_tested_at": updated_entry["restore_tested_at"],
        "passed": bool(restore_result.get("passed", False)),
    }


def evaluate_alert(
    records,
    *,
    now=None,
    max_rpo_hours=26.0,
    environment=None,
):
    """Evaluate whether a backup failure or RPO delay alert must fire."""
    now_utc = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    plan = evaluate_retention(
        records,
        now=now_utc,
        max_rpo_hours=max_rpo_hours,
        environment=environment,
    )
    validated = [_validate_record(r) for r in records]
    if environment is not None:
        validated = [r for r in validated if r["environment"] == environment]
    validated.sort(key=lambda r: (r["started_at"], r["id"]), reverse=True)

    reasons = []
    latest_run = validated[0] if validated else None
    if latest_run is not None and latest_run["status"] == "failed":
        reasons.append("latest_backup_failed")
    if not plan["rpo_ok"]:
        reasons.append(plan["rpo_reason"])

    return {
        "evaluated_at": plan["evaluated_at"],
        "environment": plan["environment"],
        "alert_required": len(reasons) > 0,
        "reasons": reasons,
        "rpo_ok": plan["rpo_ok"],
        "latest_run_id": latest_run["id"] if latest_run else None,
        "latest_run_status": latest_run["status"] if latest_run else None,
        "latest_valid_id": plan["protected_last_valid_id"],
        "latest_valid_age_hours": plan["latest_valid_age_hours"],
        "max_rpo_hours": max_rpo_hours,
        "pii_redacted": True,
    }


def apply_prune(plan, index_path, *, r2_endpoint, bucket, prefix_root, apply_changes=False):
    if not r2_endpoint.startswith("https://"):
        raise ValueError("r2_endpoint must use https://")
    protected_id = plan.get("protected_last_valid_id")
    if not protected_id:
        raise RuntimeError("Refusing to prune without a verified protected last valid backup")

    deleted_ids = []
    for item in plan["expire"]:
        if item["id"] == protected_id:
            raise RuntimeError("Invariant violation: refused to delete protected last valid backup")
        key_prefix = parse_r2_prefix(item["storage_location"], bucket, prefix_root)
        target_uri = f"s3://{bucket}/{key_prefix}"
        if apply_changes:
            result = subprocess.run(
                [
                    "aws",
                    "--endpoint-url",
                    r2_endpoint,
                    "s3",
                    "rm",
                    target_uri,
                    "--recursive",
                    "--only-show-errors",
                ],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                timeout=300,
                check=False,
            )
            if result.returncode != 0:
                raise RuntimeError(f"R2 prune failed for backup id={item['id']} (exit {result.returncode})")
        deleted_ids.append(item["id"])

    if apply_changes and deleted_ids:
        wrapper, records = load_index(index_path)
        deleted_set = set(deleted_ids)
        for rec in records:
            if rec.get("id") in deleted_set:
                rec["status"] = "expired"
        save_index(index_path, wrapper, records)

    return {
        "applied": bool(apply_changes),
        "protected_last_valid_id": protected_id,
        "expired_ids": deleted_ids,
        "expired_count": len(deleted_ids),
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description="AutaMedica GFS backup retention & RPO checker")
    sub = parser.add_subparsers(dest="command", required=True)

    p_cls = sub.add_parser("classify", help="Classify a timestamp into GFS tier and retention_until")
    p_cls.add_argument("--timestamp", required=True)
    p_cls.add_argument("--keep-daily", type=int, default=7)
    p_cls.add_argument("--keep-weekly", type=int, default=4)
    p_cls.add_argument("--keep-monthly", type=int, default=12)

    for name in ("plan", "check-rpo", "check-alert", "prune"):
        p = sub.add_parser(name)
        p.add_argument("--index", required=True)
        p.add_argument("--now", help="Override UTC timestamp (ISO-8601) for deterministic runs")
        p.add_argument("--environment", help="Filter records by environment")
        p.add_argument("--keep-daily", type=int, default=7)
        p.add_argument("--keep-weekly", type=int, default=4)
        p.add_argument("--keep-monthly", type=int, default=12)
        p.add_argument("--max-rpo-hours", type=float, default=26.0)
        if name == "prune":
            p.add_argument("--r2-endpoint", required=True)
            p.add_argument("--bucket", required=True)
            p.add_argument("--prefix-root", default="scheduled")
            p.add_argument("--apply", action="store_true", help="Execute R2 deletion (default dry-run)")

    p_rec = sub.add_parser("record-index", help="Record or update a backup entry in index JSON")
    p_rec.add_argument("--index", required=True)
    p_rec.add_argument("--entry-json", required=True, help="JSON string or @path to JSON file")

    p_rst = sub.add_parser("record-restore-test", help="Record isolated restore verification result in index JSON")
    p_rst.add_argument("--index", required=True)
    p_rst.add_argument("--backup-id", required=True)
    p_rst.add_argument("--tested-at", required=True)
    p_rst.add_argument("--result-json", required=True, help="JSON string or @path to JSON file")
    p_rst.add_argument("--no-promote", action="store_true", help="Do not promote completed -> verified on pass")

    args = parser.parse_args(argv)

    if args.command == "classify":
        ts = parse_utc(args.timestamp)
        out = classify_tier(
            ts,
            keep_daily=args.keep_daily,
            keep_weekly=args.keep_weekly,
            keep_monthly=args.keep_monthly,
        )
        print(json.dumps(out, sort_keys=True))
        return 0

    if args.command == "record-index":
        raw_entry = args.entry_json
        if raw_entry.startswith("@"):
            entry = json.loads(Path(raw_entry[1:]).read_text(encoding="utf-8"))
        else:
            entry = json.loads(raw_entry)
        out = record_index_entry(args.index, entry)
        print(json.dumps(out, sort_keys=True))
        return 0

    if args.command == "record-restore-test":
        raw_result = args.result_json
        if raw_result.startswith("@"):
            result_obj = json.loads(Path(raw_result[1:]).read_text(encoding="utf-8"))
        else:
            result_obj = json.loads(raw_result)
        out = record_restore_test(
            args.index,
            args.backup_id,
            tested_at=args.tested_at,
            restore_result=result_obj,
            promote_verified=not args.no_promote,
        )
        print(json.dumps(out, sort_keys=True))
        return 0

    _, records = load_index(args.index)
    now_dt = parse_utc(args.now, "now") if args.now else datetime.now(timezone.utc)
    if args.command == "check-alert":
        alert = evaluate_alert(
            records,
            now=now_dt,
            max_rpo_hours=args.max_rpo_hours,
            environment=args.environment,
        )
        print(json.dumps(alert, indent=2, sort_keys=True))
        return 2 if alert["alert_required"] else 0

    plan = evaluate_retention(
        records,
        now=now_dt,
        keep_daily=args.keep_daily,
        keep_weekly=args.keep_weekly,
        keep_monthly=args.keep_monthly,
        max_rpo_hours=args.max_rpo_hours,
        environment=args.environment,
    )

    if args.command == "plan":
        print(json.dumps(plan, indent=2, sort_keys=True))
        return 0

    if args.command == "check-rpo":
        summary = {
            "evaluated_at": plan["evaluated_at"],
            "environment": plan["environment"],
            "valid_count": plan["valid_count"],
            "protected_last_valid_id": plan["protected_last_valid_id"],
            "latest_valid_started_at": plan["latest_valid_started_at"],
            "latest_valid_age_hours": plan["latest_valid_age_hours"],
            "max_rpo_hours": plan["max_rpo_hours"],
            "rpo_ok": plan["rpo_ok"],
            "rpo_reason": plan["rpo_reason"],
        }
        print(json.dumps(summary, indent=2, sort_keys=True))
        return 0 if plan["rpo_ok"] else 2

    if args.command == "prune":
        result = apply_prune(
            plan,
            args.index,
            r2_endpoint=args.r2_endpoint,
            bucket=args.bucket,
            prefix_root=args.prefix_root,
            apply_changes=args.apply,
        )
        print(json.dumps({"plan_summary": {
            "protected_last_valid_id": plan["protected_last_valid_id"],
            "keep_count": plan.get("keep_count", len(plan["keep"])),
            "expire_count": plan.get("expire_count", len(plan["expire"])),
            "rpo_ok": plan["rpo_ok"],
        }, "prune": result}, indent=2, sort_keys=True))
        return 0

    return 1


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"::error::backup_retention failed: {exc}", file=sys.stderr)
        raise SystemExit(1) from None
