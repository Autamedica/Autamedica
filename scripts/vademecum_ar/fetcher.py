"""Descarga efimera HTTPS, validacion de firma/tamaño e informe estructural raw de ingestion."""

from __future__ import annotations

from collections import Counter
from contextlib import contextmanager
import csv
from dataclasses import dataclass, field
from datetime import date
import hashlib
from pathlib import Path
import re
import shutil
import tempfile
from typing import Iterator
import unicodedata
import xml.etree.ElementTree as ET
import zipfile

from .ckan_client import PamiIngestionError, fetch_url_bytes
from .config import DEFAULT_TIMEOUT_SECONDS, DEFAULT_USER_AGENT, MAX_DOWNLOAD_BYTES

ALLOWED_CSV_MIME_TYPES = frozenset({
    "text/csv",
    "application/csv",
    "text/comma-separated-values",
})
REQUIRED_XLSX_MIME_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
MAX_XLSX_SHEET_BYTES = 25 * 1024 * 1024
MAX_XLSX_SHARED_STRINGS = 250_000
_PVP_HEADER_RE = re.compile(r"^PVP\s+PAMI\s+AL\b", re.IGNORECASE)
_WS_RE = re.compile(r"\s+")

ENTIDADES_REQUIRED_RAW_HEADERS = (
    "ALFABETA",
    "PRINCIPIO ACTIVO",
    "MARCA COMERCIAL",
    "PRESENTACION",
    "LABORATORIO",
    "COBERTURA",
    "IMPORTE AFILIADO",
)

AFILIADOS_REQUIRED_RAW_HEADERS = (
    "DROGA",
    "MARCA",
    "PRESENTACION",
    "LABORATORIO",
    "COBERTURA",
    "COPAGO",
)


@dataclass
class EphemeralArtifactSummary:
    """Resumen de metadatos de un archivo descargado en contexto temporal efimero."""

    requested_url: str
    final_url: str
    http_status: int
    content_type: str | None
    content_length_header: str | None
    etag: str | None
    last_modified: str | None
    byte_size: int
    sha256: str
    signature_ok: bool
    temp_file_path: str = ""
    temp_dir_removed: bool = False


@dataclass(frozen=True)
class RawRowIngestionOutcome:
    """Resultado estructural de una fila cruda sin normalizacion semantica ni matching."""

    row_index: int
    status: str  # "accepted_raw" | "quarantined_raw" | "empty_row"
    reason_code: str | None
    raw_fields: dict[str, str | None]
    raw_row_hash: str
    unverified_semantic_columns: dict[str, dict[str, str | None]] = field(default_factory=dict)


@dataclass(frozen=True)
class StructuralIngestionReport:
    """Informe estructural de ingestion (sin normalizacion semantica, DDI ni equivalencias)."""

    dataset_key: str
    effective_date: str
    parser_mode: str
    headers_count: int
    total_rows_read: int
    empty_rows_count: int
    accepted_raw_count: int
    quarantined_raw_count: int
    raw_duplicate_hash_count: int
    quarantine_reasons: dict[str, int] = field(default_factory=dict)
    reconciled_ok: bool = False

    def to_dict(self) -> dict[str, object]:
        return {
            "dataset_key": self.dataset_key,
            "effective_date": self.effective_date,
            "parser_mode": self.parser_mode,
            "headers_count": self.headers_count,
            "total_rows_read": self.total_rows_read,
            "empty_rows_count": self.empty_rows_count,
            "accepted_raw_count": self.accepted_raw_count,
            "quarantined_raw_count": self.quarantined_raw_count,
            "raw_duplicate_hash_count": self.raw_duplicate_hash_count,
            "quarantine_reasons": dict(sorted(self.quarantine_reasons.items())),
            "reconciled_ok": self.reconciled_ok,
        }


def _extract_media_type(content_type_header: str | None) -> str:
    if not content_type_header:
        return ""
    return content_type_header.split(";", 1)[0].strip().lower()


def _validate_http_response_headers(
    *,
    expected_format: str,
    status_code: int,
    content_type_header: str | None,
    content_length_header: str | None,
    actual_byte_size: int,
    final_url: str,
    max_bytes: int = MAX_DOWNLOAD_BYTES,
) -> None:
    if status_code != 200:
        raise PamiIngestionError(
            f"Se exigia HTTP 200 en {final_url}, recibido {status_code}"
        )
    if actual_byte_size > max_bytes:
        raise PamiIngestionError(
            f"Tamano descargado ({actual_byte_size}) excede limite ({max_bytes} bytes) en {final_url}"
        )

    if content_length_header is not None and content_length_header.strip() != "":
        try:
            declared_len = int(content_length_header.strip())
        except ValueError as exc:
            raise PamiIngestionError(
                f"Cabecera Content-Length invalida ({content_length_header!r}) en {final_url}"
            ) from exc
        if declared_len != actual_byte_size:
            raise PamiIngestionError(
                f"Content-Length ({declared_len}) no coincide con bytes descargados ({actual_byte_size}) en {final_url}"
            )

    media_type = _extract_media_type(content_type_header)
    fmt = expected_format.upper()

    if fmt == "CSV":
        if media_type not in ALLOWED_CSV_MIME_TYPES:
            raise PamiIngestionError(
                f"Content-Type no compatible con CSV ({content_type_header!r}) en {final_url}"
            )
    elif fmt == "XLSX":
        if media_type != REQUIRED_XLSX_MIME_TYPE:
            raise PamiIngestionError(
                f"Content-Type invalido para XLSX ({content_type_header!r}); se exige {REQUIRED_XLSX_MIME_TYPE}"
            )
    else:
        raise PamiIngestionError(f"Formato no soportado: {expected_format!r}")


def _verify_basic_signature(expected_format: str, file_path: Path) -> bool:
    """Verifica firma minima del contenedor sin normalizar contenido farmacologico."""
    fmt = expected_format.upper()
    size = file_path.stat().st_size
    if size <= 0:
        return False

    with file_path.open("rb") as fh:
        head = fh.read(1024)

    if fmt == "CSV":
        lowered = head.lstrip().lower()
        error_markers = (
            b"bad gateway",
            b"gateway timeout",
            b"service unavailable",
            b"internal server error",
            b"access denied",
            b"page not found",
            b"not found",
            b"unauthorized",
            b"forbidden",
            b"request rejected",
            b"temporarily unavailable",
            b"servicio no disponible",
            b"acceso denegado",
            b"pagina no encontrada",
        )
        if (
            lowered.startswith(b"<!doctype")
            or lowered.startswith(b"<html")
            or lowered.startswith(b"<?xml")
            or lowered.startswith(b"{")
            or lowered.startswith(b"[")
            or lowered.startswith(b"error")
            or b"<html" in lowered
            or b"<body" in lowered
            or any(marker in lowered for marker in error_markers)
        ):
            return False
        if b"\x00" in head:
            return False
        try:
            head.decode("utf-8-sig")
        except UnicodeDecodeError:
            try:
                head.decode("latin-1")
            except UnicodeDecodeError:
                return False
        return True

    if fmt == "XLSX":
        if not head.startswith(b"PK\x03\x04"):
            return False
        if not zipfile.is_zipfile(file_path):
            return False
        with zipfile.ZipFile(file_path, "r") as zf:
            names = set(zf.namelist())
            return "[Content_Types].xml" in names and any(
                n.startswith("xl/") for n in names
            )

    return False


@contextmanager
def inspect_ephemeral_download(
    url: str,
    expected_format: str,
    *,
    timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
    user_agent: str = DEFAULT_USER_AGENT,
    max_bytes: int = MAX_DOWNLOAD_BYTES,
) -> Iterator[EphemeralArtifactSummary]:
    """Descarga en un directorio temporal fuera del repo, lo elimina en finally y verifica la eliminacion real."""
    temp_root = Path(tempfile.mkdtemp(prefix="autamedica_pami_dryrun_"))
    temp_file = temp_root / f"resource_probe.{expected_format.lower()}"
    summary: EphemeralArtifactSummary | None = None

    try:
        http_res = fetch_url_bytes(
            url,
            accept="*/*",
            timeout_seconds=timeout_seconds,
            user_agent=user_agent,
            max_bytes=max_bytes,
        )
        temp_file.write_bytes(http_res.body_bytes)
        actual_bytes = temp_file.stat().st_size

        _validate_http_response_headers(
            expected_format=expected_format,
            status_code=http_res.status_code,
            content_type_header=http_res.headers.get("content-type"),
            content_length_header=http_res.headers.get("content-length"),
            actual_byte_size=actual_bytes,
            final_url=http_res.final_url,
            max_bytes=max_bytes,
        )

        hasher = hashlib.sha256()
        with temp_file.open("rb") as fh:
            for chunk in iter(lambda: fh.read(65536), b""):
                hasher.update(chunk)

        sig_ok = _verify_basic_signature(expected_format, temp_file)
        if not sig_ok:
            raise PamiIngestionError(
                f"Firma/estructura basica invalida para formato {expected_format} en {http_res.final_url}"
            )

        summary = EphemeralArtifactSummary(
            requested_url=http_res.requested_url,
            final_url=http_res.final_url,
            http_status=http_res.status_code,
            content_type=http_res.headers.get("content-type"),
            content_length_header=http_res.headers.get("content-length"),
            etag=http_res.headers.get("etag"),
            last_modified=http_res.headers.get("last-modified"),
            byte_size=actual_bytes,
            sha256=hasher.hexdigest(),
            signature_ok=True,
            temp_file_path=str(temp_file),
            temp_dir_removed=False,
        )
        yield summary
    finally:
        shutil.rmtree(temp_root, ignore_errors=True)
        removed_ok = not temp_root.exists()
        if not removed_ok:
            raise PamiIngestionError(
                "No se pudo eliminar el directorio temporal efimero tras la verificacion"
            )
        if summary is not None:
            summary.temp_file_path = ""
            summary.temp_dir_removed = True


def _canonical_header_key(raw_header: str | None) -> str:
    cleaned = _WS_RE.sub(" ", unicodedata.normalize("NFC", str(raw_header or ""))).strip()
    if _PVP_HEADER_RE.match(cleaned):
        return "PVP_PAMI"
    return cleaned.upper()


def _decode_csv_raw_bytes(raw_bytes: bytes) -> tuple[str, str]:
    if not raw_bytes:
        raise PamiIngestionError("Archivo CSV vacio (0 bytes)")
    try:
        return raw_bytes.decode("utf-8-sig"), "utf-8-sig"
    except UnicodeDecodeError:
        try:
            return raw_bytes.decode("latin-1"), "latin-1"
        except UnicodeDecodeError as exc:
            raise PamiIngestionError(
                f"Error de encoding en CSV (ni UTF-8-SIG ni Latin-1 validos): {exc}"
            ) from exc


def _read_raw_csv_rows(raw_bytes: bytes) -> tuple[list[str], list[list[str]], str]:
    text, encoding_used = _decode_csv_raw_bytes(raw_bytes)
    lines = text.splitlines()
    if not lines:
        raise PamiIngestionError("CSV sin lineas de encabezado ni datos")
    sample = "\n".join(lines[:10])
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=";,|\t")
        delimiter = dialect.delimiter
    except csv.Error:
        delimiter = ";" if sample.count(";") >= sample.count(",") else ","
    parsed_rows = list(csv.reader(lines, delimiter=delimiter))
    if not parsed_rows:
        raise PamiIngestionError("CSV sin filas parseables")
    return parsed_rows[0], parsed_rows[1:], f"raw_csv({encoding_used},sep={delimiter!r})"


def _read_raw_xlsx_rows(file_path: Path) -> tuple[list[str], list[list[str]], str]:
    if not zipfile.is_zipfile(file_path):
        raise PamiIngestionError("Archivo XLSX no es un contenedor ZIP valido")
    with zipfile.ZipFile(file_path, "r") as zf:
        names = set(zf.namelist())
        if "[Content_Types].xml" not in names or not any(n.startswith("xl/") for n in names):
            raise PamiIngestionError("Contenedor XLSX sin estructura OOXML minima")
        sheet_candidates = sorted(
            n for n in names if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")
        )
        if not sheet_candidates:
            raise PamiIngestionError("Contenedor XLSX sin hojas (xl/worksheets/sheet*.xml)")
        ws_name = "xl/worksheets/sheet1.xml" if "xl/worksheets/sheet1.xml" in names else sheet_candidates[0]
        ws_info = zf.getinfo(ws_name)
        if ws_info.file_size > MAX_XLSX_SHEET_BYTES:
            raise PamiIngestionError(
                f"Hoja XLSX excede limite seguro de tamano ({ws_info.file_size} > {MAX_XLSX_SHEET_BYTES})"
            )
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in names:
            ss_info = zf.getinfo("xl/sharedStrings.xml")
            if ss_info.file_size > MAX_XLSX_SHEET_BYTES:
                raise PamiIngestionError("sharedStrings.xml excede limite seguro de tamano")
            ss_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in ss_root.iter():
                if si.tag.endswith("si"):
                    if len(shared_strings) >= MAX_XLSX_SHARED_STRINGS:
                        raise PamiIngestionError("sharedStrings.xml excede limite maximo de cadenas")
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
        raise PamiIngestionError("Hoja XLSX vacia sin filas")
    return rows_cells[0], rows_cells[1:], "raw_zip_xml_ooxml_bounded"


def _validate_raw_headers(dataset_key: str, headers: list[str]) -> dict[str, tuple[int, str]]:
    header_map: dict[str, tuple[int, str]] = {}
    for idx, h in enumerate(headers):
        key = _canonical_header_key(h)
        if key and key not in header_map:
            header_map[key] = (idx, str(h or ""))

    if dataset_key == "entidades":
        required = list(ENTIDADES_REQUIRED_RAW_HEADERS) + ["PVP_PAMI"]
    elif dataset_key == "afiliados":
        required = list(AFILIADOS_REQUIRED_RAW_HEADERS)
    else:
        raise PamiIngestionError(f"Dataset no soportado en ingestion: {dataset_key!r}")

    missing = [col for col in required if col not in header_map]
    if missing:
        raise PamiIngestionError(
            f"Cambio estructural incompatible en {dataset_key}: faltan columnas {missing}"
        )
    return header_map


def run_ephemeral_structural_ingestion(
    *,
    dataset_key: str,
    expected_format: str,
    effective_date: str,
    raw_bytes: bytes,
    temp_file_path: Path,
) -> tuple[StructuralIngestionReport, list[RawRowIngestionOutcome]]:
    """Inspecciona y reconcilia filas crudas sin normalizacion semantica ni matching."""
    try:
        parsed_date = date.fromisoformat(effective_date)
    except ValueError as exc:
        raise PamiIngestionError(f"Fecha de vigencia invalida ({effective_date!r}): {exc}") from exc
    if parsed_date.year < 2015 or parsed_date.year > 2100:
        raise PamiIngestionError(f"Fecha de vigencia fuera de rango ({effective_date!r})")

    fmt = expected_format.upper()
    if fmt == "CSV":
        headers, data_rows, parser_mode = _read_raw_csv_rows(raw_bytes)
    elif fmt == "XLSX":
        headers, data_rows, parser_mode = _read_raw_xlsx_rows(temp_file_path)
    else:
        raise PamiIngestionError(f"Formato no soportado en ingestion: {expected_format!r}")

    header_map = _validate_raw_headers(dataset_key, headers)

    empty_count = 0
    reason_counter: Counter[str] = Counter()
    accepted_outcomes: list[RawRowIngestionOutcome] = []
    seen_hashes: set[str] = set()
    dup_hash_count = 0

    for row_idx, cells in enumerate(data_rows, start=2):
        raw_cells = [unicodedata.normalize("NFC", str(c or "")) for c in cells]
        if not any(c.strip() for c in raw_cells):
            empty_count += 1
            continue

        def raw_col(col_key: str) -> str | None:
            entry = header_map.get(col_key)
            if entry is None or entry[0] >= len(raw_cells):
                return None
            return raw_cells[entry[0]]

        raw_hash = hashlib.sha256("\x1f".join(raw_cells).encode("utf-8")).hexdigest()

        raw_fields: dict[str, str | None] = {}
        for col_key, (_c_idx, orig_name) in header_map.items():
            raw_fields[orig_name] = raw_col(col_key)

        unverified_cols: dict[str, dict[str, str | None]] = {}
        if dataset_key == "entidades":
            imp_afiliado = raw_col("IMPORTE AFILIADO")
            if imp_afiliado is not None and imp_afiliado.strip() != "":
                unverified_cols["IMPORTE AFILIADO"] = {
                    "raw_value": imp_afiliado,
                    "source_column": header_map["IMPORTE AFILIADO"][1],
                    "semantic_status": "unverified",
                }
            required_present = all(
                (raw_col(k) or "").strip() != ""
                for k in ("ALFABETA", "PRINCIPIO ACTIVO", "MARCA COMERCIAL", "PRESENTACION", "LABORATORIO", "PVP_PAMI", "COBERTURA")
            )
        else:
            required_present = all(
                (raw_col(k) or "").strip() != ""
                for k in ("DROGA", "MARCA", "PRESENTACION", "LABORATORIO", "COBERTURA", "COPAGO")
            )

        if not required_present:
            reason_counter["missing_required_raw_field"] += 1
            continue

        if raw_hash in seen_hashes:
            dup_hash_count += 1
            reason_counter["duplicate_raw_row_hash"] += 1
            continue

        seen_hashes.add(raw_hash)
        accepted_outcomes.append(
            RawRowIngestionOutcome(
                row_index=row_idx,
                status="accepted_raw",
                reason_code=None,
                raw_fields=raw_fields,
                raw_row_hash=raw_hash,
                unverified_semantic_columns=unverified_cols,
            )
        )

    total_read = len(data_rows)
    quarantined_total = sum(reason_counter.values())
    reconciled = total_read == (len(accepted_outcomes) + quarantined_total + empty_count)
    if not reconciled:
        raise PamiIngestionError(
            f"Fallo de reconciliacion estructural en {dataset_key}: leidas={total_read}, "
            f"aceptadas={len(accepted_outcomes)}, cuarentena={quarantined_total}, vacias={empty_count}"
        )

    report = StructuralIngestionReport(
        dataset_key=dataset_key,
        effective_date=effective_date,
        parser_mode=parser_mode,
        headers_count=len(headers),
        total_rows_read=total_read,
        empty_rows_count=empty_count,
        accepted_raw_count=len(accepted_outcomes),
        quarantined_raw_count=quarantined_total,
        raw_duplicate_hash_count=dup_hash_count,
        quarantine_reasons=dict(reason_counter),
        reconciled_ok=True,
    )
    return report, accepted_outcomes
