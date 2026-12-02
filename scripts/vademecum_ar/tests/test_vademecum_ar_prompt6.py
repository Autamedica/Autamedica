"""Pruebas unitarias sinteticas offline para Prompt 6 (Produccion AR + Cursor Keyset + Motor)."""

from __future__ import annotations

import ast
from decimal import Decimal
from pathlib import Path
import unittest

from scripts.vademecum_ar.catalog_model import SourceListingProduct, build_catalog_product_from_listing
from scripts.vademecum_ar.cursor import (
    CursorValidationError,
    DEFAULT_PAGE_SIZE,
    KeysetAnchor,
    MAX_PAGE_SIZE,
    compute_query_context_fingerprint,
    decode_and_verify_cursor,
    encode_keyset_cursor,
)
from scripts.vademecum_ar.normalizer import FieldProvenance, PamiListingRecord
from scripts.vademecum_ar.production_contract import (
    PRODUCTION_INGESTION_RUNS_TABLE,
    PRODUCTION_LISTINGS_TABLE,
    PRODUCTION_SEARCH_RPC,
    ProductionContractError,
    TARGET_ENVIRONMENT_PRODUCTION,
    assert_production_target_and_isolation,
    build_row_idempotency_key,
    get_default_production_role_policies,
    prepare_production_ingestion_batch,
)
from scripts.vademecum_ar.search_engine import search_catalog_with_cursor

_TEST_KEY = "unit-test-hmac-key-do-not-use-in-prod-123456"


def _make_listing(
    *,
    dataset_key: str,
    idx: int,
    ingredient: str,
    brand: str,
    presentation: str = "500 MG COMPRIMIDOS",
    laboratory: str = "LAB AR SUR",
    effective_date: str = "2026-12-01",
    external_code: str | None = None,
    price: Decimal | None = Decimal("2500.00"),
    copay: Decimal | None = None,
    importe_afiliado_raw: str | None = None,
) -> PamiListingRecord:
    code = external_code if external_code is not None else (f"00{idx:04d}" if dataset_key == "entidades" else None)
    traces: dict[str, FieldProvenance] = {
        "active_ingredient": FieldProvenance(ingredient, ingredient.upper(), dataset_key, "DROGA", effective_date),
        "brand_name": FieldProvenance(brand, brand.upper(), dataset_key, "MARCA", effective_date),
        "presentation": FieldProvenance(presentation, presentation.upper(), dataset_key, "PRESENTACION", effective_date),
        "laboratory_name": FieldProvenance(laboratory, laboratory.upper(), dataset_key, "LABORATORIO", effective_date),
    }
    if code is not None:
        traces["external_code"] = FieldProvenance(code, code, dataset_key, "ALFABETA", effective_date)
    if dataset_key == "entidades" and importe_afiliado_raw is not None:
        traces["importe_afiliado_raw"] = FieldProvenance(
            importe_afiliado_raw, None, dataset_key, "IMPORTE AFILIADO", effective_date, semantic_status="unverified"
        )
    return PamiListingRecord(
        dataset_key=dataset_key,
        package_id=f"pkg-{dataset_key}",
        resource_id=f"res-{dataset_key}-{effective_date}",
        effective_date=effective_date,
        data_role="precios_cadena_entidades" if dataset_key == "entidades" else "precio_cobertura_copago_afiliados",
        territory_scope="AR",
        license_id="CC-BY-4.0",
        attribution="PAMI CC BY 4.0",
        identity_key=f"pami:{dataset_key}:{effective_date}:item:{idx:05d}",
        identity_strategy="source_code_exact" if code else "deterministic_signature_sha256",
        source_row_index=idx + 1,
        raw_row_hash=f"hash-{dataset_key}-{effective_date}-{idx:05d}",
        price_amount=price if dataset_key == "entidades" else None,
        price_raw=f"$ {price}" if (dataset_key == "entidades" and price is not None) else None,
        coverage_pct=Decimal("50"),
        coverage_raw="50%",
        copay_amount=copay if dataset_key == "afiliados" else None,
        copay_raw=f"$ {copay}" if (dataset_key == "afiliados" and copay is not None) else None,
        importe_afiliado_raw=importe_afiliado_raw if dataset_key == "entidades" else None,
        importe_afiliado_semantic_status="unverified",
        field_traces=traces,
    )


class VademecumArPrompt6Tests(unittest.TestCase):
    def test_production_target_enforced_and_br_or_staging_rejected(self) -> None:
        assert_production_target_and_isolation(
            target_environment=TARGET_ENVIRONMENT_PRODUCTION,
            table_name=PRODUCTION_LISTINGS_TABLE,
            rpc_name=PRODUCTION_SEARCH_RPC,
        )
        self.assertTrue(PRODUCTION_LISTINGS_TABLE.startswith("ar_"))
        self.assertTrue(PRODUCTION_INGESTION_RUNS_TABLE.startswith("ar_"))
        self.assertTrue(PRODUCTION_SEARCH_RPC.startswith("ar_"))

        with self.assertRaises(ProductionContractError):
            assert_production_target_and_isolation(target_environment="staging")
        with self.assertRaises(ProductionContractError):
            assert_production_target_and_isolation(table_name="medications_br")
        with self.assertRaises(ProductionContractError):
            assert_production_target_and_isolation(rpc_name="search_medications_br")

    def test_idempotency_key_and_batch_reconciliation_insert_unchanged_update_rejected(self) -> None:
        k1 = build_row_idempotency_key(
            dataset_key="entidades",
            effective_date="2026-12-01",
            resource_id="res-1",
            identity_key="id-1",
            raw_row_hash="h-1",
        )
        k2 = build_row_idempotency_key(
            dataset_key="entidades",
            effective_date="2026-12-02",
            resource_id="res-1",
            identity_key="id-1",
            raw_row_hash="h-1",
        )
        self.assertNotEqual(k1, k2)

        r1 = _make_listing(dataset_key="entidades", idx=1, ingredient="PARACETAMOL", brand="MARCA A", price=Decimal("1000.00"))
        r2 = _make_listing(dataset_key="entidades", idx=2, ingredient="PARACETAMOL", brand="MARCA B", price=Decimal("1200.00"))
        bad_wrong_dataset = _make_listing(dataset_key="afiliados", idx=3, ingredient="PARACETAMOL", brand="MARCA C", copay=Decimal("500.00"))

        rep1, staged1 = prepare_production_ingestion_batch(
            [r1, r2, bad_wrong_dataset],
            dataset_key="entidades",
            effective_date="2026-12-01",
        )
        self.assertEqual(rep1.inserted_count, 2)
        self.assertEqual(rep1.rejected_count, 1)
        self.assertTrue(rep1.reconciled_ok)

        state_map = {row.idempotency_key: row.row_payload_hash for row in staged1}
        r1_updated = _make_listing(dataset_key="entidades", idx=1, ingredient="PARACETAMOL", brand="MARCA A", price=Decimal("1500.00"))
        rep2, _ = prepare_production_ingestion_batch(
            [r1_updated, r2],
            dataset_key="entidades",
            effective_date="2026-12-01",
            existing_state_by_key=state_map,
        )
        self.assertEqual(rep2.updated_count, 1)
        self.assertEqual(rep2.unchanged_count, 1)
        self.assertEqual(rep2.inserted_count, 0)
        self.assertTrue(rep2.reconciled_ok)

    def test_cursor_signing_tampering_version_and_context_mismatch_rejected(self) -> None:
        qfp1 = compute_query_context_fingerprint({"q": "IBUPROFENO", "dataset": "entidades"})
        qfp2 = compute_query_context_fingerprint({"q": "IBUPROFENO", "dataset": "afiliados"})
        anchor = KeysetAnchor(-0.95, "entidades", "2026-12-01", "id-10", "entidades:r1:row:2")
        token = encode_keyset_cursor(anchor=anchor, direction="next", query_fingerprint=qfp1, signing_key=_TEST_KEY)

        decoded_anchor, direction, _ = decode_and_verify_cursor(
            token, signing_key=_TEST_KEY, expected_query_fingerprint=qfp1
        )
        self.assertEqual(direction, "next")
        self.assertEqual(decoded_anchor, anchor)

        # Tampering de firma o payload
        tampered = token[:-1] + ("A" if token[-1] != "A" else "B")
        with self.assertRaises(CursorValidationError):
            decode_and_verify_cursor(tampered, signing_key=_TEST_KEY, expected_query_fingerprint=qfp1)

        # Cambio de contexto de consulta
        with self.assertRaises(CursorValidationError):
            decode_and_verify_cursor(token, signing_key=_TEST_KEY, expected_query_fingerprint=qfp2)

        # Version invalida
        bad_ver = "v2" + token[2:]
        with self.assertRaises(CursorValidationError):
            decode_and_verify_cursor(bad_ver, signing_key=_TEST_KEY)

    def test_keyset_pagination_next_and_prev_no_duplicates_or_omissions_and_dataset_isolation(self) -> None:
        ent_products = [
            build_catalog_product_from_listing(
                _make_listing(
                    dataset_key="entidades",
                    idx=i,
                    ingredient="LOSARTAN",
                    brand=f"LOSARTAN LAB {i:02d}",
                    price=Decimal(f"{1000 + i}.00"),
                )
            )
            for i in range(1, 26)
        ]
        af_products = [
            build_catalog_product_from_listing(
                _make_listing(
                    dataset_key="afiliados",
                    idx=i,
                    ingredient="LOSARTAN",
                    brand=f"LOSARTAN AF {i:02d}",
                    price=None,
                    copay=Decimal(f"{300 + i}.00"),
                )
            )
            for i in range(1, 6)
        ]
        combined_pool = ent_products + af_products

        # Por defecto busca en 'entidades' sin mezclar 'afiliados'
        page1 = search_catalog_with_cursor(
            combined_pool,
            "LOSARTAN",
            cursor_signing_key=_TEST_KEY,
            page_size=10,
        )
        self.assertEqual(page1.returned_count, 10)
        self.assertEqual(page1.total_matched_in_scope, 25)
        self.assertTrue(page1.has_next_page)
        self.assertFalse(page1.has_prev_page)
        self.assertTrue(all(it.dataset_key == "entidades" for it in page1.items))
        self.assertTrue(all(it.copay_amount is None for it in page1.items))

        collected_ids: list[str] = [it.source_record_id for it in page1.items]
        cur = page1.next_cursor
        page2 = None
        steps = 0
        while cur is not None:
            steps += 1
            self.assertLess(steps, 10)
            resp = search_catalog_with_cursor(
                combined_pool,
                "LOSARTAN",
                cursor_signing_key=_TEST_KEY,
                cursor=cur,
                page_size=10,
            )
            if steps == 1:
                page2 = resp
            for it in resp.items:
                self.assertNotIn(it.source_record_id, collected_ids)
                collected_ids.append(it.source_record_id)
            cur = resp.next_cursor

        self.assertEqual(len(collected_ids), 25)

        # Navegacion hacia atras (prev) desde pagina 2 vuelve a pagina 1
        assert page2 is not None and page2.prev_cursor is not None
        back_to_p1 = search_catalog_with_cursor(
            combined_pool,
            "LOSARTAN",
            cursor_signing_key=_TEST_KEY,
            cursor=page2.prev_cursor,
            page_size=10,
        )
        self.assertEqual([it.source_record_id for it in back_to_p1.items], [it.source_record_id for it in page1.items])

    def test_literal_search_limits_public_projection_rls_contract_and_no_network(self) -> None:
        prods: list[SourceListingProduct] = [
            build_catalog_product_from_listing(
                _make_listing(
                    dataset_key="entidades",
                    idx=1,
                    ingredient="AMOXICILINA",
                    brand="MOLECULA AMOX",
                    importe_afiliado_raw="$ 450.00",
                )
            ),
            build_catalog_product_from_listing(
                _make_listing(
                    dataset_key="entidades",
                    idx=2,
                    ingredient="AMOXICILINA + SULBACTAM",
                    brand="COMBO AMOX",
                )
            ),
        ]

        # Sin sinonimos inventados: termino no presente en campos literales no devuelve coincidencias
        no_syn = search_catalog_with_cursor(prods, "NOEXISTE_SINONIMO_X", cursor_signing_key=_TEST_KEY)
        self.assertEqual(no_syn.returned_count, 0)
        self.assertIsNone(no_syn.next_cursor)

        # Limite maximo de pagina acotado
        capped = search_catalog_with_cursor(prods, "AMOX", cursor_signing_key=_TEST_KEY, page_size=5000)
        self.assertEqual(capped.page_size, MAX_PAGE_SIZE)
        self.assertEqual(DEFAULT_PAGE_SIZE, 20)

        # Proyeccion publica no expone raw_row_hash ni field_traces
        for item in capped.items:
            self.assertFalse(hasattr(item, "raw_row_hash"))
            self.assertFalse(hasattr(item, "field_traces"))
            self.assertIsNotNone(item.ambiguity_notice if capped.ambiguity_notice else True)

        # Politica de roles: sin acceso para anon
        policies = {p.role_name: p for p in get_default_production_role_policies()}
        self.assertFalse(policies["anon"].can_read_listings)
        self.assertFalse(policies["anon"].can_write_listings)
        self.assertFalse(policies["anon"].can_execute_search_rpc)
        self.assertTrue(policies["authenticated"].can_execute_search_rpc)
        self.assertFalse(policies["authenticated"].can_write_listings)
        self.assertTrue(policies["ar_vademecum_ingestor"].can_write_listings)
        self.assertFalse(policies["ar_vademecum_ingestor"].can_execute_search_rpc)

        # Verificacion estatica: ningun modulo nuevo de P6 importa urllib/http/ckan/fetcher
        pkg_dir = Path(__file__).resolve().parent.parent
        for fname in ("cursor.py", "production_contract.py", "search_engine.py"):
            tree = ast.parse((pkg_dir / fname).read_text(encoding="utf-8"))
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        self.assertNotIn("urllib", alias.name)
                        self.assertNotIn("http", alias.name)
                elif isinstance(node, ast.ImportFrom):
                    mod_s = node.module or ""
                    for forbidden in ("ckan_client", "fetcher", "urllib", "http", "supabase"):
                        self.assertNotIn(forbidden, mod_s)

    def test_large_synthetic_dataset_scale_and_pagination_integrity(self) -> None:
        large_pool = [
            build_catalog_product_from_listing(
                _make_listing(
                    dataset_key="entidades",
                    idx=i,
                    ingredient="ENALAPRIL",
                    brand=f"ENALAPRIL GEN {i:04d}",
                    price=Decimal(f"{500 + (i % 400)}.00"),
                )
            )
            for i in range(1, 2501)
        ]
        page = search_catalog_with_cursor(
            large_pool,
            "ENALAPRIL",
            cursor_signing_key=_TEST_KEY,
            page_size=50,
        )
        self.assertEqual(page.total_matched_in_scope, 2500)
        self.assertEqual(page.returned_count, 50)
        self.assertTrue(page.has_next_page)
        self.assertIsNotNone(page.next_cursor)


if __name__ == "__main__":
    unittest.main()
