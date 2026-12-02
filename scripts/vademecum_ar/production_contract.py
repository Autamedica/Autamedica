"""Contrato local de producciÃ³n: adaptador idempotente y seguridad AR (Prompt 6), sin conexiÃ³n remota."""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field
from decimal import Decimal
import hashlib
import json
from typing import Any

from .catalog_model import (
    SourceListingProduct,
    build_catalog_product_from_listing,
    hash_catalog_digest,
    summarize_catalog_quality,
)
from .normalizer import PamiListingRecord, PamiNormalizationError


PRODUCTION_SCHEMA_NAME = "ar_vademecum"
PRODUCTION_TABLE_PRODUCTS = f"{PRODUCTION_SCHEMA_NAME}.ar_catalog_listings"
PRODUCTION_TABLE_BATCHES = f"{PRODUCTION_SCHEMA_NAME}.ar_ingestion_runs"
PRODUCTION_RPC_SEARCH = f"{PRODUCTION_SCHEMA_NAME}.ar_search_vademecum"

EXPECTED_DATA_ROLE_BY_DATASET = {
    "entidades": "precios_y_listado_entidades_ar",
    "afiliados": "cobertura_y_copago_afiliados_ar",
}
ACCEPTED_P5_INPUT_ROLES_BY_DATASET = {
    "entidades": frozenset({"listado_entidades_raw", EXPECTED_DATA_ROLE_BY_DATASET["entidades"]}),
    "afiliados": frozenset({"listado_afiliados_raw", EXPECTED_DATA_ROLE_BY_DATASET["afiliados"]}),
}
SOURCE_ID_BY_DATASET = {
    "entidades": "pami_entidades_ckan",
    "afiliados": "pami_afiliados_ckan",
}
ALLOWED_DATA_ROLES = frozenset(role for roles in ACCEPTED_P5_INPUT_ROLES_BY_DATASET.values() for role in roles)
ALLOWED_SOURCES = frozenset(SOURCE_ID_BY_DATASET.values())
ALLOWED_STATUSES = frozenset({"active", "superseded", "quarantined"})


class ProductionContractError(ValueError):
    """Error de validacion de contrato o idempotencia del producciÃ³n local AR."""


@dataclass(frozen=True)
class ProductionRoleContract:
    """Contrato estatico de roles y RLS para el namespace privado de producciÃ³n AR."""

    target_environment: str = "production"
    schema_name: str = PRODUCTION_SCHEMA_NAME
    products_table: str = PRODUCTION_TABLE_PRODUCTS
    batches_table: str = PRODUCTION_TABLE_BATCHES
    search_rpc: str = PRODUCTION_RPC_SEARCH
    rls_enabled: bool = True
    deny_by_default: bool = True
    anon_grants_allowed: bool = False
    ingest_role: str = "ar_vademecum_ingestor"
    reader_role: str = "authenticated"
    function_owner_role: str = "ar_vademecum_rpc_owner"
    rpc_security_definer: bool = True
    pinned_search_path: str = "pg_catalog, ar_vademecum, pg_temp"
    exposes_raw_payload_to_reader: bool = False
    exposes_full_internal_provenance_to_reader: bool = False
    touches_br_tables: bool = False


@dataclass(frozen=True)
class ProductionProductRow:
    """Fila normalizada lista para producciÃ³n AR (nunca mezcla BR ni expone raw sensible a clientes)."""

    schema_name: str
    dataset_key: str
    data_role: str
    source_id: str
    territory_scope: str
    effective_date: str
    package_id: str
    resource_id: str
    source_record_id: str
    identity_key: str
    identity_strategy: str
    idempotency_key: str
    record_status: str
    license_id: str
    attribution: str
    external_code: str | None
    brand_raw: str | None
    brand_normalized: str | None
    ingredient_text_raw: str | None
    ingredient_text_normalized: str | None
    presentation_raw: str | None
    presentation_normalized: str | None
    laboratory_raw: str | None
    laboratory_normalized: str | None
    dosage_form_normalized: str | None
    route_normalized: str | None
    is_combination: bool
    price_amount: Decimal | None
    coverage_pct: Decimal | None
    copay_amount: Decimal | None
    importe_afiliado_raw: str | None
    importe_afiliado_semantic_status: str | None
    raw_row_hash: str
    anmat_registration_status: str
    batch_id: str
    # Campos internos de auditoria/provenance (NO deben serializarse en respuesta de busqueda publica)
    internal_provenance_summary: dict[str, Any] = field(default_factory=dict)

    def to_client_safe_dict(self) -> dict[str, Any]:
        """Lista positiva de campos pÃºblicos; nunca expone raw, hashes ni claves internas."""
        return {
            "dataset_key": self.dataset_key,
            "data_role": self.data_role,
            "source_id": self.source_id,
            "territory_scope": self.territory_scope,
            "effective_date": self.effective_date,
            "license_id": self.license_id,
            "attribution": self.attribution,
            "record_status": self.record_status,
            "external_code": self.external_code,
            "brand_normalized": self.brand_normalized,
            "ingredient_text_normalized": self.ingredient_text_normalized,
            "presentation_normalized": self.presentation_normalized,
            "laboratory_normalized": self.laboratory_normalized,
            "dosage_form_normalized": self.dosage_form_normalized,
            "route_normalized": self.route_normalized,
            "is_combination": self.is_combination,
            "price_amount": str(self.price_amount) if self.price_amount is not None else None,
            "coverage_pct": str(self.coverage_pct) if self.coverage_pct is not None else None,
            "copay_amount": str(self.copay_amount) if self.copay_amount is not None else None,
            "importe_afiliado_semantic_status": self.importe_afiliado_semantic_status,
            "anmat_registration_status": self.anmat_registration_status,
        }


@dataclass(frozen=True)
class ProductionBatchAudit:
    """Auditoria reconciliada de un lote de producciÃ³n local en memoria."""

    batch_id: str
    schema_name: str
    dataset_key: str
    effective_date: str
    resource_id: str
    source_id: str
    territory_scope: str
    input_records_count: int
    accepted_rows_count: int
    inserted_count: int
    updated_count: int
    unchanged_count: int
    rejected_count: int
    quarantined_input_count: int
    empty_input_rows: int
    catalog_digest_sha256: str
    reconciled: bool
    rejection_reasons: dict[str, int] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "batch_id": self.batch_id,
            "schema_name": self.schema_name,
            "dataset_key": self.dataset_key,
            "effective_date": self.effective_date,
            "resource_id": self.resource_id,
            "source_id": self.source_id,
            "territory_scope": self.territory_scope,
            "input_records_count": self.input_records_count,
            "accepted_rows_count": self.accepted_rows_count,
            "inserted_count": self.inserted_count,
            "updated_count": self.updated_count,
            "unchanged_count": self.unchanged_count,
            "rejected_count": self.rejected_count,
            "quarantined_input_count": self.quarantined_input_count,
            "empty_input_rows": self.empty_input_rows,
            "catalog_digest_sha256": self.catalog_digest_sha256,
            "reconciled": self.reconciled,
            "rejection_reasons": dict(sorted(self.rejection_reasons.items())),
        }


def build_idempotency_key(
    *,
    dataset_key: str,
    effective_date: str,
    resource_id: str,
    identity_key: str,
    raw_row_hash: str,
) -> str:
    """Clave determinista por dataset + vigencia + resource_id + identidad/hash de fila."""
    stable_identity = identity_key.strip() or raw_row_hash.strip()
    canonical = "|".join([dataset_key.strip(), effective_date.strip(), resource_id.strip(), stable_identity])
    digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:32]
    return f"ar_prod:{dataset_key}:{effective_date}:{digest}"


def build_batch_id(
    *,
    dataset_key: str,
    effective_date: str,
    resource_id: str,
    catalog_digest_sha256: str,
) -> str:
    """Identificador determinista de lote versionado sin timestamps no deterministas."""
    payload = f"{dataset_key}|{effective_date}|{resource_id}|{catalog_digest_sha256}"
    short_hash = hashlib.sha256(payload.encode("utf-8")).hexdigest()[:16]
    return f"batch_ar_{dataset_key}_{effective_date}_{short_hash}"


def _row_state_fingerprint(row: ProductionProductRow) -> str:
    payload = {
        "data_role": row.data_role,
        "source_id": row.source_id,
        "package_id": row.package_id,
        "resource_id": row.resource_id,
        "source_record_id": row.source_record_id,
        "internal_provenance_summary": row.internal_provenance_summary,
        "territory_scope": row.territory_scope,
        "license_id": row.license_id,
        "attribution": row.attribution,
        "identity_key": row.identity_key,
        "identity_strategy": row.identity_strategy,
        "external_code": row.external_code,
        "brand_raw": row.brand_raw,
        "brand_normalized": row.brand_normalized,
        "ingredient_text_raw": row.ingredient_text_raw,
        "ingredient_text_normalized": row.ingredient_text_normalized,
        "presentation_raw": row.presentation_raw,
        "presentation_normalized": row.presentation_normalized,
        "laboratory_raw": row.laboratory_raw,
        "laboratory_normalized": row.laboratory_normalized,
        "dosage_form_normalized": row.dosage_form_normalized,
        "route_normalized": row.route_normalized,
        "is_combination": row.is_combination,
        "price_amount": str(row.price_amount) if row.price_amount is not None else None,
        "coverage_pct": str(row.coverage_pct) if row.coverage_pct is not None else None,
        "copay_amount": str(row.copay_amount) if row.copay_amount is not None else None,
        "importe_afiliado_raw": row.importe_afiliado_raw,
        "importe_afiliado_semantic_status": row.importe_afiliado_semantic_status,
        "raw_row_hash": row.raw_row_hash,
        "anmat_registration_status": row.anmat_registration_status,
    }
    encoded = json.dumps(payload, sort_keys=True, ensure_ascii=False).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def validate_p5_record_for_production(rec: PamiListingRecord) -> None:
    """Valida reglas estrictas de aislamiento AR, datasets y conservacion de P5."""
    if not isinstance(rec, PamiListingRecord):
        raise ProductionContractError("Se requiere una instancia valida de PamiListingRecord de P5.")

    territory = (rec.territory_scope or "").strip().upper()
    if territory != "AR":
        raise ProductionContractError(
            f"Territorio no autorizado en producciÃ³n AR: {rec.territory_scope!r} (solo 'AR')."
        )

    dataset = (rec.dataset_key or "").strip().lower()
    if dataset not in {"entidades", "afiliados"}:
        raise ProductionContractError(
            f"Dataset no autorizado en producciÃ³n AR: {rec.dataset_key!r}."
        )

    if rec.data_role not in ACCEPTED_P5_INPUT_ROLES_BY_DATASET[dataset]:
        raise ProductionContractError(
            f"data_role no autorizado o incompatible con {dataset}: {rec.data_role!r}."
        )

    if not rec.license_id or not rec.attribution:
        raise ProductionContractError("Faltan license_id o attribution en registro P5.")

    if not rec.effective_date or not rec.resource_id or not rec.package_id:
        raise ProductionContractError("Faltan effective_date, resource_id o package_id en registro P5.")

    if not rec.identity_key or not rec.raw_row_hash:
        raise ProductionContractError("Faltan identity_key o raw_row_hash en registro P5.")

    if dataset == "entidades":
        if rec.copay_amount is not None or rec.copay_raw is not None:
            raise ProductionContractError("entidades no debe portar copay_amount/copay_raw de afiliados.")
        if rec.importe_afiliado_raw is not None and rec.importe_afiliado_semantic_status != "unverified":
            raise ProductionContractError(
                "IMPORTE AFILIADO en entidades debe conservar semantic_status='unverified'."
            )
    elif dataset == "afiliados":
        if rec.price_amount is not None or rec.price_raw is not None:
            raise ProductionContractError("afiliados no debe portar price_amount/price_raw de entidades.")


def adapt_listing_record_to_production_row(
    rec: PamiListingRecord,
    *,
    batch_id: str,
    record_status: str = "active",
) -> ProductionProductRow:
    """Convierte un PamiListingRecord validado de P5 a ProductionProductRow sin re-normalizar raw."""
    validate_p5_record_for_production(rec)
    if record_status not in ALLOWED_STATUSES:
        raise ProductionContractError(f"Estado de registro no permitido: {record_status!r}")

    product: SourceListingProduct = build_catalog_product_from_listing(rec)
    idempotency_key = build_idempotency_key(
        dataset_key=rec.dataset_key,
        effective_date=rec.effective_date,
        resource_id=rec.resource_id,
        identity_key=rec.identity_key,
        raw_row_hash=rec.raw_row_hash,
    )

    provenance_summary = {
        "package_id": rec.package_id,
        "resource_id": rec.resource_id,
        "source_row_index": rec.source_row_index,
        "identity_strategy": rec.identity_strategy,
        "traced_fields": sorted(rec.field_traces.keys()),
        "input_data_role_p5": rec.data_role,
    }

    return ProductionProductRow(
        schema_name=PRODUCTION_SCHEMA_NAME,
        dataset_key=rec.dataset_key,
        data_role=EXPECTED_DATA_ROLE_BY_DATASET[rec.dataset_key],
        source_id=SOURCE_ID_BY_DATASET[rec.dataset_key],
        territory_scope="AR",
        effective_date=rec.effective_date,
        package_id=rec.package_id,
        resource_id=rec.resource_id,
        source_record_id=product.source_record_id,
        identity_key=rec.identity_key,
        identity_strategy=rec.identity_strategy,
        idempotency_key=idempotency_key,
        record_status=record_status,
        license_id=rec.license_id,
        attribution=rec.attribution,
        external_code=product.external_code,
        brand_raw=product.brand_raw,
        brand_normalized=product.brand_normalized,
        ingredient_text_raw=product.ingredient_text_raw,
        ingredient_text_normalized=product.ingredient_text_normalized,
        presentation_raw=product.presentation_raw,
        presentation_normalized=product.presentation_normalized,
        laboratory_raw=product.laboratory_raw,
        laboratory_normalized=product.laboratory_normalized,
        dosage_form_normalized=(
            product.dosage_route.dosage_form_normalized if product.dosage_route else None
        ),
        route_normalized=(
            product.dosage_route.route_normalized if product.dosage_route else None
        ),
        is_combination=len(product.ingredients) > 1,
        price_amount=rec.price_amount,
        coverage_pct=rec.coverage_pct,
        copay_amount=rec.copay_amount,
        importe_afiliado_raw=rec.importe_afiliado_raw,
        importe_afiliado_semantic_status=rec.importe_afiliado_semantic_status,
        raw_row_hash=rec.raw_row_hash,
        anmat_registration_status="unknown",
        batch_id=batch_id,
        internal_provenance_summary=provenance_summary,
    )


class LocalInMemoryProductionAdapter:
    """Store local en memoria (sin red ni persistencia por defecto) para simular idempotencia."""

    def __init__(self, *, schema_name: str = PRODUCTION_SCHEMA_NAME) -> None:
        if schema_name != PRODUCTION_SCHEMA_NAME:
            raise ProductionContractError(
                f"Esquema de producciÃ³n no autorizado: {schema_name!r}; se exige {PRODUCTION_SCHEMA_NAME!r}."
            )
        self.schema_name = schema_name
        self.role_contract = ProductionRoleContract(schema_name=schema_name)
        self._rows_by_idempotency_key: dict[str, ProductionProductRow] = {}
        self._fingerprints_by_idempotency_key: dict[str, str] = {}
        self._batches: dict[str, ProductionBatchAudit] = {}

    @property
    def row_count(self) -> int:
        return len(self._rows_by_idempotency_key)

    @property
    def batches(self) -> dict[str, ProductionBatchAudit]:
        return dict(self._batches)

    def list_rows(self) -> list[ProductionProductRow]:
        return sorted(
            self._rows_by_idempotency_key.values(),
            key=lambda r: (
                r.dataset_key,
                r.effective_date,
                r.identity_key,
                r.idempotency_key,
            ),
        )

    def apply_p5_records(
        self,
        records: list[PamiListingRecord],
        *,
        dataset_key: str,
        effective_date: str,
        resource_id: str,
        quarantined_input_count: int = 0,
        empty_input_rows: int = 0,
    ) -> ProductionBatchAudit:
        """Aplica registros validados de P5 en memoria de forma idempotente y auditable."""
        if dataset_key not in {"entidades", "afiliados"}:
            raise ProductionContractError(f"dataset_key no permitido: {dataset_key!r}")

        products_for_digest = [build_catalog_product_from_listing(r) for r in records]
        digest = hash_catalog_digest(products_for_digest)
        batch_id = build_batch_id(
            dataset_key=dataset_key,
            effective_date=effective_date,
            resource_id=resource_id,
            catalog_digest_sha256=digest,
        )

        inserted = 0
        updated = 0
        unchanged = 0
        rejected = 0
        rejection_reasons: Counter[str] = Counter()
        prepared_batch_rows: list[ProductionProductRow] = []

        for rec in records:
            if rec.dataset_key != dataset_key:
                rejected += 1
                rejection_reasons["dataset_key_mismatch"] += 1
                continue
            if rec.effective_date != effective_date:
                rejected += 1
                rejection_reasons["effective_date_mismatch"] += 1
                continue
            if rec.resource_id != resource_id:
                rejected += 1
                rejection_reasons["resource_id_mismatch"] += 1
                continue

            try:
                row = adapt_listing_record_to_production_row(rec, batch_id=batch_id)
            except (ProductionContractError, PamiNormalizationError) as exc:
                rejected += 1
                code = exc.__class__.__name__
                rejection_reasons[code] += 1
                continue

            prepared_batch_rows.append(row)

        # Operacion atómica a nivel de lote: si una fila falla por contrato, no muta el store.
        if rejected > 0:
            audit = ProductionBatchAudit(
                batch_id=batch_id,
                schema_name=self.schema_name,
                dataset_key=dataset_key,
                effective_date=effective_date,
                resource_id=resource_id,
                source_id=SOURCE_ID_BY_DATASET[dataset_key],
                territory_scope="AR",
                input_records_count=len(records),
                accepted_rows_count=0,
                inserted_count=0,
                updated_count=0,
                unchanged_count=0,
                rejected_count=len(records),
                quarantined_input_count=quarantined_input_count,
                empty_input_rows=empty_input_rows,
                catalog_digest_sha256=digest,
                reconciled=False,
                rejection_reasons={**dict(rejection_reasons), "batch_aborted_valid_rows": len(prepared_batch_rows)},
            )
            self._batches[batch_id] = audit
            return audit

        for row in prepared_batch_rows:
            fp = _row_state_fingerprint(row)
            prev_fp = self._fingerprints_by_idempotency_key.get(row.idempotency_key)
            if prev_fp is None:
                self._rows_by_idempotency_key[row.idempotency_key] = row
                self._fingerprints_by_idempotency_key[row.idempotency_key] = fp
                inserted += 1
            elif prev_fp == fp:
                unchanged += 1
            else:
                self._rows_by_idempotency_key[row.idempotency_key] = row
                self._fingerprints_by_idempotency_key[row.idempotency_key] = fp
                updated += 1

        quality_report = summarize_catalog_quality(
            dataset_key=dataset_key,
            effective_date=effective_date,
            total_records_input=len(records) + quarantined_input_count + empty_input_rows,
            quarantined_records=quarantined_input_count,
            empty_rows=empty_input_rows,
            products=products_for_digest,
        )
        reconciled = (
            len(records) == (inserted + updated + unchanged + rejected)
            and quality_report.reconciled
        )

        audit = ProductionBatchAudit(
            batch_id=batch_id,
            schema_name=self.schema_name,
            dataset_key=dataset_key,
            effective_date=effective_date,
            resource_id=resource_id,
            source_id=SOURCE_ID_BY_DATASET[dataset_key],
            territory_scope="AR",
            input_records_count=len(records),
            accepted_rows_count=len(prepared_batch_rows),
            inserted_count=inserted,
            updated_count=updated,
            unchanged_count=unchanged,
            rejected_count=rejected,
            quarantined_input_count=quarantined_input_count,
            empty_input_rows=empty_input_rows,
            catalog_digest_sha256=digest,
            reconciled=reconciled,
            rejection_reasons={},
        )
        self._batches[batch_id] = audit
        return audit







\n