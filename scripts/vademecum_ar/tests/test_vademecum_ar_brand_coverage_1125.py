"""Pruebas unitarias sinteticas offline para cobertura medible de marcas AR y ordenamiento (#1125)."""

from __future__ import annotations

import ast
from decimal import Decimal
import json
from pathlib import Path
import shutil
import tempfile
import unittest

from scripts.vademecum_ar.catalog_model import (
    BrandCoverageReport,
    ExpectedBrandGapReport,
    SourceListingProduct,
    build_catalog_product_from_listing,
    measure_brand_coverage,
    measure_brand_coverage_by_dataset_and_date,
    measure_expected_brand_gaps,
)
from scripts.vademecum_ar.catalog_search import search_catalog_products
from scripts.vademecum_ar.normalizer import (
    FieldProvenance,
    PamiListingRecord,
    build_alphabetical_search_sort_key,
    is_generic_listing,
)
from scripts.vademecum_ar.production_contract import LocalInMemoryProductionAdapter
from scripts.vademecum_ar.quality import (
    build_brand_coverage_report_from_listings,
    run_prompt5_normalization_pipeline,
)
from scripts.vademecum_ar.search_engine import search_production_catalog_keyset

_TEST_SIGNING_KEY = b"unit-test-hmac-signing-key-32-bytes-min"


def _make_record(
    *,
    dataset_key: str,
    idx: int,
    ingredient: str,
    brand: str,
    presentation: str = "500 MG COMPRIMIDOS X 16",
    laboratory: str = "LAB AR SUR",
    effective_date: str = "2026-12-01",
    external_code: str | None = None,
    price: Decimal | None = Decimal("3200.00"),
    copay: Decimal | None = None,
) -> PamiListingRecord:
    code = (
        external_code
        if external_code is not None
        else (f"90{idx:04d}" if dataset_key == "entidades" else None)
    )
    role = (
        "precios_y_listado_entidades_ar"
        if dataset_key == "entidades"
        else "cobertura_y_copago_afiliados_ar"
    )
    traces: dict[str, FieldProvenance] = {
        "active_ingredient": FieldProvenance(
            ingredient, ingredient.upper(), dataset_key, "PRINCIPIO ACTIVO", effective_date
        ),
        "brand_name": FieldProvenance(
            brand, brand.upper(), dataset_key, "MARCA COMERCIAL", effective_date
        ),
        "presentation": FieldProvenance(
            presentation, presentation.upper(), dataset_key, "PRESENTACION", effective_date
        ),
        "laboratory_name": FieldProvenance(
            laboratory, laboratory.upper(), dataset_key, "LABORATORIO", effective_date
        ),
    }
    if code is not None:
        traces["external_code"] = FieldProvenance(
            code, code, dataset_key, "ALFABETA", effective_date
        )
    return PamiListingRecord(
        dataset_key=dataset_key,
        package_id=f"pkg-{dataset_key}",
        resource_id=f"res-{dataset_key}-{effective_date}",
        effective_date=effective_date,
        data_role=role,
        territory_scope="AR",
        license_id="CC-BY-4.0",
        attribution="PAMI CC BY 4.0",
        identity_key=f"pami:{dataset_key}:{effective_date}:item:{idx:04d}",
        identity_strategy="source_code_exact" if code else "deterministic_signature_sha256",
        source_row_index=idx + 1,
        raw_row_hash=f"hash-{dataset_key}-{effective_date}-{idx:04d}",
        price_amount=price if dataset_key == "entidades" else None,
        price_raw=f"$ {price}" if (dataset_key == "entidades" and price is not None) else None,
        coverage_pct=Decimal("50"),
        coverage_raw="50%",
        copay_amount=copay if dataset_key == "afiliados" else None,
        copay_raw=f"$ {copay}" if (dataset_key == "afiliados" and copay is not None) else None,
        field_traces=traces,
    )


def _make_product_with_optional_blanks(
    *,
    dataset_key: str,
    idx: int,
    effective_date: str,
    brand: str | None,
    ingredient: str | None,
    presentation: str | None,
    laboratory: str | None = "LAB AR SUR",
) -> SourceListingProduct:
    return SourceListingProduct(
        dataset_key=dataset_key,
        data_role=(
            "precios_y_listado_entidades_ar"
            if dataset_key == "entidades"
            else "cobertura_y_copago_afiliados_ar"
        ),
        territory_scope="AR",
        license_id="CC-BY-4.0",
        attribution="PAMI CC BY 4.0",
        effective_date=effective_date,
        package_id=f"pkg-{dataset_key}",
        resource_id=f"res-{dataset_key}-{effective_date}",
        source_record_id=f"{dataset_key}:res:row:{idx + 1}",
        identity_key=f"pami:{dataset_key}:{effective_date}:id:{idx:04d}",
        identity_strategy="deterministic_signature_sha256",
        external_code=f"80{idx:04d}" if dataset_key == "entidades" else None,
        brand_raw=brand,
        brand_normalized=brand.upper() if brand else None,
        ingredient_text_raw=ingredient,
        ingredient_text_normalized=ingredient.upper() if ingredient else None,
        presentation_raw=presentation,
        presentation_normalized=presentation.upper() if presentation else None,
        laboratory_raw=laboratory,
        laboratory_normalized=laboratory.upper() if laboratory else None,
        price_amount=Decimal("1000.00") if dataset_key == "entidades" else None,
        coverage_pct=Decimal("50"),
        copay_amount=Decimal("500.00") if dataset_key == "afiliados" else None,
        raw_row_hash=f"raw-hash-{idx:04d}",
        anmat_registration_status="unknown",
    )


class VademecumArBrandCoverage1125Tests(unittest.TestCase):
    def test_brand_coverage_denominator_percentages_distincts_and_honest_statement(self) -> None:
        products = [
            _make_product_with_optional_blanks(
                dataset_key="entidades",
                idx=1,
                effective_date="2026-12-01",
                brand="IBUPIRAC",
                ingredient="IBUPROFENO",
                presentation="400 MG COMPRIMIDOS X 20",
            ),
            _make_product_with_optional_blanks(
                dataset_key="entidades",
                idx=2,
                effective_date="2026-12-01",
                brand="IBUPROFENO",
                ingredient="IBUPROFENO",
                presentation="400 MG COMPRIMIDOS X 20",
            ),
            _make_product_with_optional_blanks(
                dataset_key="entidades",
                idx=3,
                effective_date="2026-12-01",
                brand="TAFIROL",
                ingredient="PARACETAMOL",
                presentation=None,
            ),
            _make_product_with_optional_blanks(
                dataset_key="entidades",
                idx=4,
                effective_date="2026-12-01",
                brand=None,
                ingredient="AMOXICILINA",
                presentation="500 MG COMPRIMIDOS X 16",
            ),
        ]

        report = measure_brand_coverage(
            products,
            dataset_key="entidades",
            effective_date="2026-12-01",
            total_records_input=6,
            quarantined_records=1,
            empty_rows=1,
            missing_attributes_quarantined_count=1,
        )
        self.assertIsInstance(report, BrandCoverageReport)
        self.assertEqual(report.dataset_key, "entidades")
        self.assertEqual(report.source_id, "pami_entidades_ckan")
        self.assertEqual(report.effective_date, "2026-12-01")
        self.assertEqual(report.accepted_records_denominator, 4)
        self.assertEqual(report.non_empty_brand_count, 3)
        self.assertEqual(report.non_empty_brand_pct, Decimal("75.00"))
        self.assertEqual(report.non_empty_ingredient_count, 4)
        self.assertEqual(report.non_empty_ingredient_pct, Decimal("100.00"))
        self.assertEqual(report.non_empty_presentation_count, 3)
        self.assertEqual(report.non_empty_presentation_pct, Decimal("75.00"))
        self.assertEqual(report.complete_core_fields_count, 2)
        self.assertEqual(report.complete_core_fields_pct, Decimal("50.00"))
        self.assertEqual(report.distinct_brands_count, 3)
        self.assertEqual(report.distinct_ingredients_count, 3)
        self.assertEqual(report.distinct_presentations_count, 2)
        self.assertEqual(report.distinct_brand_ingredient_presentation_count, 2)
        self.assertEqual(report.generic_listings_count, 2)  # IBUPROFENO + brand=None/AMOXICILINA
        self.assertEqual(report.commercial_brand_listings_count, 2)  # IBUPIRAC + TAFIROL
        self.assertEqual(report.missing_brand_count, 1)
        self.assertEqual(report.missing_ingredient_count, 0)
        self.assertEqual(report.missing_presentation_count, 1)
        self.assertEqual(report.missing_attributes_quarantined_count, 1)
        self.assertTrue(report.reconciled)
        self.assertFalse(report.claims_literal_national_totality)
        self.assertIn("No acredita ni declara totalidad literal", report.honest_coverage_statement)
        self.assertFalse(
            report.missing_brand_intake_policy["allows_unverified_manual_brand_fabrication"]
        )

        # Reproducibilidad exacta e independencia del orden de entrada
        report_reversed = measure_brand_coverage(
            list(reversed(products)),
            dataset_key="entidades",
            effective_date="2026-12-01",
            total_records_input=6,
            quarantined_records=1,
            empty_rows=1,
            missing_attributes_quarantined_count=1,
        )
        self.assertEqual(report.catalog_digest_sha256, report_reversed.catalog_digest_sha256)
        payload = report.to_dict()
        self.assertEqual(payload["non_empty_brand_pct"], "75.00")
        self.assertEqual(payload["complete_core_fields_pct"], "50.00")
        # JSON serializable sin errores
        serialized = json.dumps(payload, ensure_ascii=False)
        self.assertIn('"claims_literal_national_totality": false', serialized)

    def test_empty_dataset_isolation_slicing_and_expected_brand_gaps(self) -> None:
        empty_report = measure_brand_coverage(
            [],
            dataset_key="afiliados",
            effective_date="2026-12-01",
        )
        self.assertEqual(empty_report.accepted_records_denominator, 0)
        self.assertEqual(empty_report.non_empty_brand_pct, Decimal("0.00"))
        self.assertEqual(empty_report.non_empty_ingredient_pct, Decimal("0.00"))
        self.assertEqual(empty_report.non_empty_presentation_pct, Decimal("0.00"))
        self.assertEqual(empty_report.source_id, "pami_afiliados_ckan")

        ent_p = build_catalog_product_from_listing(
            _make_record(
                dataset_key="entidades",
                idx=1,
                ingredient="IBUPROFENO",
                brand="IBUPIRAC",
                effective_date="2026-12-01",
            )
        )
        af_p = build_catalog_product_from_listing(
            _make_record(
                dataset_key="afiliados",
                idx=1,
                ingredient="PARACETAMOL",
                brand="TAFIROL",
                effective_date="2026-12-01",
                price=None,
                copay=Decimal("450.00"),
            )
        )
        with self.assertRaises(ValueError):
            measure_brand_coverage(
                [ent_p, af_p],
                dataset_key="entidades",
                effective_date="2026-12-01",
            )

        slices = measure_brand_coverage_by_dataset_and_date([ent_p, af_p])
        self.assertEqual([(s.dataset_key, s.effective_date) for s in slices], [
            ("afiliados", "2026-12-01"),
            ("entidades", "2026-12-01"),
        ])

        gap_report = measure_expected_brand_gaps(
            [ent_p],
            ["Ibupirac", "Tafirol", "Actron", "IBUPIRAC"],
            dataset_key="entidades",
            effective_date="2026-12-01",
        )
        self.assertIsInstance(gap_report, ExpectedBrandGapReport)
        self.assertEqual(gap_report.expected_denominator, 3)
        self.assertEqual(gap_report.matched_count, 1)
        self.assertEqual(gap_report.missing_count, 2)
        self.assertEqual(gap_report.coverage_pct, Decimal("33.33"))
        self.assertEqual(gap_report.matched_terms, ("IBUPIRAC",))
        self.assertEqual(gap_report.missing_terms, ("ACTRON", "TAFIROL"))
        self.assertFalse(gap_report.claims_literal_national_totality)

    def test_pipeline_p5_to_brand_coverage_report_reconciliation(self) -> None:
        tmp = Path(tempfile.mkdtemp(prefix="vademecum_1125_"))
        try:
            csv_bytes = (
                "ALFABETA;PRINCIPIO ACTIVO;MARCA COMERCIAL;PRESENTACION;LABORATORIO;"
                "PVP PAMI AL 01/12/2026;COBERTURA;IMPORTE AFILIADO\n"
                "00101;IBUPROFENO;IBUPROFENO;400 MG COMP X 20;LAB SUR;$ 2000.00;50%;$ 1000.00\n"
                "00102;IBUPROFENO;IBUPIRAC;400 MG COMP X 20;PFIZER;$ 3500.00;50%;$ 1750.00\n"
                "00103;PARACETAMOL;;500 MG COMP X 10;LAB SUR;$ 1200.00;50%;$ 600.00\n"
                ";;;;;;;\n"
            ).encode("utf-8")
            fp = tmp / "entidades.csv"
            fp.write_bytes(csv_bytes)
            summary, records = run_prompt5_normalization_pipeline(
                dataset_key="entidades",
                expected_format="CSV",
                package_id="pkg-ent",
                resource_id="res-ent",
                effective_date="2026-12-01",
                data_role="precios_y_listado_entidades_ar",
                territory_scope="AR",
                license_id="CC-BY-4.0",
                attribution="PAMI CC BY 4.0",
                raw_bytes=csv_bytes,
                temp_file_path=fp,
            )
            cov = build_brand_coverage_report_from_listings(
                records,
                dataset_key="entidades",
                effective_date="2026-12-01",
                quality_summary=summary,
            )
            self.assertEqual(cov.total_records_input, 4)
            self.assertEqual(cov.accepted_records_denominator, 2)
            self.assertEqual(cov.quarantined_records, 1)
            self.assertEqual(cov.empty_rows, 1)
            self.assertEqual(cov.missing_attributes_quarantined_count, 1)
            self.assertEqual(cov.non_empty_brand_pct, Decimal("100.00"))
            self.assertEqual(cov.generic_listings_count, 1)
            self.assertEqual(cov.commercial_brand_listings_count, 1)
            self.assertTrue(cov.reconciled)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def test_generic_detection_and_alphabetical_sort_key(self) -> None:
        self.assertTrue(is_generic_listing(brand="Ibuprofeno", active_ingredient="IBUPROFENO"))
        self.assertTrue(
            is_generic_listing(brand="IBUPROFENO 400 MG", active_ingredient="IBUPROFENO")
        )
        self.assertTrue(
            is_generic_listing(
                brand="IBUPROFENO FABRA", active_ingredient="IBUPROFENO", laboratory="FABRA"
            )
        )
        self.assertTrue(
            is_generic_listing(brand="AMOXICILINA GENERICO", active_ingredient="AMOXICILINA")
        )
        self.assertFalse(
            is_generic_listing(brand="ACTIPRON", active_ingredient="IBUPROFENO", laboratory="LAB A")
        )
        self.assertFalse(
            is_generic_listing(
                brand="AMOXICILINA DUO", active_ingredient="AMOXICILINA", laboratory="LAB B"
            )
        )
        k_gen = build_alphabetical_search_sort_key(
            brand="IBUPROFENO", active_ingredient="IBUPROFENO", presentation="400 MG"
        )
        k_brand_a = build_alphabetical_search_sort_key(
            brand="ACTIPRON", active_ingredient="IBUPROFENO", presentation="400 MG"
        )
        k_brand_i = build_alphabetical_search_sort_key(
            brand="IBUPIRAC", active_ingredient="IBUPROFENO", presentation="400 MG"
        )
        self.assertLess(k_gen, k_brand_a)
        self.assertLess(k_brand_a, k_brand_i)

    def test_catalog_search_prefix_generic_first_alphabetical_without_breaking_ranking(self) -> None:
        records = [
            _make_record(
                dataset_key="entidades",
                idx=1,
                external_code="1001",
                ingredient="IBUPROFENO",
                brand="IBUPIRAC",
                presentation="400 MG COMPRIMIDOS X 20",
            ),
            _make_record(
                dataset_key="entidades",
                idx=2,
                external_code="1002",
                ingredient="IBUPROFENO",
                brand="ACTIPRON",
                presentation="400 MG COMPRIMIDOS X 20",
            ),
            _make_record(
                dataset_key="entidades",
                idx=3,
                external_code="1003",
                ingredient="IBUPROFENO",
                brand="IBUPROFENO",
                presentation="400 MG COMPRIMIDOS X 20",
            ),
            _make_record(
                dataset_key="entidades",
                idx=4,
                external_code="1004",
                ingredient="IBUPROFENO",
                brand="FABOGESIC",
                presentation="400 MG COMPRIMIDOS X 20",
            ),
            _make_record(
                dataset_key="entidades",
                idx=5,
                external_code="1005",
                ingredient="IBUPROFENO",
                brand="IBUPROFENO 600",
                presentation="600 MG COMPRIMIDOS X 20",
            ),
        ]
        products = [build_catalog_product_from_listing(r) for r in records]

        # Busqueda por prefijo parcial ("IBU") -> mismo puntaje (0.85): genericos primero A-Z, luego marcas A-Z
        prefix_hits = search_catalog_products(products, "ibu")
        self.assertEqual([h.match_type for h in prefix_hits], ["prefix"] * 5)
        self.assertEqual(
            [h.product.brand_normalized for h in prefix_hits],
            ["IBUPROFENO", "IBUPROFENO 600", "ACTIPRON", "FABOGESIC", "IBUPIRAC"],
        )
        self.assertEqual([h.is_generic for h in prefix_hits], [True, True, False, False, False])

        # Busqueda exacta por principio activo ("IBUPROFENO") -> mismo puntaje (0.95): genericos primero, marcas A-Z
        exact_ing_hits = search_catalog_products(products, "ibuprofeno")
        self.assertEqual(
            [h.product.brand_normalized for h in exact_ing_hits],
            ["IBUPROFENO", "IBUPROFENO 600", "ACTIPRON", "FABOGESIC", "IBUPIRAC"],
        )

        # No rompe ranking: codigo exacto (1.0) sobre marca comercial gana a todo
        code_hits = search_catalog_products(products, "1001")
        self.assertEqual(code_hits[0].product.brand_normalized, "IBUPIRAC")
        self.assertEqual(code_hits[0].score, 1.0)

        # Busqueda exacta por marca comercial ("ACTIPRON", 0.95) no es desplazada por genericos
        exact_brand_hits = search_catalog_products(products, "actipron")
        self.assertEqual(len(exact_brand_hits), 1)
        self.assertEqual(exact_brand_hits[0].product.brand_normalized, "ACTIPRON")
        self.assertEqual(exact_brand_hits[0].score, 0.95)

    def test_search_engine_prefix_generic_first_alphabetical_and_keyset_pagination(self) -> None:
        adapter = LocalInMemoryProductionAdapter()
        records = [
            _make_record(
                dataset_key="entidades",
                idx=1,
                external_code="2001",
                ingredient="AMOXICILINA",
                brand="TRIFAMOX",
                presentation="500 MG COMPRIMIDOS X 16",
            ),
            _make_record(
                dataset_key="entidades",
                idx=2,
                external_code="2002",
                ingredient="AMOXICILINA",
                brand="AMOXIDAL",
                presentation="500 MG COMPRIMIDOS X 16",
            ),
            _make_record(
                dataset_key="entidades",
                idx=3,
                external_code="2003",
                ingredient="AMOXICILINA",
                brand="AMOXICILINA",
                presentation="500 MG COMPRIMIDOS X 16",
            ),
            _make_record(
                dataset_key="entidades",
                idx=4,
                external_code="2004",
                ingredient="AMOXICILINA",
                brand="AMOXICILINA FABRA",
                laboratory="FABRA",
                presentation="500 MG COMPRIMIDOS X 16",
            ),
            _make_record(
                dataset_key="entidades",
                idx=5,
                external_code="2005",
                ingredient="AMOXICILINA",
                brand="ABOXIL",
                presentation="500 MG COMPRIMIDOS X 16",
            ),
        ]
        audit = adapter.apply_p5_records(
            records,
            dataset_key="entidades",
            effective_date="2026-12-01",
            resource_id="res-entidades-2026-12-01",
        )
        self.assertTrue(audit.reconciled)
        rows = adapter.list_rows()

        # Prefijo parcial "amox" paginado de a 2 con keyset next y prev
        page1 = search_production_catalog_keyset(
            rows,
            "amox",
            dataset_key="entidades",
            signing_key=_TEST_SIGNING_KEY,
            page_size=2,
        )
        self.assertEqual(page1.total_matched, 5)
        self.assertEqual(
            [it["product"]["brand"] for it in page1.items],
            ["AMOXICILINA", "AMOXICILINA FABRA"],
        )
        self.assertEqual([it["is_generic"] for it in page1.items], [True, True])
        self.assertTrue(page1.has_next)
        self.assertIsNotNone(page1.next_cursor)

        page2 = search_production_catalog_keyset(
            rows,
            "amox",
            dataset_key="entidades",
            signing_key=_TEST_SIGNING_KEY,
            cursor=page1.next_cursor,
            page_size=2,
        )
        self.assertEqual(
            [it["product"]["brand"] for it in page2.items],
            ["ABOXIL", "AMOXIDAL"],
        )
        self.assertEqual([it["is_generic"] for it in page2.items], [False, False])
        self.assertTrue(page2.has_next)
        self.assertTrue(page2.has_prev)

        page3 = search_production_catalog_keyset(
            rows,
            "amox",
            dataset_key="entidades",
            signing_key=_TEST_SIGNING_KEY,
            cursor=page2.next_cursor,
            page_size=2,
        )
        self.assertEqual([it["product"]["brand"] for it in page3.items], ["TRIFAMOX"])
        self.assertFalse(page3.has_next)
        self.assertTrue(page3.has_prev)

        # Navegacion hacia atras preserva exactamente el orden generico primero + alfabetico
        back_to_p1 = search_production_catalog_keyset(
            rows,
            "amox",
            dataset_key="entidades",
            signing_key=_TEST_SIGNING_KEY,
            cursor=page2.prev_cursor,
            page_size=2,
        )
        self.assertEqual(
            [it["product"]["brand"] for it in back_to_p1.items],
            ["AMOXICILINA", "AMOXICILINA FABRA"],
        )

        # Ranking P3 intacto: exact_field (0.95) sobre marca comercial supera a prefix (0.85) sobre generico
        exact_brand = search_production_catalog_keyset(
            rows,
            "ABOXIL",
            dataset_key="entidades",
            signing_key=_TEST_SIGNING_KEY,
            page_size=5,
        )
        self.assertEqual(exact_brand.items[0]["product"]["brand"], "ABOXIL")
        self.assertEqual(exact_brand.items[0]["score"], 0.95)

    def test_modified_modules_remain_offline_without_network_or_supabase_imports(self) -> None:
        pkg_dir = Path(__file__).resolve().parent.parent
        for fname in (
            "catalog_model.py",
            "catalog_search.py",
            "normalizer.py",
            "quality.py",
            "search_engine.py",
            "sources_registry.py",
        ):
            tree = ast.parse((pkg_dir / fname).read_text(encoding="utf-8-sig"))
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        self.assertNotIn("urllib", alias.name)
                        self.assertNotIn("http", alias.name)
                elif isinstance(node, ast.ImportFrom):
                    mod_s = node.module or ""
                    for forbidden in ("ckan_client", "fetcher", "urllib", "http", "supabase"):
                        self.assertNotIn(forbidden, mod_s)


if __name__ == "__main__":
    unittest.main()
