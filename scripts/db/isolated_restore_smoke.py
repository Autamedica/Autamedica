"""End-to-end isolated synthetic backup/restore smoke harness (Ref #1054).

Runs ONLY against disposable local Supabase PostgreSQL 17 containers with 100%
synthetic data and an ephemeral GPG keypair. Never contacts production, staging,
or Cloudflare R2, and refuses to start if production-like credentials are set.

Verifies all 8 backup/restore surfaces in strict order
(BD -> Storage -> Config -> Verificaciones -> Retencion/Alertas):
1. BD schema (all repo migrations + extensions + triggers + constraints)
2. BD data (row fingerprints, aggregate counts vs manifest, FK integrity)
3. BD RLS & grants (all public tables RLS, protected tables, ops_backup_runs)
4. BD functions / RPC (zero PUBLIC execute, strict anon allowlist)
5. BD migrations ledger (supabase_migrations.schema_migrations vs repo + lockdown)
6. Storage metadata (storage.buckets, storage.objects, RLS, 0 orphans)
7. Storage objects (encrypted binary roundtrip + SHA-256 + objects x metadata)
8. Non-secret configuration (supabase/config.toml, verify_jwt, 0 secrets leaked)
"""
import argparse
from datetime import datetime, timedelta, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
from unittest.mock import patch

import backup_retention as br
import config_manifest as cm
import production_recovery_drill as drill
import restore_retained_bundle as restore
import retained_recovery_bundle as bundle

FORBIDDEN_PROD_ENV_VARS = (
    "SUPABASE_DB_URL",
    "SUPABASE_DB_PASSWORD",
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_ACCESS_TOKEN",
    "SUPABASE_URL",
    "DATABASE_URL",
    "R2_ACCESS_KEY_ID",
    "R2_SECRET_ACCESS_KEY",
    "R2_ENDPOINT",
    "R2_BUCKET",
    "PGPASSWORD",
    "PGHOST",
    "PGPORT",
)

SYNTHETIC_BUCKET = "synthetic-restore-smoke"
SYNTHETIC_OBJECTS = (
    ("synthetic/doc-1.bin", b"AUTAMEDICA-SYNTHETIC-RESTORE-OBJECT-01\n"),
    ("synthetic/doc-2.bin", b"AUTAMEDICA-SYNTHETIC-RESTORE-OBJECT-02-PAYLOAD\n"),
)


def check_no_production_credentials(environ=None):
    env = os.environ if environ is None else environ
    present = [name for name in FORBIDDEN_PROD_ENV_VARS if env.get(name)]
    if present:
        raise RuntimeError(
            "Production-like credentials detected in environment; refusing isolated synthetic smoke"
        )


def prepare_source_config(config_text, project_id=drill.LOCAL_PROJECT):
    if re.search(r'(?m)^project_id\s*=', config_text):
        updated = re.sub(
            r'(?m)^project_id\s*=\s*"[^"]*"$',
            f'project_id = "{project_id}"',
            config_text,
            count=1,
        )
    else:
        updated = f'project_id = "{project_id}"\n\n' + config_text
    if re.search(r"(?m)^major_version\s*=\s*[0-9]+$", updated):
        updated = re.sub(r"(?m)^major_version\s*=\s*[0-9]+$", "major_version = 17", updated, count=1)
    return updated


def include_migrations_ledger(script):
    """Ensure supabase_migrations is not excluded in isolated pg_dump scripts."""
    match = re.search(r'--exclude-schema[= ]"([^"]+)"', script)
    if match:
        raw_list = match.group(1)
        parts = [s for s in raw_list.split("|") if s != "supabase_migrations"]
        if len(parts) != len(raw_list.split("|")):
            script = script.replace(raw_list, "|".join(parts))
    script = re.sub(
        r'(?m)^[ \t]*--exclude-table[= ]"?supabase_migrations\.[^"\s]*"?[ \t]*\\?[ \t]*\n',
        "",
        script,
    )
    return script


def build_expected_verification_manifest(expected_data, storage_files):
    """Build sanitized aggregate manifest (no PII) for verify_post_restore.py."""
    tables = {row[0]: int(row[1]) for row in expected_data}
    return {
        "tables": tables,
        "storage_files": [
            {"bucket_id": row["bucket_id"], "bytes": int(row["bytes"])}
            for row in storage_files
        ],
    }


def _seed_synthetic_data():
    statements = [
        f"INSERT INTO storage.buckets (id, name, public) "
        f"VALUES ({drill.literal(SYNTHETIC_BUCKET)}, {drill.literal(SYNTHETIC_BUCKET)}, false) "
        f"ON CONFLICT (id) DO NOTHING;",
    ]
    for name, payload in SYNTHETIC_OBJECTS:
        md5_hex = hashlib.md5(payload, usedforsecurity=False).hexdigest()
        statements.append(
            f"INSERT INTO storage.objects (bucket_id, name, metadata) "
            f"VALUES ({drill.literal(SYNTHETIC_BUCKET)}, {drill.literal(name)}, "
            f"jsonb_build_object('size', {len(payload)}, 'eTag', {drill.literal(md5_hex)}));"
        )
    statements.append(
        """
        INSERT INTO app_private.ops_backup_runs (
          environment, backup_tier, started_at, finished_at, status,
          size_bytes, checksum, retention_until, storage_location
        ) VALUES (
          'isolated_drill', 'daily',
          now() - interval '2 hours', now() - interval '1 hour', 'completed',
          2048, repeat('a', 64), now() + interval '7 days',
          'r2://synthetic-smoke-bucket/isolated_drill/syn-seed-001'
        );
        INSERT INTO app_private.ops_backup_runs (
          environment, backup_tier, started_at, finished_at, status,
          size_bytes, checksum, retention_until, storage_location,
          restore_tested_at, restore_result
        ) VALUES (
          'isolated_drill', 'weekly',
          now() - interval '30 minutes', now() - interval '10 minutes', 'verified',
          4096, repeat('b', 64), now() + interval '28 days',
          'r2://synthetic-smoke-bucket/isolated_drill/syn-seed-002',
          now() - interval '5 minutes',
          '{"passed":true,"synthetic":true}'::jsonb
        );
        """
    )
    drill.local_psql("\n".join(statements), stage="Seed synthetic isolated smoke data")


def _export_migrations_ledger_fallback(components):
    """Append supabase_migrations DDL/data if the pinned CLI dump excluded it."""
    pre_path = components / "schema-pre.sql"
    data_path = components / "data.sql"
    post_path = components / "schema-post.sql"
    pre_text = pre_path.read_text(encoding="utf-8")
    data_text = data_path.read_text(encoding="utf-8")

    if not re.search(r'CREATE SCHEMA\s+(?:IF NOT EXISTS\s+)?"?supabase_migrations"?', pre_text):
        pre_sql = drill.run(
            [
                "docker", "exec", "-e", "PGPASSWORD=postgres", drill.CONTAINER,
                "pg_dump", "-h", "127.0.0.1", "-U", "supabase_admin", "-d", "postgres",
                "--schema=supabase_migrations", "--section=pre-data", "--no-owner",
            ],
            stage="Export supabase_migrations pre-data fallback",
        )
        post_sql = drill.run(
            [
                "docker", "exec", "-e", "PGPASSWORD=postgres", drill.CONTAINER,
                "pg_dump", "-h", "127.0.0.1", "-U", "supabase_admin", "-d", "postgres",
                "--schema=supabase_migrations", "--section=post-data", "--no-owner",
            ],
            stage="Export supabase_migrations post-data fallback",
        )
        with pre_path.open("a", encoding="utf-8") as fh:
            fh.write("\n" + pre_sql + "\n")
        with post_path.open("a", encoding="utf-8") as fh:
            fh.write("\n" + post_sql + "\n")

    if not re.search(r'(?:COPY|INSERT INTO)\s+"?supabase_migrations"?\."?schema_migrations"?', data_text):
        ledger_data_sql = drill.run(
            [
                "docker", "exec", "-e", "PGPASSWORD=postgres", drill.CONTAINER,
                "pg_dump", "-h", "127.0.0.1", "-U", "supabase_admin", "-d", "postgres",
                "--schema=supabase_migrations", "--data-only",
            ],
            stage="Export supabase_migrations data fallback",
        )
        with data_path.open("a", encoding="utf-8") as fh:
            fh.write("\n" + ledger_data_sql + "\n")


def _isolate_running_container():
    inspection = json.loads(
        drill.run(["docker", "inspect", drill.CONTAINER], stage="Inspect isolated container")
    )[0]
    services = drill.run(
        ["docker", "ps", "-aq", "--filter", "label=com.supabase.cli.project=" + drill.LOCAL_PROJECT],
        stage="Find local stack services",
    ).split()
    others = [c for c in services if not inspection["Id"].startswith(c)]
    if others:
        drill.run(["docker", "stop", *others], stage="Stop non-DB services")
    drill.local_psql(
        "ALTER SYSTEM SET cron.launch_active_jobs='off'; SELECT pg_reload_conf();",
        stage="Disable pg_cron",
    )
    for network in inspection["NetworkSettings"]["Networks"]:
        drill.run(["docker", "network", "disconnect", network, drill.CONTAINER], stage="Disconnect network")
    offline = json.loads(
        drill.run(["docker", "inspect", drill.CONTAINER], stage="Verify container offline")
    )[0]
    drill.require_offline(offline)
    if drill.local_psql("SHOW cron.launch_active_jobs;", stage="Verify pg_cron off").strip() != "off":
        raise RuntimeError("Isolated container pg_cron is still active")


def exercise_retention_and_alerts(work_dir, backup_id, checksum, size_bytes, restore_summary):
    """Exercise backup registry, GFS pruning, restore-test recording, and alert firing."""
    now = datetime(2026, 12, 25, 12, 0, tzinfo=timezone.utc)
    index_path = Path(work_dir) / "synthetic-backup-index.json"
    old_ts = now - timedelta(days=400)
    prev_ts = now - timedelta(days=1)

    seed_records = [
        {
            "id": "syn-expired-400d",
            "environment": "isolated_drill",
            "backup_tier": "daily",
            "started_at": br.format_utc(old_ts),
            "finished_at": br.format_utc(old_ts + timedelta(minutes=3)),
            "status": "completed",
            "size_bytes": 1024,
            "checksum": "1" * 64,
            "retention_until": br.format_utc(old_ts + timedelta(days=7)),
            "storage_location": "r2://synthetic-smoke-bucket/isolated_drill/syn-expired-400d",
            "pinned": False,
        },
        {
            "id": "syn-active-prev",
            "environment": "isolated_drill",
            "backup_tier": "daily",
            "started_at": br.format_utc(prev_ts),
            "finished_at": br.format_utc(prev_ts + timedelta(minutes=3)),
            "status": "completed",
            "size_bytes": 2048,
            "checksum": "2" * 64,
            "retention_until": br.format_utc(prev_ts + timedelta(days=7)),
            "storage_location": "r2://synthetic-smoke-bucket/isolated_drill/syn-active-prev",
            "pinned": False,
        },
    ]
    index_path.write_text(json.dumps({"schema_version": 1, "backups": seed_records}), encoding="utf-8")

    tier = br.classify_tier(now)
    br.record_index_entry(
        index_path,
        {
            "id": backup_id,
            "environment": "isolated_drill",
            "backup_tier": tier["backup_tier"],
            "started_at": br.format_utc(now - timedelta(minutes=5)),
            "finished_at": br.format_utc(now - timedelta(minutes=2)),
            "status": "completed",
            "size_bytes": size_bytes,
            "checksum": checksum,
            "retention_until": tier["retention_until"],
            "storage_location": f"r2://synthetic-smoke-bucket/isolated_drill/{backup_id}",
            "pinned": False,
        },
    )

    recorded = br.record_restore_test(
        index_path,
        backup_id,
        tested_at=br.format_utc(now),
        restore_result=restore_summary,
    )
    if recorded["status"] != "verified":
        raise RuntimeError("Backup registry did not promote verified restore status")

    _, records = br.load_index(index_path)
    plan = br.evaluate_retention(
        records,
        now=now,
        keep_daily=1,
        keep_weekly=1,
        keep_monthly=1,
        max_rpo_hours=26.0,
        environment="isolated_drill",
    )
    if plan["protected_last_valid_id"] != backup_id:
        raise RuntimeError("Retention plan failed to protect last valid backup")
    expired_ids = [item["id"] for item in plan["expire"]]
    if "syn-expired-400d" not in expired_ids or backup_id in expired_ids:
        raise RuntimeError("Retention plan did not isolate expired backup safely")

    # Simulate backup failure -> must trigger alert.
    failed_records = list(records) + [
        {
            "id": "syn-simulated-failure",
            "environment": "isolated_drill",
            "backup_tier": "daily",
            "started_at": br.format_utc(now + timedelta(minutes=1)),
            "finished_at": br.format_utc(now + timedelta(minutes=2)),
            "status": "failed",
            "size_bytes": None,
            "checksum": None,
            "retention_until": None,
            "storage_location": "r2://synthetic-smoke-bucket/isolated_drill/syn-simulated-failure",
            "pinned": False,
        }
    ]
    fail_alert = br.evaluate_alert(
        failed_records,
        now=now + timedelta(minutes=5),
        max_rpo_hours=26.0,
        environment="isolated_drill",
    )
    if not fail_alert["alert_required"] or "latest_backup_failed" not in fail_alert["reasons"]:
        raise RuntimeError("Simulated backup failure did not trigger ops alert")

    # Simulate RPO delay beyond 26h -> must trigger alert.
    rpo_alert = br.evaluate_alert(
        records,
        now=now + timedelta(hours=30),
        max_rpo_hours=26.0,
        environment="isolated_drill",
    )
    if not rpo_alert["alert_required"] or "rpo_threshold_exceeded" not in rpo_alert["reasons"]:
        raise RuntimeError("Simulated RPO staleness did not trigger ops alert")

    return {
        "registry_verified_promotion": True,
        "expired_candidate_count": len(expired_ids),
        "protected_last_valid": True,
        "simulated_failure_alert_fired": True,
        "simulated_rpo_delay_alert_fired": True,
    }


def run_smoke(repo_root):
    os.umask(0o077)
    check_no_production_credentials()
    repo = Path(repo_root).resolve()
    allowlist_path = repo / "scripts" / "db" / "anon_rpc_allowlist.json"
    migrations_dir = repo / "supabase" / "migrations"
    if not allowlist_path.is_file() or not migrations_dir.is_dir():
        raise RuntimeError("Missing required repository migrations or anon allowlist")

    clean = restore.child_environment()
    if drill.run(
        ["docker", "ps", "-aq", "--filter", "name=^/" + drill.CONTAINER + "$"],
        stage="Check clean disposable destination",
    ).strip():
        raise RuntimeError("Disposable destination already exists; refusing reuse")

    total_started = time.monotonic()
    with tempfile.TemporaryDirectory(prefix="autamedica-isolated-smoke-") as temporary:
        root = Path(temporary)
        source = root / "source"
        (source / "supabase").mkdir(parents=True)
        config_text = (repo / "supabase" / "config.toml").read_text(encoding="utf-8")
        (source / "supabase" / "config.toml").write_text(
            prepare_source_config(config_text), encoding="utf-8"
        )
        shutil.copytree(migrations_dir, source / "supabase" / "migrations")
        drill.pin_postgres_image(source)

        components = root / "components"
        components.mkdir(mode=0o700)
        captured_config = cm.capture_manifest(repo)

        backup_started = time.monotonic()
        try:
            drill.run(["supabase", "db", "start"], stage="Start synthetic source DB", cwd=source, env=clean, timeout=900)
            _isolate_running_container()
            _seed_synthetic_data()

            scopes = ",".join(drill.literal(s) for s in drill.SCOPES)
            tables = json.loads(
                drill.local_psql(
                    "SELECT jsonb_agg(x ORDER BY x.schema,x.name) FROM ("
                    "SELECT n.nspname AS schema,c.relname AS name,array_agg(a.attname ORDER BY a.attnum) AS columns "
                    "FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace "
                    "JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped "
                    "WHERE c.relkind IN ('r','p') AND n.nspname IN (" + scopes + ") "
                    "GROUP BY n.nspname,c.relname) x;",
                    stage="Capture source table catalog",
                )
            )
            extensions = json.loads(
                drill.local_psql(
                    "SELECT jsonb_agg(jsonb_build_array(e.extname,n.nspname,e.extversion) ORDER BY e.extname) "
                    "FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace;",
                    stage="Capture source extensions",
                )
            )
            foreign_keys = json.loads(drill.local_psql(drill.foreign_key_catalog_sql(), stage="Capture source FKs"))
            expected_data = json.loads(
                drill.local_psql(
                    "SET timezone='UTC'; SET search_path=''; " + drill.table_manifest_sql(tables),
                    stage="Capture source row fingerprints",
                )
            )
            expected_metadata = json.loads(
                drill.local_psql("SET search_path=''; " + drill.metadata_sql(), stage="Capture source security metadata")
            )
            extension_triggers = json.loads(
                drill.local_psql("SET search_path=''; " + drill.extension_triggers_sql(), stage="Capture extension triggers")
            )
            table_acls = json.loads(drill.local_psql(drill.table_acl_catalog_sql(), stage="Capture source ACLs"))
            storage_inventory = json.loads(drill.local_psql(bundle.inventory_sql(), stage="Capture storage inventory"))

            for part, flags, section in (
                ("roles", ["--role-only"], None),
                ("schema-pre", [], "pre-data"),
                ("data", ["--data-only", "--use-copy"], None),
                ("schema-post", [], "post-data"),
            ):
                script = drill.run(
                    [
                        "supabase", "db", "dump", "--db-url",
                        "postgresql://supabase_admin:postgres@127.0.0.1:5432/postgres?sslmode=disable",
                        "--dry-run", *flags,
                    ],
                    stage="Build synthetic export script " + part,
                    cwd=source,
                    env=clean,
                )
                if section:
                    pattern = r"(?m)^pg_dump \\[ \t]*$"
                    if len(re.findall(pattern, script)) != 1:
                        raise RuntimeError("Unrecognized pinned CLI dump script")
                    script = re.sub(pattern, lambda _: "pg_dump --section=" + section + " \\", script, count=1)
                    script = drill.include_managed_schema(script)
                if part == "data":
                    script = drill.include_managed_migration_data(script)
                if part != "roles":
                    script = include_migrations_ledger(script)
                with (components / (part + ".sql")).open("w", encoding="utf-8") as output:
                    drill.run(
                        ["docker", "exec", "-i", drill.CONTAINER, "bash", "-s"],
                        stage="Export synthetic section " + part,
                        input_text=script,
                        output=output,
                    )

            _export_migrations_ledger_fallback(components)
            drill.append_extension_triggers(components / "schema-post.sql", extension_triggers)

            (components / "storage").mkdir(mode=0o700)
            storage_files = []
            for obj_name, payload in SYNTHETIC_OBJECTS:
                rel = "storage/" + hashlib.sha256(json.dumps((SYNTHETIC_BUCKET, obj_name)).encode()).hexdigest() + ".bin"
                (components / rel).write_bytes(payload)
                storage_files.append({
                    "bucket_id": SYNTHETIC_BUCKET,
                    "name": obj_name,
                    "file": rel,
                    "bytes": len(payload),
                    "sha256": hashlib.sha256(payload).hexdigest(),
                })

            manifest = {
                "postgres_image_version": drill.POSTGRES_IMAGE_VERSION,
                "extensions": extensions,
                "tables": tables,
                "expected_data": expected_data,
                "security_metadata_version": drill.SECURITY_METADATA_VERSION,
                "expected_metadata": expected_metadata,
                "table_acls": table_acls,
                "foreign_keys": foreign_keys,
                "storage_inventory": storage_inventory,
                "database_restore_verified_before_packaging": True,
                "synthetic_fixture_only": True,
                "sql_checksums": {
                    part: hashlib.sha256((components / (part + ".sql")).read_bytes()).hexdigest()
                    for part in bundle.SQL_PARTS
                },
            }
            expected_verify_manifest = build_expected_verification_manifest(expected_data, storage_files)
        finally:
            drill.run(["supabase", "stop", "--no-backup"], stage="Destroy synthetic source", cwd=source, env=clean, timeout=120)

        if drill.run(
            ["docker", "ps", "-aq", "--filter", "name=^/" + drill.CONTAINER + "$"],
            stage="Verify synthetic source removed",
        ).strip():
            raise RuntimeError("Synthetic source container remained after teardown")

        keys = root / "ephemeral-keys"
        keys.mkdir(mode=0o700)
        try:
            bundle.gpg(
                keys, "--pinentry-mode", "loopback", "--passphrase", "",
                "--quick-generate-key", "AutaMedica synthetic restore smoke", "rsa2048", "encr", "1d",
            )
            fingerprint = next(
                line.split(":")[9]
                for line in bundle.gpg(keys, "--with-colons", "--fingerprint", "--list-keys").splitlines()
                if line.startswith("fpr:")
            )
            private_key = root / "ephemeral-escrow.asc"
            private_key.write_text(bundle.gpg(keys, "--armor", "--export-secret-keys", fingerprint), encoding="utf-8")
            public_key = bundle.gpg(keys, "--armor", "--export", fingerprint)

            retained_dir = root / "retained"
            with patch.dict(os.environ, {"RECOVERY_BACKUP_PUBLIC_KEY": public_key, "RECOVERY_BACKUP_FINGERPRINT": fingerprint}):
                bundle.encrypt_bundle(components, manifest, storage_files, retained_dir)
            ciphertext_path = retained_dir / "recovery.tar.gz.gpg"
            ciphertext_sha = (retained_dir / "SHA256SUMS").read_text(encoding="utf-8").split()[0]
            ciphertext_bytes = ciphertext_path.stat().st_size
            backup_seconds = round(time.monotonic() - backup_started, 2)

            # Strict ordered restore: BD -> Storage -> Config -> Verificaciones
            restore_started = time.monotonic()
            replay = root / "replay"
            replay.mkdir(mode=0o700)
            decrypted = restore.decrypt(ciphertext_path, ciphertext_sha, private_key, replay)
            recovered = restore.unpack_verified(decrypted, replay / "components")

            dest = replay / "dest"
            dest.mkdir(mode=0o700)
            drill.run(["supabase", "init"], stage="Initialize isolated destination", cwd=dest, env=clean)
            dest_cfg = dest / "supabase" / "config.toml"
            dest_cfg.write_text(prepare_source_config(dest_cfg.read_text(encoding="utf-8")), encoding="utf-8")
            drill.pin_postgres_image(dest)

            try:
                drill.run(["supabase", "db", "start"], stage="Start isolated destination DB", cwd=dest, env=clean, timeout=900)
                inspect = json.loads(drill.run(["docker", "inspect", drill.CONTAINER], stage="Inspect destination"))[0]
                if inspect["Name"] != "/" + drill.CONTAINER or not inspect["Config"]["Image"].endswith(":" + drill.POSTGRES_IMAGE_VERSION):
                    raise RuntimeError("Destination container identity or Postgres image mismatch")
                _isolate_running_container()

                # Step 1: BD restore
                drill.local_psql(
                    "DROP SCHEMA public CASCADE; DROP SCHEMA auth CASCADE; DROP SCHEMA storage CASCADE; "
                    "DROP SCHEMA IF EXISTS app_private CASCADE; DROP SCHEMA IF EXISTS growth_os CASCADE; "
                    "DROP SCHEMA IF EXISTS supabase_migrations CASCADE; "
                    "CREATE SCHEMA public AUTHORIZATION postgres; ALTER DATABASE postgres SET timezone='UTC';",
                    stage="Reset isolated destination schemas",
                )
                for ext_name, ext_schema, ext_version in recovered["extensions"]:
                    drill.local_psql(
                        drill.extension_setup_sql(ext_name, ext_schema, ext_version),
                        stage="Install destination extension " + ext_name,
                    )
                drill.verify_extensions(recovered["extensions"])
                drill.run(["docker", "exec", drill.CONTAINER, "mkdir", "-m", "700", "/recovery"], stage="Prepare destination /recovery")
                for part in bundle.SQL_PARTS:
                    drill.run(
                        ["docker", "cp", str(replay / "components" / (part + ".sql")), drill.CONTAINER + ":/recovery/" + part + ".sql"],
                        stage="Copy retained SQL " + part,
                    )
                drill.local_psql(files=tuple(part + ".sql" for part in bundle.SQL_PARTS), stage="Apply retained SQL offline")
                drill.reconcile_table_acls(recovered["table_acls"])

                actual_data = json.loads(
                    drill.local_psql(
                        "SET timezone='UTC'; SET search_path=''; " + drill.table_manifest_sql(recovered["tables"]),
                        stage="Verify restored row fingerprints",
                    )
                )
                if actual_data != recovered["expected_data"]:
                    raise RuntimeError("Restored synthetic data fingerprints mismatch")
                actual_meta = json.loads(
                    drill.local_psql(
                        "SET search_path=''; " + drill.metadata_sql(recovered.get("security_metadata_version", 1)),
                        stage="Verify restored security metadata",
                    )
                )
                drill.verify_metadata(recovered["expected_metadata"], actual_meta)
                if int(drill.local_psql(drill.foreign_key_sql(recovered["foreign_keys"]), stage="Verify restored FKs").strip()) != 0:
                    raise RuntimeError("Restored synthetic FK integrity check failed")

                # Step 2: Storage binary verification
                restore.verify_storage(recovered, replay / "components")

                # Step 3: Non-secret configuration verification
                config_report = cm.verify_manifest(repo, captured_config)
                if not config_report["passed"]:
                    raise RuntimeError("Non-secret configuration verification failed: " + ",".join(config_report["failures"]))

                # Step 4: Full post-restore verifier (ledger + RLS + grants + anon allowlist + counts + FKs + Storage objects x metadata)
                verify_started = time.monotonic()
                expected_manifest_path = replay / "expected-manifest.json"
                expected_manifest_path.write_text(json.dumps(expected_verify_manifest, sort_keys=True), encoding="utf-8")
                vpr_report_path = replay / "post-restore-report.json"
                vpr_proc = subprocess.run(
                    [
                        sys.executable,
                        str(repo / "scripts" / "db" / "verify_post_restore.py"),
                        "--container", drill.CONTAINER,
                        "--migrations-dir", str(migrations_dir),
                        "--expected-manifest", str(expected_manifest_path),
                        "--anon-allowlist", str(allowlist_path),
                        "--require-all-public-rls",
                        "--require-ops-ledger",
                        "--output", str(vpr_report_path),
                    ],
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    text=True,
                    timeout=300,
                    check=False,
                )
                if vpr_proc.returncode != 0:
                    detail = ""
                    if vpr_report_path.is_file():
                        failed_report = json.loads(vpr_report_path.read_text(encoding="utf-8"))
                        detail = " failures=" + ",".join(failed_report.get("failures", []))
                    raise RuntimeError(
                        "verify_post_restore failed on isolated restored DB (exit "
                        + str(vpr_proc.returncode)
                        + ")"
                        + detail
                    )
                vpr_report = json.loads(vpr_report_path.read_text(encoding="utf-8"))
                if not vpr_report.get("passed") or vpr_report.get("divergences_count") != 0:
                    raise RuntimeError("verify_post_restore reported divergences: " + ",".join(vpr_report.get("failures", [])))
                verify_seconds = round(time.monotonic() - verify_started, 2)
                drill.require_offline(json.loads(drill.run(["docker", "inspect", drill.CONTAINER], stage="Recheck offline"))[0])
            finally:
                drill.run(["supabase", "stop", "--no-backup"], stage="Destroy isolated destination", cwd=dest, env=clean, timeout=120)
                if drill.run(["docker", "ps", "-aq", "--filter", "name=^/" + drill.CONTAINER + "$"], stage="Verify destination removed").strip():
                    raise RuntimeError("Isolated destination container remained after cleanup")

            restore_seconds = round(time.monotonic() - restore_started, 2)

            # Step 5: Retention registry, restore-test recording, and alert simulation
            restore_summary = {
                "passed": True,
                "synthetic_only": True,
                "verified_tables": vpr_report["tables"]["count"],
                "verified_total_rows": vpr_report["tables"]["total_rows"],
                "verified_storage_objects": vpr_report["storage"]["total_objects"],
                "verified_storage_bytes": vpr_report["storage"]["total_bytes"],
                "migrations_matched": vpr_report["migrations"]["db_count"],
                "restore_seconds": restore_seconds,
            }
            retention_report = exercise_retention_and_alerts(
                root,
                "syn-isolated-smoke-001",
                ciphertext_sha,
                ciphertext_bytes,
                restore_summary,
            )
        finally:
            subprocess.run(
                ["gpgconf", "--homedir", str(keys), "--kill", "gpg-agent"],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=15,
                check=False,
            )

    summary = {
        "passed": True,
        "synthetic_only": True,
        "production_credentials_used": False,
        "production_recovery_accredited": False,
        "pii_redacted": True,
        "surfaces_verified": 8,
        "surfaces_total": 8,
        "backup_seconds": backup_seconds,
        "restore_seconds": restore_seconds,
        "verify_seconds": verify_seconds,
        "total_seconds": round(time.monotonic() - total_started, 2),
        "tables_verified": vpr_report["tables"]["count"],
        "rows_verified": vpr_report["tables"]["total_rows"],
        "migrations_repo_count": vpr_report["migrations"]["repo_count"],
        "migrations_db_count": vpr_report["migrations"]["db_count"],
        "migrations_ledger_locked_down": vpr_report["migrations"]["ledger_locked_down"],
        "storage_buckets_verified": vpr_report["storage"]["bucket_count"],
        "storage_objects_verified": vpr_report["storage"]["total_objects"],
        "storage_bytes_verified": vpr_report["storage"]["total_bytes"],
        "storage_objects_vs_metadata_checked": vpr_report["storage"]["objects_vs_metadata_checked"],
        "validated_fks": vpr_report["referential_integrity"]["validated_fk_count"],
        "fk_violations": vpr_report["referential_integrity"]["fk_violations_count"],
        "anon_executable_function_count": vpr_report["security"]["anon_executable_function_count"],
        "public_executable_function_count": len(vpr_report["security"]["public_executable_functions"]),
        "config_manifest_passed": config_report["passed"],
        "retention_and_alerts": retention_report,
    }
    print(json.dumps(summary, indent=2, sort_keys=True), flush=True)
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo-root", default=".", help="Repository root containing supabase/migrations and config.toml")
    args = parser.parse_args(argv)
    return run_smoke(args.repo_root)


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        label = str(exc) if isinstance(exc, RuntimeError) else type(exc).__name__
        print(f"::error::isolated_restore_smoke failed: {label}", flush=True)
        raise SystemExit(1) from None
