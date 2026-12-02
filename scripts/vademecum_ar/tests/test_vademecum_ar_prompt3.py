"""Pruebas unitarias sinteticas del catalogo normalizado y busqueda AR (Prompt 3)."""

from __future__ import annotations

from decimal import Decimal
import unittest

from scripts.vademecum_ar.catalog_model import (
    build_catalog_product_from_listing,
    compute_shared_identities_count,
    extract_dosage_form_and_route,
    extract_strength_and_unit,
    summarize_catalog_quality,
)
from scripts.vademecum_ar.catalog_search import CatalogSearchMatch, search_catalog_products
from scripts.vademecum_ar.ckan_client import PamiIngestionError
from scripts.vademecum_ar.normalizer import FieldProvenance, PamiListingRecord
from scripts.vademecum_ar.sources_registry import FREE_SOURCE_REGISTRY
from scripts.vademecum_ar.validator import validate_cc_by_40_license


def _rec(
    *,
    dataset_key: str,
    row_index: int,
    external_code: str | None,
    ingredient: str,
    brand: str,
    presentation: str,
    laboratory: str,
    price: Decimal | None,
    coverage: Decimal | None,
    copay: Decimal | None,
    effective_date: str = "2026-12-01",
) -> PamiListingRecord:
    traces = {
        "active_ingredient": FieldProvenance(ingredient, ingredient.upper(), dataset_key, "DROGA", effective_date),
        "brand_name": FieldProvenance(brand, brand.upper(), dataset_key, "MARCA", effective_date),
        "presentation": FieldProvenance(presentation, presentation.upper(), dataset_key, "PRESENTACION", effective_date),
        "laboratory_name": FieldProvenance(laboratory, laboratory.upper(), dataset_key, "LABORATORIO", effective_date),
    }
    if external_code is not None:
        traces["external_code"] = FieldProvenance(external_code, external_code, dataset_key, "ALFABETA", effective_date)
    return PamiListingRecord(
        dataset_key=dataset_key,
        package_id=f"pkg-{dataset_key}",
        resource_id=f"res-{dataset_key}",
        effective_date=effective_date,
        data_role="precios_cadena_entidades" if dataset_key == "entidades" else "precio_cobertura_copago_afiliados",
        territory_scope="AR",
        license_id="CC-BY-4.0",
        attribution="PAMI CC BY 4.0",
        identity_key=f"pami:{dataset_key}:row:{row_index}",
        identity_strategy="source_code_exact" if external_code else "deterministic_signature_sha256",
        source_row_index=row_index,
        raw_row_hash=f"hash-{dataset_key}-{row_index}",
        price_amount=price,
        price_raw=str(price) if price is not None else None,
        coverage_pct=coverage,
        coverage_raw=f"{coverage}%" if coverage is not None else None,
        copay_amount=copay,
        copay_raw=str(copay) if copay is not None else None,
        field_traces=traces,
    )


class VademecumArPrompt3CatalogTests(unittest.TestCase):
    def test_entidades_vs_afiliados_separation_and_null_price_preserved(self) -> None:
        ent = build_catalog_product_from_listing(
            _rec(dataset_key="entidades", row_index=2, external_code="001234", ingredient="Amoxicilina", brand="Marca Test A", presentation="500 mg comprimidos x 16", laboratory="Lab Norte", price=Decimal("4500.00"), coverage=Decimal("50"), copay=Decimal("2250.00"))
        )
        af = build_catalog_product_from_listing(
            _rec(dataset_key="afiliados", row_index=2, external_code=None, ingredient="Amoxicilina", brand="Marca Test A", presentation="500 mg comprimidos x 16", laboratory="Lab Norte", price=None, coverage=Decimal("50"), copay=Decimal("2250.00"))
        )
        self.assertEqual(ent.price_amount, Decimal("4500.00"))
        self.assertIsNone(af.price_amount)
        self.assertEqual(ent.external_code, "001234")
        self.assertIsNone(af.external_code)
        self.assertEqual(ent.anmat_registration_status, "unknown")
        self.assertEqual(compute_shared_identities_count([ent], [af]), 1)

    def test_shared_identities_across_datasets_not_counted_as_intra_dataset_duplicates(self) -> None:
        ent_list = [
            build_catalog_product_from_listing(
                _rec(dataset_key="entidades", row_index=i + 2, external_code=f"100{i}", ingredient=f"Droga Sintetica {i}", brand=f"Marca Sintetica {i}", presentation=f"100 mg comp x {20 + i * 10}", laboratory=f"Lab Sur {i}", price=Decimal("1000.00"), coverage=Decimal("40"), copay=Decimal("600.00"))
            )
            for i in range(5)
        ]
        af_list = [
            build_catalog_product_from_listing(
                _rec(dataset_key="afiliados", row_index=i + 2, external_code=None, ingredient=f"Droga Sintetica {i}", brand=f"Marca Sintetica {i}", presentation=f"100 mg comp x {20 + i * 10}", laboratory=f"Lab Sur {i}", price=None, coverage=Decimal("40"), copay=Decimal("600.00"))
            )
            for i in range(5)
        ]
        rep_ent = summarize_catalog_quality(dataset_key="entidades", effective_date="2026-12-01", total_records_input=5, quarantined_records=0, empty_rows=0, products=ent_list)
        self.assertTrue(rep_ent.reconciled)
        self.assertEqual(rep_ent.shared_identity_collisions_within_dataset, 0)
        self.assertEqual(compute_shared_identities_count(ent_list, af_list), 5)

    def test_shared_identities_regressions_duplicates_only_one_side_empty_and_no_double_count(self) -> None:
        s1_e = build_catalog_product_from_listing(_rec(dataset_key="entidades", row_index=2, external_code="2001", ingredient="Comp Uno", brand="Marca Uno", presentation="50 mg comp x 30", laboratory="Lab Uno", price=Decimal("2000.00"), coverage=Decimal("50"), copay=Decimal("1000.00")))
        s1_e_dup = build_catalog_product_from_listing(_rec(dataset_key="entidades", row_index=3, external_code="2001", ingredient="Comp Uno", brand="Marca Uno", presentation="50 mg comp x 30", laboratory="Lab Uno", price=Decimal("2000.00"), coverage=Decimal("50"), copay=Decimal("1000.00")))
        s2_e = build_catalog_product_from_listing(_rec(dataset_key="entidades", row_index=4, external_code="2002", ingredient="Comp Dos", brand="Marca Dos", presentation="25 mg comp x 20", laboratory="Lab Dos", price=Decimal("3000.00"), coverage=Decimal("60"), copay=Decimal("1200.00")))
        only_e = build_catalog_product_from_listing(_rec(dataset_key="entidades", row_index=5, external_code="2003", ingredient="Solo Ent", brand="Marca Ent", presentation="10 mg comp x 10", laboratory="Lab Ent", price=Decimal("1500.00"), coverage=Decimal("40"), copay=Decimal("900.00")))

        s1_a = build_catalog_product_from_listing(_rec(dataset_key="afiliados", row_index=2, external_code=None, ingredient="Comp Uno", brand="Marca Uno", presentation="50 mg comp x 30", laboratory="Lab Uno", price=None, coverage=Decimal("50"), copay=Decimal("1000.00")))
        s1_a_dup = build_catalog_product_from_listing(_rec(dataset_key="afiliados", row_index=3, external_code=None, ingredient="Comp Uno", brand="Marca Uno", presentation="50 mg comp x 30", laboratory="Lab Uno", price=None, coverage=Decimal("50"), copay=Decimal("1000.00")))
        s2_a = build_catalog_product_from_listing(_rec(dataset_key="afiliados", row_index=4, external_code=None, ingredient="Comp Dos", brand="Marca Dos", presentation="25 mg comp x 20", laboratory="Lab Dos", price=None, coverage=Decimal("60"), copay=Decimal("1200.00")))
        only_a = build_catalog_product_from_listing(_rec(dataset_key="afiliados", row_index=5, external_code=None, ingredient="Solo Af", brand="Marca Af", presentation="20 mg comp x 30", laboratory="Lab Af", price=None, coverage=Decimal("80"), copay=Decimal("400.00")))

        self.assertEqual(compute_shared_identities_count([s1_e, s1_e_dup, s2_e, only_e], [s1_a, s1_a_dup, s2_a, only_a]), 2)
        self.assertEqual(compute_shared_identities_count([], [s1_a]), 0)
        self.assertEqual(compute_shared_identities_count([s1_e], []), 0)
        self.assertEqual(compute_shared_identities_count([], []), 0)

    def test_raw_values_traces_accents_combinations_and_distinct_presentations(self) -> None:
        combo = build_catalog_product_from_listing(
            _rec(dataset_key="entidades", row_index=3, external_code="0077", ingredient="Acido Clavulanico + Amoxicilina", brand="Marka Combo", presentation="875/125 mg comprimidos x 14", laboratory="Lab Central", price=Decimal("8200.00"), coverage=Decimal("60"), copay=Decimal("3280.00"))
        )
        self.assertEqual(len(combo.ingredients), 2)
        self.assertTrue(all(ing.is_combination_member for ing in combo.ingredients))
        self.assertTrue(all(ing.strength_value is None for ing in combo.ingredients))
        s_val, s_unit, s_stat = extract_strength_and_unit("500 MG COMPRIMIDOS")
        self.assertEqual((s_val, s_unit, s_stat), ("500", "MG", "inferred-review-required"))
        f1 = extract_dosage_form_and_route("500 MG COMPRIMIDOS ORAL")
        f2 = extract_dosage_form_and_route("100 MG INYECTABLE INTRAVENOSA")
        self.assertEqual(f1.status, "inferred-review-required")
        self.assertNotEqual(f1.dosage_form_normalized, f2.dosage_form_normalized)

    def test_search_ranking_typos_ambiguity_and_no_clinical_advice(self) -> None:
        p1 = build_catalog_product_from_listing(_rec(dataset_key="entidades", row_index=2, external_code="5501", ingredient="Amoxicilina", brand="Amoxicilina", presentation="500 mg comprimidos x 16", laboratory="Lab A", price=Decimal("3000.00"), coverage=Decimal("50"), copay=Decimal("1500.00")))
        p2 = build_catalog_product_from_listing(_rec(dataset_key="entidades", row_index=3, external_code="5502", ingredient="Amoxicilina", brand="Amoxidal", presentation="500 mg comprimidos x 16", laboratory="Lab B", price=Decimal("3400.00"), coverage=Decimal("50"), copay=Decimal("1700.00")))
        p3 = build_catalog_product_from_listing(_rec(dataset_key="entidades", row_index=4, external_code="5503", ingredient="Amoxicilina + Sulbactam", brand="Trifamox", presentation="875 mg comprimidos x 14", laboratory="Lab C", price=Decimal("6000.00"), coverage=Decimal("50"), copay=Decimal("3000.00")))
        exact_hits = search_catalog_products([p1, p2, p3], "amoxicilina")
        self.assertEqual(exact_hits[0].product.external_code, "5501")
        self.assertEqual(exact_hits[0].match_type, "exact_field")
        combo_hits = search_catalog_products([p1, p2, p3], "sulbactam")
        self.assertTrue(any(h.is_combination for h in combo_hits))
        typo_hits = search_catalog_products([p1, p2, p3], "amoxcilina", typo_threshold=0.75)
        self.assertTrue(len(typo_hits) >= 1)
        for hit in exact_hits + combo_hits + typo_hits:
            self.assertIsInstance(hit, CatalogSearchMatch)
            self.assertFalse(hasattr(hit, "recommended_dosage"))
            self.assertFalse(hasattr(hit, "ddi_severity"))

    def test_unvalidated_codes_and_missing_license_rejected(self) -> None:
        with self.assertRaises(PamiIngestionError):
            validate_cc_by_40_license("", "")
        snomed_rec = next(s for s in FREE_SOURCE_REGISTRY if s.source_id == "snomed_ct_ar_mlds")
        self.assertEqual(snomed_rec.status, "disabled_until_license")


    def test_strength_extraction_is_conservative_and_traceable(self) -> None:
        self.assertEqual(
            extract_strength_and_unit("10 mg/ml frasco 100 ml"),
            ("10", "MG/ML", "inferred-review-required"),
        )
        self.assertEqual(
            extract_strength_and_unit("10 mg/5 ml"),
            ("10", "MG/5ML", "inferred-review-required"),
        )
        self.assertEqual(
            extract_strength_and_unit("875/125 mg comprimidos x 14"),
            (None, None, "unknown"),
        )
        self.assertEqual(
            extract_strength_and_unit("frasco x 100 ml"),
            (None, None, "unknown"),
        )

        combo = build_catalog_product_from_listing(
            _rec(
                dataset_key="entidades",
                row_index=30,
                external_code="8830",
                ingredient="Acido Clavulanico + Amoxicilina",
                brand="Marca Combo",
                presentation="875/125 mg comprimidos x 14",
                laboratory="Lab Central",
                price=Decimal("8200.00"),
                coverage=Decimal("60"),
                copay=Decimal("3280.00"),
            )
        )
        self.assertTrue(all(item.strength_value is None for item in combo.ingredients))
        self.assertTrue(all(item.trace.attribute_name == "ingredient" for item in combo.ingredients))
        self.assertTrue(all(item.strength_trace is not None for item in combo.ingredients))
        self.assertTrue(all(item.strength_trace.attribute_name == "strength" for item in combo.ingredients))
        self.assertTrue(all(item.strength_trace.raw_value == combo.presentation_raw for item in combo.ingredients))
        self.assertTrue(all(item.strength_trace.status == "unknown" for item in combo.ingredients))

    def test_dosage_forms_and_routes_remain_distinct(self) -> None:
        cream = extract_dosage_form_and_route("CREMA")
        gel = extract_dosage_form_and_route("GEL")
        ointment = extract_dosage_form_and_route("UNGUENTO")
        gelatine = extract_dosage_form_and_route("GELATINA 100 G")

        self.assertEqual(cream.dosage_form_normalized, "CREMA")
        self.assertEqual(gel.dosage_form_normalized, "GEL")
        self.assertEqual(ointment.dosage_form_normalized, "UNGUENTO")
        self.assertIsNone(gelatine.dosage_form_normalized)
        self.assertEqual(cream.route_status, "unknown")
        self.assertIsNone(extract_dosage_form_and_route("INYECTABLE").route_normalized)

        iv = extract_dosage_form_and_route("100 MG INYECTABLE IV")
        im = extract_dosage_form_and_route("100 MG INYECTABLE IM")
        sc = extract_dosage_form_and_route("100 MG INYECTABLE SC")
        self.assertEqual(iv.route_normalized, "IV")
        self.assertEqual(im.route_normalized, "IM")
        self.assertEqual(sc.route_normalized, "SC")
        self.assertEqual(len({iv.route_normalized, im.route_normalized, sc.route_normalized}), 3)

        oral_form_only = extract_dosage_form_and_route("500 MG COMPRIMIDOS")
        self.assertEqual(oral_form_only.dosage_form_normalized, "COMPRIMIDOS")
        self.assertIsNone(oral_form_only.route_normalized)
        self.assertEqual(oral_form_only.route_status, "unknown")

    def test_search_uses_literal_terms_and_comparable_cross_source_group(self) -> None:
        ent = build_catalog_product_from_listing(
            _rec(
                dataset_key="entidades",
                row_index=40,
                external_code="0040",
                ingredient="Amoxicilina",
                brand="Marca Test",
                presentation="500 mg comprimidos x 16",
                laboratory="Lab Norte",
                price=Decimal("4500.00"),
                coverage=Decimal("50"),
                copay=Decimal("2250.00"),
            )
        )
        af = build_catalog_product_from_listing(
            _rec(
                dataset_key="afiliados",
                row_index=40,
                external_code=None,
                ingredient="Amoxicilina",
                brand="Marca Test",
                presentation="500 mg comprimidos x 16",
                laboratory="Lab Norte",
                price=None,
                coverage=Decimal("50"),
                copay=Decimal("2250.00"),
            )
        )

        hits = search_catalog_products([ent, af], "amoxicilina")
        self.assertEqual(len(hits), 2)
        self.assertEqual(len({hit.cross_dataset_group_key for hit in hits}), 1)
        self.assertTrue(hits[0].cross_dataset_group_key)
        self.assertEqual(len({hit.ambiguous_group_key for hit in hits}), 2)
        self.assertEqual({hit.product.dataset_key for hit in hits}, {"entidades", "afiliados"})

        with self.assertRaises(TypeError):
            search_catalog_products(
                [ent],
                "marca alternativa",
                verified_synonyms={"marca alternativa": ["amoxicilina"]},  # type: ignore[call-arg]
            )

    def test_quality_unknown_count_counts_unknown_fields_not_only_anmat(self) -> None:
        product = build_catalog_product_from_listing(
            _rec(
                dataset_key="entidades",
                row_index=50,
                external_code="0050",
                ingredient="Molecula Ficticia",
                brand="Marca Ficticia",
                presentation="500 mg comprimidos x 16",
                laboratory="Lab Ficticio",
                price=Decimal("1000.00"),
                coverage=Decimal("50"),
                copay=Decimal("500.00"),
            )
        )
        report = summarize_catalog_quality(
            dataset_key="entidades",
            effective_date="2026-12-01",
            total_records_input=1,
            quarantined_records=0,
            empty_rows=0,
            products=[product],
        )
        # La via no esta declarada y el estado ANMAT no se obtiene de PAMI.
        self.assertEqual(report.unknown_field_count, 2)
        self.assertEqual(report.to_dict()["unknown_field_count"], 2)


if __name__ == "__main__":
    unittest.main()
