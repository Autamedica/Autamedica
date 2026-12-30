#!/usr/bin/env python3
"""Idempotent out-of-repo PVP backfill for `public.farmalink_ar_presentations` (Ref #1488).

Operational contract:
- The authorized Farmalink AR master CSV NEVER enters this public repository.
  By default this script reads the operator's private copy at
  ~/workspace/proactivity/farmalink-produccion-20261228/coddroga/pares-codproducto-coddroga-20261229.csv
  (override with `--input /path/outside/repo/...`). Any input path inside the
  git repository is refused, with no override flag.
- Dry-run by default: validates codes, exclusions (61265, 50635), duplicate
  conflicts, positive PVP on every row, and the exact expected row count
  (8,809 = 8,811 master rows minus the 2 excluded) without network or writes.
  It prints counts only, never rows or prices.
- Pass `--apply` with `SUPABASE_URL` (or `PUBLIC_SUPABASE_URL`) and
  `SUPABASE_SERVICE_ROLE_KEY` in the environment. Before writing it
  pre-verifies against the remote table: exact total row count and exact set
  of `cod_producto` values must match the prepared file, so no presentation
  is created, dropped, or silently skipped. It then updates ONLY
  `pvp_referencia` per `cod_producto` in idempotent batches (PostgREST upsert
  on conflict `cod_producto` carrying just `cod_producto` + `pvp_referencia`,
  so no other column is touched) and verifies afterwards: total rows ==
  8,809, rows with non-null `pvp_referencia` == 8,809, excluded codes absent.
  Re-running `--apply` with the same file is a no-op in effect.
- Pass `--verify-only` to run only the remote verification counts.

The `pvp_referencia` column must already exist (migration
20261230180000_farmalink_ar_presentations_pvp_referencia.sql applied by the
operator gate); this script never runs DDL and never invents a price: a row
without a valid positive PVP aborts the whole run before any write.
"""

from __future__ import annotations

import argparse
import csv
from decimal import Decimal, InvalidOperation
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
DEFAULT_INPUT = Path(
    "~/workspace/proactivity/farmalink-produccion-20261228/coddroga/"
    "pares-codproducto-coddroga-20261229.csv"
).expanduser()
DEFAULT_EXCLUDED_COD_PRODUCTO = ("61265", "50635")
DEFAULT_EXPECTED_COUNT = 8809
DEFAULT_BATCH_SIZE = 500
CODE_RE = re.compile(r"^\d{1,12}$")

COD_PRODUCTO_ALIASES = ("cod_producto", "codproducto", "codigo_producto", "product_code")
PVP_ALIASES = (
    "pvp_referencia",
    "pvpreferencia",
    "pvp_referencia_ars",
    "pvp",
    "precio_referencia",
    "precio_lista",
)


def normalize_code(raw: Any) -> str | None:
    if raw is None:
        return None
    text = str(raw).strip()
    if not CODE_RE.fullmatch(text) or set(text) == {"0"}:
        return None
    return text.zfill(5)


def parse_pvp(raw: Any) -> Decimal | None:
    """Parse a reference PVP into an exact positive Decimal, or None.

    Accepts plain numbers and the master file format ("$ 12345.67"), plus
    Argentine formatting ("$ 12.345,67" / "12345,67"). Anything missing,
    unparsable, zero, or negative returns None so the caller aborts instead
    of inventing a price.
    """
    if raw is None or isinstance(raw, bool):
        return None
    if isinstance(raw, (int, float, Decimal)):
        try:
            value = Decimal(str(raw))
        except InvalidOperation:
            return None
        return value if value.is_finite() and value > 0 else None
    text = str(raw).strip()
    if not text:
        return None
    text = re.sub(r"(?i)\bARS\b", "", text)
    text = text.replace("$", "").replace("\u00a0", "").replace(" ", "").strip()
    if not re.fullmatch(r"[0-9][0-9.,]*", text):
        return None
    if "," in text and "." in text:
        # Argentine format: dots are thousands separators, comma is decimal.
        text = text.replace(".", "").replace(",", ".")
    elif "," in text:
        text = text.replace(",", ".")
    try:
        value = Decimal(text)
    except InvalidOperation:
        return None
    return value if value.is_finite() and value > 0 else None


def pick_field(row: dict[str, Any], aliases: tuple[str, ...]) -> Any:
    lowered = {k.strip().lower(): v for k, v in row.items() if isinstance(k, str)}
    for alias in aliases:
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

    with input_path.open("r", encoding="utf-8-sig", newline="") as handle:
        sample = handle.read(4096)
        handle.seek(0)
        if suffix == ".tsv":
            delimiter = "\t"
        else:
            try:
                delimiter = csv.Sniffer().sniff(sample, delimiters=",;\t|").delimiter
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
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """Validate the master file into sorted {cod_producto, pvp_referencia} rows.

    Excluded codes are dropped before PVP validation. Every remaining row
    must carry a valid cod_producto and a positive PVP; conflicting
    duplicates abort. Identical duplicates are deduplicated.
    """
    by_product: dict[str, Decimal] = {}
    stats = {
        "raw_count": len(raw_records),
        "excluded_count": 0,
        "duplicate_identical_count": 0,
    }

    for idx, raw in enumerate(raw_records, start=1):
        cod_producto = normalize_code(pick_field(raw, COD_PRODUCTO_ALIASES))
        if cod_producto in excluded_codes:
            stats["excluded_count"] += 1
            continue
        pvp = parse_pvp(pick_field(raw, PVP_ALIASES))
        if not cod_producto or pvp is None:
            raise ValueError(
                f"Invalid row #{idx}: requires a valid cod_producto and a positive pvp_referencia"
            )
        existing = by_product.get(cod_producto)
        if existing is not None:
            if existing != pvp:
                raise ValueError(
                    f"Conflicting duplicate cod_producto={cod_producto}: multiple pvp_referencia values"
                )
            stats["duplicate_identical_count"] += 1
            continue
        by_product[cod_producto] = pvp

    prepared = [
        {"cod_producto": code, "pvp_referencia": by_product[code]}
        for code in sorted(by_product.keys())
    ]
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


def _base_headers(service_role_key: str) -> dict[str, str]:
    return {
        "apikey": service_role_key,
        "Authorization": f"Bearer {service_role_key}",
        "Accept": "application/json",
    }


def parse_content_range_total(content_range: str | None) -> int:
    if not content_range or "/" not in content_range:
        raise RuntimeError(f"Missing or invalid Content-Range header: {content_range!r}")
    total_str = content_range.rsplit("/", 1)[-1].strip()
    if not total_str.isdigit():
        raise RuntimeError(f"Non-numeric Content-Range total: {content_range!r}")
    return int(total_str)


def fetch_remote_count(
    *,
    supabase_url: str,
    service_role_key: str,
    query: str = "",
    transport: HttpTransport = _default_http_request,
) -> int:
    base = supabase_url.rstrip("/")
    url = f"{base}/rest/v1/{TABLE_NAME}?select=cod_producto&limit=1{query}"
    status, headers, body = transport(
        "GET",
        url,
        {**_base_headers(service_role_key), "Prefer": "count=exact"},
        None,
        30,
    )
    if status not in (200, 206):
        raise RuntimeError(
            f"Count query failed with HTTP {status}: {body.decode('utf-8', errors='replace')[:200]}"
        )
    return parse_content_range_total(headers.get("content-range"))


def fetch_remote_cod_productos(
    *,
    supabase_url: str,
    service_role_key: str,
    page_size: int = 1000,
    transport: HttpTransport = _default_http_request,
) -> set[str]:
    base = supabase_url.rstrip("/")
    codes: set[str] = set()
    offset = 0
    while True:
        url = (
            f"{base}/rest/v1/{TABLE_NAME}?select=cod_producto"
            f"&order=cod_producto.asc&limit={page_size}&offset={offset}"
        )
        status, _headers, body = transport(
            "GET", url, _base_headers(service_role_key), None, 30
        )
        if status != 200:
            raise RuntimeError(f"cod_producto listing failed with HTTP {status}")
        rows = json.loads(body.decode("utf-8"))
        if not isinstance(rows, list):
            raise RuntimeError("cod_producto listing returned a non-list payload")
        for row in rows:
            if isinstance(row, dict) and row.get("cod_producto") is not None:
                codes.add(str(row["cod_producto"]))
        if len(rows) < page_size:
            return codes
        offset += page_size


def preverify_remote_table(
    prepared: list[dict[str, Any]],
    *,
    supabase_url: str,
    service_role_key: str,
    expected_count: int,
    transport: HttpTransport = _default_http_request,
) -> dict[str, Any]:
    """Exact total + exact cod_producto set must match before any write."""
    actual_total = fetch_remote_count(
        supabase_url=supabase_url,
        service_role_key=service_role_key,
        transport=transport,
    )
    remote_codes = fetch_remote_cod_productos(
        supabase_url=supabase_url,
        service_role_key=service_role_key,
        transport=transport,
    )
    prepared_codes = {row["cod_producto"] for row in prepared}
    missing = prepared_codes - remote_codes
    extra = remote_codes - prepared_codes
    report = {
        "remote_total": actual_total,
        "expected_count": expected_count,
        "total_ok": actual_total == expected_count,
        "missing_in_remote_count": len(missing),
        "extra_in_remote_count": len(extra),
        "existence_ok": not missing and not extra,
    }
    report["ok"] = bool(report["total_ok"] and report["existence_ok"])
    return report


def _batch_payload(chunk: list[dict[str, Any]]) -> bytes:
    # Built manually so Decimal PVP values serialize as exact JSON numbers
    # (no float round-trip) while cod_producto stays a quoted string.
    items = [
        '{"cod_producto": %s, "pvp_referencia": %s}'
        % (json.dumps(row["cod_producto"]), format(row["pvp_referencia"], "f"))
        for row in chunk
    ]
    return ("[" + ",".join(items) + "]").encode("utf-8")


def update_pvp_batches(
    rows: list[dict[str, Any]],
    *,
    supabase_url: str,
    service_role_key: str,
    batch_size: int = DEFAULT_BATCH_SIZE,
    transport: HttpTransport = _default_http_request,
) -> dict[str, int]:
    """Update only pvp_referencia per cod_producto, in idempotent batches.

    PostgREST upsert on the primary key with a payload carrying just
    cod_producto + pvp_referencia updates only that column on conflict;
    pre-verification guarantees every code already exists, so no row is
    inserted (and an unexpected insert would fail closed on NOT NULL columns).
    """
    base = supabase_url.rstrip("/")
    endpoint = f"{base}/rest/v1/{TABLE_NAME}?on_conflict=cod_producto"
    headers = {
        **_base_headers(service_role_key),
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates,return=minimal",
    }
    batches = 0
    updated = 0
    for start in range(0, len(rows), batch_size):
        chunk = rows[start : start + batch_size]
        status, _resp_headers, resp_body = transport(
            "POST", endpoint, headers, _batch_payload(chunk), 60
        )
        if status not in (200, 201, 204):
            detail = resp_body.decode("utf-8", errors="replace")[:300]
            raise RuntimeError(f"PVP update batch {batches + 1} failed with HTTP {status}: {detail}")
        batches += 1
        updated += len(chunk)
    return {"batches": batches, "updated": updated}


def verify_remote_pvp(
    *,
    supabase_url: str,
    service_role_key: str,
    expected_count: int,
    excluded_codes: set[str],
    transport: HttpTransport = _default_http_request,
) -> dict[str, Any]:
    total = fetch_remote_count(
        supabase_url=supabase_url,
        service_role_key=service_role_key,
        transport=transport,
    )
    non_null = fetch_remote_count(
        supabase_url=supabase_url,
        service_role_key=service_role_key,
        query="&pvp_referencia=not.is.null",
        transport=transport,
    )
    excluded_present_count = 0
    if excluded_codes:
        in_clause = ",".join(sorted(excluded_codes))
        excluded_present_count = fetch_remote_count(
            supabase_url=supabase_url,
            service_role_key=service_role_key,
            query=f"&cod_producto=in.({urllib.parse.quote(in_clause)})",
            transport=transport,
        )
    report = {
        "actual_count": total,
        "expected_count": expected_count,
        "count_ok": total == expected_count,
        "pvp_non_null_count": non_null,
        "pvp_non_null_ok": non_null == expected_count,
        "excluded_present_count": excluded_present_count,
        "excluded_ok": excluded_present_count == 0,
    }
    report["ok"] = bool(report["count_ok"] and report["pvp_non_null_ok"] and report["excluded_ok"])
    return report


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Idempotent out-of-repo PVP backfill for public.farmalink_ar_presentations (Ref #1488).",
    )
    parser.add_argument(
        "--input",
        type=Path,
        default=DEFAULT_INPUT,
        help=(
            "Path to the external master CSV (must live outside the git repository). "
            f"Default: {DEFAULT_INPUT}"
        ),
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
        help="Exact prepared, remote-total and non-null PVP row count required (default: 8809).",
    )
    parser.add_argument(
        "--batch-size",
        type=int,
        default=DEFAULT_BATCH_SIZE,
        help=f"PVP update batch size (default: {DEFAULT_BATCH_SIZE}).",
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Pre-verify, update only pvp_referencia, and verify, using SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.",
    )
    parser.add_argument(
        "--verify-only",
        action="store_true",
        help="Run only the remote verification counts without reading an input file.",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    excluded_codes = parse_excluded_codes(args.exclude_cod_producto)
    supabase_url = (os.environ.get("SUPABASE_URL") or os.environ.get("PUBLIC_SUPABASE_URL") or "").strip()
    service_role_key = (os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()

    if args.verify_only and args.apply:
        print(json.dumps({"ok": False, "error": "Cannot combine --verify-only and --apply"}))
        return 2

    if args.verify_only:
        if not supabase_url or not service_role_key:
            print(json.dumps({"ok": False, "error": "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required"}))
            return 2
        verification = verify_remote_pvp(
            supabase_url=supabase_url,
            service_role_key=service_role_key,
            expected_count=args.expected_count,
            excluded_codes=excluded_codes,
        )
        print(json.dumps({"mode": "verify_only", "verification": verification}, indent=2))
        return 0 if verification["ok"] else 1

    repo_root = Path(__file__).resolve().parents[2]
    if is_path_inside_repo(args.input, repo_root):
        print(
            json.dumps(
                {
                    "ok": False,
                    "error": "Refusing to read the master dataset from inside the public git repository. Store the file outside the repo.",
                }
            )
        )
        return 2

    if not args.input.is_file():
        print(json.dumps({"ok": False, "error": f"Input file not found: {args.input}"}))
        return 2

    try:
        prepared, stats = prepare_rows(
            read_raw_records(args.input),
            excluded_codes=excluded_codes,
        )
    except ValueError as err:
        print(json.dumps({"ok": False, "error": str(err)}))
        return 1

    count_matches = stats["prepared_count"] == args.expected_count
    summary: dict[str, Any] = {
        "mode": "apply" if args.apply else "dry_run",
        "stats": stats,
        "expected_count": args.expected_count,
        "count_matches": count_matches,
        "excluded_codes": sorted(excluded_codes),
    }
    if not count_matches:
        summary["ok"] = False
        summary["error"] = "Prepared row count does not match the expected count; aborting without remote write."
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

    preverify = preverify_remote_table(
        prepared,
        supabase_url=supabase_url,
        service_role_key=service_role_key,
        expected_count=args.expected_count,
    )
    summary["preverify"] = preverify
    if not preverify["ok"]:
        summary["ok"] = False
        summary["error"] = "Remote pre-verification failed (total/existence); aborting without remote write."
        print(json.dumps(summary, indent=2))
        return 1

    summary["update"] = update_pvp_batches(
        prepared,
        supabase_url=supabase_url,
        service_role_key=service_role_key,
        batch_size=max(1, args.batch_size),
    )
    verification = verify_remote_pvp(
        supabase_url=supabase_url,
        service_role_key=service_role_key,
        expected_count=args.expected_count,
        excluded_codes=excluded_codes,
    )
    summary["verification"] = verification
    summary["ok"] = bool(verification["ok"])
    print(json.dumps(summary, indent=2))
    return 0 if summary["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
