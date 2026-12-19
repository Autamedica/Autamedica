"""Normalizacion farmacologica conservadora y trazable para PAMI AR (Prompt 5)."""

from __future__ import annotations

from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
import hashlib
import re
import unicodedata
from typing import Any


_WS_RE = re.compile(r"\s+")
_NON_ALNUM_KEY_RE = re.compile(r"[^A-Z0-9]+")
_PVP_HEADER_RE = re.compile(r"^PVP\s+PAMI\s+AL\b", re.IGNORECASE)
_GENERIC_MARKER_RE = re.compile(r"\b(?:GENERICO|GENERICA|SIN\s+MARCA)\b")
_STRENGTH_ONLY_SUFFIX_RE = re.compile(
    r"^(?:\d+(?:[.,]\d+)?(?:\s*(?:MG|G|MCG|UG|UI|IU|ML|%))?"
    r"(?:\s*/\s*\d*(?:[.,]\d+)?\s*(?:ML|L|G|MG))?)$"
)


class PamiNormalizationError(ValueError):
    """Error local de validacion/normalizacion P5, independiente de ingestion P4."""


ENTIDADES_REQUIRED_HEADERS = (
    "ALFABETA",
    "PRINCIPIO ACTIVO",
    "MARCA COMERCIAL",
    "PRESENTACION",
    "LABORATORIO",
    "COBERTURA",
    "IMPORTE AFILIADO",
)

AFILIADOS_REQUIRED_HEADERS = (
    "DROGA",
    "MARCA",
    "PRESENTACION",
    "LABORATORIO",
    "COBERTURA",
    "COPAGO",
)


@dataclass(frozen=True)
class FieldProvenance:
    """Conserva valor original, valor normalizado y procedencia por atributo."""

    raw_value: str | None
    normalized_value: str | None
    source_dataset: str
    source_column: str
    effective_date: str
    package_id: str = ""
    resource_id: str = ""
    row_index: int = 0
    row_hash: str = ""
    semantic_status: str = "source-reported"


@dataclass(frozen=True)
class CandidateMedicinalProduct:
    """Atributos medicinales observados en la fuente sin inferencias clinicas ni equivalencias."""

    external_code: str | None
    external_code_raw: str | None
    active_ingredient_raw: str | None
    active_ingredient_normalized: str | None
    brand_name_raw: str | None
    brand_name_normalized: str | None
    laboratory_name_raw: str | None
    laboratory_name_normalized: str | None
    presentation_raw: str | None
    presentation_normalized: str | None
    dosage_form: None = None
    concentration: None = None
    route: None = None
    anmat_approved_inferred: bool = False
    commercial_availability_inferred: bool = False


@dataclass(frozen=True)
class PamiListingRecord:
    """Registro de listado PAMI aislado por dataset y vigencia (nunca fusiona datasets)."""

    dataset_key: str
    package_id: str
    resource_id: str
    effective_date: str
    data_role: str
    territory_scope: str
    license_id: str
    attribution: str
    identity_key: str
    identity_strategy: str
    source_row_index: int
    raw_row_hash: str
    price_amount: Decimal | None
    price_raw: str | None
    coverage_pct: Decimal | None
    coverage_raw: str | None
    copay_amount: Decimal | None
    copay_raw: str | None
    importe_afiliado_raw: str | None = None
    importe_afiliado_semantic_status: str = "unverified"
    currency_inferred: None = None
    field_traces: dict[str, FieldProvenance] = field(default_factory=dict)

    def to_serializable_dict(self) -> dict[str, Any]:
        """Serializa en memoria con Decimales como string decimal exacto (nunca float)."""
        return {
            "dataset_key": self.dataset_key,
            "package_id": self.package_id,
            "resource_id": self.resource_id,
            "effective_date": self.effective_date,
            "data_role": self.data_role,
            "territory_scope": self.territory_scope,
            "license_id": self.license_id,
            "attribution": self.attribution,
            "identity_key": self.identity_key,
            "identity_strategy": self.identity_strategy,
            "source_row_index": self.source_row_index,
            "raw_row_hash": self.raw_row_hash,
            "price_amount": str(self.price_amount) if self.price_amount is not None else None,
            "price_raw": self.price_raw,
            "coverage_pct": str(self.coverage_pct) if self.coverage_pct is not None else None,
            "coverage_raw": self.coverage_raw,
            "copay_amount": str(self.copay_amount) if self.copay_amount is not None else None,
            "copay_raw": self.copay_raw,
            "importe_afiliado_raw": self.importe_afiliado_raw,
            "importe_afiliado_semantic_status": self.importe_afiliado_semantic_status,
            "currency_inferred": self.currency_inferred,
            "field_traces": {
                k: {
                    "raw_value": v.raw_value,
                    "normalized_value": v.normalized_value,
                    "source_dataset": v.source_dataset,
                    "source_column": v.source_column,
                    "effective_date": v.effective_date,
                    "package_id": v.package_id,
                    "resource_id": v.resource_id,
                    "row_index": v.row_index,
                    "row_hash": v.row_hash,
                    "semantic_status": v.semantic_status,
                }
                for k, v in self.field_traces.items()
            },
        }


@dataclass(frozen=True)
class NormalizedRowResult:
    """Resultado de normalizacion de una fila individual."""

    row_index: int
    status: str  # "accepted" | "quarantined" | "empty_row"
    reason_code: str | None
    product_candidate: CandidateMedicinalProduct | None
    listing_record: PamiListingRecord | None


def normalize_text_conservative(value: str | None) -> str | None:
    """Normaliza Unicode NFC, colapsa espacios y mayusculas preservando caracteres y acentos."""
    if value is None:
        return None
    nfc = unicodedata.normalize("NFC", str(value))
    collapsed = _WS_RE.sub(" ", nfc).strip()
    if not collapsed:
        return None
    return collapsed.upper()


def strip_accents_uppercase(value: str | None) -> str:
    """Normaliza texto para comparacion/busqueda sin acentos en mayusculas sin alterar raw."""
    if value is None:
        return ""
    nfc = unicodedata.normalize("NFC", str(value))
    decomposed = "".join(
        ch for ch in unicodedata.normalize("NFD", nfc)
        if unicodedata.category(ch) != "Mn"
    )
    return _WS_RE.sub(" ", decomposed).strip().upper()


def is_generic_listing(
    *,
    brand: str | None,
    active_ingredient: str | None,
    laboratory: str | None = None,
) -> bool:
    """Determina conservadoramente si el listado corresponde a denominacion generica (DCI)."""
    ing_key = strip_accents_uppercase(active_ingredient)
    brand_key = strip_accents_uppercase(brand)
    if not ing_key:
        return False
    if not brand_key:
        return True
    if brand_key == ing_key:
        return True
    if _GENERIC_MARKER_RE.search(brand_key):
        return True
    if brand_key.startswith(f"{ing_key} "):
        remainder = brand_key[len(ing_key) + 1 :].strip()
        lab_key = strip_accents_uppercase(laboratory)
        if lab_key and remainder == lab_key:
            return True
        if _STRENGTH_ONLY_SUFFIX_RE.match(remainder):
            return True
    return False


def build_alphabetical_search_sort_key(
    *,
    brand: str | None,
    active_ingredient: str | None,
    presentation: str | None,
    laboratory: str | None = None,
) -> tuple[int, str, str, str]:
    """Desempate determinista a igual puntaje: generico primero (0 < 1) y orden alfabetico."""
    generic = is_generic_listing(
        brand=brand,
        active_ingredient=active_ingredient,
        laboratory=laboratory,
    )
    brand_key = strip_accents_uppercase(brand)
    ing_key = strip_accents_uppercase(active_ingredient)
    pres_key = strip_accents_uppercase(presentation)
    if generic:
        return (0, ing_key, brand_key, pres_key)
    return (1, brand_key or ing_key, ing_key, pres_key)


def normalize_header_name(header: str | None) -> str:
    """Normaliza encabezados eliminando espacios extra y prefijo dinamico de PVP PAMI."""
    cleaned = _WS_RE.sub(" ", unicodedata.normalize("NFC", str(header or ""))).strip()
    if _PVP_HEADER_RE.match(cleaned):
        return "PVP_PAMI"
    return cleaned.upper()


def parse_decimal_unambiguous(raw_val: str | None) -> tuple[bool, Decimal | None, str | None]:
    """Parsea montos/numeros con formato inequivoco como Decimal; rechaza ambiguos o no finitos."""
    if raw_val is None:
        return False, None, "missing_numeric_value"
    s = unicodedata.normalize("NFC", str(raw_val)).strip()
    if not s:
        return False, None, "empty_numeric_value"

    s = s.replace("$", "").replace("ARS", "").replace("AR$", "").strip()
    s = _WS_RE.sub("", s)
    if not s:
        return False, None, "empty_after_currency_strip"

    if re.search(r"[^0-9.,+-]", s):
        return False, None, "non_numeric_characters"

    has_dot = "." in s
    has_comma = "," in s

    if has_dot and has_comma:
        last_dot = s.rfind(".")
        last_comma = s.rfind(",")
        if last_dot > last_comma:
            candidate = s.replace(",", "")
        else:
            candidate = s.replace(".", "").replace(",", ".")
    elif has_comma:
        parts = s.split(",")
        if len(parts) == 2 and parts[1].isdigit() and 1 <= len(parts[1]) <= 4:
            candidate = f"{parts[0]}.{parts[1]}"
        else:
            return False, None, "ambiguous_comma_format"
    elif has_dot:
        parts = s.split(".")
        if len(parts) == 2 and parts[1].isdigit():
            candidate = s
        elif len(parts) > 2 and all(p.isdigit() and len(p) == 3 for p in parts[1:]):
            candidate = "".join(parts)
        else:
            return False, None, "ambiguous_dot_format"
    else:
        candidate = s

    try:
        dec = Decimal(candidate)
    except InvalidOperation:
        return False, None, "decimal_parse_error"

    if not dec.is_finite():
        return False, None, "non_finite_decimal"
    if dec < Decimal("0"):
        return False, None, "negative_decimal_not_allowed"
    return True, dec, None


def parse_coverage_pct(raw_val: str | None) -> tuple[bool, Decimal | None, str | None]:
    """Parsea porcentaje de cobertura en [0, 100]; exige simbolo '%' si es fraccion <= 1 ambigua."""
    if raw_val is None:
        return False, None, "missing_coverage"
    s = unicodedata.normalize("NFC", str(raw_val)).strip()
    if not s:
        return False, None, "empty_coverage"
    pct_mode = s.endswith("%")
    core = s[:-1].strip() if pct_mode else s
    ok, num, err = parse_decimal_unambiguous(core)
    if not ok or num is None:
        return False, None, err or "invalid_coverage_number"
    if not pct_mode and Decimal("0") <= num <= Decimal("1"):
        # Un valor sin '%' en [0, 1] (ej. 0.5) es ambiguo sin convencion documental explicita.
        return False, None, "ambiguous_unitless_coverage_fraction"
    if num < Decimal("0") or num > Decimal("100"):
        return False, None, "coverage_out_of_range"
    return True, num, None


def _slug_token(val: str | None) -> str:
    if not val:
        return ""
    return _NON_ALNUM_KEY_RE.sub("_", val.strip()).strip("_")


def build_deterministic_identity(
    *,
    dataset_key: str,
    effective_date: str,
    external_code: str | None,
    ingredient_norm: str | None,
    brand_norm: str | None,
    presentation_norm: str | None,
    laboratory_norm: str | None,
) -> tuple[str, str]:
    """Genera identidad determinista namespaced por dataset y vigencia sin matching difuso."""
    clean_code = (external_code or "").strip()
    if clean_code:
        return f"pami:{dataset_key}:{effective_date}:code:{clean_code}", "source_code_exact"

    payload_parts = "|".join([
        dataset_key,
        effective_date,
        _slug_token(ingredient_norm),
        _slug_token(brand_norm),
        _slug_token(presentation_norm),
        _slug_token(laboratory_norm),
    ])
    digest = hashlib.sha256(payload_parts.encode("utf-8")).hexdigest()[:24]
    return f"pami:{dataset_key}:{effective_date}:sig:{digest}", "deterministic_signature_sha256"


def validate_headers_for_dataset(dataset_key: str, headers: list[str]) -> dict[str, int]:
    """Valida que los encabezados reales contengan las columnas requeridas."""
    normalized_map: dict[str, int] = {}
    for idx, h in enumerate(headers):
        norm_h = normalize_header_name(h)
        if norm_h and norm_h not in normalized_map:
            normalized_map[norm_h] = idx

    if dataset_key == "entidades":
        required = list(ENTIDADES_REQUIRED_HEADERS) + ["PVP_PAMI"]
    elif dataset_key == "afiliados":
        required = list(AFILIADOS_REQUIRED_HEADERS)
    else:
        raise PamiNormalizationError(f"Dataset no soportado en normalizador: {dataset_key!r}")

    missing = [col for col in required if col not in normalized_map]
    if missing:
        raise PamiNormalizationError(
            f"Schema drift en {dataset_key}: faltan columnas requeridas {missing}"
        )
    return normalized_map


def normalize_dataset_row(
    *,
    dataset_key: str,
    package_id: str,
    resource_id: str,
    effective_date: str,
    data_role: str,
    territory_scope: str,
    license_id: str,
    attribution: str,
    col_map: dict[str, int],
    row_index: int,
    cells: list[str],
) -> NormalizedRowResult:
    """Normaliza una fila de forma determinista y conservadora sin inventar atributos clinicos."""
    str_cells = [unicodedata.normalize("NFC", str(c or "")) for c in cells]
    if not any(c.strip() for c in str_cells):
        return NormalizedRowResult(
            row_index=row_index,
            status="empty_row",
            reason_code="empty_row",
            product_candidate=None,
            listing_record=None,
        )

    def get_cell(col_key: str) -> str | None:
        idx = col_map.get(col_key)
        if idx is None or idx >= len(str_cells):
            return None
        val = str_cells[idx].strip()
        return val if val != "" else None

    row_hash = hashlib.sha256("\x1f".join(str_cells).encode("utf-8")).hexdigest()

    if dataset_key == "entidades":
        ext_code_raw = get_cell("ALFABETA")
        ext_code = ext_code_raw
        ing_raw = get_cell("PRINCIPIO ACTIVO")
        brand_raw = get_cell("MARCA COMERCIAL")
        pres_raw = get_cell("PRESENTACION")
        lab_raw = get_cell("LABORATORIO")
        price_raw = get_cell("PVP_PAMI")
        cov_raw = get_cell("COBERTURA")
        importe_afiliado_raw = get_cell("IMPORTE AFILIADO")
        copay_raw = None
    elif dataset_key == "afiliados":
        ext_code_raw = None
        ext_code = None
        ing_raw = get_cell("DROGA")
        brand_raw = get_cell("MARCA")
        pres_raw = get_cell("PRESENTACION")
        lab_raw = get_cell("LABORATORIO")
        price_raw = None
        cov_raw = get_cell("COBERTURA")
        copay_raw = get_cell("COPAGO")
        importe_afiliado_raw = None
    else:
        raise PamiNormalizationError(f"Dataset no soportado en normalizador: {dataset_key!r}")

    if not ing_raw or not brand_raw or not pres_raw or not lab_raw:
        return NormalizedRowResult(
            row_index=row_index,
            status="quarantined",
            reason_code="missing_required_attributes",
            product_candidate=None,
            listing_record=None,
        )

    if dataset_key == "entidades" and not ext_code:
        return NormalizedRowResult(
            row_index=row_index,
            status="quarantined",
            reason_code="missing_external_code",
            product_candidate=None,
            listing_record=None,
        )

    price_dec: Decimal | None = None
    if dataset_key == "entidades":
        ok_p, p_val, p_err = parse_decimal_unambiguous(price_raw)
        if not ok_p or p_val is None:
            return NormalizedRowResult(
                row_index=row_index,
                status="quarantined",
                reason_code=f"invalid_price:{p_err or 'invalid'}",
                product_candidate=None,
                listing_record=None,
            )
        price_dec = p_val

    ok_c, cov_dec, c_err = parse_coverage_pct(cov_raw)
    if not ok_c or cov_dec is None:
        return NormalizedRowResult(
            row_index=row_index,
            status="quarantined",
            reason_code=f"invalid_coverage:{c_err or 'invalid'}",
            product_candidate=None,
            listing_record=None,
        )

    copay_dec: Decimal | None = None
    if dataset_key == "afiliados":
        ok_cop, cop_val, cop_err = parse_decimal_unambiguous(copay_raw)
        if not ok_cop or cop_val is None:
            return NormalizedRowResult(
                row_index=row_index,
                status="quarantined",
                reason_code=f"invalid_copay:{cop_err or 'invalid'}",
                product_candidate=None,
                listing_record=None,
            )
        copay_dec = cop_val

    ing_norm = normalize_text_conservative(ing_raw)
    brand_norm = normalize_text_conservative(brand_raw)
    pres_norm = normalize_text_conservative(pres_raw)
    lab_norm = normalize_text_conservative(lab_raw)

    identity_key, identity_strategy = build_deterministic_identity(
        dataset_key=dataset_key,
        effective_date=effective_date,
        external_code=ext_code,
        ingredient_norm=ing_norm,
        brand_norm=brand_norm,
        presentation_norm=pres_norm,
        laboratory_norm=lab_norm,
    )

    candidate = CandidateMedicinalProduct(
        external_code=ext_code,
        external_code_raw=ext_code_raw,
        active_ingredient_raw=ing_raw,
        active_ingredient_normalized=ing_norm,
        brand_name_raw=brand_raw,
        brand_name_normalized=brand_norm,
        laboratory_name_raw=lab_raw,
        laboratory_name_normalized=lab_norm,
        presentation_raw=pres_raw,
        presentation_normalized=pres_norm,
    )

    ing_col = "PRINCIPIO ACTIVO" if dataset_key == "entidades" else "DROGA"
    brand_col = "MARCA COMERCIAL" if dataset_key == "entidades" else "MARCA"

    traces: dict[str, FieldProvenance] = {
        "active_ingredient": FieldProvenance(
            ing_raw, ing_norm, dataset_key, ing_col, effective_date,
            package_id, resource_id, row_index, row_hash, "source-reported",
        ),
        "brand_name": FieldProvenance(
            brand_raw, brand_norm, dataset_key, brand_col, effective_date,
            package_id, resource_id, row_index, row_hash, "source-reported",
        ),
        "presentation": FieldProvenance(
            pres_raw, pres_norm, dataset_key, "PRESENTACION", effective_date,
            package_id, resource_id, row_index, row_hash, "source-reported",
        ),
        "laboratory_name": FieldProvenance(
            lab_raw, lab_norm, dataset_key, "LABORATORIO", effective_date,
            package_id, resource_id, row_index, row_hash, "source-reported",
        ),
        "coverage_pct": FieldProvenance(
            cov_raw, str(cov_dec) if cov_dec is not None else None, dataset_key, "COBERTURA", effective_date,
            package_id, resource_id, row_index, row_hash, "source-reported",
        ),
    }

    if dataset_key == "entidades":
        traces["external_code"] = FieldProvenance(
            ext_code_raw, ext_code, dataset_key, "ALFABETA", effective_date,
            package_id, resource_id, row_index, row_hash, "source-reported",
        )
        traces["price_amount"] = FieldProvenance(
            price_raw, str(price_dec) if price_dec is not None else None, dataset_key, "PVP_PAMI", effective_date,
            package_id, resource_id, row_index, row_hash, "source-reported",
        )
        traces["importe_afiliado_raw"] = FieldProvenance(
            importe_afiliado_raw, None, dataset_key, "IMPORTE AFILIADO", effective_date,
            package_id, resource_id, row_index, row_hash, "unverified",
        )
    else:
        traces["copay_amount"] = FieldProvenance(
            copay_raw, str(copay_dec) if copay_dec is not None else None, dataset_key, "COPAGO", effective_date,
            package_id, resource_id, row_index, row_hash, "source-reported",
        )

    listing = PamiListingRecord(
        dataset_key=dataset_key,
        package_id=package_id,
        resource_id=resource_id,
        effective_date=effective_date,
        data_role=data_role,
        territory_scope=territory_scope,
        license_id=license_id,
        attribution=attribution,
        identity_key=identity_key,
        identity_strategy=identity_strategy,
        source_row_index=row_index,
        raw_row_hash=row_hash,
        price_amount=price_dec,
        price_raw=price_raw,
        coverage_pct=cov_dec,
        coverage_raw=cov_raw,
        copay_amount=copay_dec,
        copay_raw=copay_raw,
        importe_afiliado_raw=importe_afiliado_raw,
        importe_afiliado_semantic_status="unverified",
        field_traces=traces,
    )

    return NormalizedRowResult(
        row_index=row_index,
        status="accepted",
        reason_code=None,
        product_candidate=candidate,
        listing_record=listing,
    )
