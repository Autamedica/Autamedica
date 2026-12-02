"""Validacion estricta de licencia CC BY 4.0, seleccion de recurso y fecha de vigencia."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
import re
from typing import Any

from .ckan_client import PamiIngestionError, normalize_pami_https_url, validate_pami_https_url
from .config import (
    ACCEPTED_CC_BY_40_IDS,
    ACCEPTED_CC_BY_40_TITLES,
    CANONICAL_CC_BY_40_ID,
    CANONICAL_CC_BY_40_TITLE,
    PamiDatasetSpec,
)

_VIGENCIA_RE = re.compile(
    r"Fecha\s+de\s+vigencia\s*:\s*(\d{2})/(\d{2})/(\d{4})",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class SelectedPamiResource:
    """Recurso seleccionado de forma univoca dentro de un paquete CKAN."""

    resource_id: str
    name: str
    format_normalized: str
    raw_url: str
    https_url: str
    description: str
    effective_date_iso: str
    effective_date_raw: str
    last_modified: str | None


def normalize_license_id(raw_id: str) -> str:
    """Normaliza espacios y guiones en mayusculas para verificar identificadores CC BY 4.0."""
    return re.sub(r"[\s_-]+", "-", raw_id.strip().upper())


def validate_cc_by_40_license(raw_id: str, raw_title: str) -> tuple[str, str]:
    """Exige license_id reconocido como CC BY 4.0 y titulo canonico."""
    norm_id = normalize_license_id(raw_id)
    norm_title = re.sub(r"\s+", " ", raw_title.strip()).lower()

    if not norm_id or norm_id not in ACCEPTED_CC_BY_40_IDS:
        raise PamiIngestionError(
            f"Licencia no acreditada: license_id={raw_id!r} no corresponde a CC-BY-4.0"
        )

    if not norm_title or norm_title not in ACCEPTED_CC_BY_40_TITLES:
        raise PamiIngestionError(
            f"Titulo de licencia ausente o incompatible con CC-BY-4.0: {raw_title!r}"
        )

    return CANONICAL_CC_BY_40_ID, CANONICAL_CC_BY_40_TITLE


def extract_effective_date(description: str) -> tuple[str, str]:
    """Extrae estrictamente 'Fecha de vigencia: dd/mm/yyyy' sin inferencias."""
    if not description:
        raise PamiIngestionError("Descripcion de recurso vacia; falta 'Fecha de vigencia: dd/mm/yyyy'")
    matches = _VIGENCIA_RE.findall(description)
    if len(matches) == 0:
        raise PamiIngestionError(
            "No se encontro el patron 'Fecha de vigencia: dd/mm/yyyy' en la descripcion del recurso"
        )
    if len(matches) > 1:
        raise PamiIngestionError(
            f"Se encontraron {len(matches)} fechas de vigencia ambiguas en la descripcion del recurso"
        )
    day_s, month_s, year_s = matches[0]
    try:
        parsed = date(int(year_s), int(month_s), int(day_s))
    except ValueError as exc:
        raise PamiIngestionError(
            f"Fecha de vigencia invalida ({day_s}/{month_s}/{year_s}): {exc}"
        ) from exc
    return parsed.isoformat(), f"{day_s}/{month_s}/{year_s}"


def validate_package_and_select_resource(
    spec: PamiDatasetSpec,
    package_result: dict[str, Any],
) -> tuple[dict[str, Any], SelectedPamiResource]:
    """Valida paquete, licencia CC BY 4.0 y selecciona un unico recurso del formato exigido."""
    pkg_name = str(package_result.get("name") or "").strip()
    pkg_id = str(package_result.get("id") or "").strip()
    if pkg_name != spec.package_id or not pkg_id:
        raise PamiIngestionError(
            f"Slug/id de paquete inesperado: name={pkg_name!r}, id={pkg_id!r}, slug_esperado={spec.package_id!r}"
        )

    title = str(package_result.get("title") or "").strip()
    normalized_title = re.sub(r"\s+", " ", title).casefold()
    normalized_expected_title = re.sub(r"\s+", " ", spec.expected_title).casefold()
    if not title or normalized_title != normalized_expected_title:
        raise PamiIngestionError(
            f"Titulo de paquete {title!r} no coincide exactamente con el esperado {spec.expected_title!r}"
        )

    raw_license_id = str(package_result.get("license_id") or "")
    raw_license_title = str(package_result.get("license_title") or "")
    validated_license_id, validated_license_title = validate_cc_by_40_license(
        raw_license_id,
        raw_license_title,
    )

    resources = package_result.get("resources")
    if not isinstance(resources, list) or not resources:
        raise PamiIngestionError(f"Paquete {spec.package_id} sin recursos disponibles")

    target_fmt = spec.required_format.upper()
    format_resources = [
        res for res in resources
        if isinstance(res, dict)
        and str(res.get("format") or "").strip().upper() == target_fmt
    ]
    if len(format_resources) != 1:
        raise PamiIngestionError(
            f"Se esperaba exactamente 1 recurso declarado {target_fmt} en {spec.package_id}; hallados={len(format_resources)}"
        )

    res = format_resources[0]
    fmt = str(res.get("format") or "").strip().upper()
    raw_url = str(res.get("url") or "").strip()
    if not raw_url:
        raise PamiIngestionError(f"Recurso {fmt} sin URL en paquete {spec.package_id}")
    https_url = validate_pami_https_url(normalize_pami_https_url(raw_url))

    desc = str(res.get("description") or "").strip()
    iso_date, raw_date = extract_effective_date(desc)
    res_id = str(res.get("id") or "").strip()
    if not res_id:
        raise PamiIngestionError(f"Recurso {fmt} sin id en paquete {spec.package_id}")

    selected = SelectedPamiResource(
        resource_id=res_id,
        name=str(res.get("name") or "").strip(),
        format_normalized=fmt,
        raw_url=raw_url,
        https_url=https_url,
        description=desc,
        effective_date_iso=iso_date,
        effective_date_raw=raw_date,
        last_modified=(str(res.get("last_modified")).strip() if res.get("last_modified") else None),
    )

    pkg_meta = {
        "package_id": pkg_id,
        "package_name": pkg_name,
        "title": title,
        "license_id": validated_license_id,
        "license_title": validated_license_title,
        "metadata_modified": package_result.get("metadata_modified"),
    }
    return pkg_meta, selected
