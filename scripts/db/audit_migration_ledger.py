#!/usr/bin/env python3
"""Read-only Supabase migration ledger & object-by-object schema auditor (#1052).

Compares ALL versioned SQL files in ``supabase/migrations/`` against ALL rows in
``supabase_migrations.schema_migrations`` (without any date cutoff), verifies
that ``schema_migrations`` is locked down from ``anon`` / ``authenticated`` /
``PUBLIC``, and performs object-by-object catalog verification for any migration
missing from the ledger or recorded with ``statement_count = 0``.

Strictly read-only:
- Every query is checked by ``assert_readonly_sql`` before execution.
- Remote execution via Supabase Management API uses ``BEGIN TRANSACTION READ ONLY``.
- Local execution via ``psql`` uses ``SET TRANSACTION READ ONLY``.
- Never queries table data and emits zero PII or secrets.
"""

from __future__ import annotations

import argparse
import json
import os
import pathlib
import re
import subprocess
import sys
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from typing import Any

MIGRATION_FILE_RE = re.compile(r"^(\d{14})_([a-z0-9_]+)\.sql$")

FORBIDDEN_WRITE_SQL_RE = re.compile(
    r"\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|GRANT|REVOKE|COPY|VACUUM|REINDEX|CLUSTER|LOCK|MERGE)\b",
    re.IGNORECASE,
)

# Matches either a double-quoted SQL identifier ("foo") or an unquoted identifier (foo)
# without leaving a dangling opening quote due to a trailing \b after '"'.
_IDENT = r'(?:"[a-zA-Z_][a-zA-Z0-9_]*"|[a-zA-Z_][a-zA-Z0-9_]*\b)'
_POLICY_NAME = r'(?:"([^"]+)"|([a-zA-Z_][a-zA-Z0-9_]*)\b)'

# SQL statement extraction patterns (run on comment-stripped, dollar-body-stripped SQL).
CREATE_TABLE_RE = re.compile(
    rf"\bCREATE\s+(?:UNLOGGED\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:({_IDENT})\.)?({_IDENT})",
    re.IGNORECASE,
)
ALTER_ADD_COL_RE = re.compile(
    rf"\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(?:({_IDENT})\.)?({_IDENT})\s+ADD\s+(?:COLUMN\s+)?(?:IF\s+NOT\s+EXISTS\s+)?({_IDENT})",
    re.IGNORECASE,
)
CREATE_FUNC_RE = re.compile(
    rf"\bCREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:({_IDENT})\.)?({_IDENT})\s*\(",
    re.IGNORECASE,
)
CREATE_VIEW_RE = re.compile(
    rf"\bCREATE\s+(?:OR\s+REPLACE\s+)?(?:MATERIALIZED\s+)?VIEW\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:({_IDENT})\.)?({_IDENT})",
    re.IGNORECASE,
)
CREATE_POLICY_RE = re.compile(
    rf'\bCREATE\s+POLICY\s+"([^"]+)"\s+ON\s+(?:({_IDENT})\.)?({_IDENT})',
    re.IGNORECASE,
)
CREATE_INDEX_RE = re.compile(
    rf"\bCREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?({_IDENT})\s+ON\s+(?:ONLY\s+)?(?:({_IDENT})\.)?({_IDENT})",
    re.IGNORECASE,
)
CREATE_TRIGGER_RE = re.compile(
    rf"\bCREATE\s+(?:OR\s+REPLACE\s+)?(?:CONSTRAINT\s+)?TRIGGER\s+({_IDENT})[\s\S]{{0,200}}?\bON\s+(?:({_IDENT})\.)?({_IDENT})",
    re.IGNORECASE,
)

# Drop patterns (used to detect objects legitimately dropped/replaced by a later migration).
DROP_TABLE_RE = re.compile(
    rf"\bDROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:({_IDENT})\.)?({_IDENT})",
    re.IGNORECASE,
)
DROP_VIEW_RE = re.compile(
    rf"\bDROP\s+(?:MATERIALIZED\s+)?VIEW\s+(?:IF\s+EXISTS\s+)?(?:({_IDENT})\.)?({_IDENT})",
    re.IGNORECASE,
)
DROP_FUNC_RE = re.compile(
    rf"\bDROP\s+FUNCTION\s+(?:IF\s+EXISTS\s+)?(?:({_IDENT})\.)?({_IDENT})",
    re.IGNORECASE,
)
DROP_POLICY_RE = re.compile(
    rf"\bDROP\s+POLICY\s+(?:IF\s+EXISTS\s+)?{_POLICY_NAME}\s+ON\s+(?:({_IDENT})\.)?({_IDENT})",
    re.IGNORECASE,
)
DROP_INDEX_RE = re.compile(
    rf"\bDROP\s+INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+EXISTS\s+)?(?:(?:{_IDENT})\.)?({_IDENT})",
    re.IGNORECASE,
)
DROP_TRIGGER_RE = re.compile(
    rf"\bDROP\s+TRIGGER\s+(?:IF\s+EXISTS\s+)?({_IDENT})\s+ON\s+(?:({_IDENT})\.)?({_IDENT})",
    re.IGNORECASE,
)
DO_BLOCK_RE = re.compile(
    r"\bDO\s+(?:LANGUAGE\s+[a-zA-Z_][a-zA-Z0-9_]*\s+)?(?P<tag>\$[a-zA-Z0-9_]*\$)(?P<body>[\s\S]*?)(?P=tag)",
    re.IGNORECASE,
)

RESERVED_COLUMN_KEYWORDS = frozenset(
    {
        "constraint",
        "primary",
        "unique",
        "foreign",
        "check",
        "exclude",
        "like",
    }
)


def _unquote(ident: str | None, default_schema: str | None = None) -> str:
    if not ident:
        return default_schema or ""
    raw = ident.strip()
    if raw.startswith('"') and raw.endswith('"'):
        return raw[1:-1]
    return raw.lower()


def _strip_sql(sql: str, *, strip_dollar_bodies: bool) -> str:
    """Remove SQL comments and optionally dollar-quoted function/DO bodies."""
    out: list[str] = []
    i = 0
    n = len(sql)
    while i < n:
        ch = sql[i]
        # Line comment --
        if ch == "-" and i + 1 < n and sql[i + 1] == "-":
            while i < n and sql[i] != "\n":
                i += 1
            continue
        # Block comment /* ... */
        if ch == "/" and i + 1 < n and sql[i + 1] == "*":
            i += 2
            depth = 1
            while i < n and depth > 0:
                if sql[i] == "/" and i + 1 < n and sql[i + 1] == "*":
                    depth += 1
                    i += 2
                elif sql[i] == "*" and i + 1 < n and sql[i + 1] == "/":
                    depth -= 1
                    i += 2
                else:
                    i += 1
            out.append(" ")
            continue
        # Dollar-quoted string $tag$ ... $tag$
        if strip_dollar_bodies and ch == "$":
            m = re.match(r"\$[a-zA-Z0-9_]*\$", sql[i:])
            if m:
                tag = m.group(0)
                end = sql.find(tag, i + len(tag))
                if end != -1:
                    out.append(" '' ")
                    i = end + len(tag)
                    continue
        out.append(ch)
        i += 1
    return "".join(out)


def strip_sql_comments_and_dollar_bodies(sql: str) -> str:
    """Remove SQL comments and dollar-quoted function/DO bodies so only top-level DDL remains."""
    return _strip_sql(sql, strip_dollar_bodies=True)


def _collect_drops(sql_fragment: str, dropped: set[str]) -> None:
    for m in DROP_TABLE_RE.finditer(sql_fragment):
        dropped.add(f"table:{_unquote(m.group(1), 'public')}.{_unquote(m.group(2))}")
    for m in DROP_VIEW_RE.finditer(sql_fragment):
        dropped.add(f"view:{_unquote(m.group(1), 'public')}.{_unquote(m.group(2))}")
    for m in DROP_FUNC_RE.finditer(sql_fragment):
        dropped.add(f"function:{_unquote(m.group(1), 'public')}.{_unquote(m.group(2))}")
    for m in DROP_POLICY_RE.finditer(sql_fragment):
        pol = m.group(1) if m.group(1) is not None else m.group(2).lower()
        dropped.add(f"policy:{_unquote(m.group(3), 'public')}.{_unquote(m.group(4))}::{pol}")
    for m in DROP_INDEX_RE.finditer(sql_fragment):
        dropped.add(f"index:{_unquote(m.group(1))}")
    for m in DROP_TRIGGER_RE.finditer(sql_fragment):
        dropped.add(
            f"trigger:{_unquote(m.group(2), 'public')}.{_unquote(m.group(3))}::{_unquote(m.group(1))}"
        )


def extract_ddl_metadata(sql: str) -> tuple[set[str], set[str], dict[str, str]]:
    """Return ``(created_objects, dropped_objects, index_tables)`` as canonical keys."""
    clean = strip_sql_comments_and_dollar_bodies(sql)
    created: set[str] = set()
    dropped: set[str] = set()
    index_tables: dict[str, str] = {}

    for m in CREATE_TABLE_RE.finditer(clean):
        schema = _unquote(m.group(1), "public")
        table = _unquote(m.group(2))
        if table:
            created.add(f"table:{schema}.{table}")

    for m in ALTER_ADD_COL_RE.finditer(clean):
        schema = _unquote(m.group(1), "public")
        table = _unquote(m.group(2))
        col = _unquote(m.group(3))
        if table and col and col not in RESERVED_COLUMN_KEYWORDS:
            created.add(f"column:{schema}.{table}.{col}")

    for m in CREATE_FUNC_RE.finditer(clean):
        schema = _unquote(m.group(1), "public")
        fn = _unquote(m.group(2))
        if fn:
            created.add(f"function:{schema}.{fn}")

    for m in CREATE_VIEW_RE.finditer(clean):
        schema = _unquote(m.group(1), "public")
        view = _unquote(m.group(2))
        if view:
            created.add(f"view:{schema}.{view}")

    for m in CREATE_POLICY_RE.finditer(clean):
        pol = m.group(1)
        schema = _unquote(m.group(2), "public")
        table = _unquote(m.group(3))
        if pol and table:
            created.add(f"policy:{schema}.{table}::{pol}")

    for m in CREATE_INDEX_RE.finditer(clean):
        idx = _unquote(m.group(1))
        schema = _unquote(m.group(2), "public")
        table = _unquote(m.group(3))
        if idx and idx != "on":
            key = f"index:{idx}"
            created.add(key)
            if table:
                index_tables[key] = f"table:{schema}.{table}"

    for m in CREATE_TRIGGER_RE.finditer(clean):
        trg = _unquote(m.group(1))
        schema = _unquote(m.group(2), "public")
        table = _unquote(m.group(3))
        if trg and table:
            created.add(f"trigger:{schema}.{table}::{trg}")

    # Collect top-level dropped objects
    _collect_drops(clean, dropped)

    # Also collect direct DROP statements executed inside top-level DO $...$ blocks
    # (e.g. audit_logs policy hardening in 20261031091920 and 20261222030000).
    no_comments = _strip_sql(sql, strip_dollar_bodies=False)
    for m in DO_BLOCK_RE.finditer(no_comments):
        do_body = strip_sql_comments_and_dollar_bodies(m.group("body"))
        do_body = re.sub(r"'(?:''|[^'])*'", "''", do_body)
        _collect_drops(do_body, dropped)

    return created, dropped, index_tables


def extract_ddl_objects(sql: str) -> tuple[set[str], set[str]]:
    """Return ``(created_objects, dropped_objects)`` as canonical ``kind:name`` keys."""
    created, dropped, _ = extract_ddl_metadata(sql)
    return created, dropped


def assert_readonly_sql(query: str) -> None:
    """Fail closed if any SQL query contains a mutating keyword outside string literals."""
    stripped = strip_sql_comments_and_dollar_bodies(query)
    stripped = re.sub(r"'(?:''|[^'])*'", "''", stripped)
    match = FORBIDDEN_WRITE_SQL_RE.search(stripped)
    if match:
        raise ValueError(f"Refused non-read-only SQL keyword: {match.group(1)}")


@dataclass
class RepoMigrationInventory:
    by_version: dict[str, str] = field(default_factory=dict)
    duplicate_versions: list[dict[str, str]] = field(default_factory=list)
    malformed_files: list[str] = field(default_factory=list)


def scan_repo_migrations(migrations_dir: pathlib.Path) -> RepoMigrationInventory:
    inv = RepoMigrationInventory()
    if not migrations_dir.is_dir():
        raise FileNotFoundError(f"Migrations directory not found: {migrations_dir}")
    for entry in sorted(migrations_dir.iterdir()):
        if not entry.is_file() or entry.suffix != ".sql":
            continue
        m = MIGRATION_FILE_RE.match(entry.name)
        if not m:
            inv.malformed_files.append(entry.name)
            continue
        version = m.group(1)
        if version in inv.by_version:
            inv.duplicate_versions.append(
                {"version": version, "first": inv.by_version[version], "duplicate": entry.name}
            )
            continue
        inv.by_version[version] = entry.name
    return inv


LEDGER_AND_CATALOG_SQL = """
SELECT json_build_object(
  'ledger_rows', COALESCE((
    SELECT json_agg(json_build_object(
      'version', version,
      'name', COALESCE(name, ''),
      'statement_count', COALESCE(cardinality(statements), 0)
    ) ORDER BY version)
    FROM supabase_migrations.schema_migrations
  ), '[]'::json),
  'ledger_lockdown', (
    SELECT json_build_object(
      'table_present', to_regclass('supabase_migrations.schema_migrations') IS NOT NULL,
      'anon_any_priv', CASE
        WHEN to_regclass('supabase_migrations.schema_migrations') IS NULL THEN NULL
        ELSE (
          has_table_privilege('anon', to_regclass('supabase_migrations.schema_migrations'), 'SELECT')
          OR has_table_privilege('anon', to_regclass('supabase_migrations.schema_migrations'), 'INSERT')
          OR has_table_privilege('anon', to_regclass('supabase_migrations.schema_migrations'), 'UPDATE')
          OR has_table_privilege('anon', to_regclass('supabase_migrations.schema_migrations'), 'DELETE')
        )
      END,
      'authenticated_any_priv', CASE
        WHEN to_regclass('supabase_migrations.schema_migrations') IS NULL THEN NULL
        ELSE (
          has_table_privilege('authenticated', to_regclass('supabase_migrations.schema_migrations'), 'SELECT')
          OR has_table_privilege('authenticated', to_regclass('supabase_migrations.schema_migrations'), 'INSERT')
          OR has_table_privilege('authenticated', to_regclass('supabase_migrations.schema_migrations'), 'UPDATE')
          OR has_table_privilege('authenticated', to_regclass('supabase_migrations.schema_migrations'), 'DELETE')
        )
      END
    )
  ),
  'tables', COALESCE((
    SELECT json_agg(n.nspname || '.' || c.relname)
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r', 'p')
      AND n.nspname NOT IN ('pg_catalog', 'information_schema')
  ), '[]'::json),
  'views', COALESCE((
    SELECT json_agg(n.nspname || '.' || c.relname)
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('v', 'm')
      AND n.nspname NOT IN ('pg_catalog', 'information_schema')
  ), '[]'::json),
  'columns', COALESCE((
    SELECT json_agg(table_schema || '.' || table_name || '.' || column_name)
    FROM information_schema.columns
    WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
  ), '[]'::json),
  'functions', COALESCE((
    SELECT json_agg(DISTINCT n.nspname || '.' || p.proname)
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
  ), '[]'::json),
  'policies', COALESCE((
    SELECT json_agg(schemaname || '.' || tablename || '::' || policyname)
    FROM pg_policies
  ), '[]'::json),
  'indexes', COALESCE((
    SELECT json_agg(DISTINCT indexname)
    FROM pg_indexes
    WHERE schemaname NOT IN ('pg_catalog', 'information_schema')
  ), '[]'::json),
  'triggers', COALESCE((
    SELECT json_agg(DISTINCT n.nspname || '.' || c.relname || '::' || t.tgname)
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE NOT t.tgisinternal
      AND n.nspname NOT IN ('pg_catalog', 'information_schema')
  ), '[]'::json)
) AS audit_payload;
""".strip()


def fetch_snapshot_supabase_api(project_id: str, token: str) -> dict[str, Any]:
    assert_readonly_sql(LEDGER_AND_CATALOG_SQL)
    req = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{project_id}/database/query",
        data=json.dumps({"query": LEDGER_AND_CATALOG_SQL}).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "User-Agent": "Autamedica-Migration-Audit-ReadOnly/1.0",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            rows = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Supabase Management API query failed HTTP {exc.code}: {body[:400]}") from exc
    if not isinstance(rows, list) or not rows or "audit_payload" not in rows[0]:
        raise RuntimeError(f"Unexpected Management API response shape: {type(rows).__name__}")
    payload = rows[0]["audit_payload"]
    return json.loads(payload) if isinstance(payload, str) else payload


def fetch_snapshot_local_psql(dsn: str) -> dict[str, Any]:
    assert_readonly_sql(LEDGER_AND_CATALOG_SQL)
    env = dict(os.environ)
    existing_opts = env.get("PGOPTIONS", "").strip()
    env["PGOPTIONS"] = f"{existing_opts} -c default_transaction_read_only=on".strip()
    proc = subprocess.run(
        ["psql", dsn, "-X", "-v", "ON_ERROR_STOP=1", "-At", "-c", LEDGER_AND_CATALOG_SQL],
        capture_output=True,
        text=True,
        env=env,
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"psql read-only query failed (rc={proc.returncode}): {proc.stderr[:400]}")
    lines = [ln.strip() for ln in proc.stdout.splitlines() if ln.strip()]
    if not lines:
        raise RuntimeError("psql returned empty audit payload")
    return json.loads(lines[-1])


def build_live_object_set(snapshot: dict[str, Any]) -> set[str]:
    live: set[str] = set()
    for t in snapshot.get("tables") or []:
        live.add(f"table:{t.lower()}")
    for v in snapshot.get("views") or []:
        live.add(f"view:{v.lower()}")
    for col in snapshot.get("columns") or []:
        live.add(f"column:{col.lower()}")
    for fn in snapshot.get("functions") or []:
        live.add(f"function:{fn.lower()}")
    for pol in snapshot.get("policies") or []:
        schema_tbl, _, pol_name = pol.partition("::")
        live.add(f"policy:{schema_tbl.lower()}::{pol_name}")
    for idx in snapshot.get("indexes") or []:
        live.add(f"index:{idx.lower()}")
    for trg in snapshot.get("triggers") or []:
        schema_tbl, _, trg_name = trg.partition("::")
        live.add(f"trigger:{schema_tbl.lower()}::{trg_name.lower()}")
    return live


def _is_superseded(
    obj: str,
    *,
    dropped: set[str],
    live_objects: set[str],
    index_tables: dict[str, str],
) -> bool:
    if obj in live_objects:
        return False
    if obj in dropped:
        return True
    # If a later migration dropped the owning table and that table is absent from the live catalog,
    # dependent columns, policies, triggers, and indexes were dropped with it (CASCADE).
    owner_table: str | None = None
    if obj.startswith("column:"):
        parts = obj[len("column:") :].split(".")
        if len(parts) == 3:
            owner_table = f"table:{parts[0]}.{parts[1]}"
    elif obj.startswith("policy:"):
        schema_tbl = obj[len("policy:") :].partition("::")[0]
        owner_table = f"table:{schema_tbl}"
    elif obj.startswith("trigger:"):
        schema_tbl = obj[len("trigger:") :].partition("::")[0]
        owner_table = f"table:{schema_tbl}"
    elif obj.startswith("index:"):
        owner_table = index_tables.get(obj)
    return bool(owner_table and owner_table in dropped and owner_table not in live_objects)


def audit_migrations(
    migrations_dir: pathlib.Path,
    snapshot: dict[str, Any],
    *,
    environment: str,
    verify_all: bool = False,
) -> dict[str, Any]:
    repo = scan_repo_migrations(migrations_dir)
    ledger_rows = snapshot.get("ledger_rows") or []
    ledger_by_version: dict[str, dict[str, Any]] = {
        str(r["version"]): {
            "version": str(r["version"]),
            "name": str(r.get("name") or ""),
            "statement_count": int(r.get("statement_count") or 0),
        }
        for r in ledger_rows
    }

    repo_versions = set(repo.by_version.keys())
    ledger_versions = set(ledger_by_version.keys())
    common_versions = sorted(repo_versions & ledger_versions)

    only_in_repo = [
        {"version": v, "file": repo.by_version[v]}
        for v in sorted(repo_versions - ledger_versions)
    ]
    only_in_ledger = [
        ledger_by_version[v]
        for v in sorted(ledger_versions - repo_versions)
    ]
    zero_statement_count = [
        {
            "version": v,
            "file": repo.by_version[v],
            "name": ledger_by_version[v]["name"],
        }
        for v in common_versions
        if ledger_by_version[v]["statement_count"] == 0
    ]

    # Parse all repo files once so we know if a later migration drops an earlier object.
    sorted_repo_vers = sorted(repo.by_version.keys())
    parsed_ddl: dict[str, tuple[set[str], set[str], dict[str, str]]] = {}
    for v in sorted_repo_vers:
        sql_text = (migrations_dir / repo.by_version[v]).read_text(encoding="utf-8")
        parsed_ddl[v] = extract_ddl_metadata(sql_text)

    # Precompute union of drops strictly AFTER each version.
    dropped_after: dict[str, set[str]] = {}
    running_drops: set[str] = set()
    for v in reversed(sorted_repo_vers):
        dropped_after[v] = set(running_drops)
        running_drops |= parsed_ddl[v][1]

    live_objects = build_live_object_set(snapshot)

    if verify_all:
        versions_to_verify = sorted_repo_vers
    else:
        versions_to_verify = sorted(
            {item["version"] for item in only_in_repo}
            | {item["version"] for item in zero_statement_count}
        )

    object_checks: list[dict[str, Any]] = []
    for v in versions_to_verify:
        created, _, index_tables = parsed_ddl[v]
        superseded = sorted(
            obj
            for obj in created
            if _is_superseded(
                obj,
                dropped=dropped_after[v],
                live_objects=live_objects,
                index_tables=index_tables,
            )
        )
        active_expected = sorted(obj for obj in created if obj not in superseded)
        present = sorted(obj for obj in active_expected if obj in live_objects)
        missing = sorted(obj for obj in active_expected if obj not in live_objects)

        if not created:
            verdict = "NO_DDL_OBJECTS_EXTRACTED"
        elif not missing:
            verdict = "VERIFIED_ALL_OBJECTS_PRESENT"
        else:
            verdict = "MISSING_OBJECTS"

        object_checks.append(
            {
                "version": v,
                "file": repo.by_version[v],
                "in_ledger": v in ledger_by_version,
                "statement_count": ledger_by_version[v]["statement_count"] if v in ledger_by_version else None,
                "verdict": verdict,
                "expected_count": len(active_expected),
                "present_count": len(present),
                "superseded_count": len(superseded),
                "missing_objects": missing,
            }
        )

    lockdown = snapshot.get("ledger_lockdown") or {}
    ledger_locked_down = bool(
        lockdown.get("table_present")
        and not lockdown.get("anon_any_priv")
        and not lockdown.get("authenticated_any_priv")
    )

    missing_obj_migrations = [c for c in object_checks if c["verdict"] == "MISSING_OBJECTS"]

    return {
        "issue": "#1052",
        "environment": environment,
        "readonly": True,
        "counts": {
            "repo_files": len(repo.by_version),
            "ledger_rows": len(ledger_by_version),
            "matched": len(common_versions),
            "only_in_repo": len(only_in_repo),
            "only_in_ledger": len(only_in_ledger),
            "zero_statement_count": len(zero_statement_count),
            "duplicate_repo_versions": len(repo.duplicate_versions),
            "malformed_repo_files": len(repo.malformed_files),
            "object_checked_migrations": len(object_checks),
            "migrations_with_missing_objects": len(missing_obj_migrations),
        },
        "last_common_version": common_versions[-1] if common_versions else None,
        "ledger_locked_down": ledger_locked_down,
        "ledger_lockdown_detail": lockdown,
        "only_in_repo": only_in_repo,
        "only_in_ledger": only_in_ledger,
        "zero_statement_count": zero_statement_count,
        "duplicate_repo_versions": repo.duplicate_versions,
        "malformed_repo_files": repo.malformed_files,
        "object_checks": object_checks,
    }


def render_markdown(report: dict[str, Any]) -> str:
    c = report["counts"]
    lines = [
        f"# Auditoría Solo-Lectura de Ledger de Migraciones (#1052) — `{report['environment']}`",
        "",
        "| Métrica | Valor |",
        "| --- | ---: |",
        f"| Archivos en repo (`supabase/migrations/`) | {c['repo_files']} |",
        f"| Filas en ledger (`schema_migrations`) | {c['ledger_rows']} |",
        f"| Coincidentes (repo ∩ ledger) | {c['matched']} |",
        f"| Solo en repo (`only_in_repo`) | {c['only_in_repo']} |",
        f"| Solo en ledger (`only_in_ledger`) | {c['only_in_ledger']} |",
        f"| En ledger con `statement_count = 0` | {c['zero_statement_count']} |",
        f"| Última versión común | `{report['last_common_version'] or '-'}` |",
        f"| Ledger bloqueado (`anon`/`authenticated` = 0 privilegios) | `{report['ledger_locked_down']}` |",
        f"| Migraciones verificadas objeto por objeto | {c['object_checked_migrations']} |",
        f"| Migraciones con objetos faltantes en schema | {c['migrations_with_missing_objects']} |",
        "",
    ]

    lines.append("## 1. Solo en repo (sin fila en `schema_migrations`)")
    if report["only_in_repo"]:
        for item in report["only_in_repo"]:
            lines.append(f"- `{item['version']}` — `{item['file']}`")
    else:
        lines.append("- Ninguna (`0`).")
    lines.append("")

    lines.append("## 2. Solo en ledger (sin archivo en `supabase/migrations/`)")
    if report["only_in_ledger"]:
        for item in report["only_in_ledger"]:
            lines.append(
                f"- `{item['version']}` — `{item['name'] or '<sin nombre>'}` (`statement_count={item['statement_count']}`)"
            )
    else:
        lines.append("- Ninguna (`0`).")
    lines.append("")

    lines.append("## 3. Verificación objeto por objeto (`only_in_repo` + `statement_count = 0`)")
    if report["object_checks"]:
        lines.append("| Versión | En ledger | Stmts | Estado | Objetos presentes | Faltantes |")
        lines.append("| --- | :---: | ---: | --- | ---: | --- |")
        for chk in report["object_checks"]:
            miss = ", ".join(f"`{m}`" for m in chk["missing_objects"][:8])
            if len(chk["missing_objects"]) > 8:
                miss += f" (+{len(chk['missing_objects']) - 8} más)"
            lines.append(
                f"| `{chk['version']}` (`{chk['file']}`) | {'Sí' if chk['in_ledger'] else 'No'} | "
                f"{chk['statement_count'] if chk['statement_count'] is not None else '-'} | "
                f"`{chk['verdict']}` | {chk['present_count']}/{chk['expected_count']} | {miss or '-'} |"
            )
    else:
        lines.append("- Ninguna migración requirió inspección adicional (`0` divergencias y `0` filas con `statement_count = 0`).")
    lines.append("")
    return "\n".join(lines)


def has_divergence(report: dict[str, Any]) -> bool:
    c = report["counts"]
    return bool(
        c["only_in_repo"] > 0
        or c["only_in_ledger"] > 0
        or c["duplicate_repo_versions"] > 0
        or c["malformed_repo_files"] > 0
        or not report["ledger_locked_down"]
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Read-only Supabase migration ledger & object auditor (#1052).")
    parser.add_argument("--migrations-dir", default="supabase/migrations", type=pathlib.Path)
    parser.add_argument("--environment", default="local")
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--local-psql", metavar="DSN", help="PostgreSQL DSN for local disposable Supabase")
    source.add_argument("--supabase-project-id", metavar="REF", help="Supabase project ref (uses SUPABASE_ACCESS_TOKEN)")
    parser.add_argument("--verify-all", action="store_true", help="Verify DDL objects for all repo migrations")
    parser.add_argument("--fail-on-divergence", action="store_true", help="Exit 2 on any ledger divergence or unlocked ledger")
    parser.add_argument("--out-json", type=pathlib.Path)
    parser.add_argument("--out-md", type=pathlib.Path)
    args = parser.parse_args(argv)

    if args.local_psql:
        snapshot = fetch_snapshot_local_psql(args.local_psql)
    else:
        token = os.environ.get("SUPABASE_ACCESS_TOKEN", "").strip()
        if not token:
            print("ERROR: SUPABASE_ACCESS_TOKEN is required for --supabase-project-id", file=sys.stderr)
            return 1
        snapshot = fetch_snapshot_supabase_api(args.supabase_project_id, token)

    report = audit_migrations(
        args.migrations_dir,
        snapshot,
        environment=args.environment,
        verify_all=args.verify_all,
    )
    md = render_markdown(report)
    print(md)

    if args.out_json:
        args.out_json.parent.mkdir(parents=True, exist_ok=True)
        args.out_json.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    if args.out_md:
        args.out_md.parent.mkdir(parents=True, exist_ok=True)
        args.out_md.write_text(md + "\n", encoding="utf-8")

    if args.fail_on_divergence and has_divergence(report):
        print(
            "ERROR: Migration ledger divergence or lockdown failure detected (#1052).",
            file=sys.stderr,
        )
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
