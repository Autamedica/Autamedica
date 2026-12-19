"""Modelo de dominio normalizado y trazable para el catalogo farmacologico AR (Prompt 3)."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
import hashlib
import re
from typing import Any
import unicodedata

from .normalizer import (
    CandidateMedicinalProduct,
    PamiListingRecord,
    build_deterministic_identity,
    is_generic_listing,
    normalize_text_conservative,
    strip_accents_uppercase,
)
from .sources_registry import (
    DATASET_TO_SOURCE_ID,
    HONEST_BRAND_COVERAGE_STATEMENT,
    MISSING_BRAND_INTAKE_POLICY,
    get_source_record_for_dataset,
)

_WS_RE = re.compile(r"\s+")
_COMBO_SPLIT_RE = re.compile(r"\s*(?:\+|/|\bCON\b|\bY\b)\s*", re.IGNORECASE)
_NUMBER_PATTERN = r"\d+(?:[.,]\d+)?"
_STRENGTH_RATIO_RE = re.compile(
    rf"\b({_NUMBER_PATTERN})\s*(MG|G|MCG|UG|UI|IU)\s*/\s*({_NUMBER_PATTERN})?\s*(ML|L|G|MG)\b",
    re.IGNORECASE,
)
_AMBIGUOUS_COMBO_STRENGTH_RE = re.compile(
    rf"\b{_NUMBER_PATTERN}\s*/\s*{_NUMBER_PATTERN}\s*(?:MG|G|MCG|UG|UI|IU)\b",
    re.IGNORECASE,
)
_STRENGTH_SINGLE_RE = re.compile(
    rf"\b({_NUMBER_PATTERN})\s*(MG|G|MCG|UG|UI|IU|%)\b",
    re.IGNORECASE,
)
_FORM_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("COMPRIMIDOS", re.compile(r"\b(?:COMP(?:RIMIDOS?)?(?:\s+REC(?:UBIERTOS?)?)?)\b", re.IGNORECASE)),
    ("CAPSULAS", re.compile(r"\b(?:CAPS?|CAPSULAS?)\b", re.IGNORECASE)),
    ("SOLUCION_ORAL", re.compile(r"\b(?:SOL(?:UCION)?\.?\s*ORAL)\b", re.IGNORECASE)),
    ("SUSPENSION_ORAL", re.compile(r"\b(?:SUSP(?:ENSION)?\s+ORAL)\b", re.IGNORECASE)),
    ("INYECTABLE", re.compile(r"\b(?:INY(?:ECTABLE)?)\b", re.IGNORECASE)),
    ("JARABE", re.compile(r"\b(?:JBE|JARABE)\b", re.IGNORECASE)),
    ("CREMA", re.compile(r"\bCREMA\b", re.IGNORECASE)),
    ("GEL", re.compile(r"\bGEL\b", re.IGNORECASE)),
    ("UNGUENTO", re.compile(r"\bUNGUENTO\b", re.IGNORECASE)),
    ("COLIRIO", re.compile(r"\bCOLIRIO\b", re.IGNORECASE)),
    ("GOTAS", re.compile(r"\bGOTAS\b", re.IGNORECASE)),
    ("AEROSOL", re.compile(r"\bAEROSOL\b", re.IGNORECASE)),
    ("INHALADOR", re.compile(r"\bINHALADOR\b", re.IGNORECASE)),
    ("SPRAY", re.compile(r"\bSPRAY\b", re.IGNORECASE)),
)
_ROUTE_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("ORAL", re.compile(r"\b(?:VO|VIA\s+ORAL|ORAL)\b", re.IGNORECASE)),
    ("IV", re.compile(r"\b(?:IV|INTRAVENOSA|INTRAVENOSO|ENDOVENOSA|ENDOVENOSO)\b", re.IGNORECASE)),
    ("IM", re.compile(r"\b(?:IM|INTRAMUSCULAR)\b", re.IGNORECASE)),
    ("SC", re.compile(r"\b(?:SC|SUBCUTANEA|SUBCUTÁNEA|SUBCUTANEO|SUBCUTÁNEO)\b", re.IGNORECASE)),
    ("PARENTERAL", re.compile(r"\bPARENTERAL\b", re.IGNORECASE)),
    ("OFTALMICA", re.compile(r"\b(?:OFTALMICA|OFTÁLMICA|OFTALMICO|OFTÁLMICO)\b", re.IGNORECASE)),
    ("TOPICA", re.compile(r"\b(?:TOPICA|TÓPICA|TOPICO|TÓPICO|VIA\s+CUTANEA|VIA\s+CUTÁNEA)\b", re.IGNORECASE)),
    ("INHALATORIA", re.compile(r"\b(?:INHALATORIA|INHALACIÓN|INHALACION|VIA\s+INHALATORIA)\b", re.IGNORECASE)),
    ("NASAL", re.compile(r"\b(?:NASAL|VIA\s+NASAL)\b", re.IGNORECASE)),
    ("OTICA", re.compile(r"\b(?:OTICA|ÓTICA|OTICO|ÓTICO)\b", re.IGNORECASE)),
    ("RECTAL", re.compile(r"\b(?:RECTAL|VIA\s+RECTAL)\b", re.IGNORECASE)),
    ("VAGINAL", re.compile(r"\b(?:VAGINAL|VIA\s+VAGINAL)\b", re.IGNORECASE)),
    ("TRANSDERMICA", re.compile(r"\b(?:TRANSDERMICA|TRANSDÉRMICA|TRANSDERMICO|TRANSDÉRMICO)\b", re.IGNORECASE)),
)


@dataclass(frozen=True)
class FieldTrace:
    """Trazabilidad por atributo del catalogo normalizado."""

    attribute_name: str
    raw_value: str | None
    normalized_value: str | None
    status: str  # "verified" | "source-reported" | "inferred-review-required" | "unknown"
    source_id: str
    source_record_id: str
    observed_at_or_effective_date: str
    evidence: str


@dataclass(frozen=True)
class IngredientComponent:
    """Componente de ingrediente/sustancia con trazabilidad y sin equivalencia inferida."""

    ingredient_text_raw: str
    ingredient_text_normalized: str
    canonical_name: str | None
    salt_or_ester: str | None
    strength_value: str | None
    strength_unit: str | None
    is_combination_member: bool
    external_system: str | None
    external_code: str | None
    validation_status: str
    trace: FieldTrace
    strength_trace: FieldTrace | None = None


@dataclass(frozen=True)
class DosageAndRouteInfo:
    """Forma farmaceutica y via declarada o revisable sin fusionar variantes."""

    dosage_form_raw: str | None
    dosage_form_normalized: str | None
    route_raw: str | None
    route_normalized: str | None
    status: str
    evidence: str
    dosage_form_status: str = "unknown"
    route_status: str = "unknown"
    dosage_form_evidence: str = "forma_no_identificada"
    route_evidence: str = "via_no_identificada"


@dataclass(frozen=True)
class SourceListingProduct:
    """Nivel A: producto/listado de origen aislado por dataset y vigencia."""

    dataset_key: str
    data_role: str
    territory_scope: str
    license_id: str
    attribution: str
    effective_date: str
    package_id: str
    resource_id: str
    source_record_id: str
    identity_key: str
    identity_strategy: str
    external_code: str | None
    brand_raw: str | None
    brand_normalized: str | None
    ingredient_text_raw: str | None
    ingredient_text_normalized: str | None
    presentation_raw: str | None
    presentation_normalized: str | None
    laboratory_raw: str | None
    laboratory_normalized: str | None
    price_amount: Decimal | None
    coverage_pct: Decimal | None
    copay_amount: Decimal | None
    raw_row_hash: str
    anmat_registration_status: str
    ingredients: list[IngredientComponent] = field(default_factory=list)
    dosage_route: DosageAndRouteInfo | None = None
    field_traces: dict[str, FieldTrace] = field(default_factory=dict)


@dataclass(frozen=True)
class CatalogQualityReport:
    """Reporte agregado de calidad sin exponer filas completas ni datos personales."""

    dataset_key: str
    effective_date: str
    total_records_input: int
    accepted_records: int
    quarantined_records: int
    empty_rows: int
    unique_identity_keys: int
    shared_identity_collisions_within_dataset: int
    null_price_count: int
    null_coverage_count: int
    null_copay_count: int
    null_external_code_count: int
    combination_records_count: int
    inferred_review_required_count: int
    unknown_field_count: int
    reconciled: bool

    def to_dict(self) -> dict[str, object]:
        return {
            "dataset_key": self.dataset_key,
            "effective_date": self.effective_date,
            "total_records_input": self.total_records_input,
            "accepted_records": self.accepted_records,
            "quarantined_records": self.quarantined_records,
            "empty_rows": self.empty_rows,
            "unique_identity_keys": self.unique_identity_keys,
            "shared_identity_collisions_within_dataset": self.shared_identity_collisions_within_dataset,
            "null_price_count": self.null_price_count,
            "null_coverage_count": self.null_coverage_count,
            "null_copay_count": self.null_copay_count,
            "null_external_code_count": self.null_external_code_count,
            "combination_records_count": self.combination_records_count,
            "inferred_review_required_count": self.inferred_review_required_count,
            "unknown_field_count": self.unknown_field_count,
            "reconciled": self.reconciled,
        }


def strip_accents_for_search(text: str | None) -> str:
    """Elimina marcas diacriticas para indexacion/busqueda sin alterar raw_value."""
    return strip_accents_uppercase(text)


def extract_strength_and_unit(presentation_norm: str | None) -> tuple[str | None, str | None, str]:
    """Extrae fuerza/concentracion solo ante un patron numerico inequivoco.

    No toma volumenes de envase como fuerza, no calcula equivalencias y rechaza
    cocientes ambiguos de combinaciones como 875/125 mg.
    """
    if not presentation_norm:
        return None, None, "unknown"

    text = unicodedata.normalize("NFC", presentation_norm).upper()

    # En combinaciones tipo 875/125 mg no se sabe que numerador corresponde
    # a cada ingrediente: nunca tomar solo el segundo numero.
    if _AMBIGUOUS_COMBO_STRENGTH_RE.search(text):
        return None, None, "unknown"

    ratio_matches = list(_STRENGTH_RATIO_RE.finditer(text))
    if len(ratio_matches) == 1:
        match = ratio_matches[0]
        value = match.group(1).replace(",", ".")
        unit = match.group(2).upper()
        denominator_value = match.group(3)
        denominator_unit = match.group(4).upper()
        denominator = (
            f"{denominator_value.replace(',', '.')}{denominator_unit}"
            if denominator_value
            else denominator_unit
        )
        return value, f"{unit}/{denominator}", "inferred-review-required"
    if len(ratio_matches) > 1:
        return None, None, "unknown"

    matches = list(_STRENGTH_SINGLE_RE.finditer(text))
    if len(matches) == 1:
        value, unit = matches[0].groups()
        return value.replace(",", "."), unit.upper(), "inferred-review-required"
    return None, None, "unknown"


def extract_dosage_form_and_route(presentation_norm: str | None) -> DosageAndRouteInfo:
    """Detecta forma y via por separado; no deriva la via solo de la forma."""
    if not presentation_norm:
        return DosageAndRouteInfo(
            dosage_form_raw=None,
            dosage_form_normalized=None,
            route_raw=None,
            route_normalized=None,
            status="unknown",
            evidence="presentacion_ausente",
            dosage_form_status="unknown",
            route_status="unknown",
            dosage_form_evidence="presentacion_ausente",
            route_evidence="presentacion_ausente",
        )

    text = unicodedata.normalize("NFC", presentation_norm)
    matched_forms = [label for label, pat in _FORM_PATTERNS if pat.search(text)]
    matched_routes = [label for label, pat in _ROUTE_PATTERNS if pat.search(text)]

    form_norm = matched_forms[0] if len(matched_forms) == 1 else None
    form_status = "inferred-review-required" if len(matched_forms) == 1 else "unknown"
    form_ev = (
        f"patron_unico_forma:{form_norm}"
        if len(matched_forms) == 1
        else ("forma_ambigua_multiple" if len(matched_forms) > 1 else "forma_no_identificada")
    )

    route_norm = matched_routes[0] if len(matched_routes) == 1 else None
    route_status = "inferred-review-required" if len(matched_routes) == 1 else "unknown"
    route_ev = (
        f"patron_unico_via:{route_norm}"
        if len(matched_routes) == 1
        else ("via_ambigua_multiple" if len(matched_routes) > 1 else "via_no_identificada")
    )

    overall_status = (
        "inferred-review-required"
        if form_status == "inferred-review-required" or route_status == "inferred-review-required"
        else "unknown"
    )
    return DosageAndRouteInfo(
        dosage_form_raw=presentation_norm,
        dosage_form_normalized=form_norm,
        route_raw=presentation_norm,
        route_normalized=route_norm,
        status=overall_status,
        evidence=f"{form_ev};{route_ev}",
        dosage_form_status=form_status,
        route_status=route_status,
        dosage_form_evidence=form_ev,
        route_evidence=route_ev,
    )


def parse_ingredient_components(
    *,
    ingredient_raw: str | None,
    presentation_norm: str | None,
    source_id: str,
    source_record_id: str,
    effective_date: str,
    presentation_raw: str | None = None,
) -> list[IngredientComponent]:
    """Descompone ingredientes y mantiene separada la evidencia de su fuerza."""
    if not ingredient_raw or not ingredient_raw.strip():
        return []
    raw_clean = unicodedata.normalize("NFC", ingredient_raw).strip()
    norm_full = normalize_text_conservative(raw_clean) or ""
    parts = [p.strip() for p in _COMBO_SPLIT_RE.split(norm_full) if p.strip()]
    is_combo = len(parts) > 1
    strength_val, strength_unit, strength_status = extract_strength_and_unit(presentation_norm)

    components: list[IngredientComponent] = []
    for idx, part in enumerate(parts, start=1):
        ingredient_trace = FieldTrace(
            attribute_name="ingredient",
            raw_value=raw_clean,
            normalized_value=part,
            status="source-reported",
            source_id=source_id,
            source_record_id=f"{source_record_id}#ing{idx}",
            observed_at_or_effective_date=effective_date,
            evidence=f"pami_field:ingredient_component_{idx}",
        )
        assigned_strength = None if is_combo else strength_val
        assigned_unit = None if is_combo else strength_unit
        assigned_strength_status = "unknown" if is_combo else strength_status
        strength_evidence = (
            "no_asignado_a_componentes_de_combinacion_sin_mapeo_individual"
            if is_combo
            else f"derivado_de_presentacion:{strength_status}"
        )
        strength_trace = FieldTrace(
            attribute_name="strength",
            raw_value=presentation_raw if presentation_raw is not None else presentation_norm,
            normalized_value=(
                f"{assigned_strength} {assigned_unit}"
                if assigned_strength is not None and assigned_unit is not None
                else None
            ),
            status=assigned_strength_status,
            source_id=source_id,
            source_record_id=f"{source_record_id}#strength{idx}",
            observed_at_or_effective_date=effective_date,
            evidence=strength_evidence,
        )
        components.append(
            IngredientComponent(
                ingredient_text_raw=raw_clean,
                ingredient_text_normalized=part,
                canonical_name=None,
                salt_or_ester=None,
                strength_value=assigned_strength,
                strength_unit=assigned_unit,
                is_combination_member=is_combo,
                external_system=None,
                external_code=None,
                validation_status=(
                    "inferred-review-required"
                    if assigned_strength_status == "inferred-review-required"
                    else "source-reported"
                ),
                trace=ingredient_trace,
                strength_trace=strength_trace,
            )
        )
    return components


def build_catalog_product_from_listing(
    rec: PamiListingRecord,
    candidate: CandidateMedicinalProduct | None = None,
) -> SourceListingProduct:
    """Construye un producto de listado normalizado a partir de un PamiListingRecord aceptado."""
    source_record_id = f"{rec.dataset_key}:{rec.resource_id}:row:{rec.source_row_index}"
    brand_raw = (
        candidate.brand_name_raw
        if candidate is not None
        else (rec.field_traces["brand_name"].raw_value if "brand_name" in rec.field_traces else None)
    )
    ing_raw = (
        candidate.active_ingredient_raw
        if candidate is not None
        else (
            rec.field_traces["active_ingredient"].raw_value
            if "active_ingredient" in rec.field_traces
            else None
        )
    )
    pres_raw = (
        candidate.presentation_raw
        if candidate is not None
        else (rec.field_traces["presentation"].raw_value if "presentation" in rec.field_traces else None)
    )
    lab_raw = (
        candidate.laboratory_name_raw
        if candidate is not None
        else (
            rec.field_traces["laboratory_name"].raw_value
            if "laboratory_name" in rec.field_traces
            else None
        )
    )
    ext_code = (
        candidate.external_code
        if candidate is not None
        else (
            rec.field_traces["external_code"].normalized_value
            if "external_code" in rec.field_traces
            else None
        )
    )

    brand_norm = normalize_text_conservative(brand_raw)
    ing_norm = normalize_text_conservative(ing_raw)
    pres_norm = normalize_text_conservative(pres_raw)
    lab_norm = normalize_text_conservative(lab_raw)

    ingredients = parse_ingredient_components(
        ingredient_raw=ing_raw,
        presentation_norm=pres_norm,
        presentation_raw=pres_raw,
        source_id=rec.dataset_key,
        source_record_id=source_record_id,
        effective_date=rec.effective_date,
    )
    dosage_route = extract_dosage_form_and_route(pres_norm)

    traces: dict[str, FieldTrace] = {
        "brand_name": FieldTrace(
            attribute_name="brand_name",
            raw_value=brand_raw,
            normalized_value=brand_norm,
            status="source-reported" if brand_norm else "unknown",
            source_id=rec.dataset_key,
            source_record_id=source_record_id,
            observed_at_or_effective_date=rec.effective_date,
            evidence=f"dataset={rec.dataset_key};row={rec.source_row_index}",
        ),
        "active_ingredient": FieldTrace(
            attribute_name="active_ingredient",
            raw_value=ing_raw,
            normalized_value=ing_norm,
            status="source-reported" if ing_norm else "unknown",
            source_id=rec.dataset_key,
            source_record_id=source_record_id,
            observed_at_or_effective_date=rec.effective_date,
            evidence=f"dataset={rec.dataset_key};row={rec.source_row_index}",
        ),
        "presentation": FieldTrace(
            attribute_name="presentation",
            raw_value=pres_raw,
            normalized_value=pres_norm,
            status="source-reported" if pres_norm else "unknown",
            source_id=rec.dataset_key,
            source_record_id=source_record_id,
            observed_at_or_effective_date=rec.effective_date,
            evidence=f"dataset={rec.dataset_key};row={rec.source_row_index}",
        ),
        "dosage_form": FieldTrace(
            attribute_name="dosage_form",
            raw_value=pres_raw,
            normalized_value=dosage_route.dosage_form_normalized,
            status=dosage_route.dosage_form_status,
            source_id=rec.dataset_key,
            source_record_id=f"{source_record_id}#dosage_form",
            observed_at_or_effective_date=rec.effective_date,
            evidence=dosage_route.dosage_form_evidence,
        ),
        "route": FieldTrace(
            attribute_name="route",
            raw_value=pres_raw,
            normalized_value=dosage_route.route_normalized,
            status=dosage_route.route_status,
            source_id=rec.dataset_key,
            source_record_id=f"{source_record_id}#route",
            observed_at_or_effective_date=rec.effective_date,
            evidence=dosage_route.route_evidence,
        ),
        "laboratory_name": FieldTrace(
            attribute_name="laboratory_name",
            raw_value=lab_raw,
            normalized_value=lab_norm,
            status="source-reported" if lab_norm else "unknown",
            source_id=rec.dataset_key,
            source_record_id=source_record_id,
            observed_at_or_effective_date=rec.effective_date,
            evidence=f"dataset={rec.dataset_key};row={rec.source_row_index}",
        ),
        "anmat_registration_status": FieldTrace(
            attribute_name="anmat_registration_status",
            raw_value=None,
            normalized_value=None,
            status="unknown",
            source_id=rec.dataset_key,
            source_record_id=source_record_id,
            observed_at_or_effective_date=rec.effective_date,
            evidence="no_inferido_desde_pami",
        ),
    }

    identity_key, identity_strategy = build_deterministic_identity(
        dataset_key=rec.dataset_key,
        effective_date=rec.effective_date,
        external_code=ext_code,
        ingredient_norm=ing_norm,
        brand_norm=brand_norm,
        presentation_norm=pres_norm,
        laboratory_norm=lab_norm,
    )

    return SourceListingProduct(
        dataset_key=rec.dataset_key,
        data_role=rec.data_role,
        territory_scope=rec.territory_scope,
        license_id=rec.license_id,
        attribution=rec.attribution,
        effective_date=rec.effective_date,
        package_id=rec.package_id,
        resource_id=rec.resource_id,
        source_record_id=source_record_id,
        identity_key=identity_key,
        identity_strategy=identity_strategy,
        external_code=ext_code,
        brand_raw=brand_raw,
        brand_normalized=brand_norm,
        ingredient_text_raw=ing_raw,
        ingredient_text_normalized=ing_norm,
        presentation_raw=pres_raw,
        presentation_normalized=pres_norm,
        laboratory_raw=lab_raw,
        laboratory_normalized=lab_norm,
        price_amount=rec.price_amount,
        coverage_pct=rec.coverage_pct,
        copay_amount=rec.copay_amount,
        raw_row_hash=rec.raw_row_hash,
        anmat_registration_status="unknown",
        ingredients=ingredients,
        dosage_route=dosage_route,
        field_traces=traces,
    )


def summarize_catalog_quality(
    *,
    dataset_key: str,
    effective_date: str,
    total_records_input: int,
    quarantined_records: int,
    empty_rows: int,
    products: list[SourceListingProduct],
) -> CatalogQualityReport:
    """Construye reporte agregado de calidad sin exponer filas completas ni datos personales."""
    id_counts: dict[str, int] = {}
    null_price = 0
    null_cov = 0
    null_copay = 0
    null_code = 0
    combo_count = 0
    review_count = 0
    unknown_count = 0

    for p in products:
        id_counts[p.identity_key] = id_counts.get(p.identity_key, 0) + 1
        if p.price_amount is None:
            null_price += 1
        if p.coverage_pct is None:
            null_cov += 1
        if p.copay_amount is None:
            null_copay += 1
        if not p.external_code:
            null_code += 1
        if len(p.ingredients) > 1:
            combo_count += 1
        review_count += sum(
            1 for trace in p.field_traces.values()
            if trace.status == "inferred-review-required"
        )
        review_count += sum(
            1 for ingredient in p.ingredients
            if ingredient.strength_trace is not None
            and ingredient.strength_trace.status == "inferred-review-required"
        )
        unknown_count += sum(
            1 for trace in p.field_traces.values()
            if trace.status == "unknown"
        )

    collisions = sum(1 for c in id_counts.values() if c > 1)
    reconciled = total_records_input == (len(products) + quarantined_records + empty_rows)
    return CatalogQualityReport(
        dataset_key=dataset_key,
        effective_date=effective_date,
        total_records_input=total_records_input,
        accepted_records=len(products),
        quarantined_records=quarantined_records,
        empty_rows=empty_rows,
        unique_identity_keys=len(id_counts),
        shared_identity_collisions_within_dataset=collisions,
        null_price_count=null_price,
        null_coverage_count=null_cov,
        null_copay_count=null_copay,
        null_external_code_count=null_code,
        combination_records_count=combo_count,
        inferred_review_required_count=review_count,
        unknown_field_count=unknown_count,
        reconciled=reconciled,
    )


def _comparable_product_signature(p: SourceListingProduct) -> tuple[str, str, str, str]:
    """Firma comparable normalizada entre listas sin mezclar precios ni duplicar conteos."""
    return (
        strip_accents_for_search(p.ingredient_text_normalized),
        strip_accents_for_search(p.brand_normalized),
        strip_accents_for_search(p.presentation_normalized),
        strip_accents_for_search(p.laboratory_normalized),
    )


def compute_shared_identities_count(
    entidades_products: list[SourceListingProduct],
    afiliados_products: list[SourceListingProduct],
) -> int:
    """Cuenta identidades unicas compartidas entre listas sin duplicar ni mezclar precios."""
    if not entidades_products or not afiliados_products:
        return 0
    ent_sigs = {_comparable_product_signature(p) for p in entidades_products}
    af_sigs = {_comparable_product_signature(p) for p in afiliados_products}
    return len(ent_sigs.intersection(af_sigs))


def hash_catalog_digest(products: list[SourceListingProduct]) -> str:
    """Hash determinista agregado del conjunto normalizado para auditoria local."""
    h = hashlib.sha256()
    for p in sorted(products, key=lambda item: (item.dataset_key, item.effective_date, item.identity_key)):
        h.update(f"{p.dataset_key}:{p.effective_date}:{p.identity_key}:{p.raw_row_hash}\n".encode("utf-8"))
    return h.hexdigest()


@dataclass(frozen=True)
class BrandCoverageReport:
    """Medicion reproducible de cobertura de marcas argentinas por dataset y vigencia."""

    dataset_key: str
    source_id: str
    source_name: str
    effective_date: str
    territory_scope: str
    licenses: tuple[str, ...]
    attributions: tuple[str, ...]
    total_records_input: int
    accepted_records_denominator: int
    quarantined_records: int
    empty_rows: int
    non_empty_brand_count: int
    non_empty_brand_pct: Decimal
    non_empty_ingredient_count: int
    non_empty_ingredient_pct: Decimal
    non_empty_presentation_count: int
    non_empty_presentation_pct: Decimal
    complete_core_fields_count: int
    complete_core_fields_pct: Decimal
    distinct_brands_count: int
    distinct_ingredients_count: int
    distinct_presentations_count: int
    distinct_brand_ingredient_presentation_count: int
    generic_listings_count: int
    commercial_brand_listings_count: int
    missing_brand_count: int
    missing_ingredient_count: int
    missing_presentation_count: int
    missing_attributes_quarantined_count: int
    catalog_digest_sha256: str
    reconciled: bool
    claims_literal_national_totality: bool = False
    honest_coverage_statement: str = HONEST_BRAND_COVERAGE_STATEMENT
    missing_brand_intake_policy: dict[str, Any] = field(
        default_factory=lambda: dict(MISSING_BRAND_INTAKE_POLICY)
    )

    def to_dict(self) -> dict[str, Any]:
        policy_serialized = {
            k: (list(v) if isinstance(v, tuple) else v)
            for k, v in self.missing_brand_intake_policy.items()
        }
        return {
            "dataset_key": self.dataset_key,
            "source_id": self.source_id,
            "source_name": self.source_name,
            "effective_date": self.effective_date,
            "territory_scope": self.territory_scope,
            "licenses": list(self.licenses),
            "attributions": list(self.attributions),
            "total_records_input": self.total_records_input,
            "accepted_records_denominator": self.accepted_records_denominator,
            "quarantined_records": self.quarantined_records,
            "empty_rows": self.empty_rows,
            "non_empty_brand_count": self.non_empty_brand_count,
            "non_empty_brand_pct": str(self.non_empty_brand_pct),
            "non_empty_ingredient_count": self.non_empty_ingredient_count,
            "non_empty_ingredient_pct": str(self.non_empty_ingredient_pct),
            "non_empty_presentation_count": self.non_empty_presentation_count,
            "non_empty_presentation_pct": str(self.non_empty_presentation_pct),
            "complete_core_fields_count": self.complete_core_fields_count,
            "complete_core_fields_pct": str(self.complete_core_fields_pct),
            "distinct_brands_count": self.distinct_brands_count,
            "distinct_ingredients_count": self.distinct_ingredients_count,
            "distinct_presentations_count": self.distinct_presentations_count,
            "distinct_brand_ingredient_presentation_count": self.distinct_brand_ingredient_presentation_count,
            "generic_listings_count": self.generic_listings_count,
            "commercial_brand_listings_count": self.commercial_brand_listings_count,
            "missing_brand_count": self.missing_brand_count,
            "missing_ingredient_count": self.missing_ingredient_count,
            "missing_presentation_count": self.missing_presentation_count,
            "missing_attributes_quarantined_count": self.missing_attributes_quarantined_count,
            "catalog_digest_sha256": self.catalog_digest_sha256,
            "reconciled": self.reconciled,
            "claims_literal_national_totality": self.claims_literal_national_totality,
            "honest_coverage_statement": self.honest_coverage_statement,
            "missing_brand_intake_policy": policy_serialized,
        }


@dataclass(frozen=True)
class ExpectedBrandGapReport:
    """Brecha medible frente a una lista de control offline para flujo de alta de faltantes."""

    dataset_key: str
    source_id: str
    effective_date: str
    expected_denominator: int
    matched_count: int
    missing_count: int
    coverage_pct: Decimal
    matched_terms: tuple[str, ...]
    missing_terms: tuple[str, ...]
    claims_literal_national_totality: bool = False
    honest_coverage_statement: str = HONEST_BRAND_COVERAGE_STATEMENT
    missing_brand_intake_policy: dict[str, Any] = field(
        default_factory=lambda: dict(MISSING_BRAND_INTAKE_POLICY)
    )

    def to_dict(self) -> dict[str, Any]:
        policy_serialized = {
            k: (list(v) if isinstance(v, tuple) else v)
            for k, v in self.missing_brand_intake_policy.items()
        }
        return {
            "dataset_key": self.dataset_key,
            "source_id": self.source_id,
            "effective_date": self.effective_date,
            "expected_denominator": self.expected_denominator,
            "matched_count": self.matched_count,
            "missing_count": self.missing_count,
            "coverage_pct": str(self.coverage_pct),
            "matched_terms": list(self.matched_terms),
            "missing_terms": list(self.missing_terms),
            "claims_literal_national_totality": self.claims_literal_national_totality,
            "honest_coverage_statement": self.honest_coverage_statement,
            "missing_brand_intake_policy": policy_serialized,
        }


def _pct_decimal(numerator: int, denominator: int) -> Decimal:
    if denominator <= 0:
        return Decimal("0.00")
    return ((Decimal(numerator) * Decimal("100")) / Decimal(denominator)).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )


def _validate_coverage_scope(
    products: list[SourceListingProduct],
    *,
    dataset_key: str,
    effective_date: str,
) -> tuple[str, str]:
    normalized_dataset = (dataset_key or "").strip().lower()
    if normalized_dataset not in DATASET_TO_SOURCE_ID:
        raise ValueError(
            f"dataset_key no soportado para medicion de cobertura: {dataset_key!r}"
        )
    try:
        date.fromisoformat(effective_date)
    except ValueError as exc:
        raise ValueError(f"effective_date ISO invalida: {effective_date!r}") from exc

    for product in products:
        if product.dataset_key != normalized_dataset:
            raise ValueError(
                f"No se permite mezclar datasets en medicion de cobertura: esperado {normalized_dataset!r}, observado {product.dataset_key!r}."
            )
        if product.effective_date != effective_date:
            raise ValueError(
                f"No se permite mezclar vigencias en medicion de cobertura: esperado {effective_date!r}, observado {product.effective_date!r}."
            )

    source_rec = get_source_record_for_dataset(normalized_dataset)
    source_id = source_rec.source_id if source_rec is not None else DATASET_TO_SOURCE_ID[normalized_dataset]
    source_name = source_rec.name if source_rec is not None else source_id
    return source_id, source_name


def measure_brand_coverage(
    products: list[SourceListingProduct],
    *,
    dataset_key: str,
    effective_date: str,
    total_records_input: int | None = None,
    quarantined_records: int = 0,
    empty_rows: int = 0,
    missing_attributes_quarantined_count: int = 0,
) -> BrandCoverageReport:
    """Mide cobertura reproducible sobre registros aceptados de un dataset y effective_date."""
    source_id, source_name = _validate_coverage_scope(
        products, dataset_key=dataset_key, effective_date=effective_date
    )

    denominator = len(products)
    non_empty_brand = 0
    non_empty_ingredient = 0
    non_empty_presentation = 0
    complete_core = 0
    generic_count = 0
    commercial_count = 0

    distinct_brands: set[str] = set()
    distinct_ingredients: set[str] = set()
    distinct_presentations: set[str] = set()
    distinct_triples: set[tuple[str, str, str]] = set()
    licenses: set[str] = set()
    attributions: set[str] = set()

    for p in products:
        if p.license_id:
            licenses.add(p.license_id)
        if p.attribution:
            attributions.add(p.attribution)

        brand_key = strip_accents_for_search(p.brand_normalized)
        ing_key = strip_accents_for_search(p.ingredient_text_normalized)
        pres_key = strip_accents_for_search(p.presentation_normalized)

        if brand_key:
            non_empty_brand += 1
            distinct_brands.add(brand_key)
        if ing_key:
            non_empty_ingredient += 1
            distinct_ingredients.add(ing_key)
        if pres_key:
            non_empty_presentation += 1
            distinct_presentations.add(pres_key)
        if brand_key and ing_key and pres_key:
            complete_core += 1
            distinct_triples.add((brand_key, ing_key, pres_key))

        if is_generic_listing(
            brand=p.brand_normalized,
            active_ingredient=p.ingredient_text_normalized,
            laboratory=p.laboratory_normalized,
        ):
            generic_count += 1
        elif brand_key:
            commercial_count += 1

    resolved_total_input = (
        total_records_input
        if total_records_input is not None
        else (denominator + quarantined_records + empty_rows)
    )
    reconciled = resolved_total_input == (denominator + quarantined_records + empty_rows)

    return BrandCoverageReport(
        dataset_key=dataset_key,
        source_id=source_id,
        source_name=source_name,
        effective_date=effective_date,
        territory_scope="AR",
        licenses=tuple(sorted(licenses)),
        attributions=tuple(sorted(attributions)),
        total_records_input=resolved_total_input,
        accepted_records_denominator=denominator,
        quarantined_records=quarantined_records,
        empty_rows=empty_rows,
        non_empty_brand_count=non_empty_brand,
        non_empty_brand_pct=_pct_decimal(non_empty_brand, denominator),
        non_empty_ingredient_count=non_empty_ingredient,
        non_empty_ingredient_pct=_pct_decimal(non_empty_ingredient, denominator),
        non_empty_presentation_count=non_empty_presentation,
        non_empty_presentation_pct=_pct_decimal(non_empty_presentation, denominator),
        complete_core_fields_count=complete_core,
        complete_core_fields_pct=_pct_decimal(complete_core, denominator),
        distinct_brands_count=len(distinct_brands),
        distinct_ingredients_count=len(distinct_ingredients),
        distinct_presentations_count=len(distinct_presentations),
        distinct_brand_ingredient_presentation_count=len(distinct_triples),
        generic_listings_count=generic_count,
        commercial_brand_listings_count=commercial_count,
        missing_brand_count=denominator - non_empty_brand,
        missing_ingredient_count=denominator - non_empty_ingredient,
        missing_presentation_count=denominator - non_empty_presentation,
        missing_attributes_quarantined_count=missing_attributes_quarantined_count,
        catalog_digest_sha256=hash_catalog_digest(products),
        reconciled=reconciled,
        claims_literal_national_totality=False,
        honest_coverage_statement=HONEST_BRAND_COVERAGE_STATEMENT,
        missing_brand_intake_policy=dict(MISSING_BRAND_INTAKE_POLICY),
    )


def measure_brand_coverage_by_dataset_and_date(
    products: list[SourceListingProduct],
) -> list[BrandCoverageReport]:
    """Agrupa y mide cobertura separadamente por (dataset_key, effective_date) sin mezclar."""
    grouped: dict[tuple[str, str], list[SourceListingProduct]] = {}
    for p in products:
        grouped.setdefault((p.dataset_key, p.effective_date), []).append(p)
    reports: list[BrandCoverageReport] = []
    for ds_key, eff_date in sorted(grouped.keys()):
        reports.append(
            measure_brand_coverage(
                grouped[(ds_key, eff_date)],
                dataset_key=ds_key,
                effective_date=eff_date,
            )
        )
    return reports


def measure_expected_brand_gaps(
    products: list[SourceListingProduct],
    expected_terms: list[str] | tuple[str, ...],
    *,
    dataset_key: str,
    effective_date: str,
) -> ExpectedBrandGapReport:
    """Compara offline una lista de marcas/principios esperados contra el corte aceptado para alta de faltantes."""
    source_id, _ = _validate_coverage_scope(
        products, dataset_key=dataset_key, effective_date=effective_date
    )
    normalized_expected = sorted(
        {
            strip_accents_for_search(term)
            for term in expected_terms
            if strip_accents_for_search(term)
        }
    )
    catalog_terms: set[str] = set()
    for p in products:
        brand_key = strip_accents_for_search(p.brand_normalized)
        ing_key = strip_accents_for_search(p.ingredient_text_normalized)
        if brand_key:
            catalog_terms.add(brand_key)
        if ing_key:
            catalog_terms.add(ing_key)

    matched = tuple(term for term in normalized_expected if term in catalog_terms)
    missing = tuple(term for term in normalized_expected if term not in catalog_terms)
    expected_denominator = len(normalized_expected)

    return ExpectedBrandGapReport(
        dataset_key=dataset_key,
        source_id=source_id,
        effective_date=effective_date,
        expected_denominator=expected_denominator,
        matched_count=len(matched),
        missing_count=len(missing),
        coverage_pct=_pct_decimal(len(matched), expected_denominator),
        matched_terms=matched,
        missing_terms=missing,
        claims_literal_national_totality=False,
        honest_coverage_statement=HONEST_BRAND_COVERAGE_STATEMENT,
        missing_brand_intake_policy=dict(MISSING_BRAND_INTAKE_POLICY),
    )
