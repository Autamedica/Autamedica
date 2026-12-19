"""Controles de calidad, cuarentena y reconciliacion determinista para PAMI (Prompt 5)."""

from __future__ import annotations

from collections import Counter
import csv
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Any
import xml.etree.ElementTree as ET
import zipfile

from .catalog_model import (
    BrandCoverageReport,
    build_catalog_product_from_listing,
    measure_brand_coverage,
)
from .normalizer import (
    PamiListingRecord,
    PamiNormalizationError,
    normalize_dataset_row,
    validate_headers_for_dataset,
)

MAX_XLSX_SHEET_BYTES = 25 * 1024 * 1024
MAX_XLSX_SHARED_STRINGS = 250_000


@dataclass
class QualityAuditSummary:
    """Resumen agregado y reconciliado de calidad (sin filas ni datos sensibles)."""

    dataset_key: str
    effective_date: str
    parser_mode: str
    headers_count: int
    total_rows_read: int
    empty_rows_count: int
    accepted_count: int
    quarantined_count: int
    exact_duplicate_identity_count: int
    conflicting_duplicate_identity_count: int
    zero_price_observed_count: int
    zero_copay_observed_count: int
    statistical_outlier_flags: int | None
    statistical_outlier_note: str
    quarantine_reasons: dict[str, int] = field(default_factory=dict)
    reconciled_ok: bool = False

    def to_dict(self) -> dict[str, Any]:
        return {
            "dataset_key": self.dataset_key,
            "effective_date": self.effective_date,
            "parser_mode": self.parser_mode,
            "headers_count": self.headers_count,
            "total_rows_read": self.total_rows_read,
            "empty_rows_count": self.empty_rows_count,
            "accepted_count": self.accepted_count,
            "quarantined_count": self.quarantined_count,
            "exact_duplicate_identity_count": self.exact_duplicate_identity_count,
            "conflicting_duplicate_identity_count": self.conflicting_duplicate_identity_count,
            "zero_price_observed_count": self.zero_price_observed_count,
            "zero_copay_observed_count": self.zero_copay_observed_count,
            "statistical_outlier_flags": self.statistical_outlier_flags,
            "statistical_outlier_note": self.statistical_outlier_note,
            "quarantine_reasons": dict(sorted(self.quarantine_reasons.items())),
            "reconciled_ok": self.reconciled_ok,
        }


def validate_effective_date_bounds(effective_date_iso: str) -> None:
    """Rechaza fechas de vigencia imposibles o fuera de rango razonable."""
    try:
        parsed = date.fromisoformat(effective_date_iso)
    except ValueError as exc:
        raise PamiNormalizationError(
            f"Fecha de vigencia ISO invalida ({effective_date_iso!r}): {exc}"
        ) from exc
    if parsed.year < 2015 or parsed.year > 2100:
        raise PamiNormalizationError(
            f"Fecha de vigencia fuera de rango permitido ({effective_date_iso!r})"
        )


def _decode_csv_bytes(raw_bytes: bytes) -> tuple[str, str]:
    if not raw_bytes:
        raise PamiNormalizationError("Archivo CSV vacio (0 bytes)")
    try:
        return raw_bytes.decode("utf-8-sig"), "utf-8-sig"
    except UnicodeDecodeError:
        try:
            return raw_bytes.decode("latin-1"), "latin-1"
        except UnicodeDecodeError as exc:
            raise PamiNormalizationError(
                f"Error de encoding en CSV (ni UTF-8-SIG ni Latin-1 validos): {exc}"
            ) from exc


def _extract_csv_rows(raw_bytes: bytes) -> tuple[list[str], list[list[str]], str]:
    text, encoding_used = _decode_csv_bytes(raw_bytes)
    lines = text.splitlines()
    if not lines:
        raise PamiNormalizationError("CSV sin lineas de encabezado ni datos")
    sample = "\n".join(lines[:10])
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=";,|\t")
        delimiter = dialect.delimiter
    except csv.Error:
        delimiter = ";" if sample.count(";") >= sample.count(",") else ","

    reader = csv.reader(lines, delimiter=delimiter)
    parsed_rows = list(reader)
    if not parsed_rows:
        raise PamiNormalizationError("CSV sin filas parseables")
    return parsed_rows[0], parsed_rows[1:], f"stdlib_csv({encoding_used},sep={delimiter!r})"


def _extract_xlsx_rows_stdlib(file_path: Path) -> tuple[list[str], list[list[str]], str]:
    """Parser OOXML seguro con biblioteca estandar y limites de tamano/elementos."""
    if not zipfile.is_zipfile(file_path):
        raise PamiNormalizationError("Archivo XLSX no es un contenedor ZIP valido")

    with zipfile.ZipFile(file_path, "r") as zf:
        names = set(zf.namelist())
        if "[Content_Types].xml" not in names or not any(
            n.startswith("xl/") for n in names
        ):
            raise PamiNormalizationError("Contenedor XLSX sin estructura OOXML minima")

        sheet_candidates = sorted(
            n for n in names if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")
        )
        if not sheet_candidates:
            raise PamiNormalizationError("Contenedor XLSX sin hojas de calculo (xl/worksheets/sheet*.xml)")

        ws_name = "xl/worksheets/sheet1.xml" if "xl/worksheets/sheet1.xml" in names else sheet_candidates[0]
        ws_info = zf.getinfo(ws_name)
        if ws_info.file_size > MAX_XLSX_SHEET_BYTES:
            raise PamiNormalizationError(
                f"Hoja XLSX excede limite seguro de tamano ({ws_info.file_size} > {MAX_XLSX_SHEET_BYTES})"
            )

        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in names:
            ss_info = zf.getinfo("xl/sharedStrings.xml")
            if ss_info.file_size > MAX_XLSX_SHEET_BYTES:
                raise PamiNormalizationError("sharedStrings.xml excede limite seguro de tamano")
            ss_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in ss_root.iter():
                if si.tag.endswith("si"):
                    if len(shared_strings) >= MAX_XLSX_SHARED_STRINGS:
                        raise PamiNormalizationError("sharedStrings.xml excede limite maximo de cadenas")
                    txt = "".join(t.text or "" for t in si.iter() if t.tag.endswith("t"))
                    shared_strings.append(txt)

        ws_root = ET.fromstring(zf.read(ws_name))
        rows_cells: list[list[str]] = []
        for row_el in ws_root.iter():
            if not row_el.tag.endswith("row"):
                continue
            vals: list[str] = []
            for c_el in row_el:
                if not c_el.tag.endswith("c"):
                    continue
                cell_type = c_el.attrib.get("t", "")
                val_str = ""
                for child in c_el:
                    if child.tag.endswith("v") and child.text is not None:
                        if cell_type == "s":
                            try:
                                s_idx = int(child.text)
                            except ValueError:
                                val_str = child.text
                            else:
                                val_str = shared_strings[s_idx] if 0 <= s_idx < len(shared_strings) else ""
                        else:
                            val_str = child.text
                    elif child.tag.endswith("is"):
                        val_str = "".join(t.text or "" for t in child.iter() if t.tag.endswith("t"))
                vals.append(val_str)
            rows_cells.append(vals)

    if not rows_cells:
        raise PamiNormalizationError("Hoja XLSX vacia sin filas")
    return rows_cells[0], rows_cells[1:], "stdlib_zip_xml_ooxml_bounded"


def run_prompt5_normalization_pipeline(
    *,
    dataset_key: str,
    expected_format: str,
    package_id: str,
    resource_id: str,
    effective_date: str,
    data_role: str,
    territory_scope: str,
    license_id: str,
    attribution: str,
    raw_bytes: bytes,
    temp_file_path: Path,
) -> tuple[QualityAuditSummary, list[PamiListingRecord]]:
    """Pipeline independiente de normalizacion y calidad P5 sobre bytes/archivo raw validados."""
    validate_effective_date_bounds(effective_date)

    fmt = expected_format.upper()
    if fmt == "CSV":
        headers, data_rows, parser_mode = _extract_csv_rows(raw_bytes)
    elif fmt == "XLSX":
        headers, data_rows, parser_mode = _extract_xlsx_rows_stdlib(temp_file_path)
    else:
        raise PamiNormalizationError(f"Formato no soportado en calidad/normalizacion: {expected_format!r}")

    col_map = validate_headers_for_dataset(dataset_key, headers)

    empty_count = 0
    reason_counter: Counter[str] = Counter()
    accepted_records: list[PamiListingRecord] = []
    seen_by_identity: dict[str, str] = {}
    exact_dup_count = 0
    conflict_dup_count = 0
    zero_price_count = 0
    zero_copay_count = 0

    for idx, row_cells in enumerate(data_rows, start=2):
        res = normalize_dataset_row(
            dataset_key=dataset_key,
            package_id=package_id,
            resource_id=resource_id,
            effective_date=effective_date,
            data_role=data_role,
            territory_scope=territory_scope,
            license_id=license_id,
            attribution=attribution,
            col_map=col_map,
            row_index=idx,
            cells=row_cells,
        )
        if res.status == "empty_row":
            empty_count += 1
            continue

        if res.status == "quarantined" or res.listing_record is None:
            code = res.reason_code or "quarantined_unspecified"
            reason_counter[code] += 1
            continue

        rec = res.listing_record
        fingerprint = (
            f"{rec.raw_row_hash}|{rec.price_amount}|{rec.coverage_pct}|{rec.copay_amount}|{rec.importe_afiliado_raw}"
        )
        prev_fp = seen_by_identity.get(rec.identity_key)
        if prev_fp is None:
            seen_by_identity[rec.identity_key] = fingerprint
            if rec.price_amount is not None and rec.price_amount == Decimal("0"):
                zero_price_count += 1
            if rec.copay_amount is not None and rec.copay_amount == Decimal("0"):
                zero_copay_count += 1
            accepted_records.append(rec)
        elif prev_fp == fingerprint:
            exact_dup_count += 1
            reason_counter["exact_duplicate_identity"] += 1
        else:
            conflict_dup_count += 1
            reason_counter["conflicting_duplicate_identity"] += 1

    total_read = len(data_rows)
    quarantined_total = sum(reason_counter.values())
    reconciled = total_read == (len(accepted_records) + quarantined_total + empty_count)
    if not reconciled:
        raise PamiNormalizationError(
            f"Fallo de reconciliacion en {dataset_key}: leidas={total_read}, "
            f"aceptadas={len(accepted_records)}, cuarentena={quarantined_total}, vacias={empty_count}"
        )

    summary = QualityAuditSummary(
        dataset_key=dataset_key,
        effective_date=effective_date,
        parser_mode=parser_mode,
        headers_count=len(headers),
        total_rows_read=total_read,
        empty_rows_count=empty_count,
        accepted_count=len(accepted_records),
        quarantined_count=quarantined_total,
        exact_duplicate_identity_count=exact_dup_count,
        conflicting_duplicate_identity_count=conflict_dup_count,
        zero_price_observed_count=zero_price_count,
        zero_copay_observed_count=zero_copay_count,
        statistical_outlier_flags=None,
        statistical_outlier_note="sin_metodologia_estadistica_documentada_no_calculado",
        quarantine_reasons=dict(reason_counter),
        reconciled_ok=True,
    )
    return summary, accepted_records


def run_ephemeral_quality_and_normalization(**kwargs: Any) -> tuple[QualityAuditSummary, list[PamiListingRecord]]:
    """Alias explicito del pipeline de normalizacion y calidad de Prompt 5."""
    return run_prompt5_normalization_pipeline(**kwargs)


def build_brand_coverage_report_from_listings(
    records: list[PamiListingRecord],
    *,
    dataset_key: str,
    effective_date: str,
    quality_summary: QualityAuditSummary | None = None,
) -> BrandCoverageReport:
    """Calcula reporte reproducible de cobertura de marcas AR sobre registros aceptados P5."""
    validate_effective_date_bounds(effective_date)
    total_input: int | None = None
    quarantined = 0
    empty_rows = 0
    missing_attrs_quarantined = 0

    if quality_summary is not None:
        if quality_summary.dataset_key != dataset_key:
            raise PamiNormalizationError(
                f"QualityAuditSummary pertenece a {quality_summary.dataset_key!r}, no a {dataset_key!r}."
            )
        if quality_summary.effective_date != effective_date:
            raise PamiNormalizationError(
                f"QualityAuditSummary pertenece a {quality_summary.effective_date!r}, no a {effective_date!r}."
            )
        total_input = quality_summary.total_rows_read
        quarantined = quality_summary.quarantined_count
        empty_rows = quality_summary.empty_rows_count
        missing_attrs_quarantined = quality_summary.quarantine_reasons.get(
            "missing_required_attributes", 0
        )

    products = [build_catalog_product_from_listing(rec) for rec in records]
    return measure_brand_coverage(
        products,
        dataset_key=dataset_key,
        effective_date=effective_date,
        total_records_input=total_input,
        quarantined_records=quarantined,
        empty_rows=empty_rows,
        missing_attributes_quarantined_count=missing_attrs_quarantined,
    )
