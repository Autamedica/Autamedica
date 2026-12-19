"""Registro de fuentes gratuitas/abiertas y su estado de habilitacion (Prompt 3)."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class SourceEligibilityRecord:
    """Estado documental de una fuente considerada para el catalogo AR."""

    source_id: str
    name: str
    url: str
    data_role: str
    access_mechanism: str
    license_and_territory: str
    update_cadence: str
    provided_fields: tuple[str, ...]
    limitations: tuple[str, ...]
    status: str  # "enabled" | "disabled_until_license" | "reference_only"


FREE_SOURCE_REGISTRY: tuple[SourceEligibilityRecord, ...] = (
    SourceEligibilityRecord(
        source_id="pami_entidades_ckan",
        name="PAMI - Medicamentos para Entidades",
        url="https://datos.pami.org.ar/dataset/medicamentos-para-entidades",
        data_role="precios_y_listado_entidades_ar",
        access_mechanism="CKAN package_show + descarga efimera CSV en datos.pami.org.ar",
        license_and_territory="CC BY 4.0 (atribucion y vigencia de recurso; alcance AR)",
        update_cadence="Mensual / dinamica por recurso CKAN",
        provided_fields=("ALFABETA", "PRINCIPIO ACTIVO", "MARCA COMERCIAL", "PRESENTACION", "LABORATORIO", "PVP_PAMI", "COBERTURA", "IMPORTE AFILIADO"),
        limitations=("No es catalogo nacional exhaustivo", "No acredita aprobacion ANMAT ni condicion de venta"),
        status="enabled",
    ),
    SourceEligibilityRecord(
        source_id="pami_afiliados_ckan",
        name="PAMI - Medicamentos para Afiliados",
        url="https://datos.pami.org.ar/dataset/medicamentos-para-afiliados",
        data_role="cobertura_y_copago_afiliados_ar",
        access_mechanism="CKAN package_show + descarga efimera XLSX en datos.pami.org.ar",
        license_and_territory="CC BY 4.0 (atribucion y vigencia de recurso; alcance AR)",
        update_cadence="Bimestral / dinamica por recurso CKAN",
        provided_fields=("DROGA", "MARCA", "PRESENTACION", "LABORATORIO", "COBERTURA", "COPAGO"),
        limitations=("price_amount es NULL en su esquema y no debe copiarse desde entidades", "No acredita aprobacion ANMAT"),
        status="enabled",
    ),
    SourceEligibilityRecord(
        source_id="anmat_vnm_rcp_ref",
        name="ANMAT / VNM y RCP (Referencia oficial)",
        url="https://www.anmat.gob.ar/Medicamentos/basedat.asp",
        data_role="identificacion_regulatoria_y_prospecto_referencia",
        access_mechanism="Consulta oficial / referencia documental (sin scraping masivo)",
        license_and_territory="Normativa y publicaciones oficiales ANMAT (AR)",
        update_cadence="Segun publicacion oficial / VNM",
        provided_fields=("estado_registro_y_prospecto_consulta_oficial",),
        limitations=("Sin API publica masiva ni bulk acreditado en esta fase", "No es base estructurada exhaustiva de DDI"),
        status="reference_only",
    ),
    SourceEligibilityRecord(
        source_id="snomed_ct_ar_mlds",
        name="SNOMED CT Argentina / MLDS",
        url="https://www.argentina.gob.ar/salud/terminologia/snomed-ct",
        data_role="terminologia_clinica_conceptos_sustancias",
        access_mechanism="Licencia de afiliado / portal MLDS (desactivado hasta confirmacion escrita)",
        license_and_territory="Licencia de afiliado sujeta a alcance territorial y condiciones de uso",
        update_cadence="Semestral (extension AR) / mensual (internacional)",
        provided_fields=("concept_id_y_terminologia_clinica_cuando_habilitada",),
        limitations=("Desactivado hasta confirmar licencia escrita para el uso especifico de AutaMedica", "No reemplaza catalogo comercial ni DDI"),
        status="disabled_until_license",
    ),
    SourceEligibilityRecord(
        source_id="terminology_aux_open_refs",
        name="Fuentes auxiliares de terminologia (RxNorm/RxNav, DailyMed, DrugCentral, PubChem)",
        url="https://mor.nlm.nih.gov/RxNav/",
        data_role="normalizacion_auxiliar_terminologia",
        access_mechanism="Referencia auxiliar local sin mapeo automatico a marcas/presentaciones AR",
        license_and_territory="Terminos propios de cada fuente auxiliar (sin equivalencia terapeutica inferida)",
        update_cadence="Segun fuente auxiliar",
        provided_fields=("identificadores_y_sinonimos_auxiliares",),
        limitations=("No mapea automaticamente productos/marcas AR", "No infiere equivalencia terapeutica ni provee DDI clinico completo"),
        status="reference_only",
    ),
)

DATASET_TO_SOURCE_ID: dict[str, str] = {
    "entidades": "pami_entidades_ckan",
    "afiliados": "pami_afiliados_ckan",
}

HONEST_BRAND_COVERAGE_STATEMENT: str = (
    "Cobertura medida exclusivamente sobre registros aceptados del dataset abierto "
    "habilitado (PAMI CKAN) para el effective_date informado. No acredita ni declara "
    "totalidad literal de todas las marcas comerciales argentinas, del VNM de ANMAT "
    "ni de catalogos propietarios (Farmalink/AlfaBeta)."
)

MISSING_BRAND_INTAKE_POLICY: dict[str, object] = {
    "policy_id": "ar_missing_brand_controlled_intake_v1",
    "requires_authorized_source": True,
    "allows_unverified_manual_brand_fabrication": False,
    "required_evidence_fields": (
        "source_id",
        "effective_date",
        "license_id",
        "active_ingredient",
        "brand_name",
        "presentation",
        "laboratory_name",
    ),
    "steps": (
        "1. Verificar si la marca o presentacion faltante existe en una vigencia mas reciente de PAMI CKAN o en una fuente oficial/licenciada habilitada (ej. ANMAT VNM o feed autorizado Farmalink Anexo 2).",
        "2. Confirmar licencia, alcance territorial AR y effective_date explicito antes de ingerir.",
        "3. Ejecutar normalizacion conservadora y cuarentena sin fabricar ni interpolar marcas comerciales no acreditadas.",
        "4. Re-medir cobertura reproducible reportando denominador de aceptados, numeradores, porcentajes y digest SHA-256.",
    ),
}


def get_source_record_for_dataset(dataset_key: str) -> SourceEligibilityRecord | None:
    """Devuelve el registro documental de fuente correspondiente a un dataset AR."""
    source_id = DATASET_TO_SOURCE_ID.get((dataset_key or "").strip().lower())
    if source_id is None:
        return None
    for record in FREE_SOURCE_REGISTRY:
        if record.source_id == source_id:
            return record
    return None
