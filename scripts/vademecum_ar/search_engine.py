"""Búsqueda AR con ranking P3 y paginación keyset acotada, sin OFFSET ni expansión clínica."""

from __future__ import annotations

from dataclasses import dataclass
from difflib import SequenceMatcher
import hashlib
import heapq
import math
import re
from typing import Any, Iterable

from .catalog_model import strip_accents_for_search
from .cursor import CursorError, decode_keyset_cursor, encode_keyset_cursor
from .normalizer import build_alphabetical_search_sort_key, is_generic_listing
from .production_contract import (
    ALLOWED_DATA_ROLES,
    ALLOWED_SOURCES,
    SOURCE_ID_BY_DATASET,
    ALLOWED_STATUSES,
    PRODUCTION_SCHEMA_NAME,
    ProductionProductRow,
)

DEFAULT_PAGE_SIZE = 20
MAX_PAGE_SIZE = 100
MAX_QUERY_LENGTH = 256
_TOKEN_SPLIT_RE = re.compile(r"[^A-Z0-9]+")


class SearchEngineError(ValueError):
    """Error de validación en parámetros, filtros o cursores del buscador AR."""


@dataclass(frozen=True)
class KeysetSearchPage:
    """Página determinista; el resultado no incluye raw ni provenance interna."""

    schema_name: str
    target_environment: str
    items: list[dict[str, Any]]
    page_size: int
    total_matched: int
    returned_count: int
    has_next: bool
    has_prev: bool
    next_cursor: str | None
    prev_cursor: str | None
    query_literal: str
    filters_applied: dict[str, Any]
    source_metadata: dict[str, Any]
    ambiguity_signals: dict[str, Any]
    pagination_mode: str = "keyset_cursor"

    def to_dict(self) -> dict[str, Any]:
        return {
            "schema_name": self.schema_name,
            "target_environment": self.target_environment,
            "pagination_mode": self.pagination_mode,
            "page_size": self.page_size,
            "total_matched": self.total_matched,
            "returned_count": self.returned_count,
            "has_next": self.has_next,
            "has_prev": self.has_prev,
            "next_cursor": self.next_cursor,
            "prev_cursor": self.prev_cursor,
            "query_literal": self.query_literal,
            "filters_applied": dict(self.filters_applied),
            "source_metadata": dict(self.source_metadata),
            "ambiguity_signals": dict(self.ambiguity_signals),
            "items": list(self.items),
        }


def _tokens(text: str) -> set[str]:
    return {token for token in _TOKEN_SPLIT_RE.split(text) if len(token) >= 2}


def _encode_tiebreak_component(
    *,
    brand: str | None,
    ingredient: str | None,
    presentation: str | None,
    laboratory: str | None = None,
) -> str:
    """Codifica desempate generico-primero + alfabetico dentro de un componente keyset <= 512 chars."""
    generic_rank, primary, secondary, tertiary = build_alphabetical_search_sort_key(
        brand=brand,
        active_ingredient=ingredient,
        presentation=presentation,
        laboratory=laboratory,
    )
    return f"{generic_rank}\t{primary[:140]}\t{secondary[:140]}\t{tertiary[:140]}"


def _row_sort_tuple(row: ProductionProductRow, score: float) -> tuple[float, str, str, str, str, str]:
    """Orden total: ranking P3, generico primero a igual puntaje, desempate alfabetico y clave idempotente."""
    return (
        -score,
        _encode_tiebreak_component(
            brand=row.brand_normalized,
            ingredient=row.ingredient_text_normalized,
            presentation=row.presentation_normalized,
            laboratory=row.laboratory_normalized,
        ),
        f"{row.dataset_key}\t{row.effective_date}",
        row.identity_key,
        row.source_record_id,
        row.idempotency_key,
    )


def _score_row_literal(
    row: ProductionProductRow,
    query_norm: str,
    typo_threshold: float,
) -> tuple[float, str, str] | None:
    """Replica categorías y pesos P3; no añade sinónimos ni equivalencias clínicas."""
    code_norm = strip_accents_for_search(row.external_code)
    ingredient_norm = strip_accents_for_search(row.ingredient_text_normalized)
    brand_norm = strip_accents_for_search(row.brand_normalized)
    presentation_norm = strip_accents_for_search(row.presentation_normalized)
    laboratory_norm = strip_accents_for_search(row.laboratory_normalized)

    if code_norm and query_norm == code_norm:
        return 1.0, "exact_code", "coincidencia_exacta_codigo"
    if query_norm == brand_norm or query_norm == ingredient_norm:
        return 0.95, "exact_field", "coincidencia_exacta_marca_o_ingrediente"
    if (
        (brand_norm and brand_norm.startswith(query_norm))
        or (ingredient_norm and ingredient_norm.startswith(query_norm))
        or (presentation_norm and presentation_norm.startswith(query_norm))
        or (code_norm and code_norm.startswith(query_norm))
    ):
        return 0.85, "prefix", "coincidencia_prefijo_literal"
    if (
        query_norm in brand_norm
        or query_norm in ingredient_norm
        or query_norm in presentation_norm
        or query_norm in laboratory_norm
    ):
        return 0.75, "substring", "coincidencia_subcadena_literal"

    candidates = [value for value in (brand_norm, ingredient_norm, presentation_norm, laboratory_norm) if value]
    best_ratio = 0.0
    for candidate in candidates:
        best_ratio = max(best_ratio, SequenceMatcher(None, query_norm, candidate).ratio())
        for token in _tokens(candidate):
            best_ratio = max(best_ratio, SequenceMatcher(None, query_norm, token).ratio())

    if best_ratio >= typo_threshold and len(query_norm) >= 4:
        return round(0.5 + 0.2 * best_ratio, 4), "typo_tolerant", f"similitud_tipografica:{best_ratio:.2f}"
    return None


def _client_safe_product(row: ProductionProductRow) -> dict[str, Any]:
    """Lista positiva de campos de salida; excluye raw, hashes, claves y trazas internas."""
    return {
        "dataset_key": row.dataset_key,
        "data_role": row.data_role,
        "source_id": row.source_id,
        "territory_scope": row.territory_scope,
        "effective_date": row.effective_date,
        "license_id": row.license_id,
        "attribution": row.attribution,
        "external_code": row.external_code,
        "brand": row.brand_normalized,
        "ingredient": row.ingredient_text_normalized,
        "presentation": row.presentation_normalized,
        "laboratory": row.laboratory_normalized,
        "dosage_form": row.dosage_form_normalized,
        "route": row.route_normalized,
        "is_combination": row.is_combination,
        "price_amount": str(row.price_amount) if row.price_amount is not None else None,
        "coverage_pct": str(row.coverage_pct) if row.coverage_pct is not None else None,
        "copay_amount": str(row.copay_amount) if row.copay_amount is not None else None,
        "importe_afiliado_semantic_status": row.importe_afiliado_semantic_status,
        "anmat_registration_status": row.anmat_registration_status,
    }


def search_production_catalog_keyset(
    rows: Iterable[ProductionProductRow],
    query: str,
    *,
    dataset_key: str,
    signing_key: bytes,
    data_role: str | None = None,
    effective_date: str | None = None,
    source_id: str | None = None,
    record_status: str = "active",
    dosage_form: str | None = None,
    presentation: str | None = None,
    page_size: int = DEFAULT_PAGE_SIZE,
    cursor: str | None = None,
    typo_threshold: float = 0.78,
) -> KeysetSearchPage:
    """Busca un dataset explícito y mantiene solo page_size+1 filas en memoria."""
    if not isinstance(page_size, int) or isinstance(page_size, bool) or page_size < 1:
        raise SearchEngineError("page_size debe ser un entero positivo.")
    effective_page_size = min(page_size, MAX_PAGE_SIZE)

    if dataset_key not in {"entidades", "afiliados"}:
        raise SearchEngineError("dataset_key es obligatorio y debe ser 'entidades' o 'afiliados'.")
    expected_source_id = SOURCE_ID_BY_DATASET[dataset_key]
    if source_id is not None and source_id != expected_source_id:
        raise SearchEngineError("source_id no corresponde al dataset argentino seleccionado.")
    effective_source_id = expected_source_id
    if data_role is not None and data_role not in ALLOWED_DATA_ROLES:
        raise SearchEngineError(f"data_role no permitido: {data_role!r}.")
    expected_role = (
        "precios_y_listado_entidades_ar"
        if dataset_key == "entidades"
        else "cobertura_y_copago_afiliados_ar"
    )
    if data_role is not None and data_role != expected_role:
        raise SearchEngineError("dataset_key y data_role no son compatibles.")
    if effective_source_id not in ALLOWED_SOURCES:
        raise SearchEngineError(f"source_id no habilitado para producción AR: {source_id!r}.")
    if record_status not in ALLOWED_STATUSES:
        raise SearchEngineError(f"record_status no permitido: {record_status!r}.")
    if not isinstance(query, str) or len(query) > MAX_QUERY_LENGTH:
        raise SearchEngineError(f"query debe ser texto de hasta {MAX_QUERY_LENGTH} caracteres.")
    if not isinstance(typo_threshold, (int, float)) or isinstance(typo_threshold, bool):
        raise SearchEngineError("typo_threshold debe ser numérico.")
    if not math.isfinite(float(typo_threshold)) or not 0.5 <= float(typo_threshold) <= 1.0:
        raise SearchEngineError("typo_threshold debe estar entre 0.5 y 1.0.")

    query_norm = strip_accents_for_search(query)
    if not query_norm:
        raise SearchEngineError("La consulta literal no puede estar vacía.")
    form_filter = strip_accents_for_search(dosage_form)
    presentation_filter = strip_accents_for_search(presentation)

    scope_context = {
        "schema": PRODUCTION_SCHEMA_NAME,
        "target_environment": "production",
        "ranking_contract": "catalog_search.py:p3-v2-generic-alpha",
        "query": query_norm,
        "dataset_key": dataset_key,
        "data_role": data_role,
        "effective_date": effective_date,
        "source_id": effective_source_id,
        "record_status": record_status,
        "dosage_form": form_filter,
        "presentation": presentation_filter,
        "page_size": effective_page_size,
        "typo_threshold": round(float(typo_threshold), 4),
    }

    cursor_data: dict[str, Any] | None = None
    cursor_key: tuple[float, str, str, str, str, str] | None = None
    direction: str | None = None
    if cursor is not None:
        try:
            cursor_data = decode_keyset_cursor(
                cursor,
                expected_scope_context=scope_context,
                signing_key=signing_key,
            )
        except CursorError as exc:
            raise SearchEngineError(str(exc)) from exc
        direction = cursor_data["direction"]
        raw_key = cursor_data["sort_key"]
        cursor_key = (
            float(raw_key[0]),
            str(raw_key[1]),
            str(raw_key[2]),
            str(raw_key[3]),
            str(raw_key[4]),
            str(raw_key[5]),
        )

    total_matched = 0
    has_previous_candidates = False
    has_next_candidates = False
    observed_dates: set[str] = set()
    observed_licenses: set[str] = set()
    observed_attributions: set[str] = set()

    def matching_entries():
        nonlocal total_matched, has_previous_candidates, has_next_candidates
        for row in rows:
            if row.schema_name != PRODUCTION_SCHEMA_NAME or row.territory_scope != "AR":
                continue
            if row.source_id != effective_source_id or row.dataset_key != dataset_key:
                continue
            if data_role is not None and row.data_role != data_role:
                continue
            if effective_date is not None and row.effective_date != effective_date:
                continue
            if row.record_status != record_status:
                continue

            observed_dates.add(row.effective_date)
            observed_licenses.add(row.license_id)
            observed_attributions.add(row.attribution)

            product_form = strip_accents_for_search(row.dosage_form_normalized)
            product_presentation = strip_accents_for_search(row.presentation_normalized)
            if form_filter and form_filter != product_form:
                continue
            if presentation_filter and presentation_filter not in product_presentation:
                continue

            scored = _score_row_literal(row, query_norm, float(typo_threshold))
            if scored is None:
                continue
            score, match_type, match_reason = scored
            sort_key = _row_sort_tuple(row, score)
            total_matched += 1

            if cursor_key is not None:
                if sort_key <= cursor_key:
                    has_previous_candidates = True
                if sort_key >= cursor_key:
                    has_next_candidates = True
                if direction == "next" and sort_key <= cursor_key:
                    continue
                if direction == "prev" and sort_key >= cursor_key:
                    continue

            yield (sort_key, row, score, match_type, match_reason)

    candidate_limit = effective_page_size + 1
    try:
        if direction == "prev":
            candidates = heapq.nlargest(candidate_limit, matching_entries(), key=lambda item: item[0])
            candidates.sort(key=lambda item: item[0])
            has_prev = len(candidates) > effective_page_size
            selected = candidates[-effective_page_size:]
            has_next = has_next_candidates
        else:
            candidates = heapq.nsmallest(candidate_limit, matching_entries(), key=lambda item: item[0])
            selected = candidates[:effective_page_size]
            has_next = len(candidates) > effective_page_size
            has_prev = has_previous_candidates if cursor_key is not None else False
    except TypeError as exc:
        raise SearchEngineError("La colección contiene registros incompatibles con el contrato de producción.") from exc

    items: list[dict[str, Any]] = []
    seen_ambiguous: set[str] = set()
    duplicate_ambiguous_hits = 0
    combination_hits = 0
    unknown_anmat_hits = 0
    unverified_importe_hits = 0

    for sort_key, row, score, match_type, match_reason in selected:
        ingredient = strip_accents_for_search(row.ingredient_text_normalized)
        brand = strip_accents_for_search(row.brand_normalized)
        presentation_norm = strip_accents_for_search(row.presentation_normalized)
        laboratory = strip_accents_for_search(row.laboratory_normalized)
        comparable = (ingredient, brand, presentation_norm, laboratory)
        ambiguity_digest = hashlib.sha256(
            "\x1f".join((row.dataset_key, row.effective_date, *comparable)).encode("utf-8")
        ).hexdigest()[:24]
        ambiguous_group_key = f"ar:{row.dataset_key}:{row.effective_date}:{ambiguity_digest}"
        if ambiguous_group_key in seen_ambiguous:
            duplicate_ambiguous_hits += 1
        seen_ambiguous.add(ambiguous_group_key)

        if row.is_combination:
            combination_hits += 1
        if row.anmat_registration_status == "unknown":
            unknown_anmat_hits += 1
        if row.importe_afiliado_semantic_status == "unverified":
            unverified_importe_hits += 1

        if all(comparable):
            cross_digest = hashlib.sha256("\x1f".join(comparable).encode("utf-8")).hexdigest()[:24]
            cross_dataset_key = f"pami:comparable-listing:{cross_digest}"
        else:
            cross_dataset_key = ""

        items.append({
            "product": _client_safe_product(row),
            "score": score,
            "match_type": match_type,
            "match_reason": match_reason,
            "is_combination": row.is_combination,
            "is_generic": is_generic_listing(
                brand=row.brand_normalized,
                active_ingredient=row.ingredient_text_normalized,
                laboratory=row.laboratory_normalized,
            ),
            "ambiguous_group_key": ambiguous_group_key,
            "cross_dataset_group_key": cross_dataset_key,
            "dataset_key": row.dataset_key,
            "effective_date": row.effective_date,
        })

    next_cursor = None
    prev_cursor = None
    if selected and has_next:
        next_cursor = encode_keyset_cursor(
            direction="next",
            sort_key_tuple=selected[-1][0],
            scope_context=scope_context,
            signing_key=signing_key,
        )
    if selected and has_prev:
        prev_cursor = encode_keyset_cursor(
            direction="prev",
            sort_key_tuple=selected[0][0],
            scope_context=scope_context,
            signing_key=signing_key,
        )

    return KeysetSearchPage(
        schema_name=PRODUCTION_SCHEMA_NAME,
        target_environment="production",
        items=items,
        page_size=effective_page_size,
        total_matched=total_matched,
        returned_count=len(items),
        has_next=has_next,
        has_prev=has_prev,
        next_cursor=next_cursor,
        prev_cursor=prev_cursor,
        query_literal=query_norm,
        filters_applied={
            "dataset_key": dataset_key,
            "data_role": data_role,
            "effective_date": effective_date,
            "source_id": effective_source_id,
            "record_status": record_status,
            "dosage_form": form_filter or None,
            "presentation": presentation_filter or None,
        },
        source_metadata={
            "country": "AR",
            "source_id": effective_source_id,
            "dataset_key": dataset_key,
            "effective_date_filter": effective_date,
            "observed_effective_dates": sorted(observed_dates),
            "licenses": sorted(observed_licenses),
            "attributions": sorted(observed_attributions),
            "anmat_enrichment": "none_unverified_in_pami",
            "snomed_enrichment": "disabled_until_license",
        },
        ambiguity_signals={
            "page_candidate_count": len(items),
            "total_matched_in_scope": total_matched,
            "duplicate_ambiguous_group_hits_in_page": duplicate_ambiguous_hits,
            "combination_products_in_page": combination_hits,
            "unknown_anmat_status_in_page": unknown_anmat_hits,
            "unverified_importe_afiliado_in_page": unverified_importe_hits,
            "no_synonym_or_equivalence_expansion": True,
            "ordering_policy": "score_desc_generic_first_alphabetical_tiebreak",
            "clinical_recommendation": False,
        },
    )
