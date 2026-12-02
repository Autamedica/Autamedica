"""Pruebas unitarias sinteticas offline para Prompt 6 (Produccion AR + Cursor Keyset + Motor)."""

from __future__ import annotations

import ast
import base64
from decimal import Decimal
import hashlib
import hmac
import json
from pathlib import Path
import unittest

from scripts.vademecum_ar.cursor import (
    CURSOR_VERSION,
    CursorError,
    MIN_SIGNING_KEY_BYTES,
    decode_keyset_cursor,
    encode_keyset_cursor,
)
from scripts.vademecum_ar.normalizer import FieldProvenance, PamiListingRecord
from scripts.vademecum_ar.production_contract import (
    PRODUCTION_RPC_SEARCH,
    PRODUCTION_SCHEMA_NAME,
    PRODUCTION_TABLE_BATCHES,
    PRODUCTION_TABLE_PRODUCTS,
    LocalInMemoryProductionAdapter,
    ProductionContractError,
    ProductionRoleContract,
    adapt_listing_record_to_production_row,
    build_idempotency_key,
    validate_p5_record_for_production,
)
from scripts.vademecum_ar.search_engine import (
    DEFAULT_PAGE_SIZE,
    MAX_PAGE_SIZE,
    SearchEngineError,
    search_production_catalog_keyset,
)

_TEST_SIGNING_KEY = b"unit-test-hmac-signing-key-32-bytes-min"


def _make_p5_record(
    *,
    dataset_key: str,
    idx: int,
    ingredient: str,
    brand: str,
    presentation: str = "500 MG COMPRIMIDOS",
    laboratory: str = "LAB AR SUR",
    effective_date: str = "2026-12-01",
    resource_id: str | None = None,
    data_role: str | None = None,
    territory_scope: str = "AR",
    external_code: str | None = None,
    price: Decimal | None = Decimal("2500.00"),
    copay: Decimal | None = None,
    importe_afiliado_raw: str | None = None,
    importe_afiliado_semantic_status: str | None = None,
) -> PamiListingRecord:
    code = (
        external_code
        if external_code is not None
        else (f"00{idx:05d}" if dataset_key == "entidades" else None)
    )
    resolved_role = data_role or (
        "listado_entidades_raw" if dataset_key == "entidades" else "listado_afiliados_raw"
    )
    resolved_res = resource_id or f"res-{dataset_key}-{effective_date}"
    traces: dict[str, FieldProvenance] = {
        "active_ingredient": FieldProvenance(
            ingredient, ingredient.upper(), dataset_key, "DROGA", effective_date
        ),
        "brand_name": FieldProvenance(
            brand, brand.upper(), dataset_key, "MARCA", effective_date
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
    resolved_semantic_status = importe_afiliado_semantic_status
    if importe_afiliado_raw is not None and resolved_semantic_status is None:
        resolved_semantic_status = "unverified"
    if dataset_key == "entidades" and importe_afiliado_raw is not None:
        traces["importe_afiliado_raw"] = FieldProvenance(
            importe_afiliado_raw,
            None,
            dataset_key,
            "IMPORTE AFILIADO",
            effective_date,
            semantic_status=resolved_semantic_status,
        )
    return PamiListingRecord(
        dataset_key=dataset_key,
        package_id=f"pkg-{dataset_key}",
        resource_id=resolved_res,
        effective_date=effective_date,
        data_role=resolved_role,
        territory_scope=territory_scope,
        license_id="CC-BY-4.0",
        attribution="PAMI CC BY 4.0",
        identity_key=f"pami:{dataset_key}:{effective_date}:item:{idx:05d}",
        identity_strategy="source_code_exact" if code else "deterministic_signature_sha256",
        source_row_index=idx + 1,
        raw_row_hash=f"hash-{dataset_key}-{effective_date}-{idx:05d}-{price or copay or 0}",
        price_amount=price if dataset_key == "entidades" else None,
        price_raw=f"$ {price}" if (dataset_key == "entidades" and price is not None) else None,
        coverage_pct=Decimal("50"),
        coverage_raw="50%",
        copay_amount=copay if dataset_key == "afiliados" else None,
        copay_raw=f"$ {copay}" if (dataset_key == "afiliados" and copay is not None) else None,
        importe_afiliado_raw=importe_afiliado_raw if dataset_key == "entidades" else None,
        importe_afiliado_semantic_status=resolved_semantic_status,
        field_traces=traces,
    )


class VademecumArPrompt6Tests(unittest.TestCase):
    def test_production_schema_roles_and_isolation_contract(self) -> None:
        self.assertEqual(PRODUCTION_SCHEMA_NAME, "ar_vademecum")
        self.assertEqual(PRODUCTION_TABLE_PRODUCTS, "ar_vademecum.ar_catalog_listings")
        self.assertEqual(PRODUCTION_TABLE_BATCHES, "ar_vademecum.ar_ingestion_runs")
        self.assertEqual(PRODUCTION_RPC_SEARCH, "ar_vademecum.ar_search_vademecum")

        role_contract = ProductionRoleContract()
        self.assertEqual(role_contract.target_environment, "production")
        self.assertTrue(role_contract.rls_enabled)
        self.assertTrue(role_contract.deny_by_default)
        self.assertFalse(role_contract.anon_grants_allowed)
        self.assertFalse(role_contract.touches_br_tables)
        self.assertFalse(role_contract.exposes_raw_payload_to_reader)
        self.assertFalse(role_contract.exposes_full_internal_provenance_to_reader)
        self.assertEqual(role_contract.ingest_role, "ar_vademecum_ingestor")
        self.assertEqual(role_contract.reader_role, "authenticated")
        self.assertTrue(role_contract.rpc_security_definer)
        self.assertEqual(role_contract.pinned_search_path, "pg_catalog, ar_vademecum, pg_temp")

        for forbidden_schema in ("staging", "public", "medications_br"):
            with self.assertRaises(ProductionContractError):
                LocalInMemoryProductionAdapter(schema_name=forbidden_schema)

    def test_validation_rejects_non_ar_cross_dataset_and_canonizes_p4_roles(self) -> None:
        br_rec = _make_p5_record(
            dataset_key="entidades",
            idx=1,
            ingredient="PARACETAMOL",
            brand="MARCA BR",
            territory_scope="BR",
        )
        with self.assertRaises(ProductionContractError):
            validate_p5_record_for_production(br_rec)

        bad_role = _make_p5_record(
            dataset_key="entidades",
            idx=2,
            ingredient="PARACETAMOL",
            brand="MARCA X",
            data_role="listado_afiliados_raw",
        )
        with self.assertRaises(ProductionContractError):
            validate_p5_record_for_production(bad_role)

        # Entidades no puede portar copago ni importe_afiliado semantic_status != unverified
        ent_with_copay = _make_p5_record(
            dataset_key="entidades",
            idx=3,
            ingredient="PARACETAMOL",
            brand="MARCA X",
        )
        ent_with_copay = PamiListingRecord(
            **{
                **ent_with_copay.__dict__,
                "copay_amount": Decimal("100.00"),
                "copay_raw": "$ 100.00",
            }
        )
        with self.assertRaises(ProductionContractError):
            validate_p5_record_for_production(ent_with_copay)

        ent_verified_importe = _make_p5_record(
            dataset_key="entidades",
            idx=4,
            ingredient="PARACETAMOL",
            brand="MARCA X",
            importe_afiliado_raw="$ 200.00",
            importe_afiliado_semantic_status="verified",
        )
        with self.assertRaises(ProductionContractError):
            validate_p5_record_for_production(ent_verified_importe)

        # Canonizacion P4 -> P3 conservando el input_data_role_p5 solo en provenance interna
        ent_p4 = _make_p5_record(
            dataset_key="entidades",
            idx=5,
            ingredient="LOSARTAN",
            brand="LOSARTAN SUR",
            data_role="listado_entidades_raw",
            importe_afiliado_raw="$ 450.00",
        )
        row_ent = adapt_listing_record_to_production_row(ent_p4, batch_id="batch-1")
        self.assertEqual(row_ent.data_role, "precios_y_listado_entidades_ar")
        self.assertEqual(row_ent.source_id, "pami_entidades_ckan")
        self.assertEqual(row_ent.internal_provenance_summary["input_data_role_p5"], "listado_entidades_raw")

        af_p4 = _make_p5_record(
            dataset_key="afiliados",
            idx=6,
            ingredient="LOSARTAN",
            brand="LOSARTAN AF",
            data_role="listado_afiliados_raw",
            price=None,
            copay=Decimal("320.00"),
        )
        row_af = adapt_listing_record_to_production_row(af_p4, batch_id="batch-2")
        self.assertEqual(row_af.data_role, "cobertura_y_copago_afiliados_ar")
        self.assertEqual(row_af.source_id, "pami_afiliados_ckan")

    def test_idempotency_key_atomic_batch_rollback_and_reconciliation(self) -> None:
        k1 = build_idempotency_key(
            dataset_key="entidades",
            effective_date="2026-12-01",
            resource_id="res-1",
            identity_key="id-1",
            raw_row_hash="h-1",
        )
        k2 = build_idempotency_key(
            dataset_key="entidades",
            effective_date="2026-12-02",
            resource_id="res-1",
            identity_key="id-1",
            raw_row_hash="h-1",
        )
        self.assertNotEqual(k1, k2)

        k_fallback = build_idempotency_key(
            dataset_key="entidades",
            effective_date="2026-12-01",
            resource_id="res-1",
            identity_key=" ",
            raw_row_hash="fallback-hash",
        )
        self.assertTrue(k_fallback.startswith("ar_prod:entidades:2026-12-01:"))

        adapter = LocalInMemoryProductionAdapter()
        r1 = _make_p5_record(
            dataset_key="entidades",
            idx=1,
            ingredient="PARACETAMOL",
            brand="MARCA A",
            price=Decimal("1000.00"),
        )
        r2 = _make_p5_record(
            dataset_key="entidades",
            idx=2,
            ingredient="PARACETAMOL",
            brand="MARCA B",
            price=Decimal("1200.00"),
        )
        audit1 = adapter.apply_p5_records(
            [r1, r2],
            dataset_key="entidades",
            effective_date="2026-12-01",
            resource_id="res-entidades-2026-12-01",
        )
        self.assertTrue(audit1.reconciled)
        self.assertEqual(audit1.inserted_count, 2)
        self.assertEqual(audit1.updated_count, 0)
        self.assertEqual(audit1.unchanged_count, 0)
        self.assertEqual(adapter.row_count, 2)

        # Re-ingesta con 1 sin cambios y 1 actualizado
        r1_updated = _make_p5_record(
            dataset_key="entidades",
            idx=1,
            ingredient="PARACETAMOL",
            brand="MARCA A",
            price=Decimal("1500.00"),
        )
        audit2 = adapter.apply_p5_records(
            [r1_updated, r2],
            dataset_key="entidades",
            effective_date="2026-12-01",
            resource_id="res-entidades-2026-12-01",
        )
        self.assertTrue(audit2.reconciled)
        self.assertEqual(audit2.updated_count, 1)
        self.assertEqual(audit2.unchanged_count, 1)
        self.assertEqual(audit2.inserted_count, 0)
        self.assertEqual(adapter.row_count, 2)

        # Lote con contaminacion de dataset debe abortar atomicamente sin mutar el store
        bad_wrong_dataset = _make_p5_record(
            dataset_key="afiliados",
            idx=3,
            ingredient="PARACETAMOL",
            brand="MARCA C",
            price=None,
            copay=Decimal("500.00"),
        )
        r2_modified = _make_p5_record(
            dataset_key="entidades",
            idx=2,
            ingredient="PARACETAMOL",
            brand="MARCA B",
            price=Decimal("9999.00"),
        )
        audit_abort = adapter.apply_p5_records(
            [r2_modified, bad_wrong_dataset],
            dataset_key="entidades",
            effective_date="2026-12-01",
            resource_id="res-entidades-2026-12-01",
        )
        self.assertFalse(audit_abort.reconciled)
        self.assertEqual(audit_abort.accepted_rows_count, 0)
        self.assertEqual(audit_abort.rejected_count, 2)
        self.assertIn("dataset_key_mismatch", audit_abort.rejection_reasons)
        # r2 sigue con su precio previo 1200.00 tras el abort atomico
        prices_by_brand = {r.brand_normalized: r.price_amount for r in adapter.list_rows()}
        self.assertEqual(prices_by_brand["MARCA B"], Decimal("1200.00"))
        self.assertEqual(adapter.row_count, 2)

    def test_cursor_hmac_key_length_tampering_version_and_scope_rejected(self) -> None:
        self.assertGreaterEqual(len(_TEST_SIGNING_KEY), MIN_SIGNING_KEY_BYTES)
        scope_ent = {"query": "IBUPROFENO", "dataset_key": "entidades", "page_size": 20}
        scope_af = {"query": "IBUPROFENO", "dataset_key": "afiliados", "page_size": 20}
        sort_key = (-0.95, "entidades", "2026-12-01", "id-10", "entidades:r1:row:2", "ik-10")

        with self.assertRaises(CursorError):
            encode_keyset_cursor(
                direction="next",
                sort_key_tuple=sort_key,
                scope_context=scope_ent,
                signing_key=b"too-short-key",
            )

        token = encode_keyset_cursor(
            direction="next",
            sort_key_tuple=sort_key,
            scope_context=scope_ent,
            signing_key=_TEST_SIGNING_KEY,
        )
        decoded = decode_keyset_cursor(
            token,
            expected_scope_context=scope_ent,
            signing_key=_TEST_SIGNING_KEY,
        )
        self.assertEqual(decoded["version"], CURSOR_VERSION)
        self.assertEqual(decoded["direction"], "next")
        self.assertEqual(tuple(decoded["sort_key"]), sort_key)

        # Tampering de firma o payload
        tampered = token[:-1] + ("A" if token[-1] != "A" else "B")
        with self.assertRaises(CursorError):
            decode_keyset_cursor(
                tampered,
                expected_scope_context=scope_ent,
                signing_key=_TEST_SIGNING_KEY,
            )

        # Cambio de contexto de consulta / filtros
        with self.assertRaises(CursorError):
            decode_keyset_cursor(
                token,
                expected_scope_context=scope_af,
                signing_key=_TEST_SIGNING_KEY,
            )

        # Version incompatible firmada con misma clave
        scope_json = json.dumps(scope_ent, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        bad_payload = json.dumps(
            {
                "v": 2,
                "d": "next",
                "k": list(sort_key),
                "s": hashlib.sha256(scope_json).hexdigest(),
            },
            sort_keys=True,
            separators=(",", ":"),
        ).encode("utf-8")
        encoded_bad = base64.urlsafe_b64encode(bad_payload).decode("ascii").rstrip("=")
        sig_bad = base64.urlsafe_b64encode(
            hmac.new(_TEST_SIGNING_KEY, encoded_bad.encode("ascii"), hashlib.sha256).digest()
        ).decode("ascii").rstrip("=")
        with self.assertRaises(CursorError):
            decode_keyset_cursor(
                f"{encoded_bad}.{sig_bad}",
                expected_scope_context=scope_ent,
                signing_key=_TEST_SIGNING_KEY,
            )

    def test_keyset_pagination_next_and_prev_dataset_isolation_and_public_projection(self) -> None:
        adapter = LocalInMemoryProductionAdapter()
        ent_records = [
            _make_p5_record(
                dataset_key="entidades",
                idx=i,
                ingredient="LOSARTAN",
                brand=f"LOSARTAN LAB {i:02d}",
                price=Decimal(f"{1000 + i}.00"),
                importe_afiliado_raw="$ 400.00" if i == 1 else None,
            )
            for i in range(1, 26)
        ]
        af_records = [
            _make_p5_record(
                dataset_key="afiliados",
                idx=i,
                ingredient="LOSARTAN",
                brand=f"LOSARTAN AF {i:02d}",
                price=None,
                copay=Decimal(f"{300 + i}.00"),
            )
            for i in range(1, 6)
        ]
        self.assertTrue(
            adapter.apply_p5_records(
                ent_records,
                dataset_key="entidades",
                effective_date="2026-12-01",
                resource_id="res-entidades-2026-12-01",
            ).reconciled
        )
        self.assertTrue(
            adapter.apply_p5_records(
                af_records,
                dataset_key="afiliados",
                effective_date="2026-12-01",
                resource_id="res-afiliados-2026-12-01",
            ).reconciled
        )
        all_rows = adapter.list_rows()

        # Por defecto consulta aislada por dataset_key="entidades" sin mezclar afiliados
        page1 = search_production_catalog_keyset(
            all_rows,
            "LOSARTAN",
            dataset_key="entidades",
            signing_key=_TEST_SIGNING_KEY,
            page_size=10,
        )
        self.assertEqual(page1.returned_count, 10)
        self.assertEqual(page1.total_matched, 25)
        self.assertTrue(page1.has_next)
        self.assertFalse(page1.has_prev)
        self.assertTrue(all(it["product"]["dataset_key"] == "entidades" for it in page1.items))
        self.assertTrue(all(it["product"]["copay_amount"] is None for it in page1.items))

        # Proyeccion publica nunca expone campos raw, hashes ni claves internas
        forbidden_public_fields = {
            "raw_row_hash",
            "brand_raw",
            "ingredient_text_raw",
            "presentation_raw",
            "laboratory_raw",
            "internal_provenance_summary",
            "field_traces",
            "idempotency_key",
            "identity_key",
        }
        for item in page1.items:
            self.assertEqual(set(item["product"].keys()) & forbidden_public_fields, set())

        seen_codes: list[str] = [it["product"]["external_code"] for it in page1.items]
        cur = page1.next_cursor
        page2 = None
        steps = 0
        while cur is not None:
            steps += 1
            self.assertLess(steps, 10)
            resp = search_production_catalog_keyset(
                all_rows,
                "LOSARTAN",
                dataset_key="entidades",
                signing_key=_TEST_SIGNING_KEY,
                cursor=cur,
                page_size=10,
            )
            if steps == 1:
                page2 = resp
            for it in resp.items:
                code = it["product"]["external_code"]
                self.assertNotIn(code, seen_codes)
                seen_codes.append(code)
            cur = resp.next_cursor

        self.assertEqual(len(seen_codes), 25)

        # Navegacion hacia atras (prev) desde pagina 2 vuelve exactamente a pagina 1
        assert page2 is not None and page2.prev_cursor is not None
        back_to_p1 = search_production_catalog_keyset(
            all_rows,
            "LOSARTAN",
            dataset_key="entidades",
            signing_key=_TEST_SIGNING_KEY,
            cursor=page2.prev_cursor,
            page_size=10,
        )
        self.assertFalse(back_to_p1.has_prev)
        self.assertTrue(back_to_p1.has_next)
        self.assertEqual(
            [it["product"]["external_code"] for it in back_to_p1.items],
            [it["product"]["external_code"] for it in page1.items],
        )

        # Afiliados se consulta de forma independiente sin mezclar price_amount
        af_page = search_production_catalog_keyset(
            all_rows,
            "LOSARTAN",
            dataset_key="afiliados",
            signing_key=_TEST_SIGNING_KEY,
            page_size=10,
        )
        self.assertEqual(af_page.total_matched, 5)
        self.assertEqual(af_page.returned_count, 5)
        self.assertTrue(all(it["product"]["dataset_key"] == "afiliados" for it in af_page.items))
        self.assertTrue(all(it["product"]["price_amount"] is None for it in af_page.items))

    def test_literal_search_limits_invalid_args_zero_network_and_12k_scale(self) -> None:
        adapter = LocalInMemoryProductionAdapter()
        records = [
            _make_p5_record(
                dataset_key="entidades",
                idx=1,
                ingredient="AMOXICILINA",
                brand="MOLECULA AMOX",
                importe_afiliado_raw="$ 450.00",
            ),
            _make_p5_record(
                dataset_key="entidades",
                idx=2,
                ingredient="AMOXICILINA + SULBACTAM",
                brand="COMBO AMOX",
            ),
        ]
        adapter.apply_p5_records(
            records,
            dataset_key="entidades",
            effective_date="2026-12-01",
            resource_id="res-amox-2026-12-01",
        )
        rows = adapter.list_rows()

        # Sin sinonimos inventados
        no_syn = search_production_catalog_keyset(
            rows,
            "NOEXISTE_SINONIMO_X",
            dataset_key="entidades",
            signing_key=_TEST_SIGNING_KEY,
        )
        self.assertEqual(no_syn.returned_count, 0)
        self.assertIsNone(no_syn.next_cursor)

        # Limite maximo acotado
        capped = search_production_catalog_keyset(
            rows,
            "AMOX",
            dataset_key="entidades",
            signing_key=_TEST_SIGNING_KEY,
            page_size=5000,
        )
        self.assertEqual(capped.page_size, MAX_PAGE_SIZE)
        self.assertEqual(DEFAULT_PAGE_SIZE, 20)
        self.assertTrue(capped.ambiguity_signals["no_synonym_or_equivalence_expansion"])
        self.assertFalse(capped.ambiguity_signals["clinical_recommendation"])

        # Validacion estricta de parametros y cursor manipulado en search_engine
        with self.assertRaises(SearchEngineError):
            search_production_catalog_keyset(
                rows, "AMOX", dataset_key="entidades", signing_key=_TEST_SIGNING_KEY, page_size=0
            )
        with self.assertRaises(SearchEngineError):
            search_production_catalog_keyset(
                rows, "   ", dataset_key="entidades", signing_key=_TEST_SIGNING_KEY
            )
        with self.assertRaises(SearchEngineError):
            search_production_catalog_keyset(
                rows, "AMOX", dataset_key="entidades", signing_key=_TEST_SIGNING_KEY, cursor="bad.cursor"
            )

        # Verificacion estatica: los modulos de P6 no importan clientes de red ni Supabase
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

        # Escala sintetica de 12.000 registros manteniendo integridad de paginacion keyset
        large_rows = [
            adapt_listing_record_to_production_row(
                _make_p5_record(
                    dataset_key="entidades",
                    idx=i,
                    ingredient="ENALAPRIL",
                    brand=f"ENALAPRIL GEN {i:05d}",
                    price=Decimal(f"{500 + (i % 400)}.00"),
                ),
                batch_id="batch-12k",
            )
            for i in range(1, 12001)
        ]
        page_12k = search_production_catalog_keyset(
            large_rows,
            "ENALAPRIL",
            dataset_key="entidades",
            signing_key=_TEST_SIGNING_KEY,
            page_size=50,
        )
        self.assertEqual(page_12k.total_matched, 12000)
        self.assertEqual(page_12k.returned_count, 50)
        self.assertTrue(page_12k.has_next)
        self.assertIsNotNone(page_12k.next_cursor)

        page2_12k = search_production_catalog_keyset(
            large_rows,
            "ENALAPRIL",
            dataset_key="entidades",
            signing_key=_TEST_SIGNING_KEY,
            cursor=page_12k.next_cursor,
            page_size=50,
        )
        self.assertEqual(page2_12k.returned_count, 50)
        self.assertTrue(page2_12k.has_prev)
        codes_p1 = {it["product"]["external_code"] for it in page_12k.items}
        codes_p2 = {it["product"]["external_code"] for it in page2_12k.items}
        self.assertEqual(codes_p1 & codes_p2, set())


if __name__ == "__main__":
    unittest.main()
