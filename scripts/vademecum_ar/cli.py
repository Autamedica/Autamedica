"""CLI dry-run exclusivo de ingestion PAMI (sin invocar normalizacion semantica P5)."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import sys
from typing import Sequence
from urllib.parse import quote

from .ckan_client import (
    PamiIngestionError,
    fetch_ckan_package_show,
    validate_timeout_seconds,
)
from .config import CKAN_API_BASE_URL, DATASET_SPECS, DEFAULT_TIMEOUT_SECONDS
from .fetcher import (
    StructuralIngestionReport,
    inspect_ephemeral_download,
    run_ephemeral_structural_ingestion,
)
from .manifest import build_dry_run_manifest
from .validator import validate_package_and_select_resource


def _run_single_dataset(dataset_key: str, timeout_seconds: float) -> dict[str, object]:
    valid_timeout = validate_timeout_seconds(timeout_seconds)
    spec = DATASET_SPECS[dataset_key]
    ckan_url = f"{CKAN_API_BASE_URL}/package_show?id={quote(spec.package_id, safe='')}"
    ckan_http, pkg_result = fetch_ckan_package_show(
        spec.package_id,
        timeout_seconds=valid_timeout,
    )
    pkg_meta, selected = validate_package_and_select_resource(spec, pkg_result)
    extracted_at_utc = datetime.now(timezone.utc).isoformat()

    ingestion_report: StructuralIngestionReport | None = None

    with inspect_ephemeral_download(
        selected.https_url,
        selected.format_normalized,
        timeout_seconds=valid_timeout,
    ) as artifact:
        raw_bytes = Path(artifact.temp_file_path).read_bytes()
        ingestion_report, _raw_outcomes = run_ephemeral_structural_ingestion(
            dataset_key=spec.dataset_key,
            expected_format=selected.format_normalized,
            effective_date=selected.effective_date_iso,
            raw_bytes=raw_bytes,
            temp_file_path=Path(artifact.temp_file_path),
        )

    assert ingestion_report is not None
    return build_dry_run_manifest(
        spec=spec,
        ckan_endpoint_url=ckan_url,
        ckan_http_status=ckan_http.status_code,
        package_meta=pkg_meta,
        selected_resource=selected,
        artifact=artifact,
        ingestion_report=ingestion_report,
        extracted_at_utc=extracted_at_utc,
    )


def parse_args(argv: Sequence[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="vademecum_ar_pami_dryrun",
        description="Consulta CKAN PAMI y verifica recursos de forma efimera en modo dry-run.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        required=True,
        help="Modo obligatorio de ejecucion efimera sin persistencia (requerido).",
    )
    parser.add_argument(
        "--dataset",
        choices=["entidades", "afiliados", "all"],
        default="all",
        help="Dataset PAMI a inspeccionar de forma secuencial (default: all).",
    )
    parser.add_argument(
        "--timeout-seconds",
        type=float,
        default=DEFAULT_TIMEOUT_SECONDS,
        help="Timeout HTTP por solicitud en segundos (debe ser > 0).",
    )
    return parser.parse_args(argv)


def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args(sys.argv[1:] if argv is None else argv)
    if not args.dry_run:
        sys.stderr.write("Error: solo se admite --dry-run en esta etapa.\n")
        return 2

    try:
        valid_timeout = validate_timeout_seconds(args.timeout_seconds)
    except PamiIngestionError as exc:
        sys.stderr.write(f"Argumento invalido: {exc}\n")
        return 2

    targets = ["entidades", "afiliados"] if args.dataset == "all" else [args.dataset]
    manifests: list[dict[str, object]] = []

    try:
        for key in targets:
            manifests.append(_run_single_dataset(key, valid_timeout))
    except PamiIngestionError as exc:
        sys.stderr.write(f"Fallo controlado de verificacion PAMI: {exc}\n")
        return 1

    output = manifests[0] if len(manifests) == 1 else manifests
    sys.stdout.write(json.dumps(output, indent=2, ensure_ascii=False) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
