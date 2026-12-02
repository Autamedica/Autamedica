"""Pruebas especificas de ingestion efimera PAMI (Prompt 4) sin red externa."""
from __future__ import annotations
import hashlib
import io
import json
from pathlib import Path
import shutil
import tempfile
import unittest
from urllib.error import HTTPError, URLError
from urllib.request import Request
import zipfile
import scripts.vademecum_ar.ckan_client as ckan_mod
from scripts.vademecum_ar.ckan_client import PamiIngestionError, SameHostStrictRedirectHandler, fetch_ckan_package_show, normalize_pami_https_url, validate_pami_https_url
import scripts.vademecum_ar.cli as cli_mod
from scripts.vademecum_ar.config import DATASET_SPECS
import scripts.vademecum_ar.fetcher as fetcher_mod
from scripts.vademecum_ar.fetcher import inspect_ephemeral_download, run_ephemeral_structural_ingestion
import scripts.vademecum_ar.normalizer as norm_mod
from scripts.vademecum_ar.validator import extract_effective_date, validate_cc_by_40_license, validate_package_and_select_resource
def _make_xlsx_bytes() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>')
        zf.writestr('xl/workbook.xml', '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"/>')
        zf.writestr('xl/sharedStrings.xml', '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="6" uniqueCount="6"><si><t>DROGA </t></si><si><t>MARCA </t></si><si><t>PRESENTACION</t></si><si><t>LABORATORIO</t></si><si><t>COBERTURA</t></si><si><t>COPAGO</t></si></sst>')
        zf.writestr('xl/worksheets/sheet1.xml', '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c><c r="E1" t="s"><v>4</v></c><c r="F1" t="s"><v>5</v></c></row><row r="2"><c r="A2" t="s"><v>0</v></c><c r="B2" t="s"><v>1</v></c><c r="C2" t="s"><v>2</v></c><c r="D2" t="s"><v>3</v></c><c r="E2"><v>50%</v></c><c r="F2"><v>1200</v></c></row></sheetData></worksheet>')
    return buf.getvalue()
class VademecumArPrompt4IngestionTests(unittest.TestCase):
    def test_https_normalization_and_redirect_guards(self) -> None:
        h = ckan_mod.ALLOWED_PAMI_HOST
        up = normalize_pami_https_url('http://' + h + '/dataset/probe.csv?x=1')
        self.assertEqual(up, 'https://' + h + '/dataset/probe.csv?x=1')
        validate_pami_https_url(up)
        with self.assertRaises(PamiIngestionError):
            validate_pami_https_url('http://' + h + '/dataset/probe.csv')
        with self.assertRaises(PamiIngestionError):
            validate_pami_https_url('https://evil.invalid/probe.csv')
        with self.assertRaises(PamiIngestionError):
            validate_pami_https_url('https://user:pass@' + h + '/probe.csv')
        with self.assertRaises(PamiIngestionError):
            validate_pami_https_url('https://' + h + ':8443/probe.csv')
        handler = SameHostStrictRedirectHandler()
        req_https = Request('https://' + h + '/a.csv', method='GET')
        with self.assertRaises(PamiIngestionError):
            handler.redirect_request(req_https, None, 302, 'Found', {'Location': 'http://' + h + '/a.csv'}, 'http://' + h + '/a.csv')
        with self.assertRaises(PamiIngestionError):
            handler.redirect_request(req_https, None, 302, 'Found', {'Location': 'https://attacker.invalid/a.csv'}, 'https://attacker.invalid/a.csv')
        ok_req = handler.redirect_request(req_https, None, 302, 'Found', {'Location': 'https://' + h + '/b.csv'}, 'https://' + h + '/b.csv')
        self.assertIsNotNone(ok_req)
        assert ok_req is not None
        self.assertTrue(ok_req.full_url.startswith('https://'))
    def test_ckan_validation_license_and_effective_date_rules(self) -> None:
        spec_e = DATASET_SPECS['entidades']
        spec_a = DATASET_SPECS['afiliados']
        self.assertNotEqual(spec_e.package_id, spec_a.package_id)
        self.assertNotEqual(spec_e.required_format, spec_a.required_format)
        with self.assertRaises(PamiIngestionError):
            validate_cc_by_40_license('CC-BY-SA-4.0', 'Creative Commons Attribution ShareAlike 4.0')
        with self.assertRaises(PamiIngestionError):
            validate_cc_by_40_license('CC-BY-4.0', 'Otro titulo')
        with self.assertRaises(PamiIngestionError):
            extract_effective_date('Sin fecha de vigencia')
        with self.assertRaises(PamiIngestionError):
            extract_effective_date('Fecha de vigencia: 01/12/2026 y Fecha de vigencia: 02/12/2026')
        with self.assertRaises(PamiIngestionError):
            extract_effective_date('Fecha de vigencia: 31/02/2026')
        bad_pkg = {'name': 'medicamentos-para-afiliados', 'id': 'id-a', 'title': 'Listado de precios de medicamentos para afiliados', 'license_id': 'CC-BY-4.0', 'license_title': 'Creative Commons Attribution 4.0', 'resources': []}
        with self.assertRaises(PamiIngestionError):
            validate_package_and_select_resource(spec_e, bad_pkg)
    def test_ckan_fetch_timeout_retry_and_invalid_json(self) -> None:
        calls = {'n': 0}
        orig_opener_fn = ckan_mod.build_pami_opener
        h = ckan_mod.ALLOWED_PAMI_HOST
        class _MockResponse(io.BytesIO):
            # urllib response contract consumed by fetch_url_bytes.
            headers = {}
            status = 200
            def __init__(self, payload: bytes, url: str):
                super().__init__(payload)
                self._url = url
            def geturl(self):
                return self._url
        class _FlakyOpener:
            def open(self, req, timeout=None):
                assert req.full_url.startswith('https://')
                calls['n'] += 1
                if calls['n'] == 1:
                    raise URLError('transient_reset')
                payload = json.dumps({'success': True, 'result': {'name': 'medicamentos-para-entidades', 'id': 'pkg-1', 'title': 'Listado de precios de medicamentos para entidades', 'license_id': 'CC-BY-4.0', 'license_title': 'Creative Commons Attribution 4.0', 'resources': [{'id': 'r1', 'name': 'csv', 'format': 'CSV', 'url': 'https://' + h + '/sample.csv', 'description': 'Fecha de vigencia: 01/12/2026'}]}}).encode('utf-8')
                return _MockResponse(payload, req.full_url)
        class _ErrOpener:
            def open(self, req, timeout=None):
                raise HTTPError(req.full_url, 404, 'Not Found', hdrs={}, fp=None)
        try:
            ckan_mod.build_pami_opener = lambda: _FlakyOpener()
            _, res = fetch_ckan_package_show('medicamentos-para-entidades', timeout_seconds=5.0)
            self.assertEqual(res['id'], 'pkg-1')
            self.assertEqual(calls['n'], 2)
            ckan_mod.build_pami_opener = lambda: _ErrOpener()
            with self.assertRaises(PamiIngestionError):
                fetch_ckan_package_show('medicamentos-para-entidades', timeout_seconds=5.0)
        finally:
            ckan_mod.build_pami_opener = orig_opener_fn
    def test_download_mime_signature_size_hash_and_cleanup(self) -> None:
        orig_fetch = fetcher_mod.fetch_url_bytes
        probe_url = 'https://' + ckan_mod.ALLOWED_PAMI_HOST + '/probe.csv'
        csv_b = b'ALFABETA;PRINCIPIO ACTIVO;MARCA COMERCIAL;PRESENTACION;LABORATORIO;PVP PAMI AL 01/12/2026;COBERTURA;IMPORTE AFILIADO\n1;A;B;C;D;100;50%;50\n'
        exp_hash = hashlib.sha256(csv_b).hexdigest()
        def _ok_fetch(url, **kwargs):
            return ckan_mod.HttpDownloadResult(requested_url=url, final_url=url, status_code=200, headers={'content-type': 'text/csv', 'content-length': str(len(csv_b))}, body_bytes=csv_b)
        def _html_fetch(url, **kwargs):
            return ckan_mod.HttpDownloadResult(requested_url=url, final_url=url, status_code=200, headers={'content-type': 'text/html'}, body_bytes=b'<html>err</html>')
        def _trunc_fetch(url, **kwargs):
            return ckan_mod.HttpDownloadResult(requested_url=url, final_url=url, status_code=200, headers={'content-type': 'text/csv', 'content-length': '9999'}, body_bytes=csv_b)
        try:
            fetcher_mod.fetch_url_bytes = _ok_fetch
            with inspect_ephemeral_download(probe_url, 'CSV') as s:
                self.assertEqual(s.sha256, exp_hash)
                self.assertEqual(s.byte_size, len(csv_b))
            self.assertTrue(s.temp_dir_removed)
            fetcher_mod.fetch_url_bytes = _html_fetch
            with self.assertRaises(PamiIngestionError):
                with inspect_ephemeral_download(probe_url, 'CSV'):
                    pass
            fetcher_mod.fetch_url_bytes = _trunc_fetch
            with self.assertRaises(PamiIngestionError):
                with inspect_ephemeral_download(probe_url, 'CSV'):
                    pass
            with self.assertRaises(PamiIngestionError):
                with inspect_ephemeral_download(probe_url, 'CSV', max_bytes=5):
                    pass
        finally:
            fetcher_mod.fetch_url_bytes = orig_fetch
    def test_raw_ingestion_reconciliation_unverified_importe_afiliado_and_no_p5_normalizer_call(self) -> None:
        csv_raw = ('ALFABETA;PRINCIPIO ACTIVO;MARCA COMERCIAL;PRESENTACION;LABORATORIO;PVP PAMI AL 01/12/2026;COBERTURA;IMPORTE AFILIADO\n00421;DROGA RAW;MARCA RAW;PRES RAW;LAB RAW;1000.00;100%;0.00\n;DROGA RAW;MARCA RAW;PRES RAW;LAB RAW;1000.00;100%;0.00\n;;;;;;;\n').encode('latin-1')
        tmp = Path(tempfile.mkdtemp(prefix='p4_ing_'))
        orig_norm = norm_mod.normalize_dataset_row
        called_p5 = {'n': 0}
        def _guard_norm(*args, **kwargs):
            called_p5['n'] += 1
            raise AssertionError('Prompt 4 no debe invocar normalizer.normalize_dataset_row')
        try:
            norm_mod.normalize_dataset_row = _guard_norm
            fp = tmp / 'e.csv'
            fp.write_bytes(csv_raw)
            rep, outcomes = run_ephemeral_structural_ingestion(dataset_key='entidades', expected_format='CSV', effective_date='2026-12-01', raw_bytes=csv_raw, temp_file_path=fp)
            self.assertTrue(rep.reconciled_ok)
            self.assertEqual(rep.total_rows_read, 3)
            self.assertEqual(rep.accepted_raw_count, 1)
            self.assertEqual(rep.quarantined_raw_count, 1)
            self.assertEqual(rep.empty_rows_count, 1)
            self.assertEqual(outcomes[0].unverified_semantic_columns['IMPORTE AFILIADO']['semantic_status'], 'unverified')
            self.assertEqual(outcomes[0].unverified_semantic_columns['IMPORTE AFILIADO']['raw_value'], '0.00')
            xlsx_b = _make_xlsx_bytes()
            xfp = tmp / 'a.xlsx'
            xfp.write_bytes(xlsx_b)
            rep_a, out_a = run_ephemeral_structural_ingestion(dataset_key='afiliados', expected_format='XLSX', effective_date='2026-12-01', raw_bytes=xlsx_b, temp_file_path=xfp)
            self.assertTrue(rep_a.reconciled_ok)
            self.assertEqual(rep_a.accepted_raw_count, 1)
            self.assertEqual(out_a[0].unverified_semantic_columns, {})
            self.assertEqual(called_p5['n'], 0)
        finally:
            norm_mod.normalize_dataset_row = orig_norm
            shutil.rmtree(tmp, ignore_errors=True)
    def test_cli_dry_run_integration_does_not_call_p5_normalizer(self) -> None:
        xlsx_b = _make_xlsx_bytes()
        orig_ckan = cli_mod.fetch_ckan_package_show
        orig_fetch = fetcher_mod.fetch_url_bytes
        orig_norm = norm_mod.normalize_dataset_row
        h = ckan_mod.ALLOWED_PAMI_HOST
        def _fake_ckan(pkg_id, **kwargs):
            return ckan_mod.HttpDownloadResult('https://' + h + '/api/3/action/package_show', 'https://' + h + '/api/3/action/package_show', 200, {}, b'{}'), {'name': 'medicamentos-para-afiliados', 'id': 'pkg-af', 'title': 'Listado de precios de medicamentos para afiliados', 'license_id': 'CC-BY-4.0', 'license_title': 'Creative Commons Attribution 4.0', 'metadata_modified': '2026-12-01T00:00:00', 'resources': [{'id': 'res-af', 'name': 'af.xlsx', 'format': 'XLSX', 'url': 'http://' + h + '/af.xlsx', 'description': 'Fecha de vigencia: 01/12/2026'}]}
        def _fake_dl(url, **kwargs):
            self.assertTrue(url.startswith('https://'))
            return ckan_mod.HttpDownloadResult(url, url, 200, {'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-length': str(len(xlsx_b))}, xlsx_b)
        def _boom(*args, **kwargs):
            raise AssertionError('CLI Prompt 4 no debe llamar normalize_dataset_row')
        buf = io.StringIO()
        orig_out = cli_mod.sys.stdout
        try:
            cli_mod.fetch_ckan_package_show = _fake_ckan
            fetcher_mod.fetch_url_bytes = _fake_dl
            norm_mod.normalize_dataset_row = _boom
            cli_mod.sys.stdout = buf
            rc = cli_mod.main(['--dry-run', '--dataset', 'afiliados'])
            self.assertEqual(rc, 0)
            parsed = json.loads(buf.getvalue())
            self.assertFalse(parsed['semantic_normalization_executed'])
            self.assertEqual(parsed['resource']['requested_https_url'], 'https://' + h + '/af.xlsx')
        finally:
            cli_mod.fetch_ckan_package_show = orig_ckan
            fetcher_mod.fetch_url_bytes = orig_fetch
            norm_mod.normalize_dataset_row = orig_norm
            cli_mod.sys.stdout = orig_out
if __name__ == '__main__':
    unittest.main()
