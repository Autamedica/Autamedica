"""Pruebas unitarias sinteticas exhaustivas para normalizacion y calidad PAMI (Prompt 5)."""
from __future__ import annotations
import ast
from decimal import Decimal
from pathlib import Path
import shutil
import tempfile
import unittest
import zipfile
from scripts.vademecum_ar.normalizer import PamiNormalizationError, build_deterministic_identity, normalize_dataset_row, normalize_text_conservative, parse_coverage_pct, parse_decimal_unambiguous, validate_headers_for_dataset
from scripts.vademecum_ar.quality import run_prompt5_normalization_pipeline
def _xlsx(target: Path, rows: list[list[str]]) -> None:
    all_strings = []
    idx_map: dict[str, int] = {}
    for r in rows:
        for c in r:
            if c not in idx_map:
                idx_map[c] = len(all_strings)
                all_strings.append(c)
    ss_items = ''.join('<si><t>' + s.replace('&','&amp;').replace('<','&lt;') + '</t></si>' for s in all_strings)
    ss_xml = f'<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="{len(all_strings)}" uniqueCount="{len(all_strings)}">{ss_items}</sst>'
    row_xml_parts = []
    for r_i, r in enumerate(rows, start=1):
        cells = []
        for c_i, val in enumerate(r):
            col_let = chr(ord('A') + c_i)
            s_idx = idx_map[val]
            cells.append(f'<c r="{col_let}{r_i}" t="s"><v>{s_idx}</v></c>')
        row_xml_parts.append(f'<row r="{r_i}">' + ''.join(cells) + '</row>')
    sh_xml = '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + ''.join(row_xml_parts) + '</sheetData></worksheet>'
    with zipfile.ZipFile(target, 'w', compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>')
        zf.writestr('xl/workbook.xml', '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"/>')
        zf.writestr('xl/sharedStrings.xml', ss_xml)
        zf.writestr('xl/worksheets/sheet1.xml', sh_xml)
class VademecumArPrompt5Tests(unittest.TestCase):
    def test_unambiguous_decimal_and_rejects_ambiguous_or_negative_or_nonfinite(self) -> None:
        ok, d1, _ = parse_decimal_unambiguous('$ 12345.60')
        self.assertTrue(ok) and self.assertEqual(d1, Decimal('12345.60'))
        ok2, d2, _ = parse_decimal_unambiguous('1.234,50')
        self.assertTrue(ok2) and self.assertEqual(d2, Decimal('1234.50'))
        for bad in ('', '   ', '$', 'abc', '1,23456', '1.2.3', '-10.00', 'NaN', 'Infinity', '-Infinity'):
            ok_b, _, _ = parse_decimal_unambiguous(bad)
            self.assertFalse(ok_b, f'Debio rechazar {bad!r}')
    def test_coverage_bounds_and_ambiguous_unitless_fraction_rejected(self) -> None:
        self.assertEqual(parse_coverage_pct('0%'), (True, Decimal('0'), None))
        self.assertEqual(parse_coverage_pct('100%'), (True, Decimal('100'), None))
        ok_amb, _, err_amb = parse_coverage_pct('0.5')
        self.assertFalse(ok_amb) and self.assertEqual(err_amb, 'ambiguous_unitless_coverage_fraction')
        ok_neg, _, _ = parse_coverage_pct('-5%')
        self.assertFalse(ok_neg)
    def test_zeros_observed_and_exact_decimal_serialization_without_float(self) -> None:
        hdrs = ['ALFABETA', 'PRINCIPIO ACTIVO', 'MARCA COMERCIAL', 'PRESENTACION', 'LABORATORIO', 'PVP PAMI AL 01/12/2026', 'COBERTURA', 'IMPORTE AFILIADO']
        cmap = validate_headers_for_dataset('entidades', hdrs)
        res = normalize_dataset_row(dataset_key='entidades', package_id='pkg-1', resource_id='res-1', effective_date='2026-12-01', data_role='listado_entidades_raw', territory_scope='AR', license_id='CC-BY-4.0', attribution='PAMI', col_map=cmap, row_index=2, cells=['00987', 'MOLECULA ZERO', 'MARCA ZERO', 'COMPRIMIDOS 10 MG', 'LAB ZERO', '$ 0.00', '100%', '$ 0.00'])
        self.assertEqual(res.status, 'accepted') and self.assertIsNotNone(res.listing_record)
        assert res.listing_record is not None
        ser = res.listing_record.to_serializable_dict()
        self.assertIsInstance(ser['price_amount'], str) and self.assertEqual(ser['price_amount'], '0.00')
        self.assertIsNone(ser['copay_amount'])
        self.assertEqual(ser['importe_afiliado_raw'], '$ 0.00')
        self.assertEqual(ser['importe_afiliado_semantic_status'], 'unverified')
    def test_entidades_vs_afiliados_separation_and_copay_mapping(self) -> None:
        tmp = Path(tempfile.mkdtemp(prefix='p5_sep_'))
        try:
            csv_b = ('ALFABETA;PRINCIPIO ACTIVO;MARCA COMERCIAL;PRESENTACION;LABORATORIO;PVP PAMI AL 01/12/2026;COBERTURA;IMPORTE AFILIADO\n00412;ACTIVO UNO;MARCA UNO;ENVASE 1;LAB UNO;$ 500.00;50%;$ 250.00\n').encode('latin-1')
            cfp = tmp / 'e.csv'
            cfp.write_bytes(csv_b)
            qe, re = run_prompt5_normalization_pipeline(dataset_key='entidades', expected_format='CSV', package_id='p-e', resource_id='r-e', effective_date='2026-12-01', data_role='d-e', territory_scope='AR', license_id='CC-BY-4.0', attribution='PAMI', raw_bytes=csv_b, temp_file_path=cfp)
            self.assertEqual(qe.zero_price_observed_count, 0)
            self.assertIsNone(qe.statistical_outlier_flags)
            self.assertIsNone(re[0].copay_amount) and self.assertIsNone(re[0].copay_raw)
            self.assertEqual(re[0].importe_afiliado_raw, '$ 250.00')
            self.assertEqual(re[0].importe_afiliado_semantic_status, 'unverified')
            xfp = tmp / 'a.xlsx'
            _xlsx(xfp, [['DROGA ', 'MARCA ', 'PRESENTACION', 'LABORATORIO', 'COBERTURA', 'COPAGO'], ['ACTIVO UNO', 'MARCA UNO', 'ENVASE 1', 'LAB UNO', '50%', '0']])
            qa, ra = run_prompt5_normalization_pipeline(dataset_key='afiliados', expected_format='XLSX', package_id='p-a', resource_id='r-a', effective_date='2026-12-01', data_role='d-a', territory_scope='AR', license_id='CC-BY-4.0', attribution='PAMI', raw_bytes=xfp.read_bytes(), temp_file_path=xfp)
            self.assertIsNone(ra[0].price_amount) and self.assertIsNone(ra[0].price_raw)
            self.assertEqual(ra[0].copay_amount, Decimal('0'))
            self.assertEqual(qa.zero_copay_observed_count, 1)
            self.assertTrue(qe.reconciled_ok and qa.reconciled_ok)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
    def test_identity_duplicates_conflicts_reconciliation_and_no_clinical_inference(self) -> None:
        id_e, st_e = build_deterministic_identity(dataset_key='entidades', effective_date='2026-12-01', external_code='00771', ingredient_norm='DROGA X', brand_norm='MARCA X', presentation_norm='CAPSULAS 20 MG VIA ORAL', laboratory_norm='LAB X')
        id_a, st_a = build_deterministic_identity(dataset_key='afiliados', effective_date='2026-12-01', external_code=None, ingredient_norm='DROGA X', brand_norm='MARCA X', presentation_norm='CAPSULAS 20 MG VIA ORAL', laboratory_norm='LAB X')
        self.assertEqual(st_e, 'source_code_exact') and self.assertIn(':00771', id_e)
        self.assertEqual(st_a, 'deterministic_signature_sha256') and self.assertNotEqual(id_e, id_a)
        tmp = Path(tempfile.mkdtemp(prefix='p5_dup_'))
        try:
            dup_csv = ('ALFABETA;PRINCIPIO ACTIVO;MARCA COMERCIAL;PRESENTACION;LABORATORIO;PVP PAMI AL 01/12/2026;COBERTURA;IMPORTE AFILIADO\n0010;ING A;BR A;PR A;LB A;$ 100.00;50%;$ 50.00\n0010;ING A;BR A;PR A;LB A;$ 100.00;50%;$ 50.00\n0010;ING A;BR A;PR A;LB A;$ 200.00;50%;$ 100.00\n;;;;;;;\n').encode('latin-1')
            fp = tmp / 'd.csv'
            fp.write_bytes(dup_csv)
            q, recs = run_prompt5_normalization_pipeline(dataset_key='entidades', expected_format='CSV', package_id='p1', resource_id='r1', effective_date='2026-12-01', data_role='r', territory_scope='AR', license_id='CC-BY-4.0', attribution='A', raw_bytes=dup_csv, temp_file_path=fp)
            self.assertEqual(q.total_rows_read, 4)
            self.assertEqual(q.accepted_count, 1)
            self.assertEqual(q.empty_rows_count, 1)
            self.assertEqual(q.quarantined_count, 2)
            self.assertEqual(q.exact_duplicate_identity_count, 1)
            self.assertEqual(q.conflicting_duplicate_identity_count, 1)
            self.assertEqual(len(recs), 1)
            self.assertEqual(recs[0].source_row_index, 2) and self.assertTrue(len(recs[0].raw_row_hash) == 64)
            self.assertTrue(recs[0].field_traces['active_ingredient'].raw_value == 'ING A')
            self.assertTrue(hasattr(recs[0], 'price_amount') and not hasattr(recs[0], 'therapeutic_equivalent'))
            with self.assertRaises(PamiNormalizationError):
                validate_headers_for_dataset('entidades', ['ALFABETA', 'PRINCIPIO ACTIVO'])
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
    def test_p5_has_no_http_ckan_imports_and_normalizer_has_no_http_calls(self) -> None:
        p_norm = Path(__file__).resolve().parent.parent / 'normalizer.py'
        p_qual = Path(__file__).resolve().parent.parent / 'quality.py'
        for mod_path in (p_norm, p_qual):
            tree = ast.parse(mod_path.read_text(encoding='utf-8-sig'))
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        self.assertNotIn('urllib', alias.name) and self.assertNotIn('http', alias.name)
                elif isinstance(node, ast.ImportFrom):
                    mod_s = node.module or ''
                    for b in ('ckan_client', 'fetcher', 'urllib', 'http'): self.assertNotIn(b, mod_s)
if __name__ == '__main__':
    unittest.main()
