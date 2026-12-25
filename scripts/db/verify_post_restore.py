"""Isolated post-restore database and Storage verification (Ref #1054).

Runs read-only checks against an isolated/local restored Supabase PostgreSQL
instance without emitting patient/clinical PII, object names, or credentials:
1. Aggregated row counts per table (and optional comparison vs backup manifest)
2. Storage buckets x objects aggregated counts, bytes, and orphan reconciliation
3. RLS & grants audit (dangerous privileges, ops_backup_runs lockdown, anon RPCs)
4. Referential integrity across validated foreign keys
5. Migrations ledger comparison (supabase_migrations.schema_migrations vs repo)
"""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time
from urllib.parse import urlsplit

SCOPES = ("public", "app_private", "growth_os", "auth", "storage")
PROD_PROJECT_REF = "qxjjrpksmwwrmubhvjew"
LOCAL_HOSTS = frozenset({"127.0.0.1", "localhost", "::1"})
MIGRATION_FILE_RE = re.compile(r"^([0-9]+)_.*\.sql$")

# Critical privileged RPCs that must NEVER be executable by anon.
CRITICAL_ANON_DENYLIST = frozenset({
    "public.drain_notification_queue(integer)",
    "public.fn_cleanup_old_audit_logs(integer)",
    "public.redeem_reserve_benefit(uuid, uuid, integer, text)",
    "public.create_patient_alert(uuid, text, uuid, text, text, text, jsonb, uuid)",
    "public.enqueue_notification(uuid, text, text, text, text, jsonb, text, timestamp with time zone)",
    "public.ensure_dispatch_patient(uuid, text, text)",
    "public.expire_stale_dispatch_requests()",
    "public.get_user_audit_log(uuid, integer)",
    "public.match_dispatch_doctors(uuid)",
    "public.advance_expired_dispatch_offers()",
    "public.ensure_patient_wallet(uuid)",
    "public.pay_appointment_with_patient_wallet(uuid, uuid, text)",
    "public.claim_dispatch_offer(uuid)",
    "public.patient_wallet_get_balance(uuid)",
    "public.replace_weekly_availability(uuid, jsonb)",
    "public.add_to_care_team(uuid, uuid, text, text)",
    "public.admin_get_online_doctors_by_country()",
    "public.due_refeps_checks()",
    "public.record_refeps_check(uuid, text, text, timestamp with time zone, text)",
    "public.admin_refeps_blocks(uuid[])",
})


def ident(name):
    return '"' + name.replace('"', '""') + '"'


def literal(value):
    return "'" + value.replace("'", "''") + "'"


def normalize_signature(sig):
    return re.sub(r"\s*,\s*", ", ", sig.strip())


def validate_isolated_dsn(dsn, *, allow_isolated_host=False):
    parsed = urlsplit(dsn)
    if parsed.scheme not in ("postgres", "postgresql"):
        raise ValueError("Invalid database URI scheme")
    host = (parsed.hostname or "").lower()
    if not host:
        raise ValueError("Database URI missing hostname")
    # Hard block against touching production or any hosted Supabase endpoint.
    if (
        PROD_PROJECT_REF in dsn
        or host.endswith(".supabase.co")
        or host.endswith(".pooler.supabase.com")
    ):
        raise ValueError("Refusing to run post-restore verification against hosted/production Supabase")
    if not allow_isolated_host and host not in LOCAL_HOSTS:
        raise ValueError(
            "Target host is not localhost; pass --allow-isolated-host only for a verified isolated environment"
        )
    return host


def validate_container_name(container):
    if not isinstance(container, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,127}", container):
        raise ValueError("Invalid Docker container name")
    return container


def run_readonly_sql(sql, *, dsn=None, container=None, timeout=120, stage=None):
    if bool(dsn) == bool(container):
        raise ValueError("Specify exactly one of dsn or container")
    env = {k: v for k, v in os.environ.items() if not k.startswith("PG")}
    env["LC_ALL"] = "C"
    env["PGOPTIONS"] = "-c default_transaction_read_only=on -c statement_timeout=30000"
    env["PGCONNECT_TIMEOUT"] = "10"

    if dsn:
        cmd = [
            "psql", "-X", "--no-password", "-At",
            "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose",
            "--dbname", dsn,
        ]
    else:
        cmd = [
            "docker", "exec", "-i",
            "-e", "PGPASSWORD=postgres",
            "-e", "PGOPTIONS=-c default_transaction_read_only=on -c statement_timeout=30000",
            container,
            "psql", "-X", "-At",
            "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose",
            "-h", "127.0.0.1", "-U", "postgres", "-d", "postgres",
        ]

    try:
        result = subprocess.run(
            cmd,
            input=sql,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=timeout,
            check=False,
        )
    except subprocess.TimeoutExpired:
        stage_suffix = f" during {stage}" if stage else ""
        raise RuntimeError(f"Post-restore SQL verification timed out{stage_suffix}") from None

    if result.returncode != 0:
        codes = re.findall(r"ERROR:\s+([0-9A-Z]{5})\b", result.stderr)
        suffix = " SQLSTATE=" + ",".join(sorted(set(codes))) if codes else ""
        stage_suffix = f" during {stage}" if stage else ""
        raise RuntimeError(f"Post-restore SQL query failed{stage_suffix} (exit {result.returncode}){suffix}")
    return result.stdout.strip()


def list_tables_sql():
    scopes = ",".join(literal(s) for s in SCOPES)
    return f"""
SELECT coalesce(
  jsonb_agg(jsonb_build_object('schema', n.nspname, 'name', c.relname) ORDER BY n.nspname, c.relname),
  '[]'::jsonb
)
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname IN ({scopes})
  AND c.relkind IN ('r', 'p');
"""


def table_counts_sql(tables):
    if not tables:
        return "SELECT '[]'::jsonb;"
    parts = []
    for t in tables:
        schema, name = t["schema"], t["name"]
        if schema not in SCOPES:
            raise ValueError(f"Unexpected schema in table list: {schema}")
        label = literal(f"{schema}.{name}")
        parts.append(
            f"SELECT jsonb_build_object('table', {label}, 'row_count', count(*)::bigint) AS item "
            f"FROM {ident(schema)}.{ident(name)}"
        )
    return (
        "SELECT coalesce(jsonb_agg(item ORDER BY item->>'table'), '[]'::jsonb) "
        "FROM (" + " UNION ALL ".join(parts) + ") counts;"
    )


def storage_reconciliation_sql():
    return """
SELECT jsonb_build_object(
  'storage_schema_present', to_regclass('storage.buckets') IS NOT NULL AND to_regclass('storage.objects') IS NOT NULL,
  'buckets', coalesce((
    SELECT jsonb_agg(
      jsonb_build_object(
        'bucket_id', bs.bucket_id,
        'public', bs.public,
        'object_count', bs.object_count,
        'total_bytes', bs.total_bytes,
        'missing_size_metadata_count', bs.missing_size_metadata_count,
        'missing_etag_metadata_count', bs.missing_etag_metadata_count
      ) ORDER BY bs.bucket_id
    )
    FROM (
      SELECT
        b.id AS bucket_id,
        b.public AS public,
        count(o.id)::bigint AS object_count,
        coalesce(sum(
          CASE
            WHEN (o.metadata->>'size') ~ '^[0-9]+$' THEN (o.metadata->>'size')::bigint
            ELSE 0
          END
        ), 0)::bigint AS total_bytes,
        count(*) FILTER (
          WHERE o.id IS NOT NULL AND NOT coalesce((o.metadata->>'size') ~ '^[0-9]+$', false)
        )::bigint AS missing_size_metadata_count,
        count(*) FILTER (
          WHERE o.id IS NOT NULL AND nullif(trim(coalesce(o.metadata->>'eTag', '')), '') IS NULL
        )::bigint AS missing_etag_metadata_count
      FROM storage.buckets b
      LEFT JOIN storage.objects o ON o.bucket_id = b.id
      GROUP BY b.id, b.public
    ) bs
  ), '[]'::jsonb),
  'orphan_objects_without_bucket', (
    SELECT count(*)::bigint
    FROM storage.objects o
    LEFT JOIN storage.buckets b ON b.id = o.bucket_id
    WHERE b.id IS NULL
  )
);
"""


def security_audit_sql():
    return """
SELECT jsonb_build_object(
  'dangerous_table_privileges', coalesce((
    SELECT jsonb_agg(n.nspname || '.' || c.relname ORDER BY n.nspname, c.relname)
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND c.relname <> 'spatial_ref_sys'
      AND (
        has_table_privilege('anon', c.oid, 'TRUNCATE')
        OR has_table_privilege('authenticated', c.oid, 'TRUNCATE')
        OR has_table_privilege('anon', c.oid, 'TRIGGER')
        OR has_table_privilege('authenticated', c.oid, 'TRIGGER')
        OR has_table_privilege('anon', c.oid, 'REFERENCES')
        OR has_table_privilege('authenticated', c.oid, 'REFERENCES')
      )
  ), '[]'::jsonb),
  'tables_without_rls_public', coalesce((
    SELECT jsonb_agg(n.nspname || '.' || c.relname ORDER BY n.nspname, c.relname)
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND c.relname <> 'spatial_ref_sys'
      AND NOT c.relrowsecurity
      AND NOT EXISTS (
        SELECT 1 FROM pg_depend d
        WHERE d.classid = 'pg_class'::regclass
          AND d.objid = c.oid
          AND d.deptype = 'e'
      )
  ), '[]'::jsonb),
  'anon_protected_table_privileges', coalesce((
    SELECT jsonb_agg(n.nspname || '.' || c.relname ORDER BY n.nspname, c.relname)
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND c.relname IN (
        'pharmacy_consultation_requests', 'pharmacy_dispatch_requests',
        'patients', 'profiles', 'doctors', 'medical_record_authorizations',
        'appointments', 'conversation_sessions', 'conversation_events',
        'doctor_patient', 'patient_care_team', 'clinical_case_states',
        'patient_private_identities', 'dispatch_offers', 'doctor_duty_status',
        'patient_screenings', 'user_roles'
      )
      AND (
        has_any_column_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE')
        OR has_table_privilege('anon', c.oid, 'DELETE')
      )
  ), '[]'::jsonb),
  'exposed_private_tables', coalesce((
    SELECT jsonb_agg(n.nspname || '.' || c.relname ORDER BY n.nspname, c.relname)
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'app_private'
      AND c.relkind IN ('r', 'p')
      AND (
        has_table_privilege('anon', c.oid, 'SELECT')
        OR has_table_privilege('anon', c.oid, 'INSERT')
        OR has_table_privilege('anon', c.oid, 'UPDATE')
        OR has_table_privilege('anon', c.oid, 'DELETE')
        OR has_table_privilege('authenticated', c.oid, 'SELECT')
        OR has_table_privilege('authenticated', c.oid, 'INSERT')
        OR has_table_privilege('authenticated', c.oid, 'UPDATE')
        OR has_table_privilege('authenticated', c.oid, 'DELETE')
      )
  ), '[]'::jsonb),
  'tables_without_rls_private', coalesce((
    SELECT jsonb_agg(n.nspname || '.' || c.relname ORDER BY n.nspname, c.relname)
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'app_private'
      AND c.relkind IN ('r', 'p')
      AND NOT c.relrowsecurity
  ), '[]'::jsonb),
  'storage_objects_rls_enabled', coalesce((
    SELECT c.relrowsecurity
    FROM pg_class c
    WHERE c.oid = to_regclass('storage.objects')
  ), false),
  'ops_backup_runs_present', to_regclass('app_private.ops_backup_runs') IS NOT NULL,
  'ops_backup_runs_locked_down', CASE
    WHEN to_regclass('app_private.ops_backup_runs') IS NULL THEN NULL
    ELSE (
      SELECT (
        c.relrowsecurity
        AND c.relforcerowsecurity
        AND NOT has_table_privilege('anon', c.oid, 'SELECT')
        AND NOT has_table_privilege('anon', c.oid, 'INSERT')
        AND NOT has_table_privilege('anon', c.oid, 'UPDATE')
        AND NOT has_table_privilege('anon', c.oid, 'DELETE')
        AND NOT has_table_privilege('authenticated', c.oid, 'SELECT')
        AND NOT has_table_privilege('authenticated', c.oid, 'INSERT')
        AND NOT has_table_privilege('authenticated', c.oid, 'UPDATE')
        AND NOT has_table_privilege('authenticated', c.oid, 'DELETE')
        AND NOT has_table_privilege('service_role', c.oid, 'DELETE')
      )
      FROM pg_class c
      WHERE c.oid = to_regclass('app_private.ops_backup_runs')
    )
  END,
  'anon_executable_functions', coalesce((
    SELECT jsonb_agg(
      n.nspname || '.' || p.proname || '(' || oidvectortypes(p.proargtypes) || ')'
      ORDER BY n.nspname, p.proname, oidvectortypes(p.proargtypes)
    )
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname IN ('public', 'app_private', 'auth', 'storage')
      AND p.prokind IN ('f', 'p')
      AND NOT (
        n.nspname IN ('auth', 'storage')
        AND pg_get_userbyid(p.proowner) IN ('supabase_admin', 'supabase_auth_admin', 'supabase_storage_admin')
      )
      AND has_schema_privilege('anon', n.oid, 'USAGE')
      AND has_function_privilege('anon', p.oid, 'EXECUTE')
      AND NOT EXISTS (
        SELECT 1 FROM pg_depend d
        WHERE d.classid = 'pg_proc'::regclass
          AND d.objid = p.oid
          AND d.deptype = 'e'
      )
  ), '[]'::jsonb),
  'public_executable_functions', coalesce((
    SELECT jsonb_agg(
      n.nspname || '.' || p.proname || '(' || oidvectortypes(p.proargtypes) || ')'
      ORDER BY n.nspname, p.proname, oidvectortypes(p.proargtypes)
    )
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname IN ('public', 'auth', 'storage')
      AND p.prokind = 'f'
      AND NOT (
        n.nspname IN ('auth', 'storage')
        AND pg_get_userbyid(p.proowner) IN ('supabase_admin', 'supabase_auth_admin', 'supabase_storage_admin')
      )
      AND EXISTS (
        SELECT 1
        FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
        WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE'
      )
      AND NOT EXISTS (
        SELECT 1 FROM pg_depend d
        WHERE d.classid = 'pg_proc'::regclass
          AND d.objid = p.oid
          AND d.deptype = 'e'
      )
  ), '[]'::jsonb)
);
"""


def foreign_key_catalog_sql():
    scopes = ",".join(literal(s) for s in SCOPES)
    return f"""
SELECT jsonb_build_object(
  'validated_fks', coalesce((
    SELECT jsonb_agg(
      jsonb_build_object(
        'schema', fk.schema,
        'table', fk.table_name,
        'parent_schema', fk.parent_schema,
        'parent_table', fk.parent_table,
        'match', fk.match,
        'columns', fk.columns,
        'referenced', fk.referenced
      ) ORDER BY fk.schema, fk.table_name, fk.constraint_name
    )
    FROM (
      SELECT
        cn.nspname AS schema,
        cr.relname AS table_name,
        c.conname AS constraint_name,
        pn.nspname AS parent_schema,
        pr.relname AS parent_table,
        c.confmatchtype::text AS match,
        (
          SELECT json_agg(a.attname ORDER BY k.ord)
          FROM unnest(c.conkey) WITH ORDINALITY k(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
        ) AS columns,
        (
          SELECT json_agg(a.attname ORDER BY k.ord)
          FROM unnest(c.confkey) WITH ORDINALITY k(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.attnum
        ) AS referenced
      FROM pg_constraint c
      JOIN pg_class cr ON cr.oid = c.conrelid
      JOIN pg_namespace cn ON cn.oid = cr.relnamespace
      JOIN pg_class pr ON pr.oid = c.confrelid
      JOIN pg_namespace pn ON pn.oid = pr.relnamespace
      WHERE c.contype = 'f'
        AND c.convalidated IS TRUE
        AND cn.nspname IN ({scopes})
    ) fk
  ), '[]'::jsonb),
  'not_valid_fk_count', (
    SELECT count(*)::bigint
    FROM pg_constraint c
    JOIN pg_class cr ON cr.oid = c.conrelid
    JOIN pg_namespace cn ON cn.oid = cr.relnamespace
    WHERE c.contype = 'f'
      AND c.convalidated IS FALSE
      AND cn.nspname IN ({scopes})
  )
);
"""


def foreign_key_violations_sql(keys):
    if not keys:
        return "SELECT 0::bigint;"
    checks = []
    for key in keys:
        child = ident(key["schema"]) + "." + ident(key["table"])
        parent = ident(key["parent_schema"]) + "." + ident(key["parent_table"])
        cols, refs = key["columns"], key["referenced"]
        if not cols or len(cols) != len(refs):
            raise ValueError("Invalid foreign key catalog entry")
        non_null = " AND ".join(f"c.{ident(col)} IS NOT NULL" for col in cols)
        any_non_null = " OR ".join(f"c.{ident(col)} IS NOT NULL" for col in cols)
        join_expr = " AND ".join(
            f"p.{ident(ref)} = c.{ident(col)}" for col, ref in zip(cols, refs)
        )
        missing = f"NOT EXISTS (SELECT 1 FROM {parent} p WHERE {join_expr})"
        if key["match"] in ("s", "u"):
            where = f"({non_null}) AND {missing}"
        elif key["match"] == "f":
            where = f"(({non_null}) AND {missing}) OR (({any_non_null}) AND NOT ({non_null}))"
        else:
            raise ValueError(f"Unsupported FK match type: {key['match']}")
        checks.append(f"SELECT count(*)::bigint AS n FROM {child} c WHERE {where}")
    return "SELECT coalesce(sum(n), 0)::bigint FROM (" + " UNION ALL ".join(checks) + ") fk_checks;"


def db_migrations_sql():
    return """
SELECT jsonb_build_object(
  'table_present', to_regclass('supabase_migrations.schema_migrations') IS NOT NULL,
  'ledger_locked_down', CASE
    WHEN to_regclass('supabase_migrations.schema_migrations') IS NULL THEN NULL
    ELSE (
      NOT has_schema_privilege('anon', 'supabase_migrations', 'USAGE')
      AND NOT has_schema_privilege('authenticated', 'supabase_migrations', 'USAGE')
      AND NOT has_table_privilege('anon', to_regclass('supabase_migrations.schema_migrations'), 'SELECT')
      AND NOT has_table_privilege('anon', to_regclass('supabase_migrations.schema_migrations'), 'INSERT')
      AND NOT has_table_privilege('anon', to_regclass('supabase_migrations.schema_migrations'), 'UPDATE')
      AND NOT has_table_privilege('anon', to_regclass('supabase_migrations.schema_migrations'), 'DELETE')
      AND NOT has_table_privilege('authenticated', to_regclass('supabase_migrations.schema_migrations'), 'SELECT')
      AND NOT has_table_privilege('authenticated', to_regclass('supabase_migrations.schema_migrations'), 'INSERT')
      AND NOT has_table_privilege('authenticated', to_regclass('supabase_migrations.schema_migrations'), 'UPDATE')
      AND NOT has_table_privilege('authenticated', to_regclass('supabase_migrations.schema_migrations'), 'DELETE')
    )
  END,
  'versions', CASE
    WHEN to_regclass('supabase_migrations.schema_migrations') IS NULL THEN '[]'::jsonb
    ELSE coalesce((
      SELECT jsonb_agg(version::text ORDER BY version::text)
      FROM supabase_migrations.schema_migrations
    ), '[]'::jsonb)
  END
);
"""


def read_repo_migration_versions(migrations_dir):
    root = Path(migrations_dir)
    if not root.is_dir():
        raise ValueError(f"Migrations directory not found: {migrations_dir}")
    versions = []
    for path in sorted(root.iterdir()):
        if not path.is_file():
            continue
        match = MIGRATION_FILE_RE.match(path.name)
        if match:
            versions.append(match.group(1))
    return sorted(set(versions))


def compare_table_counts(actual_rows, expected_tables):
    """Compare aggregated table row counts against an optional manifest."""
    actual_map = {item["table"]: int(item["row_count"]) for item in actual_rows}
    divergences = []
    for table_name, expected_count in sorted(expected_tables.items()):
        actual_count = actual_map.get(table_name)
        if actual_count is None:
            divergences.append({"table": table_name, "reason": "missing_in_target", "expected": expected_count, "actual": None})
        elif actual_count != int(expected_count):
            divergences.append({"table": table_name, "reason": "row_count_mismatch", "expected": int(expected_count), "actual": actual_count})
    for table_name in sorted(set(actual_map) - set(expected_tables)):
        divergences.append({"table": table_name, "reason": "unexpected_in_target", "expected": None, "actual": actual_map[table_name]})
    return divergences


def compare_storage_buckets(actual_buckets, expected_buckets):
    actual_map = {b["bucket_id"]: b for b in actual_buckets}
    divergences = []
    for bucket_id, expected in sorted(expected_buckets.items()):
        actual = actual_map.get(bucket_id)
        if actual is None:
            divergences.append({"bucket_id": bucket_id, "reason": "missing_in_target"})
            continue
        if "object_count" in expected and int(actual["object_count"]) != int(expected["object_count"]):
            divergences.append({
                "bucket_id": bucket_id,
                "reason": "object_count_mismatch",
                "expected": int(expected["object_count"]),
                "actual": int(actual["object_count"]),
            })
        if "total_bytes" in expected and int(actual["total_bytes"]) != int(expected["total_bytes"]):
            divergences.append({
                "bucket_id": bucket_id,
                "reason": "total_bytes_mismatch",
                "expected": int(expected["total_bytes"]),
                "actual": int(actual["total_bytes"]),
            })
    return divergences


def compare_storage_objects_vs_metadata(actual_buckets, storage_files):
    """Reconcile captured Storage binary files against restored storage.objects metadata.

    Emits only aggregated per-bucket counts and bytes; never logs object names or PII.
    """
    captured_by_bucket = {}
    for item in storage_files:
        bid = item.get("bucket_id")
        size = item.get("bytes")
        if not isinstance(bid, str) or not bid or type(size) is not int or size < 0:
            raise ValueError("Invalid storage_files entry in bundle manifest")
        agg = captured_by_bucket.setdefault(bid, {"object_count": 0, "total_bytes": 0})
        agg["object_count"] += 1
        agg["total_bytes"] += size

    actual_map = {b["bucket_id"]: b for b in actual_buckets}
    divergences = []
    all_buckets = sorted(set(captured_by_bucket) | set(actual_map))
    for bid in all_buckets:
        expected = captured_by_bucket.get(bid, {"object_count": 0, "total_bytes": 0})
        actual = actual_map.get(bid)
        if actual is None:
            divergences.append({
                "bucket_id": bid,
                "reason": "bucket_missing_in_db_metadata",
                "expected_objects": expected["object_count"],
                "actual_objects": 0,
            })
            continue
        if int(actual["object_count"]) != expected["object_count"]:
            divergences.append({
                "bucket_id": bid,
                "reason": "storage_objects_vs_metadata_count_mismatch",
                "expected_objects": expected["object_count"],
                "actual_objects": int(actual["object_count"]),
            })
        if int(actual["total_bytes"]) != expected["total_bytes"]:
            divergences.append({
                "bucket_id": bid,
                "reason": "storage_objects_vs_metadata_bytes_mismatch",
                "expected_bytes": expected["total_bytes"],
                "actual_bytes": int(actual["total_bytes"]),
            })
        if int(actual.get("missing_size_metadata_count", 0)) > 0:
            divergences.append({
                "bucket_id": bid,
                "reason": "missing_size_metadata",
                "count": int(actual["missing_size_metadata_count"]),
            })
        if int(actual.get("missing_etag_metadata_count", 0)) > 0:
            divergences.append({
                "bucket_id": bid,
                "reason": "missing_etag_metadata",
                "count": int(actual["missing_etag_metadata_count"]),
            })
    return divergences


def evaluate_report(
    *,
    table_counts,
    storage_info,
    security_info,
    fk_info,
    fk_violations,
    migrations_info,
    repo_versions=None,
    expected_manifest=None,
    storage_bundle_files=None,
    anon_allowlist=None,
    require_all_public_rls=False,
    require_all_private_rls=False,
    require_ops_ledger=False,
    skip_migrations_check=False,
):
    failures = []

    table_divergences = []
    bucket_divergences = []
    storage_objects_divergences = []
    if expected_manifest:
        if "tables" in expected_manifest:
            table_divergences = compare_table_counts(table_counts, expected_manifest["tables"])
            if table_divergences:
                failures.append("table_count_divergences")
        if "storage_buckets" in expected_manifest:
            bucket_divergences = compare_storage_buckets(
                storage_info.get("buckets", []), expected_manifest["storage_buckets"]
            )
            if bucket_divergences:
                failures.append("storage_bucket_divergences")
        if storage_bundle_files is None and "storage_files" in expected_manifest:
            storage_bundle_files = expected_manifest["storage_files"]

    if storage_bundle_files is not None:
        storage_objects_divergences = compare_storage_objects_vs_metadata(
            storage_info.get("buckets", []), storage_bundle_files
        )
        if storage_objects_divergences:
            failures.append("storage_objects_metadata_divergences")

    orphans = int(storage_info.get("orphan_objects_without_bucket", 0))
    if not storage_info.get("storage_schema_present"):
        failures.append("storage_schema_missing")
    if orphans > 0:
        failures.append("orphan_storage_objects")

    dangerous_privs = security_info.get("dangerous_table_privileges", [])
    if dangerous_privs:
        failures.append("dangerous_table_privileges")

    anon_protected_tables = security_info.get("anon_protected_table_privileges", [])
    if anon_protected_tables:
        failures.append("anon_protected_table_privileges")

    exposed_private = security_info.get("exposed_private_tables", [])
    if exposed_private:
        failures.append("exposed_private_tables")

    private_no_rls = security_info.get("tables_without_rls_private", [])
    if require_all_private_rls and private_no_rls:
        failures.append("private_tables_without_rls")

    public_no_rls = security_info.get("tables_without_rls_public", [])
    if require_all_public_rls and public_no_rls:
        failures.append("public_tables_without_rls")

    if not security_info.get("storage_objects_rls_enabled"):
        failures.append("storage_objects_rls_disabled")

    ops_present = bool(security_info.get("ops_backup_runs_present"))
    ops_locked = security_info.get("ops_backup_runs_locked_down")
    if require_ops_ledger and not ops_present:
        failures.append("ops_backup_runs_missing")
    if ops_present and ops_locked is not True:
        failures.append("ops_backup_runs_not_locked_down")

    anon_funcs = [normalize_signature(f) for f in security_info.get("anon_executable_functions", [])]
    public_funcs = [normalize_signature(f) for f in security_info.get("public_executable_functions", [])]
    anon_private_funcs = [f for f in anon_funcs if f.startswith("app_private.")]
    anon_critical_violations = sorted(set(anon_funcs) & CRITICAL_ANON_DENYLIST)
    anon_allowlist_violations = []
    if anon_allowlist is not None:
        normalized_allow = {normalize_signature(f) for f in anon_allowlist}
        anon_allowlist_violations = sorted(set(anon_funcs) - normalized_allow)

    if anon_private_funcs:
        failures.append("anon_executable_app_private_functions")
    if anon_critical_violations:
        failures.append("anon_executable_critical_rpcs")
    if anon_allowlist_violations:
        failures.append("anon_executable_functions_outside_allowlist")
    if public_funcs:
        failures.append("public_executable_functions")

    if int(fk_violations) > 0:
        failures.append("foreign_key_violations")

    missing_migrations = []
    extra_migrations = []
    ledger_locked_down = migrations_info.get("ledger_locked_down")
    if not skip_migrations_check:
        if not migrations_info.get("table_present"):
            failures.append("schema_migrations_table_missing")
        else:
            if ledger_locked_down is False:
                failures.append("migration_ledger_exposed")
            if repo_versions is not None:
                db_versions = set(migrations_info.get("versions", []))
                repo_set = set(repo_versions)
                missing_migrations = sorted(repo_set - db_versions)
                extra_migrations = sorted(db_versions - repo_set)
                if missing_migrations or extra_migrations:
                    failures.append("migration_ledger_drift")

    total_rows = sum(int(t["row_count"]) for t in table_counts)
    buckets = storage_info.get("buckets", [])
    total_objects = sum(int(b["object_count"]) for b in buckets)
    total_bytes = sum(int(b["total_bytes"]) for b in buckets)

    return {
        "passed": len(failures) == 0,
        "pii_redacted": True,
        "failures": failures,
        "divergences_count": (
            len(table_divergences)
            + len(bucket_divergences)
            + len(storage_objects_divergences)
            + orphans
            + len(missing_migrations)
            + len(extra_migrations)
            + (1 if not skip_migrations_check and ledger_locked_down is False else 0)
            + int(fk_violations)
            + len(dangerous_privs)
            + len(anon_protected_tables)
            + len(exposed_private)
            + (len(public_no_rls) if require_all_public_rls else 0)
            + (len(private_no_rls) if require_all_private_rls else 0)
            + len(anon_private_funcs)
            + len(anon_critical_violations)
            + len(anon_allowlist_violations)
            + len(public_funcs)
        ),
        "tables": {
            "count": len(table_counts),
            "total_rows": total_rows,
            "per_table": table_counts,
            "divergences": table_divergences,
        },
        "storage": {
            "schema_present": bool(storage_info.get("storage_schema_present")),
            "bucket_count": len(buckets),
            "total_objects": total_objects,
            "total_bytes": total_bytes,
            "orphan_objects_without_bucket": orphans,
            "per_bucket": buckets,
            "divergences": bucket_divergences,
            "objects_vs_metadata_checked": storage_bundle_files is not None,
            "objects_vs_metadata_divergences": storage_objects_divergences,
        },
        "security": {
            "dangerous_table_privileges": dangerous_privs,
            "anon_protected_table_privileges": anon_protected_tables,
            "exposed_private_tables": exposed_private,
            "tables_without_rls_public_count": len(public_no_rls),
            "tables_without_rls_public": public_no_rls,
            "tables_without_rls_private": private_no_rls,
            "storage_objects_rls_enabled": bool(security_info.get("storage_objects_rls_enabled")),
            "ops_backup_runs_present": ops_present,
            "ops_backup_runs_locked_down": ops_locked,
            "anon_executable_function_count": len(anon_funcs),
            "anon_executable_app_private_functions": anon_private_funcs,
            "anon_critical_rpc_violations": anon_critical_violations,
            "anon_allowlist_violations": anon_allowlist_violations,
            "public_executable_functions": public_funcs,
        },
        "referential_integrity": {
            "validated_fk_count": len(fk_info.get("validated_fks", [])),
            "not_valid_fk_count": int(fk_info.get("not_valid_fk_count", 0)),
            "fk_violations_count": int(fk_violations),
        },
        "migrations": {
            "checked": not skip_migrations_check,
            "table_present": bool(migrations_info.get("table_present")),
            "ledger_locked_down": ledger_locked_down,
            "repo_count": len(repo_versions) if repo_versions is not None else None,
            "db_count": len(migrations_info.get("versions", [])),
            "missing_in_db": missing_migrations,
            "extra_in_db": extra_migrations,
        },
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    target = parser.add_mutually_exclusive_group(required=True)
    target.add_argument("--dsn", help="Isolated local PostgreSQL URI (production blocked)")
    target.add_argument("--container", help="Local Docker PostgreSQL container name")
    parser.add_argument(
        "--allow-isolated-host",
        action="store_true",
        help="Allow a non-localhost isolated host (still blocks production/Supabase hosted endpoints)",
    )
    parser.add_argument("--migrations-dir", default="supabase/migrations")
    parser.add_argument("--skip-migrations-check", action="store_true")
    parser.add_argument("--expected-manifest", help="Optional JSON manifest with expected tables/storage_buckets/storage_files")
    parser.add_argument("--storage-bundle-manifest", help="Optional recovery.json manifest to reconcile captured Storage binary objects against DB metadata")
    parser.add_argument("--anon-allowlist", help="Optional JSON list of allowed anon-executable function signatures")
    parser.add_argument("--require-all-public-rls", action="store_true")
    parser.add_argument("--require-all-private-rls", action="store_true")
    parser.add_argument("--require-ops-ledger", action="store_true")
    parser.add_argument("--output", help="Optional path to write JSON verification report")
    args = parser.parse_args(argv)

    started = time.monotonic()
    if args.dsn:
        validate_isolated_dsn(args.dsn, allow_isolated_host=args.allow_isolated_host)
        target_mode = "dsn"
    else:
        validate_container_name(args.container)
        target_mode = "container"

    def query_json(sql, stage):
        return json.loads(run_readonly_sql(sql, dsn=args.dsn, container=args.container, stage=stage))

    tables = query_json(list_tables_sql(), "list_tables")
    table_counts = query_json(table_counts_sql(tables), "table_counts")
    storage_info = query_json(storage_reconciliation_sql(), "storage_reconciliation")
    security_info = query_json(security_audit_sql(), "security_audit")
    fk_info = query_json(foreign_key_catalog_sql(), "foreign_key_catalog")
    fk_violations = int(
        run_readonly_sql(
            foreign_key_violations_sql(fk_info.get("validated_fks", [])),
            dsn=args.dsn,
            container=args.container,
            stage="foreign_key_violations",
        )
        or "0"
    )
    migrations_info = (
        {"table_present": False, "versions": []}
        if args.skip_migrations_check
        else query_json(db_migrations_sql(), "db_migrations")
    )

    repo_versions = None if args.skip_migrations_check else read_repo_migration_versions(args.migrations_dir)
    expected_manifest = (
        json.loads(Path(args.expected_manifest).read_text(encoding="utf-8"))
        if args.expected_manifest
        else None
    )
    storage_bundle_files = None
    if args.storage_bundle_manifest:
        bundle_manifest = json.loads(Path(args.storage_bundle_manifest).read_text(encoding="utf-8"))
        if not isinstance(bundle_manifest.get("storage_files"), list):
            raise ValueError("storage-bundle-manifest missing storage_files list")
        storage_bundle_files = bundle_manifest["storage_files"]
    anon_allowlist = (
        json.loads(Path(args.anon_allowlist).read_text(encoding="utf-8"))
        if args.anon_allowlist
        else None
    )

    report = evaluate_report(
        table_counts=table_counts,
        storage_info=storage_info,
        security_info=security_info,
        fk_info=fk_info,
        fk_violations=fk_violations,
        migrations_info=migrations_info,
        repo_versions=repo_versions,
        expected_manifest=expected_manifest,
        storage_bundle_files=storage_bundle_files,
        anon_allowlist=anon_allowlist,
        require_all_public_rls=args.require_all_public_rls,
        require_all_private_rls=args.require_all_private_rls,
        require_ops_ledger=args.require_ops_ledger,
        skip_migrations_check=args.skip_migrations_check,
    )
    report["checked_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    report["duration_seconds"] = round(time.monotonic() - started, 2)
    report["target_mode"] = target_mode

    serialized = json.dumps(report, indent=2, sort_keys=True)
    if args.output:
        Path(args.output).write_text(serialized + "\n", encoding="utf-8")
    print(serialized)
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"::error::verify_post_restore failed: {exc}", file=sys.stderr)
        raise SystemExit(1) from None
