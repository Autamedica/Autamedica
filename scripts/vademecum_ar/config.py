"""Configuracion y constantes verificadas para la ingestion efimera PAMI."""

from __future__ import annotations

from dataclasses import dataclass

ADAPTER_VERSION = "0.3.0-prompt4-strict-https"
CKAN_API_BASE_URL = "https://datos.pami.org.ar/api/3/action"
ALLOWED_PAMI_HOST = "datos.pami.org.ar"
ALLOWED_SCHEMES = frozenset({"https"})
MAX_REDIRECT_HOPS = 5
MAX_DOWNLOAD_BYTES = 25 * 1024 * 1024

CANONICAL_CC_BY_40_ID = "CC-BY-4.0"
CANONICAL_CC_BY_40_TITLE = "Creative Commons Attribution 4.0"
ACCEPTED_CC_BY_40_IDS = frozenset({"CC-BY-4.0", "CC BY 4.0", "CC-BY"})
ACCEPTED_CC_BY_40_TITLES = frozenset({
    "creative commons attribution 4.0",
    "creative commons attribution 4.0 international",
})

PAMI_ATTRIBUTION_TEXT = (
    "Fuente: PAMI (Instituto Nacional de Servicios Sociales para Jubilados y Pensionados) "
    "- Datos Abiertos (datos.pami.org.ar). Licencia: Creative Commons Atribucion 4.0 "
    "Internacional (CC BY 4.0). La inclusion en listados de PAMI no implica aprobacion "
    "sanitaria ANMAT, condicion de venta ni disponibilidad comercial universal."
)
DEFAULT_USER_AGENT = "AutaMedica-PamiIngestDryRun/0.3 (+https://autamedica.com)"
DEFAULT_TIMEOUT_SECONDS = 25.0
MAX_TRANSIENT_RETRIES = 2
BACKOFF_BASE_SECONDS = 0.5


@dataclass(frozen=True)
class PamiDatasetSpec:
    """Especificacion oficial de un paquete CKAN de PAMI."""

    dataset_key: str
    package_id: str
    expected_title: str
    required_format: str
    data_role: str
    territory_scope: str = "AR"


DATASET_SPECS: dict[str, PamiDatasetSpec] = {
    "entidades": PamiDatasetSpec(
        dataset_key="entidades",
        package_id="medicamentos-para-entidades",
        expected_title="Listado de precios de medicamentos para entidades",
        required_format="CSV",
        data_role="listado_entidades_raw",
    ),
    "afiliados": PamiDatasetSpec(
        dataset_key="afiliados",
        package_id="medicamentos-para-afiliados",
        expected_title="Listado de precios de medicamentos para afiliados",
        required_format="XLSX",
        data_role="listado_afiliados_raw",
    ),
}
