"""Unit tests for the Companion Runtime Template Factory helper and recipe (#1098)."""

from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

RUNTIME_DIR = Path(__file__).resolve().parent
if str(RUNTIME_DIR) not in sys.path:
    sys.path.insert(0, str(RUNTIME_DIR))

from template_factory import (  # noqa: E402
    DEFAULT_WHATSAPP_DELETE_TEMPLATE,
    REQUIRED_EXCLUSIONS,
    TemplateFactoryClient,
    load_template_file,
)


class _FakeBridge:
    def __init__(self) -> None:
        self.calls: list[tuple[str, str, dict | None]] = []

    def get(self, path: str) -> dict:
        self.calls.append(("GET", path, None))
        return {"ok": True, "path": path}

    def post(self, path: str, payload: dict | None = None) -> dict:
        self.calls.append(("POST", path, payload))
        return {"ok": True, "path": path}

    def _request_raw(self, method: str, path: str, body: bytes | None = None, content_type: str | None = None):
        payload = json.loads(body.decode("utf-8")) if body else None
        self.calls.append((method, path, payload))
        return 200, {}, json.dumps({"ok": True, "method": method, "path": path}).encode("utf-8")


class TemplateFactoryTest(unittest.TestCase):
    def test_whatsapp_delete_groups_recipe_contract(self) -> None:
        recipe = load_template_file(DEFAULT_WHATSAPP_DELETE_TEMPLATE)
        self.assertEqual(recipe["id"], "whatsapp_delete_groups")
        self.assertEqual(recipe["version"], "1.0.0")
        self.assertEqual(recipe["expected_package"], "com.whatsapp")
        self.assertEqual(recipe["execution_mode"], "batch_items")

        cfg = recipe["batch_config"]
        self.assertEqual(cfg["batch_size"], 5)
        self.assertTrue(cfg["require_group_only"])
        for exclusion in REQUIRED_EXCLUSIONS:
            self.assertIn(exclusion, cfg["default_exclusions"])
        self.assertTrue(cfg["dedup_scope"])
        self.assertGreaterEqual(len(cfg["cleanup_steps"]), 1)

        steps = recipe["steps"]
        verify_step = next(s for s in steps if s["id"] == "verify_non_participant")
        self.assertEqual(verify_step["on_precondition_fail"], "SKIP_ITEM")
        self.assertGreaterEqual(len(verify_step["selector_any_of"]), 2)

        confirm_step = next(s for s in steps if s["id"] == "confirm_delete_group")
        self.assertTrue(confirm_step["irreversible"])
        self.assertIn("post_assert_gone", confirm_step)

    def test_client_routes_crud_study_and_run_endpoints(self) -> None:
        bridge = _FakeBridge()
        client = TemplateFactoryClient(bridge)  # type: ignore[arg-type]

        client.study_capture(display_id=0, window_id=12)
        client.study_session_start("wa_audit", "com.whatsapp")
        client.study_session_snapshot("main_list")
        client.study_session_stop()
        client.create_template({"id": "demo_tpl", "version": "1.0.0"}, overwrite=True)
        client.update_template("demo_tpl", {"id": "demo_tpl", "version": "1.0.1"})
        client.export_templates("demo_tpl")
        client.import_templates([{"id": "demo_tpl", "version": "1.0.1"}], overwrite=True)
        client.run_template("demo_tpl", batch_size=5, dry_run=True, authorized_irreversible=False)
        client.delete_template("demo_tpl")
        client.stop_run()
        client.run_chain("multifunc_11", [{"phase_id": "p0", "template_id": "t0"}])
        client.resume_chain("chain-1234", authorized_phases=["p_wa_send"])
        client.chain_status()

        methods_and_paths = [(m, p) for m, p, _ in bridge.calls]
        self.assertEqual(
            methods_and_paths,
            [
                ("GET", "/v1/study/capture?display_id=0&window_id=12"),
                ("POST", "/v1/study/session/start"),
                ("POST", "/v1/study/session/snapshot"),
                ("POST", "/v1/study/session/stop"),
                ("POST", "/v1/templates"),
                ("PUT", "/v1/templates/demo_tpl"),
                ("GET", "/v1/templates/export?id=demo_tpl"),
                ("POST", "/v1/templates/import"),
                ("POST", "/v1/templates/demo_tpl/run"),
                ("DELETE", "/v1/templates/demo_tpl"),
                ("POST", "/v1/runs/stop"),
                ("POST", "/v1/chains/run"),
                ("POST", "/v1/chains/resume"),
                ("GET", "/v1/chains/status"),
            ],
        )


if __name__ == "__main__":
    unittest.main()
