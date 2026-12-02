#!/usr/bin/env python3
"""Automated unit & integration tests for Autamedica Android Companion P0/P1 runtime."""

from __future__ import annotations

import json
import tempfile
import unittest
import urllib.error
from pathlib import Path
from typing import Any

import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import companion_runtime as cr


class FakeBridge:
    """In-memory CompanionBridge double simulating WebView, EventBus, and v0.7/v0.8 IPC."""

    def __init__(self) -> None:
        self.url = "https://www.google.com"
        self.title = "Google"
        self.elements: list[dict[str, Any]] = []
        self.gate_active = False
        self.gate_kind = "NONE"
        self.gate_rule = ""
        self.gate_summary = ""
        self.flushed_count = 0
        self.transitions: list[tuple[str, dict[str, Any]]] = []
        self.clicks: list[str] = []
        self.fills: list[tuple[str, str]] = []
        self.navigations: list[str] = []

    def health(self) -> dict[str, Any]:
        return {"ok": True, "eventBusSeq": 10}

    def browser_navigate(self, url: str) -> dict[str, Any]:
        self.url = url
        self.navigations.append(url)
        return {"ok": True}

    def browser_wait(self, selector: str = "", text: str = "", timeout_ms: int = 8000) -> dict[str, Any]:
        return {"ok": True, "matched": True}

    def browser_state(self) -> dict[str, Any]:
        return {"ok": True, "ready": True, "url": self.url, "title": self.title}

    def browser_snapshot(self) -> list[dict[str, Any]]:
        return list(self.elements)

    def browser_fill(self, selector: str, value: str) -> dict[str, Any]:
        self.fills.append((selector, value))
        return {"ok": True}

    def browser_click(self, selector: str) -> dict[str, Any]:
        self.clicks.append(selector)
        return {"ok": True}

    def browser_gate_check(self) -> dict[str, Any]:
        return {
            "ok": True,
            "detected": self.gate_active,
            "kind": self.gate_kind if self.gate_active else "NONE",
            "matchedRule": self.gate_rule,
            "url": self.url,
            "summary": self.gate_summary,
        }

    def session_flush(self) -> dict[str, Any]:
        self.flushed_count += 1
        return {"ok": True, "lastUrl": self.url}

    def execution_transition(self, action: str, **kwargs: Any) -> dict[str, Any]:
        self.transitions.append((action, kwargs))
        return {"ok": True}

    def post(self, path: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
        if path == "/v1/events/wait":
            return {"ok": not self.gate_active}
        return {"ok": True}


class CompanionRuntimeP0Test(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.tmp_dir = Path(self.tmp.name)
        self.db_path = self.tmp_dir / "jobs.db"
        self.flags_path = self.tmp_dir / "flags.json"
        self.jsonl_path = self.tmp_dir / "events.jsonl"
        self.store = cr.SqliteJobStore(db_path=self.db_path, jsonl_path=self.jsonl_path)
        self.flags = cr.FeatureFlags(path=self.flags_path)

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def test_hitl_transition_running_awaiting_user_resuming_completed(self) -> None:
        bridge = FakeBridge()
        notifications: list[tuple[str, str, str]] = []
        step0_calls = {"count": 0}

        def fake_http(req: Any, timeout_s: float) -> tuple[int, dict[str, str], bytes, str]:
            step0_calls["count"] += 1
            return 200, {"content-type": "application/json"}, b'{"ready":true}', req.full_url

        # Step 1 triggers a 2FA gate on first WebView visit, then redirects to /dashboard once authenticated
        state_sim = {"authenticated": False}
        orig_navigate = bridge.browser_navigate

        def nav_with_gate(url: str) -> dict[str, Any]:
            if state_sim["authenticated"] and url == "https://doctor.autamedica.com":
                orig_navigate("https://doctor.autamedica.com/dashboard")
                return {"ok": True}
            orig_navigate(url)
            if not state_sim["authenticated"]:
                bridge.gate_active = True
                bridge.gate_kind = "TWO_FACTOR_AUTH"
                bridge.gate_rule = "otp_input_field"
                bridge.gate_summary = "2FA requerido en portal"
            return {"ok": True}

        bridge.browser_navigate = nav_with_gate  # type: ignore[method-assign]

        def resolve_user_gate(job: cr.JobRecord, sig: cr.GateSignal, token: cr.CancellationToken) -> bool:
            self.assertEqual(cr.ExecutionState.AWAITING_USER, job.state)
            self.assertEqual(cr.GateKind.TWO_FACTOR_AUTH, sig.kind)
            state_sim["authenticated"] = True
            bridge.gate_active = False
            bridge.gate_kind = "NONE"
            bridge.url = "https://doctor.autamedica.com/dashboard"
            return True

        orch = cr.HitlOrchestrator(
            store=self.store,
            bridge=bridge,  # type: ignore[arg-type]
            flags=self.flags,
            api_connector=cr.ApiConnector(http_opener=fake_http),
            notifier=lambda jid, rsn, url: notifications.append((jid, rsn, url)),
            user_gate_resolver=resolve_user_gate,
        )

        job = orch.enqueue(
            "doctor_sync",
            [
                cr.FlowStep(name="api_health", action="api", api_spec={"url": "https://api.autamedica.com/health"}),
                cr.FlowStep(
                    name="portal_login",
                    action="navigate",
                    url="https://doctor.autamedica.com",
                    expect={"url_contains": "/dashboard"},
                ),
            ],
            job_id="job-hitl-1",
        )
        done = orch.run_job(job.job_id, wait_for_user=True)

        self.assertEqual(cr.ExecutionState.COMPLETED, done.state)
        self.assertEqual(2, done.step_index)
        self.assertEqual(1, step0_calls["count"], "Completed step 0 must not re-run after HITL resume")
        self.assertEqual(1, len(notifications))
        self.assertEqual(1, bridge.flushed_count)

        events = self.store.list_events(job.job_id, limit=20)
        state_seq = [(e["from_state"], e["to_state"]) for e in events]
        self.assertIn(("IDLE", "RUNNING"), state_seq)
        self.assertIn(("RUNNING", "AWAITING_USER"), state_seq)
        self.assertIn(("AWAITING_USER", "RESUMING"), state_seq)
        self.assertIn(("RESUMING", "RUNNING"), state_seq)
        self.assertIn(("RUNNING", "COMPLETED"), state_seq)
        self.assertTrue(self.jsonl_path.exists())

    def test_sqlite_checkpoint_and_session_persistence_across_restart(self) -> None:
        bridge = FakeBridge()
        api_calls = {"count": 0}

        def fake_http(req: Any, timeout_s: float) -> tuple[int, dict[str, str], bytes, str]:
            api_calls["count"] += 1
            return 200, {"content-type": "application/json"}, b'{"ok":true}', req.full_url

        # First process run: pauses at step 1 without waiting (simulates process exit/kill while paused)
        bridge.gate_active = True
        bridge.gate_kind = "LOGIN_REQUIRED"
        bridge.gate_summary = "Sesión expirada"

        orch1 = cr.HitlOrchestrator(
            store=self.store,
            bridge=bridge,  # type: ignore[arg-type]
            flags=self.flags,
            api_connector=cr.ApiConnector(http_opener=fake_http),
            notifier=lambda *_: None,
        )
        orch1.enqueue(
            "resume_after_kill",
            [
                cr.FlowStep(name="step_api", action="api", api_spec={"url": "https://api.autamedica.com/me"}),
                cr.FlowStep(name="step_web", action="navigate", url="https://www.autamedica.com/perfil"),
            ],
            job_id="job-restart-99",
        )
        paused = orch1.run_job("job-restart-99", wait_for_user=False)
        self.assertEqual(cr.ExecutionState.AWAITING_USER, paused.state)
        self.assertEqual(1, paused.step_index)
        self.assertEqual(1, api_calls["count"])

        # Simulate full process restart: new SqliteJobStore + new HitlOrchestrator
        restarted_store = cr.SqliteJobStore(db_path=self.db_path, jsonl_path=self.jsonl_path)
        loaded = restarted_store.load_job("job-restart-99")
        self.assertIsNotNone(loaded)
        assert loaded is not None
        self.assertEqual(cr.ExecutionState.AWAITING_USER, loaded.state)
        self.assertEqual(1, loaded.step_index)
        self.assertEqual("https://www.autamedica.com/perfil", loaded.target_url)

        # User completes login in WebView -> resume from persisted checkpoint
        bridge.gate_active = False
        bridge.gate_kind = "NONE"
        orch2 = cr.HitlOrchestrator(
            store=restarted_store,
            bridge=bridge,  # type: ignore[arg-type]
            flags=cr.FeatureFlags(path=self.flags_path),
            api_connector=cr.ApiConnector(http_opener=fake_http),
            user_gate_resolver=lambda j, s, t: True,
        )
        resumed = orch2.run_job("job-restart-99", wait_for_user=True)
        self.assertEqual(cr.ExecutionState.COMPLETED, resumed.state)
        self.assertEqual(2, resumed.step_index)
        self.assertEqual(1, api_calls["count"], "Step 0 already checkpointed before restart must not re-run")
        self.assertEqual(1, bridge.flushed_count)

    def test_network_timeout_and_idempotent_retry_backoff(self) -> None:
        attempts = {"n": 0}

        def flaky_http(req: Any, timeout_s: float) -> tuple[int, dict[str, str], bytes, str]:
            attempts["n"] += 1
            if attempts["n"] < 3:
                raise TimeoutError("simulated read timeout")
            return 200, {"content-type": "application/json"}, b'{"recovered":true}', req.full_url

        orch = cr.HitlOrchestrator(
            store=self.store,
            bridge=FakeBridge(),  # type: ignore[arg-type]
            flags=self.flags,
            api_connector=cr.ApiConnector(http_opener=flaky_http),
            retry_policy=cr.RetryPolicy(max_attempts=3, base_delay_s=0.01, max_delay_s=0.02, jitter_ratio=0.0),
        )
        orch.enqueue(
            "flaky_api",
            [cr.FlowStep(name="get_data", action="api", api_spec={"url": "https://api.autamedica.com/data"}, idempotent=True)],
            job_id="job-retry-ok",
        )
        ok_job = orch.run_job("job-retry-ok")
        self.assertEqual(cr.ExecutionState.COMPLETED, ok_job.state)
        self.assertEqual(3, attempts["n"])
        self.assertEqual(3, ok_job.results[0]["attempts"])

        # Exhausted retries -> clean FAILED transition
        def always_503(req: Any, timeout_s: float) -> tuple[int, dict[str, str], bytes, str]:
            raise urllib.error.HTTPError(req.full_url, 503, "Service Unavailable", {}, None)  # type: ignore[arg-type]

        orch_fail = cr.HitlOrchestrator(
            store=self.store,
            bridge=FakeBridge(),  # type: ignore[arg-type]
            flags=self.flags,
            api_connector=cr.ApiConnector(http_opener=always_503),
            retry_policy=cr.RetryPolicy(max_attempts=2, base_delay_s=0.01, max_delay_s=0.02, jitter_ratio=0.0),
        )
        orch_fail.enqueue(
            "fail_api",
            [cr.FlowStep(name="get_down", action="api", api_spec={"url": "https://api.autamedica.com/down"}, idempotent=True)],
            job_id="job-retry-fail",
        )
        failed = orch_fail.run_job("job-retry-fail")
        self.assertEqual(cr.ExecutionState.FAILED, failed.state)
        self.assertIn("503", failed.error_message)

        # CancellationToken aborts cleanly before running step
        tok = cr.CancellationToken()
        tok.cancel("user_aborted")
        orch.enqueue(
            "cancel_test",
            [cr.FlowStep(name="never_runs", action="api", api_spec={"url": "https://api.autamedica.com/x"})],
            job_id="job-cancel",
        )
        cancelled = orch.run_job("job-cancel", cancel_token=tok)
        self.assertEqual(cr.ExecutionState.FAILED, cancelled.state)
        self.assertEqual("cancelled", cancelled.error_code)

    def test_api_first_connector_and_ordered_webview_fallback_with_semantic_verify(self) -> None:
        bridge = FakeBridge()
        bridge.elements = [
            {"ref": "w1", "tag": "button", "selector": "#legacy-btn-99", "label": "Confirmar turno", "value": "Confirmar turno"},
        ]
        api_hits = {"n": 0}

        def auth_required_403(req: Any, timeout_s: float) -> tuple[int, dict[str, str], bytes, str]:
            api_hits["n"] += 1
            raise urllib.error.HTTPError(req.full_url, 403, "Browser session required", {}, None)  # type: ignore[arg-type]

        orch = cr.HitlOrchestrator(
            store=self.store,
            bridge=bridge,  # type: ignore[arg-type]
            flags=self.flags,
            api_connector=cr.ApiConnector(http_opener=auth_required_403),
        )
        orch.enqueue(
            "api_then_webview",
            [
                cr.FlowStep(
                    name="confirm_appointment",
                    action="click",
                    url="https://www.autamedica.com/turnos",
                    api_spec={"url": "https://www.autamedica.com/api/turnos/confirm"},
                    webview_spec={"selector": "#missing-old-id", "label": "Confirmar turno"},
                )
            ],
            job_id="job-fallback",
        )
        res = orch.run_job("job-fallback")
        self.assertEqual(cr.ExecutionState.COMPLETED, res.state)
        self.assertEqual(1, api_hits["n"])
        self.assertEqual("webview", res.last_connector)
        self.assertEqual(["#legacy-btn-99"], bridge.clicks)

    def test_feature_flags_and_typed_tool_contracts_cli(self) -> None:
        orch = cr.HitlOrchestrator(store=self.store, bridge=FakeBridge(), flags=self.flags)  # type: ignore[arg-type]
        reg = cr.ToolRegistry(orch)
        contracts = reg.list_contracts()
        names = {c["name"] for c in contracts}
        self.assertIn("companion.job.enqueue", names)
        self.assertIn("companion.flags.set", names)

        set_res = reg.invoke("companion.flags.set", {"flags": {"api_first_routing": False}})
        self.assertTrue(set_res.ok)
        self.assertFalse(set_res.data["flags"]["api_first_routing"])

        # Reload flags from disk to confirm persistence
        reloaded = cr.FeatureFlags(path=self.flags_path)
        self.assertFalse(reloaded.is_enabled("api_first_routing"))
        self.assertTrue(reloaded.is_enabled("hitl_state_machine"))

        enq_res = reg.invoke(
            "companion.job.enqueue",
            {
                "flow_name": "smoke",
                "job_id": "job-tool-1",
                "steps": [{"name": "s1", "action": "navigate", "url": "https://www.autamedica.com"}],
            },
        )
        self.assertTrue(enq_res.ok)
        pause_res = reg.invoke("companion.job.pause", {"job_id": "job-tool-1", "reason": "Manual review"})
        self.assertFalse(pause_res.ok, "Cannot pause IDLE job before RUNNING")

        status_res = reg.invoke("companion.job.status", {"job_id": "job-tool-1"})
        self.assertTrue(status_res.ok)
        self.assertEqual("IDLE", status_res.data["state"])

    def test_native_android_connector_and_passive_gate_hitl_resume(self) -> None:
        bridge = FakeBridge()
        native_gate = {"active": True}
        actions_log: list[str] = []

        def fake_open_app(pkg: str, display_id: int = 0) -> dict[str, Any]:
            actions_log.append(f"open:{pkg}:d{display_id}")
            return {"ok": True}

        def fake_assert_pkg(pkg: str, timeout_ms: int = 0, display_id: int = 0) -> dict[str, Any]:
            actions_log.append(f"assert_pkg:{pkg}")
            return {"ok": True, "package": pkg}

        def fake_ui_gate_check(display_id: int = 0) -> dict[str, Any]:
            if native_gate["active"]:
                return {
                    "ok": True,
                    "detected": True,
                    "kind": "BIOMETRIC_PROMPT",
                    "matchedRule": "native_biometric_prompt",
                    "url": "android://com.autamedica.android",
                    "summary": "Biometric auth required",
                }
            return {"ok": True, "detected": False, "kind": "NONE", "url": "android://com.autamedica.android"}

        def fake_node_action(action: str, **kwargs: Any) -> dict[str, Any]:
            actions_log.append(f"node_action:{action}")
            return {"ok": True, "nodeAction": action}

        bridge.open_app = fake_open_app  # type: ignore[attr-defined]
        bridge.assert_package = fake_assert_pkg  # type: ignore[attr-defined]
        bridge.ui_gate_check = fake_ui_gate_check  # type: ignore[attr-defined]
        bridge.node_action = fake_node_action  # type: ignore[attr-defined]

        def resolve_biometric(job: cr.JobRecord, sig: cr.GateSignal, token: cr.CancellationToken) -> bool:
            self.assertEqual(cr.GateKind.BIOMETRIC_PROMPT, sig.kind)
            native_gate["active"] = False
            return True

        orch = cr.HitlOrchestrator(
            store=self.store,
            bridge=bridge,  # type: ignore[arg-type]
            flags=self.flags,
            notifier=lambda *_: None,
            user_gate_resolver=resolve_biometric,
        )
        orch.enqueue(
            "native_android_flow",
            [
                cr.FlowStep(
                    name="open_autamedica",
                    action="open",
                    android_spec={"action": "open", "package": "com.autamedica.android", "display_id": 2},
                ),
                cr.FlowStep(
                    name="expand_card",
                    action="node_action",
                    android_spec={"action": "node_action", "node_action": "expand", "ref": "e3", "package": "com.autamedica.android"},
                ),
            ],
            job_id="job-native-1",
        )
        done = orch.run_job("job-native-1", wait_for_user=True)
        self.assertEqual(cr.ExecutionState.COMPLETED, done.state)
        self.assertEqual("android", done.last_connector)
        self.assertIn("open:com.autamedica.android:d2", actions_log)
        self.assertIn("node_action:expand", actions_log)

    def test_a11y_audit_detects_missing_labels_small_targets_and_headings(self) -> None:
        import a11y_audit

        compact = {
            "package": "com.autamedica.android",
            "displayId": 0,
            "bounds": [0, 0, 1080, 2400],
            "elements": [
                {"ref": "e1", "class": "ImageButton", "clickable": True, "bounds": [10, 10, 90, 90]},
                {"ref": "e2", "class": "EditText", "editable": True, "bounds": [10, 120, 900, 260]},
                {"ref": "e3", "class": "Button", "text": "Guardar", "clickable": True, "bounds": [10, 300, 1095, 450]},
                {"ref": "e4", "class": "TextView", "text": "Campo obligatorio", "error": "Requerido", "bounds": [10, 500, 500, 560]},
                {"ref": "e5", "class": "TextView", "text": "Detalle", "bounds": [10, 600, 400, 660]},
            ],
        }
        report = a11y_audit.audit_ui_compact(compact, density_dpi=420)
        self.assertTrue(report["ok"])
        rules = {f["rule"] for f in report["findings"]}
        self.assertIn("missing_accessible_label", rules)
        self.assertIn("small_touch_target", rules)
        self.assertIn("editable_missing_label", rules)
        self.assertIn("clipped_offscreen", rules)
        self.assertIn("validation_error_visible", rules)
        self.assertIn("missing_screen_heading", rules)
        self.assertLess(report["score"], 80)


if __name__ == "__main__":
    unittest.main()
