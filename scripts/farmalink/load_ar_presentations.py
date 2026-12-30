#!/usr/bin/env python3
"""Idempotent out-of-repo loader & verifier for `public.farmalink_ar_presentations` (Ref #1476).

Operational contract:
- The authorized 8,732-row Farmalink AR master dataset NEVER enters this public repository.
- Pass an external CSV/TSV/JSON/JSONL file path via `--input /path/outside/repo/...`.
- Dry-run by default: validates formatting, leading-zero preservation, exclusions
  (default: 61265, 50635), duplicate conflicts, and expected row count (default: 8732)
  without writing anything to Supabase.
- Pass `--apply` with `SUPABASE_URL` (or `PUBLIC_SUPABASE_URL`) and
  `SUPABASE_SERVICE_ROLE_KEY` in the environment to perform idempotent upserts
  (`on_conflict=cod_producto`, `Prefer: resolution=merge-duplicates,return=minimal`)
  and immediately run post-load verification:
    1. Exact row count == expected_count (8,732)
    2. Excluded codes (61265, 50635) absent
    3. cod_producto 00246 -> cod_droga 07804
    4. principio_activo matching prednisolona -> cod_droga 07788
- Pass `--verify-only` (no `--input` needed) to run the read-only post-load verification
  checks against `public.farmalink_ar_presentations` via `service_role`.

Example (operator gate, outside repo):
  python3 scripts/farmalink/load_ar_presentations.py \
    --input /secure/outside-repo/farmalink_ar_master.csv \
    --catalog-version 2026.12-AR \
    --fuente farmalink_ar_master

  SUPABASE_URL="https://<project-ref>.supabase.co" \
  SUPABASE_SERVICE_ROLE_KEY="<service-role-key>" \
  python3 scripts/farmalink/load_ar_presentations.py \
    --input /secure/outside-repo/farmalink_ar_master.csv \
    --catalog-version 2026.12-AR \
    --fuente farmalink_ar_master \
    --apply
"""

from __future__ import annotations

import argparse
import csv
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import sys
from typing import Any, Callable
import urllib.error
import urllib.parse
import urllib.request

TABLE_NAME = "farmalink_ar_presentations"
DEFAULT_EXCLUDED_COD_PRODUCTO = ("61265", "50635")
DEFAULT_EXPECTED_COUNT = 8732
DEFAULT_BATCH_SIZE = 500
DEFAULT_CATALOG_VERSION = "2026.12-AR"
DEFAULT_FUENTE = "farmalink_ar_master"
DEFAULT_ESTADO_MATCH = "matched"
CODE_RE = re.compile(r"^\d{1,12}$")

FIELD_ALIASES: dict[str, tuple[str, ...]] = {
    "cod_producto": ("cod_producto", "codproducto", "codigo_producto", "product_code"),
    "cod_droga": ("cod_droga", "coddroga", "codigo_droga", "drug_code"),
    "principio_activo": (
        "principio_activo",
        "principioactivo",
        "droga",
        "monodroga",
        "active_ingredient",
        "generic_name",
    ),
    "marca": ("marca", "nombre_comercial", "commercial_name", "brand", "producto"),
    "presentacion": ("presentacion", "presentación", "presentation", "forma_farmaceutica"),
    "laboratorio": ("laboratorio", "laboratory", "lab"),
    "estado_match": ("estado_match", "estadomatch", "match_status"),
    "fuente": ("fuente", "source"),
    "catalog_version": ("catalog_version", "catalogversion"),
}


def normalize_code(raw: Any) -> str | None:
    if raw is None:
        return None
    text = str(raw).strip()
    if not CODE_RE.fullmatch(text) or set(text) == {"0"}:
        return None
    return text.zfill(5)


def clean_optional_text(raw: Any) -> str | None:
    if raw is None:
        return None
    text = re.sub(r"\s+", " ", str(raw).strip())
    return text or None


def pick_field(row: dict[str, Any], field: str) -> Any:
    lowered = {k.strip().lower(): v for k, v in row.items() if isinstance(k, str)}
    for alias in FIELD_ALIASES[field]:
        if alias in lowered and lowered[alias] is not None and str(lowered[alias]).strip() != "":
            return lowered[alias]
    return None


def parse_excluded_codes(raw: str) -> set[str]:
    result: set[str] = set()
    for part in raw.split(","):
        token = part.strip()
        if not token:
            continue
        code = normalize_code(token)
        if not code:
            raise ValueError(f"Invalid excluded cod_producto: {token!r}")
        result.add(code)
    return result


def is_path_inside_repo(input_path: Path, repo_root: Path) -> bool:
    try:
        input_path.resolve().relative_to(repo_root.resolve())
        return True
    except ValueError:
        return False


def read_raw_records(input_path: Path) -> list[dict[str, Any]]:
    suffix = input_path.suffix.lower()
    if suffix == ".json":
        payload = json.loads(input_path.read_text(encoding="utf-8-sig"))
        if isinstance(payload, list):
            return [r for r in payload if isinstance(r, dict)]
        if isinstance(payload, dict) and isinstance(payload.get("items"), list):
            return [r for r in payload["items"] if isinstance(r, dict)]
        raise ValueError("JSON input must be a list of objects or {'items': [...]}")
    if suffix == ".jsonl":
        records: list[dict[str, Any]] = []
        with input_path.open("r", encoding="utf-8-sig") as handle:
            for line_no, line in enumerate(handle, start=1):
                stripped = line.strip()
                if not stripped:
                    continue
                obj = json.loads(stripped)
                if not isinstance(obj, dict):
                    raise ValueError(f"JSONL line {line_no} is not an object")
                records.append(obj)
        return records

    # CSV or TSV
    with input_path.open("r", encoding="utf-8-sig", newline="") as handle:
        sample = handle.read(4096)
        handle.seek(0)
        if suffix == ".tsv":
            delimiter = "\t"
        else:
            try:
                dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
                delimiter = dialect.delimiter
            except csv.Error:
                delimiter = ","
        reader = csv.DictReader(handle, delimiter=delimiter)
        if not reader.fieldnames:
            raise ValueError("Delimited input file has no header row")
        return list(reader)


def prepare_rows(
    raw_records: list[dict[str, Any]],
    *,
    excluded_codes: set[str],
    default_fuente: str,
    default_catalog_version: str,
    default_estado_match: str,
    updated_at: str,
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    by_product: dict[str, dict[str, Any]] = {}
    stats = {
        "raw_count": len(raw_records),
        "excluded_count": 0,
        "duplicate_identical_count": 0,
        "invalid_count": 0,
    }

    for idx, raw in enumerate(raw_records, start=1):
        cod_producto = normalize_code(pick_field(raw, "cod_producto"))
        cod_droga = normalize_code(pick_field(raw, "cod_droga"))
        if cod_producto in excluded_codes:
            stats["excluded_count"] += 1
            continue

        principio_activo = clean_optional_text(pick_field(raw, "principio_activo"))
        presentacion = clean_optional_text(pick_field(raw, "presentacion"))
        if not cod_producto or not cod_droga or not principio_activo or not presentacion:
            stats["invalid_count"] += 1
            raise ValueError(
                f"Invalid row #{idx}: requires valid cod_producto, cod_droga, principio_activo and presentacion"
            )

        row = {
            "cod_producto": cod_producto,
            "cod_droga": cod_droga,
            "principio_activo": principio_activo,
            "marca": clean_optional_text(pick_field(raw, "marca")),
            "presentacion": presentacion,
            "laboratorio": clean_optional_text(pick_field(raw, "laboratorio")),
            "estado_match": clean_optional_text(pick_field(raw, "estado_match")) or default_estado_match,
            "fuente": clean_optional_text(pick_field(raw, "fuente")) or default_fuente,
            "catalog_version": clean_optional_text(pick_field(raw, "catalog_version")) or default_catalog_version,
            "updated_at": updated_at,
        }

        existing = by_product.get(cod_producto)
        if existing is not None:
            if existing["cod_droga"] != row["cod_droga"]:
                raise ValueError(
                    f"Conflicting duplicate cod_producto={cod_producto}: multiple cod_droga values"
                )
            stats["duplicate_identical_count"] += 1
            continue
        by_product[cod_producto] = row

    prepared = [by_product[key] for key in sorted(by_product.keys())]
    stats["prepared_count"] = len(prepared)
    return prepared, stats


def _default_http_request(
    method: str,
    url: str,
    headers: dict[str, str],
    body: bytes | None = None,
    timeout: int = 30,
) -> tuple[int, dict[str, str], bytes]:
    req = urllib.request.Request(url=url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            resp_headers = {k.lower(): v for k, v in resp.headers.items()}
            return resp.status, resp_headers, resp.read()
    except urllib.error.HTTPError as err:
        resp_headers = {k.lower(): v for k, v in err.headers.items()} if err.headers else {}
        return err.code, resp_headers, err.read()


HttpTransport = Callable[[str, str, dict[str, str], bytes | None, int], tuple[int, dict[str, str], bytes]]


def upsert_batches(
    rows: list[dict[str, Any]],
    *,
    supabase_url: str,
    service_role_key: str,
    batch_size: int = DEFAULT_BATCH_SIZE,
    transport: HttpTransport = _default_http_request,
) -> dict[str, int]:
    base = supabase_url.rstrip("/")
    endpoint = f"{base}/rest/v1/{TABLE_NAME}?on_conflict=cod_producto"
    headers = {
        "apikey": service_role_key,
        "Authorization": f"Bearer {service_role_key}",
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates,return=minimal",
    }

    batches = 0
    upserted = 0
    for start in range(0, len(rows), batch_size):
        chunk = rows[start : start + batch_size]
        payload = json.dumps(chunk, ensure_ascii=False).encode("utf-8")
        status, _resp_headers, resp_body = transport("POST", endpoint, headers, payload, 60)
        if status not in (200, 201, 204):
            detail = resp_body.decode("utf-8", errors="replace")[:300]
            raise RuntimeError(
                f"Upsert batch {batches + 1} failed with HTTP {status}: {detail}"
            )
        batches += 1
        upserted += len(chunk)

    return {"batches": batches, "upserted": upserted}


def parse_content_range_total(content_range: str | None) -> int:
    if not content_range or "/" not in content_range:
        raise RuntimeError(f"Missing or invalid Content-Range header: {content_range!r}")
    total_str = content_range.rsplit("/", 1)[-1].strip()
    if not total_str.isdigit():
        raise RuntimeError(f"Non-numeric Content-Range total: {content_range!r}")
    return int(total_str)


def verify_remote_table(
    *,
    supabase_url: str,
    service_role_key: str,
    expected_count: int,
    excluded_codes: set[str],
    transport: HttpTransport = _default_http_request,
) -> dict[str, Any]:
    base = supabase_url.rstrip("/")
    base_headers = {
        "apikey": service_role_key,
        "Authorization": f"Bearer {service_role_key}",
        "Accept": "application/json",
    }

    # 1. Total row count
    count_url = f"{base}/rest/v1/{TABLE_NAME}?select=cod_producto&limit=1"
    status, headers, body = transport(
        "GET",
        count_url,
        {**base_headers, "Prefer": "count=exact"},
        None,
        30,
    )
    if status not in (200, 206):
        raise RuntimeError(f"Count verification failed with HTTP {status}: {body.decode('utf-8', errors='replace')[:200]}")
    actual_count = parse_content_range_total(headers.get("content-range"))

    # 2. Verify excluded codes are absent
    excluded_present: list[str] = []
    if excluded_codes:
        in_clause = ",".join(sorted(excluded_codes))
        excl_url = f"{base}/rest/v1/{TABLE_NAME}?select=cod_producto&cod_producto=in.({urllib.parse.quote(in_clause)})"
        status, _h, body = transport("GET", excl_url, base_headers, None, 30)
        if status != 200:
            raise RuntimeError(f"Excluded codes check failed with HTTP {status}")
        rows = json.loads(body.decode("utf-8"))
        excluded_present = [str(r.get("cod_producto")) for r in rows if isinstance(r, dict)]

    # 3. Verify 00246 -> 07804
    spot_url = f"{base}/rest/v1/{TABLE_NAME}?select=cod_producto,cod_droga&cod_producto=eq.00246"
    status, _h, body = transport("GET", spot_url, base_headers, None, 30)
    if status != 200:
        raise RuntimeError(f"Spot check 00246 failed with HTTP {status}")
    spot_rows = json.loads(body.decode("utf-8"))
    spot_00246_ok = (
        isinstance(spot_rows, list)
        and len(spot_rows) == 1
        and spot_rows[0].get("cod_producto") == "00246"
        and spot_rows[0].get("cod_droga") == "07804"
    )

    # 4. Verify prednisolona -> 07788
    pred_url = (
        f"{base}/rest/v1/{TABLE_NAME}"
        "?select=cod_producto,cod_droga,principio_activo"
        "&principio_activo=ilike.*prednisolona*"
        "&cod_droga=eq.07788"
        "&limit=1"
    )
    status, _h, body = transport("GET", pred_url, base_headers, None, 30)
    if status != 200:
        raise RuntimeError(f"Spot check prednisolona failed with HTTP {status}")
    pred_rows = json.loads(body.decode("utf-8"))
    spot_prednisolona_ok = (
        isinstance(pred_rows, list)
        and len(pred_rows) >= 1
        and pred_rows[0].get("cod_droga") == "07788"
    )

    count_ok = expected_count <= 0 or actual_count == expected_count
    excluded_ok = len(excluded_present) == 0
    all_ok = count_ok and excluded_ok and spot_00246_ok and spot_prednisolona_ok

    return {
        "ok": all_ok,
        "actual_count": actual_count,
        "expected_count": expected_count,
        "count_ok": count_ok,
        "excluded_present": excluded_present,
        "excluded_ok": excluded_ok,
        "spot_00246_to_07804_ok": spot_00246_ok,
        "spot_prednisolona_to_07788_ok": spot_prednisolona_ok,
    }


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Idempotent out-of-repo loader & verifier for public.farmalink_ar_presentations (Ref #1476).",
    )
    parser.add_argument(
        "--input",
        type=Path,
        help="Path to the external CSV/TSV/JSON/JSONL master file (must live outside the git repository).",
    )
    parser.add_argument(
        "--exclude-cod-producto",
        default=",".join(DEFAULT_EXCLUDED_COD_PRODUCTO),
        help="Comma-separated cod_producto values to exclude (default: 61265,50635).",
    )
    parser.add_argument(
        "--expected-count",
        type=int,
        default=DEFAULT_EXPECTED_COUNT,
        help="Expected prepared & verified row count (default: 8732; set 0 to skip count assertion).",
    )
    parser.add_argument(
        "--catalog-version",
        default=DEFAULT_CATALOG_VERSION,
        help=f"Default catalog_version if absent per row (default: {DEFAULT_CATALOG_VERSION}).",
    )
    parser.add_argument(
        "--fuente",
        default=DEFAULT_FUENTE,
        help=f"Default fuente if absent per row (default: {DEFAULT_FUENTE}).",
    )
    parser.add_argument(
        "--estado-match",
        default=DEFAULT_ESTADO_MATCH,
        help=f"Default estado_match if absent per row (default: {DEFAULT_ESTADO_MATCH}).",
    )
    parser.add_argument(
        "--batch-size",
        type=int,
        default=DEFAULT_BATCH_SIZE,
        help=f"Upsert batch size (default: {DEFAULT_BATCH_SIZE}).",
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Execute idempotent upserts against Supabase using SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.",
    )
    parser.add_argument(
        "--verify-only",
        action="store_true",
        help="Run read-only post-load verification without loading an input file.",
    )
    parser.add_argument(
        "--allow-repo-path",
        action="store_true",
        help="Override guard that blocks reading input files inside the repository directory.",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    excluded_codes = parse_excluded_codes(args.exclude_cod_producto)

    if args.verify_only and args.apply:
        print(json.dumps({"ok": False, "error": "Cannot combine --verify-only and --apply"}))
        return 2

    supabase_url = (os.environ.get("SUPABASE_URL") or os.environ.get("PUBLIC_SUPABASE_URL") or "").strip()
    service_role_key = (os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()

    if args.verify_only:
        if not supabase_url or not service_role_key:
            print(json.dumps({"ok": False, "error": "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required"}))
            return 2
        verification = verify_remote_table(
            supabase_url=supabase_url,
            service_role_key=service_role_key,
            expected_count=args.expected_count,
            excluded_codes=excluded_codes,
        )
        print(json.dumps({"mode": "verify_only", "verification": verification}, indent=2))
        return 0 if verification["ok"] else 1

    if not args.input:
        print(json.dumps({"ok": False, "error": "--input is required unless --verify-only is set"}))
        return 2

    repo_root = Path(__file__).resolve().parents[2]
    if not args.allow_repo_path and is_path_inside_repo(args.input, repo_root):
        print(
            json.dumps(
                {
                    "ok": False,
                    "error": "Refusing to read master dataset from inside the public git repository. Store the file outside the repo.",
                }
            )
        )
        return 2

    if not args.input.is_file():
        print(json.dumps({"ok": False, "error": f"Input file not found: {args.input}"}))
        return 2

    raw_records = read_raw_records(args.input)
    now_iso = datetime.now(timezone.utc).isoformat()
    prepared, stats = prepare_rows(
        raw_records,
        excluded_codes=excluded_codes,
        default_fuente=args.fuente,
        default_catalog_version=args.catalog_version,
        default_estado_match=args.estado_match,
        updated_at=now_iso,
    )

    spot_00246_local = any(
        r["cod_producto"] == "00246" and r["cod_droga"] == "07804" for r in prepared
    )
    spot_prednisolona_local = any(
        "prednisolona" in r["principio_activo"].lower() and r["cod_droga"] == "07788"
        for r in prepared
    )
    count_matches = args.expected_count <= 0 or stats["prepared_count"] == args.expected_count

    summary: dict[str, Any] = {
        "mode": "apply" if args.apply else "dry_run",
        "stats": stats,
        "expected_count": args.expected_count,
        "count_matches": count_matches,
        "excluded_codes": sorted(excluded_codes),
        "local_checks": {
            "spot_00246_to_07804_ok": spot_00246_local,
            "spot_prednisolona_to_07788_ok": spot_prednisolona_local,
        },
    }

    if not count_matches or not spot_00246_local or not spot_prednisolona_local:
        summary["ok"] = False
        summary["error"] = "Pre-flight local validation failed; aborting without remote write."
        print(json.dumps(summary, indent=2))
        return 1

    if not args.apply:
        summary["ok"] = True
        print(json.dumps(summary, indent=2))
        return 0

    if not supabase_url or not service_role_key:
        summary["ok"] = False
        summary["error"] = "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for --apply"
        print(json.dumps(summary, indent=2))
        return 2

    load_result = upsert_batches(
        prepared,
        supabase_url=supabase_url,
        service_role_key=service_role_key,
        batch_size=max(1, args.batch_size),
    )
    verification = verify_remote_table(
        supabase_url=supabase_url,
        service_role_key=service_role_key,
        expected_count=args.expected_count,
        excluded_codes=excluded_codes,
    )
    summary["load"] = load_result
    summary["verification"] = verification
    summary["ok"] = bool(verification["ok"])
    print(json.dumps(summary, indent=2))
    return 0 if summary["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
