"""Dry-only unittest suite for the updated AutaMedica Android E2E QA toolkit (#1295)."""
from __future__ import annotations

import contextlib
import io
import json
from pathlib import Path
import re
import sys
import tempfile
import unittest
from unittest import mock

ANDROID_E2E_DIR = Path(__file__).resolve().parent
TOOLKIT_DIR = ANDROID_E2E_DIR / "toolkit"
for entry in (ANDROID_E2E_DIR, TOOLKIT_DIR):
    if str(entry) not in sys.path:
        sys.path.insert(0, str(entry))

import qa_contract  # noqa: E402
import qa_runner  # noqa: E402


EXPECTED_NEW_V3_CASES = (
    "E2-dispatch-escalera-2-5-10",
    "E2-cancelar-consulta-perfil-1267",
    "E3-pago-bricks-guardia-web",
    "E3-pago-bricks-android-3-superficies",
    "E3-pago-credito-sin-repagar",
    "E3-pago-moneda-ar-br-credencial",
    "E5-receta-1288-punta-a-punta-ar",
    "E5-farmaco-vademecum-teclado-1273",
    "E6-certificado-android-1286-ambos-lados",
    "E6-ordenes-doble-factor-1289",
    "E7-vademecum-validador-android-1291",
    "E8-design-motion-estados-semanticos",
    "E8-sentry-iabjs-ruido-1279",
)

EXPECTED_PLAYBOOKS = (
    "certificado.md",
    "dispatch-escalera.md",
    "examenes.md",
    "pago-admin.md",
    "pago-credito.md",
    "receta.md",
    "vademecum.md",
    "videollamada.md",
)


def _forbid_subprocess(*_args: object, **_kwargs: object) -> object:
    raise AssertionError("Subprocess execution is forbidden during dry QA toolkit unit tests")


def _clean_xml() -> str:
    return (
        "<hierarchy>"
        '<node class="android.widget.Button" resource-id="com.autamedica.android:id/rx_submit" '
        'content-desc="Emitir receta" text="Emitir receta" bounds="[0,0][300,180]" clickable="true" />'
        "</hierarchy>"
    )


class _FakeDriver:
    def __init__(self, xml: str | None = None, *, screenshot_exists: bool = True) -> None:
        self._xml = xml if xml is not None else _clean_xml()
        self._screenshot_exists = screenshot_exists
        self.actions: list[dict[str, object]] = []
        self.screenshots: list[Path] = []

    def ui_xml(self) -> str:
        return self._xml

    def screenshot(self, dest_path: Path) -> Path | None:
        if not self._screenshot_exists:
            return None
        dest_path.parent.mkdir(parents=True, exist_ok=True)
        dest_path.write_bytes(b"PNG-SYNTHETIC")
        self.screenshots.append(dest_path)
        return dest_path

    def logcat_tail(self, _lines: int = 200) -> list[str]:
        return ["INFO ok_line"]

    def perform_step(self, step: dict[str, object]) -> dict[str, object]:
        self.actions.append(dict(step))
        return {"ok": True}


class MatrixV3IntegrityTests(unittest.TestCase):
    def test_matrix_v3_validates_cleanly_with_full_v3_coverage(self) -> None:
        data = qa_runner.load_matrix()
        self.assertEqual(qa_runner.validate_matrix(data), [])
        self.assertEqual(data["version"], 3)
        self.assertEqual(len(data["flows"]), 8)
        self.assertEqual(len(data["cases"]), 74)

        accounts = data["accounts"]
        self.assertEqual(len(accounts), 9)
        self.assertEqual(sum(1 for a in accounts if a.get("verified")), 3)
        self.assertEqual(sum(1 for a in accounts if not a.get("verified")), 6)
        maximiliano = next(a for a in accounts if a["id"] == "MAXIMILIANO_QA_AR")
        self.assertTrue(maximiliano["protected"])

        denom = data["denominator"]
        self.assertEqual(denom["legacy_24_baseline"], 24)
        self.assertEqual(denom["v2_cases"], 61)
        self.assertEqual(denom["total_cases"], 74)
        self.assertEqual(denom["live_executed"], 0)

        case_ids = {c["id"] for c in data["cases"]}
        for expected_id in EXPECTED_NEW_V3_CASES:
            self.assertIn(expected_id, case_ids)

        for pb_name in EXPECTED_PLAYBOOKS:
            self.assertTrue((TOOLKIT_DIR / "playbooks" / pb_name).is_file(), pb_name)

        payments = data["payments"]
        self.assertEqual(payments["ar_consultation_ars"], 38000)
        self.assertEqual(payments["ar_doctor_fee_ars"], 15000)
        self.assertEqual(payments["currencies"], {"AR": "ARS", "BR": "BRL"})
        self.assertEqual(set(payments["checkout_modes"]), {"bricks_embedded", "checkout_pro_fallback"})
        self.assertEqual(
            set(payments["bricks_surfaces"]),
            {"web_guardia", "android_guardia", "android_turnos", "android_billetera"},
        )

    def test_matrix_v3_contains_zero_pii_or_secrets(self) -> None:
        raw_text = (TOOLKIT_DIR / "matrix.json").read_text(encoding="utf-8")
        self.assertNotRegex(raw_text, r"(?i)[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}")
        self.assertNotRegex(raw_text, r"\b(?:sb_secret|sk_live|APP_USR)[-_][A-Za-z0-9_-]{8,}\b")
        self.assertNotRegex(raw_text, r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b")


class DryRunAndMetadataTests(unittest.TestCase):
    def test_default_dry_run_writes_canonical_0_of_74_report_without_subprocess(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir, mock.patch(
            "subprocess.run", side_effect=_forbid_subprocess
        ), mock.patch("subprocess.Popen", side_effect=_forbid_subprocess):
            stdout = io.StringIO()
            with contextlib.redirect_stdout(stdout):
                rc = qa_runner.main(
                    [
                        "--out",
                        tmpdir,
                        "--app-version",
                        "1.2.59+69",
                        "--main-sha",
                        "6110fbca4",
                        "--qa-account",
                        "QA_DOCTOR_AR_APPROVED",
                        "--layer",
                        "device",
                    ]
                )
            self.assertEqual(rc, 0)
            out_path = Path(tmpdir)
            plan_json = json.loads((out_path / "plan.json").read_text(encoding="utf-8"))
            results_json = json.loads((out_path / "results.json").read_text(encoding="utf-8"))
            report_md = (out_path / "report.md").read_text(encoding="utf-8")

            for payload in (plan_json, results_json):
                self.assertFalse(payload["live"])
                self.assertEqual(payload["live_executed"], 0)
                self.assertEqual(payload["total_cases"], 74)
                self.assertEqual(payload["denominator"], "0/74")
                meta = payload["metadata"]
                self.assertEqual(meta["app_version"], "1.2.59+69")
                self.assertEqual(meta["main_sha"], "6110fbca4")
                self.assertEqual(meta["qa_account"], "QA_DOCTOR_AR_APPROVED")
                self.assertEqual(meta["layer"], "device")
                self.assertFalse(meta["merge_is_apto"])

            allowed = {s.value for s in qa_contract.CaseStatus}
            for item in results_json["results"]:
                self.assertIn(item["status"], allowed)
                self.assertEqual(item["status"], "NOT_TESTED")
            self.assertIn("merge no equivale a APTO", report_md)
            self.assertIn("1.2.59+69", report_md)
            self.assertIn("6110fbca4", report_md)


class SecurityGatesTests(unittest.TestCase):
    def test_live_cli_security_gates_return_exit_code_2(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir, contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(qa_runner.main(["--run", "--out", tmpdir]), 2)
            self.assertEqual(
                qa_runner.main(["--live", "--run", "--case", "E5-receta-1288-punta-a-punta-ar", "--out", tmpdir]),
                2,
            )
            self.assertEqual(
                qa_runner.main(["--live", "--run", "--case", "E3-pago-ar", "--allow-writes", "--out", tmpdir]),
                2,
            )
            self.assertEqual(
                qa_runner.main(
                    [
                        "--live",
                        "--run",
                        "--case",
                        "E3-pago-ar",
                        "--allow-writes",
                        "--allow-payment",
                        "--out",
                        tmpdir,
                    ]
                ),
                2,
            )

    def test_executor_blocks_non_tty_supervised_and_protected_account_writes(self) -> None:
        data = qa_runner.load_matrix()
        pago_case = next(c for c in data["cases"] if c["id"] == "E3-pago-ar")
        with tempfile.TemporaryDirectory() as tmpdir:
            executor = qa_runner.Executor(
                matrix=data,
                out_dir=Path(tmpdir),
                driver=_FakeDriver(),
                query_hook=qa_runner.QueryHook(),
                console=qa_runner.Console(is_tty=False),
                allow_writes=True,
                allow_payment=True,
            )
            res_sup = executor.run_case(pago_case)
            self.assertEqual(res_sup["status"], "BLOCKED")
            self.assertIn("supervised_requires_interactive_tty", res_sup["reasons"])

            synthetic_max = {
                "id": "SYNTH-MAXIMILIANO-WRITE",
                "flow": "F5-receta",
                "title": "Blocked write on Maximiliano",
                "actor": "MAXIMILIANO_QA_AR",
                "layer": "device",
                "supervised": False,
                "steps": [{"id": "s01", "kind": "act", "risk": "write_qa", "text": "Write attempt"}],
            }
            res_prot = executor.run_case(synthetic_max)
            self.assertEqual(res_prot["status"], "BLOCKED")
            self.assertTrue(any(r.startswith("protected_account_read_only") for r in res_prot["reasons"]))


class FinalScreenshotGateTests(unittest.TestCase):
    def test_contract_and_runner_enforce_inspected_final_screenshot(self) -> None:
        self.assertEqual(qa_contract.evaluate_final_screenshot(None, False), qa_contract.CaseStatus.NOT_TESTED)
        self.assertEqual(qa_contract.evaluate_final_screenshot("/tmp/final.png", False), qa_contract.CaseStatus.WARN)
        self.assertEqual(qa_contract.evaluate_final_screenshot("/tmp/final.png", True), qa_contract.CaseStatus.PASS)

        data = qa_runner.load_matrix()
        read_case = {
            "id": "SYNTH-SCREENSHOT-GATE",
            "flow": "F1-onboarding-login",
            "title": "Screenshot inspection gate check",
            "actor": "QA_DOCTOR_AR_APPROVED",
            "layer": "device",
            "supervised": False,
            "steps": [{"id": "s01", "kind": "observe", "risk": "read", "text": "Observe clean screen"}],
        }
        with tempfile.TemporaryDirectory() as tmpdir:
            ex_uninspected = qa_runner.Executor(
                matrix=data,
                out_dir=Path(tmpdir) / "uninspected",
                driver=_FakeDriver(),
                query_hook=qa_runner.QueryHook(),
                console=qa_runner.Console(is_tty=False),
                inspect_final_default=False,
            )
            res_warn = ex_uninspected.run_case(read_case)
            self.assertEqual(res_warn["status"], "WARN")
            self.assertIn("missing_or_uninspected_final_screenshot", res_warn["reasons"])

            ex_inspected = qa_runner.Executor(
                matrix=data,
                out_dir=Path(tmpdir) / "inspected",
                driver=_FakeDriver(),
                query_hook=qa_runner.QueryHook(),
                console=qa_runner.Console(is_tty=False),
                inspect_final_default=True,
            )
            res_pass = ex_inspected.run_case(read_case)
            self.assertEqual(res_pass["status"], "PASS")
            self.assertTrue(res_pass["evidence"]["final_screenshot_inspected"])


class SelectorsAndWebViewTests(unittest.TestCase):
    def test_accessibility_selectors_and_webview_zero_label_detection(self) -> None:
        xml_ok = (
            "<hierarchy>"
            '<node class="android.widget.Button" resource-id="com.autamedica.android:id/pharmacy_intake_submit" '
            'content-desc="Solicitar atencion" test-tag="intake_submit_tag" bounds="[0,0][300,180]" clickable="true" />'
            '<node class="android.webkit.WebView" resource-id="com.autamedica.android:id/payment_webview">'
            '<node class="android.view.View" text="Pagar consulta" bounds="[0,0][300,180]" />'
            "</node></hierarchy>"
        )
        nodes = qa_runner.extract_accessibility_nodes(xml_ok)
        labels = qa_runner.ui_labels(xml_ok)
        verify_ok = qa_runner.eval_verify(
            {
                "hard": {
                    "selectors_present": [
                        {"strategy": "resource_id", "value": "pharmacy_intake_submit"},
                        {"strategy": "test_tag", "value": "intake_submit_tag"},
                    ],
                    "selectors_absent": [{"strategy": "resource_id", "value": "rx_error_banner"}],
                }
            },
            labels,
            nodes=nodes,
        )
        self.assertTrue(verify_ok["passed"])
        self.assertEqual(qa_runner.detect_webview_zero_labels(xml_ok), [])

        xml_empty_webview = (
            "<hierarchy>"
            '<node class="android.webkit.WebView" resource-id="com.autamedica.android:id/blank_wv">'
            '<node class="android.view.View" text="" content-desc="" />'
            "</node></hierarchy>"
        )
        wv_hits = qa_runner.detect_webview_zero_labels(xml_empty_webview)
        self.assertEqual(len(wv_hits), 1)
        self.assertIn("webview-sin-labels", wv_hits[0])


class FrictionAndSemanticUiTests(unittest.TestCase):
    def test_cuir_0268_and_farmalink_honest_state_rules(self) -> None:
        valid_cuir = "0268" + ("0" * 34) + "123"
        self.assertEqual(len(valid_cuir), 41)
        ok_texts = [f"CUIR {valid_cuir}", "Farmalink prod pendiente de credenciales"]
        self.assertEqual(qa_runner.detect_friction(ok_texts, active_blockers={"CUIR_AR_FARMALINK"}), [])
        self.assertIn(valid_cuir, qa_runner.redact_text(f"CUIR {valid_cuir}"))

        bad_cuir_hits = qa_runner.detect_friction(["CUIR: AB12345678"])
        self.assertTrue(any(h.startswith("cuir-invalido-o-simulado") for h in bad_cuir_hits))

        fake_farmalink_hits = qa_runner.detect_friction(
            ["Farmalink confirmado sin credenciales"],
            active_blockers={"CUIR_AR_FARMALINK"},
        )
        self.assertTrue(any(h.startswith("farmalink-falso-exito") for h in fake_farmalink_hits))

    def test_semantic_colors_motion_and_small_targets(self) -> None:
        distinct = {"receta": "#0ea5e9", "certificado": "#16a34a", "orden": "#7c3aed"}
        self.assertEqual(qa_runner.check_semantic_ui_friction(color_by_function=distinct), [])

        all_blue = {"receta": "#0ea5e9", "certificado": "#0ea5e9", "orden": "#0ea5e9"}
        mono_hits = qa_runner.check_semantic_ui_friction(color_by_function=all_blue)
        self.assertTrue(any(h.startswith("color-monocromatico-todo-azul") for h in mono_hits))

        motion_hits = qa_runner.check_semantic_ui_friction(
            motion_events=[
                {"name": "card_enter", "duration_ms": 420, "uses_token": False, "respects_reduced_motion": False}
            ]
        )
        self.assertEqual(motion_hits, ["motion-sin-tokens:card_enter"])

        small_btn_xml = (
            "<hierarchy>"
            '<node class="android.widget.Button" resource-id="tiny_btn" bounds="[0,0][90,90]" clickable="true" />'
            "</hierarchy>"
        )
        self.assertTrue(any(h.startswith("small-target:tiny_btn") for h in qa_runner.small_targets(small_btn_xml)))


class RedactionAndContractTests(unittest.TestCase):
    def test_redacts_pii_tokens_jwts_provider_keys_passwords_and_cards(self) -> None:
        sample = (
            "email=medico.prueba@example.org cpf=123.456.789-01 dni=30123456 "
            "tel=+54 9 11 4555-1234 Authorization: Bearer supersecret_token_value "
            "jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3OCJ9.signature123456 "
            "sb=sb_secret_abcdefghijklmnop mp=APP_USR-1234567890-abcdef "
            "password=MiClaveSecreta99 card=4532-1234-5678-9012"
        )
        redacted = qa_runner.redact_text(sample)
        for forbidden in (
            "medico.prueba@example.org",
            "123.456.789-01",
            "30123456",
            "4555-1234",
            "supersecret_token_value",
            "eyJhbGciOiJIUzI1NiJ9",
            "sb_secret_abcdefghijklmnop",
            "APP_USR-1234567890-abcdef",
            "MiClaveSecreta99",
            "4532-1234-5678-9012",
        ):
            self.assertNotIn(forbidden, redacted)

        report_scrubbed = qa_runner.scrub_report({"nested": [sample], "log": sample})
        self.assertNotIn("MiClaveSecreta99", json.dumps(report_scrubbed))
        self.assertEqual(
            qa_runner.filter_logcat([f"TRACE {sample}", "other"], [r"REDACTED|TRACE"]),
            [f"TRACE {redacted}"],
        )

    def test_qa_contract_live_context_preserves_original_5_key_metadata(self) -> None:
        legacy_meta = qa_contract.collect_metadata(
            commit_sha="6110fbca4",
            apk_version="1.2.59+69",
            device="pixel",
            resolution="1080x2400",
            locale="es-AR",
        )
        self.assertEqual(
            set(legacy_meta) - {"metadata_complete"},
            {"commit_sha", "apk_version", "device", "resolution", "locale"},
        )
        live_ctx = qa_contract.collect_live_run_context(
            app_version="1.2.59+69",
            main_sha="6110fbca4",
            qa_account="QA_DOCTOR_AR_APPROVED",
            layer="device",
            final_screenshot_path="/tmp/final.png",
            final_screenshot_inspected=True,
        )
        self.assertTrue(live_ctx["context_complete"])
        self.assertFalse(live_ctx["merge_is_apto"])


if __name__ == "__main__":
    unittest.main()
