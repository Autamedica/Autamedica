"""Buscador local inteligente y trazable sobre el catalogo normalizado AR (sin DDI ni equivalencias)."""

from __future__ import annotations

from dataclasses import dataclass
from difflib import SequenceMatcher
import hashlib
import re

from .catalog_model import SourceListingProduct, strip_accents_for_search
from .normalizer import build_alphabetical_search_sort_key, is_generic_listing

_TOKEN_SPLIT_RE = re.compile(r"[^A-Z0-9]+")


@dataclass(frozen=True)
class CatalogSearchMatch:
    """Resultado de busqueda con explicacion y procedencia (sin recomendaciones clinicas)."""

    product: SourceListingProduct
    score: float
    match_type: str  # "exact_code" | "exact_field" | "prefix" | "substring" | "typo_tolerant"
    match_reason: str
    is_combination: bool
    ambiguous_group_key: str
    cross_dataset_group_key: str
    dataset_key: str
    effective_date: str
    is_generic: bool = False


def _tokens(text: str) -> set[str]:
    return {t for t in _TOKEN_SPLIT_RE.split(text) if len(t) >= 2}


def search_catalog_products(
    products: list[SourceListingProduct],
    query: str,
    *,
    dataset_filter: str | None = None,
    effective_date_filter: str | None = None,
    dosage_form_filter: str | None = None,
    presentation_filter: str | None = None,
    typo_threshold: float = 0.78,
    limit: int = 20,
    offset: int = 0,
) -> list[CatalogSearchMatch]:
    """Busca de forma determinista por codigo, marca, principio activo, presentacion o laboratorio."""
    safe_limit = min(max(int(limit), 1), 100)
    safe_offset = max(int(offset), 0)
    q_norm = strip_accents_for_search(query)
    if not q_norm:
        return []

    # No se admiten alias libres: la ampliacion por sinonimos queda deshabilitada
    # hasta contar con evidencia de autoridad, registro de origen y licencia aprobada.
    expanded_terms: list[str] = [q_norm]

    form_filter_norm = strip_accents_for_search(dosage_form_filter)
    pres_filter_norm = strip_accents_for_search(presentation_filter)

    matches: list[CatalogSearchMatch] = []

    for p in products:
        if dataset_filter and p.dataset_key != dataset_filter:
            continue
        if effective_date_filter and p.effective_date != effective_date_filter:
            continue

        p_form = strip_accents_for_search(p.dosage_route.dosage_form_normalized if p.dosage_route else "")
        p_pres = strip_accents_for_search(p.presentation_normalized)
        if form_filter_norm and form_filter_norm != p_form:
            continue
        if pres_filter_norm and pres_filter_norm not in p_pres:
            continue

        code_norm = strip_accents_for_search(p.external_code)
        ing_norm = strip_accents_for_search(p.ingredient_text_normalized)
        brand_norm = strip_accents_for_search(p.brand_normalized)
        lab_norm = strip_accents_for_search(p.laboratory_normalized)

        score: float | None = None
        match_type = ""
        reason = ""

        # 1. Coincidencia exacta por codigo de origen
        if code_norm and q_norm == code_norm:
            score = 1.0
            match_type = "exact_code"
            reason = "coincidencia_exacta_codigo"
        # 2. Coincidencia exacta en marca o principio activo
        elif any(t == brand_norm or t == ing_norm for t in expanded_terms if t):
            score = 0.95
            match_type = "exact_field"
            reason = "coincidencia_exacta_marca_o_ingrediente"
        # 3. Prefijo en marca, ingrediente, presentacion o codigo
        elif any(
            (brand_norm and brand_norm.startswith(t))
            or (ing_norm and ing_norm.startswith(t))
            or (p_pres and p_pres.startswith(t))
            or (code_norm and code_norm.startswith(t))
            for t in expanded_terms
            if t
        ):
            score = 0.85
            match_type = "prefix"
            reason = "coincidencia_prefijo"
        # 4. Subcadena literal en campos de origen (sin expansion por sinonimos)
        elif any(
            (t in brand_norm) or (t in ing_norm) or (t in p_pres) or (t in lab_norm)
            for t in expanded_terms
            if t
        ):
            score = 0.75
            match_type = "substring"
            reason = "coincidencia_subcadena_literal"
        else:
            # 5. Tolerancia tipografica controlada por similitud de tokens/campos
            candidates_str = [s for s in (brand_norm, ing_norm, p_pres, lab_norm) if s]
            best_ratio = 0.0
            for cand in candidates_str:
                ratio = SequenceMatcher(None, q_norm, cand).ratio()
                if ratio > best_ratio:
                    best_ratio = ratio
                for tok in _tokens(cand):
                    tr = SequenceMatcher(None, q_norm, tok).ratio()
                    if tr > best_ratio:
                        best_ratio = tr
            if best_ratio >= typo_threshold and len(q_norm) >= 4:
                score = round(0.5 + 0.2 * best_ratio, 4)
                match_type = "typo_tolerant"
                reason = f"similitud_tipografica:{best_ratio:.2f}"

        if score is not None:
            ambiguous_key = f"{p.dataset_key}|{p.effective_date}|{ing_norm}|{brand_norm}|{p_pres}|{lab_norm}"
            comparable_fields = (ing_norm, brand_norm, p_pres, lab_norm)
            if all(comparable_fields):
                digest = hashlib.sha256("\x1f".join(comparable_fields).encode("utf-8")).hexdigest()[:24]
                cross_dataset_key = f"pami:comparable-listing:{digest}"
            else:
                cross_dataset_key = ""
            matches.append(
                CatalogSearchMatch(
                    product=p,
                    score=score,
                    match_type=match_type,
                    match_reason=reason,
                    is_combination=len(p.ingredients) > 1,
                    ambiguous_group_key=ambiguous_key,
                    cross_dataset_group_key=cross_dataset_key,
                    dataset_key=p.dataset_key,
                    effective_date=p.effective_date,
                    is_generic=is_generic_listing(
                        brand=p.brand_normalized,
                        active_ingredient=p.ingredient_text_normalized,
                        laboratory=p.laboratory_normalized,
                    ),
                )
            )

    matches.sort(
        key=lambda m: (
            -m.score,
            *build_alphabetical_search_sort_key(
                brand=m.product.brand_normalized,
                active_ingredient=m.product.ingredient_text_normalized,
                presentation=m.product.presentation_normalized,
                laboratory=m.product.laboratory_normalized,
            ),
            m.dataset_key,
            m.effective_date,
            m.product.identity_key,
            m.product.source_record_id,
        )
    )
    return matches[safe_offset : safe_offset + safe_limit]
