"""Contrato de manifiesto estructural dry-run (sin persistencia ni normalizacion P5)."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from .ckan_client import PamiIngestionError
from .config import ADAPTER_VERSION, PAMI_ATTRIBUTION_TEXT, PamiDatasetSpec
from .fetcher import EphemeralArtifactSummary, StructuralIngestionReport
from .validator import SelectedPamiResource


def build_dry_run_manifest(
    *,
    spec: PamiDatasetSpec,
    ckan_endpoint_url: str,
    ckan_http_status: int,
    package_meta: dict[str, Any],
    selected_resource: SelectedPamiResource,
    artifact: EphemeralArtifactSummary,
    ingestion_report: StructuralIngestionReport,
    extracted_at_utc: str | None = None,
) -> dict[str, Any]:
    """Construye un manifiesto estructural de ingestion cuando el temporal ya fue eliminado."""
    if not artifact.temp_dir_removed:
        raise PamiIngestionError(
            "No se puede emitir manifiesto: el directorio temporal efimero no fue eliminado"
        )
    if not ingestion_report.reconciled_ok:
        raise PamiIngestionError(
            "No se puede emitir manifiesto: el informe estructural no reconcilio filas"
        )

    ts = extracted_at_utc or datetime.now(timezone.utc).isoformat()
    return {
        "mode": "dry-run",
        "persistence_enabled": False,
        "semantic_normalization_executed": False,
        "adapter_version": ADAPTER_VERSION,
        "extracted_at_utc": ts,
        "dataset_key": spec.dataset_key,
        "data_role": spec.data_role,
        "territory_scope": spec.territory_scope,
        "attribution": PAMI_ATTRIBUTION_TEXT,
        "license": {
            "id": package_meta["license_id"],
            "title": package_meta["license_title"],
            "commercial_use_note": "CC BY 4.0 requiere atribucion; no implica aprobacion ANMAT ni condicion de venta.",
        },
        "ckan": {
            "package_id": package_meta["package_id"],
            "package_name": package_meta["package_name"],
            "title": package_meta["title"],
            "metadata_modified": package_meta["metadata_modified"],
            "endpoint_url": ckan_endpoint_url,
            "http_status": ckan_http_status,
        },
        "resource": {
            "id": selected_resource.resource_id,
            "name": selected_resource.name,
            "format": selected_resource.format_normalized,
            "description": selected_resource.description,
            "effective_date": selected_resource.effective_date_iso,
            "effective_date_raw": selected_resource.effective_date_raw,
            "resource_last_modified": selected_resource.last_modified,
            "initial_url_from_ckan": selected_resource.raw_url,
            "requested_https_url": artifact.requested_url,
            "final_url": artifact.final_url,
            "http_status": artifact.http_status,
            "content_type": artifact.content_type,
            "content_length_header": artifact.content_length_header,
            "etag": artifact.etag,
            "last_modified": artifact.last_modified,
            "byte_size": artifact.byte_size,
            "sha256": artifact.sha256,
            "signature_ok": artifact.signature_ok,
        },
        "structural_ingestion_report": ingestion_report.to_dict(),
        "ephemeral_storage": {
            "persisted_to_disk": False,
            "temp_dir_removed": artifact.temp_dir_removed,
        },
    }
