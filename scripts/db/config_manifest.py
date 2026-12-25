"""Non-secret configuration manifest capture and verification (Ref #1054).

Captures and verifies non-secret platform configuration required to rebuild an
isolated or disaster-recovery environment (supabase/config.toml settings,
Edge Function verify_jwt declarations, and non-secret backup variable defaults).

Secrets are NEVER read, dumped, or stored here: only secret *names* that must
be reprovisioned from the approved secret vault are listed. Any secret-like
value detected in the manifest causes a fail-closed error.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import sys
import tomllib

# Secret names that must be reprovisioned from the vault/secret manager during
# recovery (never restored from plaintext dumps or stored in Git).
VAULT_REPROVISIONED_SECRET_NAMES = (
    "SUPABASE_DB_URL",
    "SUPABASE_DB_PASSWORD",
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_ACCESS_TOKEN",
    "R2_ACCESS_KEY_ID",
    "R2_SECRET_ACCESS_KEY",
    "BACKUP_ALERT_WEBHOOK_URL",
    "RECOVERY_ESCROW_GPG_PRIVATE_KEY",
    "RECOVERY_ESCROW_GPG_PASSPHRASE",
    "MERCADOPAGO_ACCESS_TOKEN",
    "MERCADOPAGO_WEBHOOK_SECRET",
    "FARMALINK_CLIENT_SECRET",
    "MEMED_SECRET_KEY",
    "BREVO_API_KEY",
    "FIREBASE_SERVICE_ACCOUNT_JSON",
)

# Non-secret GitHub repository variables governing backup & retention behavior.
NON_SECRET_BACKUP_VARIABLES = {
    "BACKUP_R2_PREFIX": "scheduled",
    "BACKUP_KEEP_DAILY": "7",
    "BACKUP_KEEP_WEEKLY": "4",
    "BACKUP_KEEP_MONTHLY": "12",
    "BACKUP_RPO_MAX_HOURS": "26",
}

SECRET_VALUE_PATTERNS = (
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b"),
    re.compile(r"\bsbp_[A-Za-z0-9]{20,}\b"),
    re.compile(r"\bsk_live_[A-Za-z0-9]{10,}\b"),
    re.compile(r"://[^/\s:@]+:[^/\s@]+@"),
    re.compile(r"[?&](?:token|key|secret|signature|password)=", re.IGNORECASE),
)

FORBIDDEN_CONFIG_FILENAMES = re.compile(
    r"(?:^|/)(?:\.env(?:\..+)?|.*\.p12|.*\.pfx|.*\.pem|.*\.key|.*private\.asc)$",
    re.IGNORECASE,
)


def assert_no_secrets_in_text(text, *, context="manifest"):
    if not isinstance(text, str):
        raise ValueError(f"Expected text for secret scan in {context}")
    for pattern in SECRET_VALUE_PATTERNS:
        if pattern.search(text):
            raise ValueError(f"Secret-like material detected in {context}; refusing to proceed")


def assert_no_secrets_in_data(data, *, context="manifest"):
    serialized = json.dumps(data, sort_keys=True)
    assert_no_secrets_in_text(serialized, context=context)


def sha256_file(path):
    target = Path(path)
    if FORBIDDEN_CONFIG_FILENAMES.search(target.as_posix()):
        raise ValueError(f"Refusing to read secret-bearing file: {target.name}")
    raw = target.read_bytes()
    return hashlib.sha256(raw).hexdigest()


def parse_supabase_config(config_path):
    path = Path(config_path)
    if not path.is_file():
        raise ValueError(f"Missing required Supabase configuration file: {path}")
    raw_text = path.read_text(encoding="utf-8")
    assert_no_secrets_in_text(raw_text, context="supabase/config.toml")
    parsed = tomllib.loads(raw_text)

    api_cfg = parsed.get("api") or {}
    auth_cfg = parsed.get("auth") or {}
    auth_email_cfg = auth_cfg.get("email") or {}
    db_cfg = parsed.get("db") or {}
    storage_cfg = parsed.get("storage") or {}
    realtime_cfg = parsed.get("realtime") or {}
    functions_cfg = parsed.get("functions") or {}

    edge_functions = {}
    for fn_name, fn_body in sorted(functions_cfg.items()):
        if isinstance(fn_body, dict):
            edge_functions[fn_name] = {
                "verify_jwt": bool(fn_body.get("verify_jwt", True)),
            }

    return {
        "path": "supabase/config.toml",
        "sha256": hashlib.sha256(raw_text.encode("utf-8")).hexdigest(),
        "api": {
            "enabled": bool(api_cfg.get("enabled", False)),
            "schemas": list(api_cfg.get("schemas") or []),
            "max_rows": int(api_cfg.get("max_rows", 0)),
        },
        "auth": {
            "enabled": bool(auth_cfg.get("enabled", False)),
            "site_url": str(auth_cfg.get("site_url") or ""),
            "jwt_expiry": int(auth_cfg.get("jwt_expiry", 0)),
            "enable_refresh_token_rotation": bool(auth_cfg.get("enable_refresh_token_rotation", False)),
            "enable_anonymous_sign_ins": bool(auth_cfg.get("enable_anonymous_sign_ins", False)),
            "minimum_password_length": int(auth_cfg.get("minimum_password_length", 0)),
            "email_confirmations": bool(auth_email_cfg.get("enable_confirmations", False)),
        },
        "db": {
            "major_version": int(db_cfg.get("major_version", 0)),
        },
        "storage": {
            "enabled": bool(storage_cfg.get("enabled", False)),
        },
        "realtime": {
            "enabled": bool(realtime_cfg.get("enabled", False)),
        },
        "functions": edge_functions,
    }


def capture_manifest(repo_root):
    root = Path(repo_root).resolve()
    supabase_config = parse_supabase_config(root / "supabase" / "config.toml")

    functions_dir = root / "supabase" / "functions"
    function_dirs = []
    if functions_dir.is_dir():
        function_dirs = sorted(
            p.name
            for p in functions_dir.iterdir()
            if p.is_dir() and not p.name.startswith(("_", "."))
        )

    manifest = {
        "schema_version": 1,
        "captured_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "secrets_included": False,
        "supabase_config": supabase_config,
        "edge_function_directories": function_dirs,
        "non_secret_backup_variables": dict(NON_SECRET_BACKUP_VARIABLES),
        "vault_reprovisioned_secret_names": list(VAULT_REPROVISIONED_SECRET_NAMES),
    }
    assert_no_secrets_in_data(manifest, context="captured_config_manifest")
    return manifest


def verify_manifest(repo_root, expected_manifest):
    if not isinstance(expected_manifest, dict) or expected_manifest.get("schema_version") != 1:
        raise ValueError("Unsupported or malformed non-secret config manifest")
    if expected_manifest.get("secrets_included") is not False:
        raise ValueError("Config manifest must declare secrets_included=false")
    assert_no_secrets_in_data(expected_manifest, context="expected_config_manifest")

    actual = capture_manifest(repo_root)
    failures = []
    divergences = []

    exp_cfg = expected_manifest.get("supabase_config") or {}
    act_cfg = actual["supabase_config"]

    if exp_cfg.get("sha256") != act_cfg.get("sha256"):
        failures.append("supabase_config_checksum_mismatch")
        divergences.append({
            "surface": "supabase/config.toml",
            "reason": "sha256_mismatch",
        })

    if act_cfg["auth"]["enable_anonymous_sign_ins"] is not False:
        failures.append("anonymous_sign_ins_enabled")
        divergences.append({
            "surface": "supabase/config.toml:auth.enable_anonymous_sign_ins",
            "reason": "must_be_false",
        })

    if act_cfg["db"]["major_version"] != 17:
        failures.append("unexpected_postgres_major_version")
        divergences.append({
            "surface": "supabase/config.toml:db.major_version",
            "reason": f"expected_17_got_{act_cfg['db']['major_version']}",
        })

    if exp_cfg.get("functions") != act_cfg.get("functions"):
        failures.append("edge_functions_verify_jwt_mismatch")
        divergences.append({
            "surface": "supabase/config.toml:functions",
            "reason": "verify_jwt_map_mismatch",
        })

    if expected_manifest.get("edge_function_directories") != actual.get("edge_function_directories"):
        failures.append("edge_function_inventory_mismatch")
        divergences.append({
            "surface": "supabase/functions",
            "reason": "directory_inventory_mismatch",
        })

    if expected_manifest.get("vault_reprovisioned_secret_names") != actual.get("vault_reprovisioned_secret_names"):
        failures.append("vault_secret_catalog_mismatch")
        divergences.append({
            "surface": "vault_reprovisioned_secret_names",
            "reason": "catalog_mismatch",
        })

    return {
        "passed": len(failures) == 0,
        "secrets_included": False,
        "failures": failures,
        "divergences_count": len(divergences),
        "divergences": divergences,
        "supabase_config_sha256": act_cfg["sha256"],
        "edge_functions_configured": len(act_cfg["functions"]),
        "vault_secret_names_count": len(actual["vault_reprovisioned_secret_names"]),
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)

    p_cap = sub.add_parser("capture", help="Capture non-secret configuration manifest")
    p_cap.add_argument("--repo-root", default=".")
    p_cap.add_argument("--output", help="Optional path to write manifest JSON")

    p_ver = sub.add_parser("verify", help="Verify repo non-secret configuration against manifest")
    p_ver.add_argument("--repo-root", default=".")
    p_ver.add_argument("--manifest", required=True)
    p_ver.add_argument("--output", help="Optional path to write verification report JSON")

    args = parser.parse_args(argv)
    if args.command == "capture":
        manifest = capture_manifest(args.repo_root)
        serialized = json.dumps(manifest, indent=2, sort_keys=True)
        if args.output:
            Path(args.output).write_text(serialized + "\n", encoding="utf-8")
        print(serialized)
        return 0

    if args.command == "verify":
        expected = json.loads(Path(args.manifest).read_text(encoding="utf-8"))
        report = verify_manifest(args.repo_root, expected)
        serialized = json.dumps(report, indent=2, sort_keys=True)
        if args.output:
            Path(args.output).write_text(serialized + "\n", encoding="utf-8")
        print(serialized)
        return 0 if report["passed"] else 1

    return 1


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"::error::config_manifest failed: {exc}", file=sys.stderr)
        raise SystemExit(1) from None
