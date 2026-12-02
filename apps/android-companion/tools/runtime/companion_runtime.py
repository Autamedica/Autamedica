#!/usr/bin/env python3
"""Autamedica Android Companion P0/P1 Runtime Orchestrator & Termux CLI.

Strictly legitimate automation architecture (no CAPTCHA solving or anti-bot bypass):
- Durable SQLite WAL job queue & step checkpoints (survives kills/restarts)
- Human-in-the-Loop (HITL) state machine with passive gate detection & Zero-Friction Takeover
- API-first connector router with ordered WebView fallback & semantic selector self-healing
- Idempotent exponential backoff retries, cancellation tokens, and structured JSONL/SQLite logs
- Runtime-editable feature flags and typed tool contracts (MCP / AppFunctions ready)
"""

from __future__ import annotations

import argparse
import json
import os
import random
import re
import shutil
import sqlite3
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import uuid
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path
from typing import Any, Callable, Protocol

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bridge import CompanionBridge, CompanionBridgeError

DEFAULT_DATA_DIR = Path("/root/.local/share/autamedica-android")
DEFAULT_DB_PATH = DEFAULT_DATA_DIR / "companion_jobs.db"
DEFAULT_FLAGS_PATH = DEFAULT_DATA_DIR / "feature_flags.json"
DEFAULT_LOG_JSONL_PATH = DEFAULT_DATA_DIR / "companion_runtime_events.jsonl"


# ---------------------------------------------------------------------------
# Execution State Machine
# ---------------------------------------------------------------------------

class ExecutionState(str, Enum):
    IDLE = "IDLE"
    RUNNING = "RUNNING"
    AWAITING_USER = "AWAITING_USER"
    RESUMING = "RESUMING"
    FAILED = "FAILED"
    COMPLETED = "COMPLETED"

    @classmethod
    def parse(cls, raw: str) -> "ExecutionState":
        norm = (raw or "").strip().upper()
        if norm == "WAITING_HUMAN_AUTH":
            return cls.AWAITING_USER
        return cls(norm)


ALLOWED_TRANSITIONS: dict[ExecutionState, set[ExecutionState]] = {
    ExecutionState.IDLE: {ExecutionState.RUNNING, ExecutionState.FAILED},
    ExecutionState.RUNNING: {
        ExecutionState.RUNNING,
        ExecutionState.AWAITING_USER,
        ExecutionState.COMPLETED,
        ExecutionState.FAILED,
    },
    ExecutionState.AWAITING_USER: {ExecutionState.RESUMING, ExecutionState.FAILED},
    ExecutionState.RESUMING: {
        ExecutionState.RUNNING,
        ExecutionState.AWAITING_USER,
        ExecutionState.COMPLETED,
        ExecutionState.FAILED,
    },
    ExecutionState.FAILED: {ExecutionState.RUNNING, ExecutionState.IDLE},
    ExecutionState.COMPLETED: {ExecutionState.IDLE, ExecutionState.RUNNING},
}


class GateKind(str, Enum):
    NONE = "NONE"
    LOGIN_REQUIRED = "LOGIN_REQUIRED"
    TWO_FACTOR_AUTH = "TWO_FACTOR_AUTH"
    HUMAN_VERIFICATION = "HUMAN_VERIFICATION"
    BIOMETRIC_PROMPT = "BIOMETRIC_PROMPT"
    PERMISSION_DIALOG = "PERMISSION_DIALOG"
    PAYMENT_CONFIRMATION = "PAYMENT_CONFIRMATION"


# ---------------------------------------------------------------------------
# Feature Flags (Runtime Editable, No Recompile)
# ---------------------------------------------------------------------------

DEFAULT_FEATURE_FLAGS: dict[str, bool] = {
    "hitl_state_machine": True,
    "passive_gate_detection": True,
    "hitl_notifications": True,
    "session_persistence_v2": True,
    "api_first_routing": True,
    "self_healing_resolver": True,
    "idempotent_retries": True,
    "structured_run_logging": True,
}


class FeatureFlags:
    """Thread-safe JSON-backed feature flags editable at runtime."""

    def __init__(self, path: Path = DEFAULT_FLAGS_PATH) -> None:
        self.path = Path(path)
        self._lock = threading.Lock()
        self._flags: dict[str, bool] = dict(DEFAULT_FEATURE_FLAGS)
        self.reload()

    def reload(self) -> dict[str, bool]:
        with self._lock:
            self._flags = dict(DEFAULT_FEATURE_FLAGS)
            if self.path.exists():
                try:
                    raw = json.loads(self.path.read_text(encoding="utf-8"))
                    if isinstance(raw, dict):
                        for k, v in raw.items():
                            if k in DEFAULT_FEATURE_FLAGS and isinstance(v, bool):
                                self._flags[k] = v
                except Exception:
                    pass
            return dict(self._flags)

    def is_enabled(self, key: str) -> bool:
        with self._lock:
            return bool(self._flags.get(key, DEFAULT_FEATURE_FLAGS.get(key, False)))

    def set(self, key: str, enabled: bool) -> dict[str, bool]:
        if key not in DEFAULT_FEATURE_FLAGS:
            raise ValueError(f"Unknown feature flag: {key}")
        with self._lock:
            self._flags[key] = bool(enabled)
            self._persist_locked()
            return dict(self._flags)

    def update(self, updates: dict[str, bool]) -> dict[str, bool]:
        with self._lock:
            for k, v in updates.items():
                if k not in DEFAULT_FEATURE_FLAGS:
                    raise ValueError(f"Unknown feature flag: {k}")
                self._flags[k] = bool(v)
            self._persist_locked()
            return dict(self._flags)

    def snapshot(self) -> dict[str, bool]:
        with self._lock:
            return dict(self._flags)

    def _persist_locked(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self._flags, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        os.replace(tmp, self.path)


# ---------------------------------------------------------------------------
# Passive Gate Detection (Read-Only)
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class PageObservation:
    url: str = ""
    title: str = ""
    visible_text: str = ""
    has_password_input: bool = False
    has_otp_input: bool = False
    http_status: int = 200


@dataclass(frozen=True)
class GateSignal:
    detected: bool
    kind: GateKind
    matched_rule: str = ""
    url: str = ""
    summary: str = ""

    @classmethod
    def none(cls, url: str = "") -> "GateSignal":
        return cls(False, GateKind.NONE, "", url, "No human intervention required")


class PassiveGateDetector:
    """Read-only detector for login, 2FA/OTP, and manual human-verification screens."""

    _OTP_TEXT_RE = re.compile(
        r"(two[- ]factor|2fa|one[- ]time[- ]code|verification code|authenticator code|"
        r"c[oó]digo de verificaci[oó]n|c[oó]digo de seguran[cç]a|segundo factor|token sms|\botp\b)",
        re.I,
    )
    _OTP_URL_RE = re.compile(r"(/2fa|/mfa|/otp|two-factor|verify-code|checkpoint)", re.I)
    _HUMAN_TEXT_RE = re.compile(
        r"(verify you are human|are you human|human verification|security check|just a moment|"
        r"checking your browser|attention required|comple[aá] el desaf[ií]o|verificaci[oó]n humana|"
        r"confirme que (voc[eê]|eres) humano|recaptcha|hcaptcha|turnstile|cf-challenge)",
        re.I,
    )
    _HUMAN_URL_RE = re.compile(r"(/cdn-cgi/challenge|challenge-platform|__cf_chl|arkose|human-check)", re.I)
    _LOGIN_URL_RE = re.compile(
        r"(/login|/signin|/sign-in|/auth/login|/oauth/authorize|/session/new|accounts\.google\.com|login\.microsoftonline\.com)",
        re.I,
    )
    _EXPIRED_RE = re.compile(
        r"(sign in to continue|log in to continue|session expired|sesi[oó]n expirada|"
        r"iniciar sesi[oó]n|inicie sesi[oó]n|fa[cç]a login|entrar na conta|unauthorized)",
        re.I,
    )

    @classmethod
    def inspect(cls, obs: PageObservation | None) -> GateSignal:
        if obs is None:
            return GateSignal.none("")
        url_l = (obs.url or "").lower()
        text_l = f"{obs.title}\n{obs.visible_text}".lower()

        if obs.has_otp_input:
            return GateSignal(True, GateKind.TWO_FACTOR_AUTH, "otp_input_field", obs.url,
                              "OTP / 2FA input detected; awaiting user code")
        if cls._OTP_URL_RE.search(url_l) or cls._OTP_TEXT_RE.search(text_l):
            return GateSignal(True, GateKind.TWO_FACTOR_AUTH, "otp_text_or_url", obs.url,
                              "2FA / verification code prompt detected; awaiting user")
        if cls._HUMAN_URL_RE.search(url_l) or cls._HUMAN_TEXT_RE.search(text_l):
            return GateSignal(True, GateKind.HUMAN_VERIFICATION, "human_verification_prompt", obs.url,
                              "Manual verification screen detected; paused for user takeover")
        if obs.http_status == 401:
            return GateSignal(True, GateKind.LOGIN_REQUIRED, "http_401", obs.url,
                              "HTTP 401 authentication required; awaiting user sign-in")
        if obs.has_password_input and cls._LOGIN_URL_RE.search(url_l):
            return GateSignal(True, GateKind.LOGIN_REQUIRED, "login_url_with_password", obs.url,
                              "Login form detected; awaiting user authentication")
        if obs.has_password_input and cls._EXPIRED_RE.search(text_l):
            return GateSignal(True, GateKind.LOGIN_REQUIRED, "session_expired_prompt", obs.url,
                              "Expired session login prompt detected; awaiting user sign-in")
        return GateSignal.none(obs.url)


# ---------------------------------------------------------------------------
# Cancellation & Idempotent Backoff Retry
# ---------------------------------------------------------------------------

class CancellationToken:
    """Thread-safe cooperative cancellation token for steps and waits."""

    def __init__(self) -> None:
        self._event = threading.Event()
        self._reason = ""

    def cancel(self, reason: str = "cancelled_by_user") -> None:
        self._reason = reason
        self._event.set()

    def is_cancelled(self) -> bool:
        return self._event.is_set()

    @property
    def reason(self) -> str:
        return self._reason

    def wait(self, timeout_s: float) -> bool:
        return self._event.wait(timeout=max(0.0, timeout_s))


class JobCancelledError(RuntimeError):
    """Raised when a CancellationToken triggers during execution."""


@dataclass(frozen=True)
class RetryPolicy:
    max_attempts: int = 3
    base_delay_s: float = 0.4
    max_delay_s: float = 8.0
    jitter_ratio: float = 0.2


TRANSIENT_HTTP_CODES = {408, 425, 429, 500, 502, 503, 504}


def is_transient_error(exc: Exception) -> bool:
    if isinstance(exc, urllib.error.HTTPError):
        return exc.code in TRANSIENT_HTTP_CODES
    if isinstance(exc, (TimeoutError, ConnectionError, OSError)):
        return True
    msg = str(exc).lower()
    return any(tok in msg for tok in ("timed out", "timeout", "temporarily unavailable", "connection reset", "503", "502", "429"))


def run_with_idempotent_retry(
    fn: Callable[[], Any],
    *,
    idempotent: bool,
    policy: RetryPolicy,
    enabled: bool = True,
    cancel_token: CancellationToken | None = None,
    sleep_fn: Callable[[float], None] | None = None,
) -> tuple[Any, int]:
    """Execute fn() with exponential backoff + jitter for transient errors when idempotent."""
    attempts_allowed = max(1, policy.max_attempts) if (enabled and idempotent) else 1
    attempt = 0
    while True:
        if cancel_token and cancel_token.is_cancelled():
            raise JobCancelledError(cancel_token.reason or "cancelled")
        attempt += 1
        try:
            return fn(), attempt
        except Exception as exc:
            if attempt >= attempts_allowed or not is_transient_error(exc):
                raise
            delay = min(policy.max_delay_s, policy.base_delay_s * (2 ** (attempt - 1)))
            if policy.jitter_ratio > 0:
                delay += random.uniform(0.0, delay * policy.jitter_ratio)
            if cancel_token:
                if cancel_token.wait(delay):
                    raise JobCancelledError(cancel_token.reason or "cancelled") from exc
            elif sleep_fn is not None:
                sleep_fn(delay)
            else:
                time.sleep(delay)


# ---------------------------------------------------------------------------
# Durable SQLite Job Queue, Checkpoints & Structured Logging
# ---------------------------------------------------------------------------

@dataclass
class FlowStep:
    name: str
    action: str
    url: str = ""
    api_spec: dict[str, Any] | None = None
    webview_spec: dict[str, Any] | None = None
    android_spec: dict[str, Any] | None = None
    timeout_s: float = 12.0
    idempotent: bool = True
    expect: dict[str, Any] | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "action": self.action,
            "url": self.url,
            "api_spec": self.api_spec,
            "webview_spec": self.webview_spec,
            "android_spec": self.android_spec,
            "timeout_s": self.timeout_s,
            "idempotent": self.idempotent,
            "expect": self.expect,
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "FlowStep":
        return cls(
            name=str(data.get("name") or data.get("action") or "step"),
            action=str(data.get("action") or "navigate"),
            url=str(data.get("url") or ""),
            api_spec=data.get("api_spec"),
            webview_spec=data.get("webview_spec"),
            android_spec=data.get("android_spec"),
            timeout_s=float(data.get("timeout_s", 12.0)),
            idempotent=bool(data.get("idempotent", True)),
            expect=data.get("expect"),
        )


@dataclass
class JobRecord:
    job_id: str
    flow_name: str
    steps: list[FlowStep]
    state: ExecutionState = ExecutionState.IDLE
    step_index: int = 0
    target_url: str = ""
    pause_reason: str = ""
    pause_gate_kind: str = ""
    error_code: str = ""
    error_message: str = ""
    attempt: int = 0
    last_connector: str = ""
    results: list[dict[str, Any]] = field(default_factory=list)
    created_at_ms: int = field(default_factory=lambda: int(time.time() * 1000))
    updated_at_ms: int = field(default_factory=lambda: int(time.time() * 1000))


class SqliteJobStore:
    """SQLite WAL-backed durable job queue, checkpoint store, and structured timeline log."""

    def __init__(
        self,
        db_path: Path = DEFAULT_DB_PATH,
        jsonl_path: Path | None = DEFAULT_LOG_JSONL_PATH,
    ) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.jsonl_path = Path(jsonl_path) if jsonl_path is not None else None
        self._lock = threading.Lock()
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=10.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA synchronous=NORMAL;")
        return conn

    def _init_schema(self) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS jobs (
                    job_id TEXT PRIMARY KEY,
                    flow_name TEXT NOT NULL,
                    steps_json TEXT NOT NULL,
                    state TEXT NOT NULL,
                    step_index INTEGER NOT NULL,
                    target_url TEXT NOT NULL,
                    pause_reason TEXT NOT NULL,
                    pause_gate_kind TEXT NOT NULL,
                    error_code TEXT NOT NULL,
                    error_message TEXT NOT NULL,
                    attempt INTEGER NOT NULL,
                    last_connector TEXT NOT NULL,
                    results_json TEXT NOT NULL,
                    created_at_ms INTEGER NOT NULL,
                    updated_at_ms INTEGER NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS job_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    ts_ms INTEGER NOT NULL,
                    job_id TEXT NOT NULL,
                    step_index INTEGER NOT NULL,
                    action TEXT NOT NULL,
                    connector TEXT NOT NULL,
                    from_state TEXT NOT NULL,
                    to_state TEXT NOT NULL,
                    duration_ms INTEGER NOT NULL,
                    reason TEXT NOT NULL,
                    error TEXT NOT NULL
                )
                """
            )
            conn.execute("CREATE INDEX IF NOT EXISTS idx_jobs_state ON jobs(state, updated_at_ms DESC);")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_events_job ON job_events(job_id, id DESC);")

    def enqueue(self, flow_name: str, steps: list[FlowStep], job_id: str | None = None) -> JobRecord:
        jid = job_id or f"job-{uuid.uuid4().hex[:10]}"
        now = int(time.time() * 1000)
        first_url = steps[0].url if steps else ""
        rec = JobRecord(
            job_id=jid,
            flow_name=flow_name,
            steps=steps,
            state=ExecutionState.IDLE,
            step_index=0,
            target_url=first_url,
            created_at_ms=now,
            updated_at_ms=now,
        )
        self.save_job(rec)
        return rec

    def save_job(self, job: JobRecord) -> None:
        job.updated_at_ms = int(time.time() * 1000)
        steps_json = json.dumps([s.to_dict() for s in job.steps], ensure_ascii=False)
        results_json = json.dumps(job.results, ensure_ascii=False)
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO jobs (
                    job_id, flow_name, steps_json, state, step_index, target_url,
                    pause_reason, pause_gate_kind, error_code, error_message,
                    attempt, last_connector, results_json, created_at_ms, updated_at_ms
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(job_id) DO UPDATE SET
                    flow_name=excluded.flow_name,
                    steps_json=excluded.steps_json,
                    state=excluded.state,
                    step_index=excluded.step_index,
                    target_url=excluded.target_url,
                    pause_reason=excluded.pause_reason,
                    pause_gate_kind=excluded.pause_gate_kind,
                    error_code=excluded.error_code,
                    error_message=excluded.error_message,
                    attempt=excluded.attempt,
                    last_connector=excluded.last_connector,
                    results_json=excluded.results_json,
                    updated_at_ms=excluded.updated_at_ms
                """,
                (
                    job.job_id,
                    job.flow_name,
                    steps_json,
                    job.state.value,
                    job.step_index,
                    job.target_url,
                    job.pause_reason,
                    job.pause_gate_kind,
                    job.error_code,
                    job.error_message,
                    job.attempt,
                    job.last_connector,
                    results_json,
                    job.created_at_ms,
                    job.updated_at_ms,
                ),
            )

    def load_job(self, job_id: str) -> JobRecord | None:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT * FROM jobs WHERE job_id = ?", (job_id,)).fetchone()
            if row is None:
                return None
            return self._row_to_job(row)

    def list_jobs(self, limit: int = 30) -> list[JobRecord]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM jobs ORDER BY updated_at_ms DESC LIMIT ?",
                (max(1, limit),),
            ).fetchall()
            return [self._row_to_job(r) for r in rows]

    def transition_job(
        self,
        job: JobRecord,
        to_state: ExecutionState,
        *,
        step_action: str = "",
        connector: str = "",
        duration_ms: int = 0,
        reason: str = "",
        error: str = "",
        log_enabled: bool = True,
    ) -> None:
        from_state = job.state
        if to_state not in ALLOWED_TRANSITIONS.get(from_state, set()):
            raise ValueError(f"Illegal state transition {from_state.value} -> {to_state.value}")
        job.state = to_state
        self.save_job(job)
        if log_enabled:
            self.append_event(
                job_id=job.job_id,
                step_index=job.step_index,
                action=step_action,
                connector=connector,
                from_state=from_state.value,
                to_state=to_state.value,
                duration_ms=duration_ms,
                reason=reason,
                error=error,
            )

    def append_event(
        self,
        *,
        job_id: str,
        step_index: int,
        action: str,
        connector: str,
        from_state: str,
        to_state: str,
        duration_ms: int,
        reason: str = "",
        error: str = "",
    ) -> None:
        ts_ms = int(time.time() * 1000)
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO job_events (
                    ts_ms, job_id, step_index, action, connector,
                    from_state, to_state, duration_ms, reason, error
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (ts_ms, job_id, step_index, action, connector, from_state, to_state, max(0, duration_ms), reason, error),
            )
        if self.jsonl_path is not None:
            self.jsonl_path.parent.mkdir(parents=True, exist_ok=True)
            rec = {
                "timestamp_ms": ts_ms,
                "job_id": job_id,
                "step_index": step_index,
                "action": action,
                "connector": connector,
                "from_state": from_state,
                "to_state": to_state,
                "duration_ms": max(0, duration_ms),
                "reason": reason,
                "error": error,
            }
            with self.jsonl_path.open("a", encoding="utf-8") as fh:
                fh.write(json.dumps(rec, ensure_ascii=False) + "\n")

    def list_events(self, job_id: str | None = None, limit: int = 50) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            if job_id:
                rows = conn.execute(
                    "SELECT * FROM job_events WHERE job_id = ? ORDER BY id DESC LIMIT ?",
                    (job_id, max(1, limit)),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM job_events ORDER BY id DESC LIMIT ?",
                    (max(1, limit),),
                ).fetchall()
            out = [dict(r) for r in rows]
            out.reverse()
            return out

    @staticmethod
    def _row_to_job(row: sqlite3.Row) -> JobRecord:
        steps = [FlowStep.from_dict(s) for s in json.loads(row["steps_json"])]
        results = json.loads(row["results_json"])
        return JobRecord(
            job_id=row["job_id"],
            flow_name=row["flow_name"],
            steps=steps,
            state=ExecutionState.parse(row["state"]),
            step_index=int(row["step_index"]),
            target_url=row["target_url"],
            pause_reason=row["pause_reason"],
            pause_gate_kind=row["pause_gate_kind"],
            error_code=row["error_code"],
            error_message=row["error_message"],
            attempt=int(row["attempt"]),
            last_connector=row["last_connector"],
            results=results,
            created_at_ms=int(row["created_at_ms"]),
            updated_at_ms=int(row["updated_at_ms"]),
        )


# ---------------------------------------------------------------------------
# Connectors: API-First & Ordered Self-Healing WebView Fallback
# ---------------------------------------------------------------------------

@dataclass
class ConnectorResult:
    ok: bool
    connector: str
    status: int = 200
    data: Any = None
    url: str = ""
    needs_browser: bool = False
    gate_signal: GateSignal = field(default_factory=GateSignal.none)
    error: str = ""
    duration_ms: int = 0
    attempts: int = 1


class BaseConnector(Protocol):
    name: str

    def execute(
        self,
        step: FlowStep,
        *,
        retry_policy: RetryPolicy,
        retry_enabled: bool,
        cancel_token: CancellationToken | None = None,
    ) -> ConnectorResult: ...


class ApiConnector:
    """Official/public HTTP & JSON API connector (never logs bearer tokens)."""

    name = "api"

    def __init__(
        self,
        token_resolver: Callable[[str], str | None] | None = None,
        http_opener: Callable[[urllib.request.Request, float], tuple[int, dict[str, str], bytes, str]] | None = None,
    ) -> None:
        self.token_resolver = token_resolver
        self.http_opener = http_opener or self._default_open

    @staticmethod
    def _default_open(req: urllib.request.Request, timeout_s: float) -> tuple[int, dict[str, str], bytes, str]:
        with urllib.request.urlopen(req, timeout=timeout_s) as resp:
            headers = {k.lower(): v for k, v in resp.headers.items()}
            return resp.status, headers, resp.read(2 * 1024 * 1024), resp.geturl()

    def execute(
        self,
        step: FlowStep,
        *,
        retry_policy: RetryPolicy,
        retry_enabled: bool,
        cancel_token: CancellationToken | None = None,
    ) -> ConnectorResult:
        t0 = time.monotonic()
        spec = step.api_spec or {}
        url = str(spec.get("url") or step.url)
        method = str(spec.get("method") or "GET").upper()
        headers = {"Accept": "application/json, text/plain;q=0.9, */*;q=0.5"}
        for k, v in (spec.get("headers") or {}).items():
            headers[str(k)] = str(v)

        service_name = str(spec.get("auth_service") or "")
        if service_name and self.token_resolver:
            tok = self.token_resolver(service_name)
            if tok:
                headers["Authorization"] = f"Bearer {tok}"

        body_bytes: bytes | None = None
        if spec.get("json_body") is not None:
            body_bytes = json.dumps(spec["json_body"]).encode("utf-8")
            headers.setdefault("Content-Type", "application/json")

        is_idempotent = bool(step.idempotent and method in ("GET", "HEAD", "OPTIONS", "PUT", "DELETE"))

        def _call() -> tuple[int, dict[str, str], bytes, str]:
            req = urllib.request.Request(url, data=body_bytes, headers=headers, method=method)
            return self.http_opener(req, step.timeout_s)

        try:
            (status, resp_headers, raw_bytes, final_url), attempts = run_with_idempotent_retry(
                _call,
                idempotent=is_idempotent,
                policy=retry_policy,
                enabled=retry_enabled,
                cancel_token=cancel_token,
            )
            dur = int((time.monotonic() - t0) * 1000)
            text = raw_bytes.decode("utf-8", errors="replace")
            ctype = (resp_headers.get("content-type") or "").lower()
            parsed: Any = text
            if "json" in ctype or text.lstrip().startswith(("{", "[")):
                try:
                    parsed = json.loads(text)
                except json.JSONDecodeError:
                    pass
            return ConnectorResult(
                ok=True,
                connector=self.name,
                status=status,
                data=parsed,
                url=final_url,
                needs_browser=False,
                duration_ms=dur,
                attempts=attempts,
            )
        except urllib.error.HTTPError as exc:
            dur = int((time.monotonic() - t0) * 1000)
            gate = PassiveGateDetector.inspect(
                PageObservation(url=url, http_status=exc.code, visible_text=str(exc.reason or ""))
            )
            return ConnectorResult(
                ok=False,
                connector=self.name,
                status=exc.code,
                url=url,
                needs_browser=exc.code in (401, 403, 406),
                gate_signal=gate,
                error=f"HTTP {exc.code}: {exc.reason}",
                duration_ms=dur,
            )
        except JobCancelledError:
            raise
        except Exception as exc:
            dur = int((time.monotonic() - t0) * 1000)
            return ConnectorResult(
                ok=False,
                connector=self.name,
                status=0,
                url=url,
                needs_browser=False,
                error=f"{type(exc).__name__}: {exc}",
                duration_ms=dur,
            )


class SemanticSelectorResolver:
    """Multi-strategy DOM element resolver: data-testid -> aria-label/text -> structural selector."""

    @staticmethod
    def resolve(
        elements: list[dict[str, Any]],
        *,
        selector: str = "",
        test_id: str = "",
        label_or_text: str = "",
        tag: str = "",
        self_healing_enabled: bool = True,
    ) -> tuple[str | None, str]:
        if test_id:
            needle = test_id.strip().lower()
            for el in elements:
                sel = str(el.get("selector") or "")
                if needle in sel.lower() or f'data-testid="{needle}"' in sel.lower():
                    return sel, "data_testid"
        if selector:
            for el in elements:
                if str(el.get("selector") or "") == selector:
                    return selector, "exact_selector"
            if not self_healing_enabled:
                return selector, "unverified_selector"
        if self_healing_enabled and label_or_text:
            needle = label_or_text.strip().lower()
            for el in elements:
                if tag and str(el.get("tag") or "").lower() != tag.lower():
                    continue
                hay = f"{el.get('label', '')} {el.get('value', '')}".lower()
                if needle in hay and el.get("selector"):
                    return str(el["selector"]), "aria_or_text"
        if selector:
            return selector, "structural_fallback"
        return None, "unresolved"


class WebViewConnector:
    """Tier-1 WebView connector implementing observe -> decide -> act -> verify + gate detection."""

    name = "webview"

    def __init__(self, bridge: CompanionBridge, flags: FeatureFlags) -> None:
        self.bridge = bridge
        self.flags = flags

    def execute(
        self,
        step: FlowStep,
        *,
        retry_policy: RetryPolicy,
        retry_enabled: bool,
        cancel_token: CancellationToken | None = None,
    ) -> ConnectorResult:
        t0 = time.monotonic()
        spec = step.webview_spec or {}
        action = step.action
        url = str(spec.get("url") or step.url or "")

        try:
            if action == "navigate" and url:
                self.bridge.browser_navigate(url)
                wait_sel = str(spec.get("wait_selector") or "body")
                self.bridge.browser_wait(selector=wait_sel, timeout_ms=int(step.timeout_s * 1000))
            elif action in ("click", "fill"):
                elements = self.bridge.browser_snapshot()
                resolved_sel, strategy = SemanticSelectorResolver.resolve(
                    elements,
                    selector=str(spec.get("selector") or ""),
                    test_id=str(spec.get("test_id") or ""),
                    label_or_text=str(spec.get("label") or spec.get("text") or ""),
                    tag=str(spec.get("tag") or ""),
                    self_healing_enabled=self.flags.is_enabled("self_healing_resolver"),
                )
                if not resolved_sel:
                    return ConnectorResult(
                        ok=False,
                        connector=self.name,
                        url=url,
                        error=f"selector_unresolved ({strategy})",
                        duration_ms=int((time.monotonic() - t0) * 1000),
                    )
                if action == "fill":
                    res = self.bridge.browser_fill(resolved_sel, str(spec.get("value") or ""))
                else:
                    res = self.bridge.browser_click(resolved_sel)
                if isinstance(res, dict) and res.get("ok") is False:
                    return ConnectorResult(
                        ok=False,
                        connector=self.name,
                        url=url,
                        error=f"webview_{action}_failed",
                        duration_ms=int((time.monotonic() - t0) * 1000),
                    )
            elif action == "wait":
                self.bridge.browser_wait(
                    selector=str(spec.get("selector") or ""),
                    text=str(spec.get("text") or ""),
                    timeout_ms=int(step.timeout_s * 1000),
                )
            elif action == "snapshot":
                pass
            else:
                if url:
                    self.bridge.browser_navigate(url)

            # Observe & verify post-conditions
            state = self.bridge.browser_state()
            cur_url = str(state.get("url") or url)
            gate_signal = self._observe_gate(state)
            if gate_signal.detected:
                return ConnectorResult(
                    ok=False,
                    connector=self.name,
                    url=cur_url,
                    data=state,
                    gate_signal=gate_signal,
                    error=f"human_gate:{gate_signal.kind.value}",
                    duration_ms=int((time.monotonic() - t0) * 1000),
                )

            if step.expect:
                expect_url = str(step.expect.get("url_contains") or "")
                if expect_url and expect_url not in cur_url:
                    return ConnectorResult(
                        ok=False,
                        connector=self.name,
                        url=cur_url,
                        data=state,
                        error=f"postcondition_url_mismatch: expected {expect_url!r} in {cur_url!r}",
                        duration_ms=int((time.monotonic() - t0) * 1000),
                    )

            if self.flags.is_enabled("session_persistence_v2"):
                self.bridge.session_flush()

            return ConnectorResult(
                ok=True,
                connector=self.name,
                status=200,
                data=state,
                url=cur_url,
                duration_ms=int((time.monotonic() - t0) * 1000),
            )
        except JobCancelledError:
            raise
        except Exception as exc:
            return ConnectorResult(
                ok=False,
                connector=self.name,
                url=url,
                error=f"{type(exc).__name__}: {exc}",
                duration_ms=int((time.monotonic() - t0) * 1000),
            )

    def _observe_gate(self, state: dict[str, Any]) -> GateSignal:
        if not self.flags.is_enabled("passive_gate_detection"):
            return GateSignal.none(str(state.get("url") or ""))
        apk_gate = self.bridge.browser_gate_check()
        if apk_gate.get("ok") and not apk_gate.get("unsupported"):
            kind = GateKind(apk_gate.get("kind", "NONE"))
            return GateSignal(
                detected=bool(apk_gate.get("detected")),
                kind=kind,
                matched_rule=str(apk_gate.get("matchedRule") or ""),
                url=str(apk_gate.get("url") or state.get("url") or ""),
                summary=str(apk_gate.get("summary") or ""),
            )
        # Fallback for older APKs: inspect DOM snapshot + state passively
        elements = self.bridge.browser_snapshot()
        has_pwd = any((e.get("type") or "").lower() == "password" for e in elements)
        has_otp = any("otp" in f"{e.get('selector','')} {e.get('label','')}".lower() for e in elements)
        labels = " ".join(str(e.get("label") or "") for e in elements[:40])
        return PassiveGateDetector.inspect(
            PageObservation(
                url=str(state.get("url") or ""),
                title=str(state.get("title") or ""),
                visible_text=labels,
                has_password_input=has_pwd,
                has_otp_input=has_otp,
            )
        )


class NativeAndroidConnector:
    """Tier-2 native Android Accessibility connector with passive gate detection & postconditions."""

    name = "android"

    def __init__(self, bridge: CompanionBridge, flags: FeatureFlags) -> None:
        self.bridge = bridge
        self.flags = flags

    def execute(
        self,
        step: FlowStep,
        *,
        retry_policy: RetryPolicy,
        retry_enabled: bool,
        cancel_token: CancellationToken | None = None,
    ) -> ConnectorResult:
        t0 = time.monotonic()
        spec = step.android_spec or {}
        action = str(spec.get("action") or step.action or "ui_compact")
        pkg = str(spec.get("package") or spec.get("expected_package") or "")
        display_id = int(spec.get("display_id", 0) or 0)
        window_id = int(spec.get("window_id", -1) if spec.get("window_id") is not None else -1)
        auto_heal = bool(spec.get("auto_heal", self.flags.is_enabled("self_healing_resolver")))

        try:
            data: Any = None
            if action == "open" and pkg:
                data = self.bridge.open_app(pkg, display_id=display_id)
                if spec.get("wait_package", True):
                    self.bridge.assert_package(pkg, timeout_ms=int(step.timeout_s * 1000), display_id=display_id)
            elif action == "batch":
                data = self.bridge.batch(
                    list(spec.get("steps") or []),
                    expected_package=pkg,
                    display_id=display_id,
                    window_id=window_id,
                    auto_heal=auto_heal,
                )
            elif action == "click_any_text":
                data = self.bridge.click_any_text(
                    list(spec.get("texts") or []),
                    view_id=str(spec.get("view_id") or ""),
                    timeout_ms=int(step.timeout_s * 1000),
                    expected_package=pkg,
                    display_id=display_id,
                    window_id=window_id,
                )
            elif action == "click_text":
                data = self.bridge.click_text(
                    text=str(spec.get("text") or ""),
                    view_id=str(spec.get("view_id") or ""),
                    timeout_ms=int(step.timeout_s * 1000),
                    expected_package=pkg,
                    display_id=display_id,
                    window_id=window_id,
                )
            elif action == "click":
                data = self.bridge.click(
                    path=str(spec.get("path") or ""),
                    ref=str(spec.get("ref") or ""),
                    snapshot_id=str(spec.get("snapshot_id") or ""),
                    expected_package=pkg,
                    display_id=display_id,
                    window_id=window_id,
                    auto_heal=auto_heal,
                )
            elif action == "set_text":
                data = self.bridge.set_text(
                    path=str(spec.get("path") or ""),
                    text=str(spec.get("text") or ""),
                    ref=str(spec.get("ref") or ""),
                    snapshot_id=str(spec.get("snapshot_id") or ""),
                    expected_package=pkg,
                    display_id=display_id,
                    window_id=window_id,
                    auto_heal=auto_heal,
                )
            elif action == "node_action":
                extra = {k: v for k, v in spec.items() if k in ("row", "column", "value", "start", "end", "action_id", "label")}
                data = self.bridge.node_action(
                    str(spec.get("node_action") or ""),
                    path=str(spec.get("path") or ""),
                    ref=str(spec.get("ref") or ""),
                    snapshot_id=str(spec.get("snapshot_id") or ""),
                    display_id=display_id,
                    window_id=window_id,
                    expected_package=pkg,
                    auto_heal=auto_heal,
                    **extra,
                )
            elif action == "scroll_until":
                data = self.bridge.scroll_until(
                    text=str(spec.get("text") or ""),
                    view_id=str(spec.get("view_id") or ""),
                    direction=str(spec.get("direction") or "forward"),
                    max_scrolls=int(spec.get("max_scrolls", 8)),
                    click=bool(spec.get("click", False)),
                    expected_package=pkg,
                    display_id=display_id,
                    window_id=window_id,
                )
            elif action == "wait_idle":
                data = self.bridge.wait_idle(
                    quiet_ms=int(spec.get("quiet_ms", 300)),
                    timeout_ms=int(step.timeout_s * 1000),
                )
            elif action == "wait_gone":
                data = self.bridge.wait_gone(
                    text=str(spec.get("text") or ""),
                    view_id=str(spec.get("view_id") or ""),
                    expected_package=pkg,
                    display_id=display_id,
                    window_id=window_id,
                    timeout_ms=int(step.timeout_s * 1000),
                )
            elif action == "keyboard_hide":
                data = self.bridge.keyboard_hide(mode=str(spec.get("mode") or "pulse_hide"))
            elif action == "ui_compact":
                data = self.bridge.ui_compact(
                    display_id=display_id,
                    viewport_only=bool(spec.get("viewport_only", False)),
                    visible_only=bool(spec.get("visible_only", True)),
                    all_windows=bool(spec.get("all_windows", False)),
                    window_id=window_id,
                )
            else:
                return ConnectorResult(
                    ok=False,
                    connector=self.name,
                    url=f"android://{pkg}",
                    error=f"unsupported_android_action: {action}",
                    duration_ms=int((time.monotonic() - t0) * 1000),
                )

            if isinstance(data, dict) and data.get("ok") is False:
                return ConnectorResult(
                    ok=False,
                    connector=self.name,
                    url=f"android://{pkg}",
                    data=data,
                    error=str(data.get("error") or data.get("reason") or f"android_{action}_failed"),
                    duration_ms=int((time.monotonic() - t0) * 1000),
                )

            # Passive native gate inspection (never interacts with gates)
            gate_signal = self._observe_native_gate(display_id)
            if gate_signal.detected:
                return ConnectorResult(
                    ok=False,
                    connector=self.name,
                    url=gate_signal.url or f"android://{pkg}",
                    data=data,
                    gate_signal=gate_signal,
                    error=f"human_gate:{gate_signal.kind.value}",
                    duration_ms=int((time.monotonic() - t0) * 1000),
                )

            if step.expect:
                exp_pkg = str(step.expect.get("package") or "")
                if exp_pkg:
                    self.bridge.assert_package(exp_pkg, timeout_ms=3000, display_id=display_id)
                exp_text = str(step.expect.get("text_contains") or "")
                if exp_text:
                    check = self.bridge.assert_text(text=exp_text, expected_package=exp_pkg or pkg, display_id=display_id)
                    if check.get("ok") is False and not check.get("unsupported"):
                        return ConnectorResult(
                            ok=False,
                            connector=self.name,
                            url=f"android://{pkg}",
                            data=check,
                            error=f"postcondition_text_missing: {exp_text!r}",
                            duration_ms=int((time.monotonic() - t0) * 1000),
                        )

            return ConnectorResult(
                ok=True,
                connector=self.name,
                status=200,
                data=data,
                url=f"android://{pkg}",
                duration_ms=int((time.monotonic() - t0) * 1000),
            )
        except JobCancelledError:
            raise
        except Exception as exc:
            return ConnectorResult(
                ok=False,
                connector=self.name,
                url=f"android://{pkg}",
                error=f"{type(exc).__name__}: {exc}",
                duration_ms=int((time.monotonic() - t0) * 1000),
            )

    def _observe_native_gate(self, display_id: int = 0) -> GateSignal:
        if not self.flags.is_enabled("passive_gate_detection"):
            return GateSignal.none("")
        if not hasattr(self.bridge, "ui_gate_check"):
            return GateSignal.none("")
        gate = self.bridge.ui_gate_check(display_id=display_id)
        if gate.get("ok") and not gate.get("unsupported") and gate.get("detected"):
            raw_kind = str(gate.get("kind") or "HUMAN_VERIFICATION")
            try:
                kind = GateKind(raw_kind)
            except ValueError:
                kind = GateKind.HUMAN_VERIFICATION
            return GateSignal(
                detected=True,
                kind=kind,
                matched_rule=str(gate.get("matchedRule") or ""),
                url=str(gate.get("url") or ""),
                summary=str(gate.get("summary") or ""),
            )
        return GateSignal.none("")


class ConnectorRouter:
    """Multi-tier router: API-first -> ordered fallback to WebView (Tier 1) or Native Android (Tier 2)."""

    def __init__(
        self,
        api: ApiConnector,
        webview: WebViewConnector,
        flags: FeatureFlags,
        android: NativeAndroidConnector | None = None,
    ) -> None:
        self.api = api
        self.webview = webview
        self.android = android
        self.flags = flags

    def execute_step(
        self,
        step: FlowStep,
        *,
        retry_policy: RetryPolicy,
        cancel_token: CancellationToken | None = None,
    ) -> ConnectorResult:
        retry_enabled = self.flags.is_enabled("idempotent_retries")
        use_api = self.flags.is_enabled("api_first_routing") and bool(step.api_spec)

        if use_api:
            api_res = self.api.execute(
                step,
                retry_policy=retry_policy,
                retry_enabled=retry_enabled,
                cancel_token=cancel_token,
            )
            if api_res.ok:
                return api_res
            if api_res.needs_browser and (step.webview_spec is not None or step.url):
                return self.webview.execute(
                    step,
                    retry_policy=retry_policy,
                    retry_enabled=retry_enabled,
                    cancel_token=cancel_token,
                )
            if api_res.needs_browser and step.android_spec is not None and self.android is not None:
                return self.android.execute(
                    step,
                    retry_policy=retry_policy,
                    retry_enabled=retry_enabled,
                    cancel_token=cancel_token,
                )
            return api_res

        if step.android_spec is not None and self.android is not None:
            return self.android.execute(
                step,
                retry_policy=retry_policy,
                retry_enabled=retry_enabled,
                cancel_token=cancel_token,
            )

        return self.webview.execute(
            step,
            retry_policy=retry_policy,
            retry_enabled=retry_enabled,
            cancel_token=cancel_token,
        )


# ---------------------------------------------------------------------------
# HITL Orchestrator (Zero-Friction Takeover & Durable Resume)
# ---------------------------------------------------------------------------

class HitlOrchestrator:
    """Coordinates durable multi-step job runs with pause/notify/resume on human gates."""

    def __init__(
        self,
        store: SqliteJobStore | None = None,
        bridge: CompanionBridge | None = None,
        flags: FeatureFlags | None = None,
        api_connector: ApiConnector | None = None,
        retry_policy: RetryPolicy | None = None,
        notifier: Callable[[str, str, str], None] | None = None,
        user_gate_resolver: Callable[[JobRecord, GateSignal, CancellationToken], bool] | None = None,
    ) -> None:
        self.store = store or SqliteJobStore()
        self.bridge = bridge
        self.flags = flags or FeatureFlags()
        self.api_connector = api_connector or ApiConnector()
        self.retry_policy = retry_policy or RetryPolicy()
        self.notifier = notifier or self._default_termux_notify
        self.user_gate_resolver = user_gate_resolver

    def _router(self) -> ConnectorRouter:
        if self.bridge is None:
            self.bridge = CompanionBridge()
        webview = WebViewConnector(self.bridge, self.flags)
        android = NativeAndroidConnector(self.bridge, self.flags)
        return ConnectorRouter(self.api_connector, webview, self.flags, android=android)

    @staticmethod
    def _default_termux_notify(job_id: str, reason: str, url: str) -> None:
        notif_bin = shutil.which("termux-notification")
        if not notif_bin:
            return
        try:
            subprocess.Popen(
                [
                    notif_bin,
                    "--id",
                    f"hitl_{job_id}",
                    "--title",
                    "Autamedica Companion: intervención requerida",
                    "--content",
                    f"{reason} ({url})".strip(),
                    "--priority",
                    "high",
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        except OSError:
            pass

    def enqueue(self, flow_name: str, steps: list[FlowStep], job_id: str | None = None) -> JobRecord:
        return self.store.enqueue(flow_name, steps, job_id=job_id)

    def pause_job(self, job_id: str, reason: str = "Pausa manual", gate_kind: GateKind = GateKind.HUMAN_VERIFICATION) -> JobRecord:
        job = self.store.load_job(job_id)
        if job is None:
            raise ValueError(f"Unknown job_id: {job_id}")
        job.pause_reason = reason
        job.pause_gate_kind = gate_kind.value
        self.store.transition_job(
            job,
            ExecutionState.AWAITING_USER,
            step_action=job.steps[job.step_index].action if job.step_index < len(job.steps) else "",
            connector=job.last_connector,
            reason=reason,
            log_enabled=self.flags.is_enabled("structured_run_logging"),
        )
        return job

    def run_job(
        self,
        job_id: str,
        *,
        cancel_token: CancellationToken | None = None,
        wait_for_user: bool = True,
        user_wait_timeout_s: float = 300.0,
    ) -> JobRecord:
        token = cancel_token or CancellationToken()
        log_on = self.flags.is_enabled("structured_run_logging")
        job = self.store.load_job(job_id)
        if job is None:
            raise ValueError(f"Unknown job_id: {job_id}")
        if job.state == ExecutionState.COMPLETED:
            return job

        router = self._router()

        # Resume cleanly from persisted checkpoint if interrupted or paused
        if job.state == ExecutionState.AWAITING_USER:
            if wait_for_user and self.user_gate_resolver is not None:
                sig = GateSignal(
                    detected=True,
                    kind=GateKind(job.pause_gate_kind or GateKind.HUMAN_VERIFICATION.value),
                    url=job.target_url,
                    summary=job.pause_reason,
                )
                resolved = self.user_gate_resolver(job, sig, token)
                if not resolved:
                    return job
            job.attempt += 1
            self.store.transition_job(
                job,
                ExecutionState.RESUMING,
                step_action=job.steps[job.step_index].action if job.step_index < len(job.steps) else "",
                reason="resuming_from_checkpoint",
                log_enabled=log_on,
            )
            self._sync_bridge_transition("resume")
            self.store.transition_job(
                job,
                ExecutionState.RUNNING,
                step_action=job.steps[job.step_index].action if job.step_index < len(job.steps) else "",
                reason="resumed_to_running",
                log_enabled=log_on,
            )
            self._sync_bridge_transition("running")
        elif job.state in (ExecutionState.IDLE, ExecutionState.FAILED):
            job.attempt += 1
            job.error_code = ""
            job.error_message = ""
            self.store.transition_job(
                job,
                ExecutionState.RUNNING,
                step_action=job.steps[job.step_index].action if job.step_index < len(job.steps) else "start",
                reason="job_started",
                log_enabled=log_on,
            )
            self._sync_bridge_transition(
                "start",
                run_id=job.job_id,
                flow_name=job.flow_name,
                target_url=job.target_url,
                step_index=job.step_index,
                step_action=job.steps[job.step_index].action if job.step_index < len(job.steps) else "start",
            )
        elif job.state == ExecutionState.RESUMING:
            self.store.transition_job(job, ExecutionState.RUNNING, reason="recovered_resuming", log_enabled=log_on)

        while job.step_index < len(job.steps):
            if token.is_cancelled():
                job.error_code = "cancelled"
                job.error_message = token.reason or "cancelled"
                self.store.transition_job(
                    job,
                    ExecutionState.FAILED,
                    step_action=job.steps[job.step_index].action,
                    reason="cancelled",
                    error=job.error_message,
                    log_enabled=log_on,
                )
                return job

            step = job.steps[job.step_index]
            if step.url:
                job.target_url = step.url

            try:
                res = router.execute_step(step, retry_policy=self.retry_policy, cancel_token=token)
            except JobCancelledError as exc:
                job.error_code = "cancelled"
                job.error_message = str(exc)
                self.store.transition_job(
                    job,
                    ExecutionState.FAILED,
                    step_action=step.action,
                    reason="cancelled",
                    error=job.error_message,
                    log_enabled=log_on,
                )
                return job

            job.last_connector = res.connector

            if res.gate_signal.detected and self.flags.is_enabled("hitl_state_machine"):
                job.pause_reason = res.gate_signal.summary
                job.pause_gate_kind = res.gate_signal.kind.value
                job.target_url = res.url or job.target_url
                self.store.transition_job(
                    job,
                    ExecutionState.AWAITING_USER,
                    step_action=step.action,
                    connector=res.connector,
                    duration_ms=res.duration_ms,
                    reason=res.gate_signal.summary,
                    log_enabled=log_on,
                )
                self._sync_bridge_transition(
                    "pause_user",
                    reason=res.gate_signal.summary,
                    gate_kind=res.gate_signal.kind.value,
                    target_url=job.target_url,
                    focus_browser=True,
                )
                if self.flags.is_enabled("hitl_notifications"):
                    self.notifier(job.job_id, res.gate_signal.summary, job.target_url)

                if not wait_for_user:
                    return job

                cleared = self._wait_for_gate_clear(job, res.gate_signal, token, user_wait_timeout_s)
                if not cleared:
                    return job

                job.pause_reason = ""
                job.attempt += 1
                self.store.transition_job(
                    job,
                    ExecutionState.RESUMING,
                    step_action=step.action,
                    connector=res.connector,
                    reason="gate_cleared_resuming",
                    log_enabled=log_on,
                )
                self._sync_bridge_transition("resume")
                self.store.transition_job(
                    job,
                    ExecutionState.RUNNING,
                    step_action=step.action,
                    connector=res.connector,
                    reason="resumed_retry_step",
                    log_enabled=log_on,
                )
                self._sync_bridge_transition("running")
                continue

            if not res.ok:
                job.error_code = "step_failed"
                job.error_message = res.error or "step execution failed"
                self.store.transition_job(
                    job,
                    ExecutionState.FAILED,
                    step_action=step.action,
                    connector=res.connector,
                    duration_ms=res.duration_ms,
                    reason="step_failed",
                    error=job.error_message,
                    log_enabled=log_on,
                )
                self._sync_bridge_transition("fail", error_code=job.error_code, error_message=job.error_message)
                return job

            job.results.append({
                "step_index": job.step_index,
                "name": step.name,
                "connector": res.connector,
                "status": res.status,
                "url": res.url,
                "duration_ms": res.duration_ms,
                "attempts": res.attempts,
            })
            job.step_index += 1
            self.store.transition_job(
                job,
                ExecutionState.RUNNING,
                step_action=step.action,
                connector=res.connector,
                duration_ms=res.duration_ms,
                reason="step_completed",
                log_enabled=log_on,
            )
            if job.step_index < len(job.steps):
                self._sync_bridge_transition(
                    "step",
                    step_index=job.step_index,
                    step_action=job.steps[job.step_index].action,
                    target_url=job.steps[job.step_index].url or job.target_url,
                )

        self.store.transition_job(
            job,
            ExecutionState.COMPLETED,
            step_action="done",
            connector=job.last_connector,
            reason="all_steps_completed",
            log_enabled=log_on,
        )
        self._sync_bridge_transition("complete")
        return job

    def _wait_for_gate_clear(
        self,
        job: JobRecord,
        signal: GateSignal,
        token: CancellationToken,
        timeout_s: float,
    ) -> bool:
        if self.user_gate_resolver is not None:
            return self.user_gate_resolver(job, signal, token)
        if self.bridge is None:
            return False
        deadline = time.monotonic() + timeout_s
        since_seq = int(self.bridge.health().get("eventBusSeq", 0))
        while time.monotonic() < deadline:
            if token.is_cancelled():
                return False
            try:
                ev = self.bridge.post(
                    "/v1/events/wait",
                    {"since_seq": since_seq, "types": ["hitl_gate_cleared", "hitl_resumed", "hitl_cancelled"], "timeout_ms": 4000},
                )
                if ev.get("ok"):
                    ev_type = str((ev.get("event") or {}).get("type") or "")
                    if ev_type == "hitl_cancelled":
                        token.cancel("cancelled_from_notification")
                        return False
                    return True
            except CompanionBridgeError:
                pass
            if str(job.target_url or "").startswith("android://") and hasattr(self.bridge, "ui_gate_check"):
                gate = self.bridge.ui_gate_check()
            else:
                gate = self.bridge.browser_gate_check()
            if gate.get("ok") and not gate.get("unsupported") and not gate.get("detected"):
                return True
        return False

    def _sync_bridge_transition(self, action: str, **kwargs: Any) -> None:
        if self.bridge is None:
            return
        try:
            self.bridge.execution_transition(action, **kwargs)
        except CompanionBridgeError:
            pass


# ---------------------------------------------------------------------------
# Typed Tool Contracts (MCP / AppFunctions Ready)
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class ToolContract:
    name: str
    description: str
    input_schema: dict[str, Any]
    output_schema: dict[str, Any]


@dataclass
class ToolResult:
    ok: bool
    tool: str
    data: dict[str, Any] = field(default_factory=dict)
    error: str = ""

    def to_dict(self) -> dict[str, Any]:
        return {"ok": self.ok, "tool": self.tool, "data": self.data, "error": self.error}


class ToolRegistry:
    """Typed contract registry exposing Companion runtime operations for MCP / AppFunctions."""

    def __init__(self, orchestrator: HitlOrchestrator) -> None:
        self.orchestrator = orchestrator
        self._contracts: dict[str, tuple[ToolContract, Callable[[dict[str, Any]], dict[str, Any]]]] = {}
        self._register_defaults()

    def _register_defaults(self) -> None:
        self.register(
            ToolContract(
                name="companion.job.enqueue",
                description="Enqueue a multi-step job into the durable SQLite queue.",
                input_schema={"type": "object", "required": ["flow_name", "steps"]},
                output_schema={"type": "object", "properties": ["job_id", "state"]},
            ),
            lambda args: self._tool_enqueue(args),
        )
        self.register(
            ToolContract(
                name="companion.job.status",
                description="Inspect durable job checkpoint status and recent events.",
                input_schema={"type": "object", "properties": ["job_id"]},
                output_schema={"type": "object", "properties": ["jobs"]},
            ),
            lambda args: self._tool_status(args),
        )
        self.register(
            ToolContract(
                name="companion.job.pause",
                description="Pause a running job in AWAITING_USER state preserving checkpoint.",
                input_schema={"type": "object", "required": ["job_id"]},
                output_schema={"type": "object", "properties": ["job_id", "state"]},
            ),
            lambda args: self._tool_pause(args),
        )
        self.register(
            ToolContract(
                name="companion.job.resume",
                description="Resume a paused/checkpointed job from its persisted step_index.",
                input_schema={"type": "object", "required": ["job_id"]},
                output_schema={"type": "object", "properties": ["job_id", "state", "step_index"]},
            ),
            lambda args: self._tool_resume(args),
        )
        self.register(
            ToolContract(
                name="companion.flags.get",
                description="Read current runtime feature flags.",
                input_schema={"type": "object"},
                output_schema={"type": "object", "properties": ["flags"]},
            ),
            lambda args: {"flags": self.orchestrator.flags.snapshot()},
        )
        self.register(
            ToolContract(
                name="companion.flags.set",
                description="Toggle one or more runtime feature flags without recompiling.",
                input_schema={"type": "object", "required": ["flags"]},
                output_schema={"type": "object", "properties": ["flags"]},
            ),
            lambda args: {"flags": self.orchestrator.flags.update(dict(args["flags"]))},
        )

    def register(self, contract: ToolContract, handler: Callable[[dict[str, Any]], dict[str, Any]]) -> None:
        self._contracts[contract.name] = (contract, handler)

    def list_contracts(self) -> list[dict[str, Any]]:
        return [
            {
                "name": c.name,
                "description": c.description,
                "input_schema": c.input_schema,
                "output_schema": c.output_schema,
            }
            for c, _ in self._contracts.values()
        ]

    def invoke(self, name: str, args: dict[str, Any] | None = None) -> ToolResult:
        if name not in self._contracts:
            return ToolResult(ok=False, tool=name, error=f"unknown_tool: {name}")
        _, handler = self._contracts[name]
        try:
            data = handler(args or {})
            return ToolResult(ok=True, tool=name, data=data)
        except Exception as exc:
            return ToolResult(ok=False, tool=name, error=f"{type(exc).__name__}: {exc}")

    def _tool_enqueue(self, args: dict[str, Any]) -> dict[str, Any]:
        steps = [FlowStep.from_dict(s) for s in args["steps"]]
        rec = self.orchestrator.enqueue(str(args["flow_name"]), steps, job_id=args.get("job_id"))
        return {"job_id": rec.job_id, "state": rec.state.value, "step_count": len(rec.steps)}

    def _tool_status(self, args: dict[str, Any]) -> dict[str, Any]:
        jid = args.get("job_id")
        if jid:
            rec = self.orchestrator.store.load_job(str(jid))
            if rec is None:
                raise ValueError(f"Unknown job_id: {jid}")
            return {
                "job_id": rec.job_id,
                "flow_name": rec.flow_name,
                "state": rec.state.value,
                "step_index": rec.step_index,
                "target_url": rec.target_url,
                "pause_reason": rec.pause_reason,
                "events": self.orchestrator.store.list_events(rec.job_id, limit=20),
            }
        jobs = self.orchestrator.store.list_jobs(limit=20)
        return {
            "jobs": [
                {
                    "job_id": j.job_id,
                    "flow_name": j.flow_name,
                    "state": j.state.value,
                    "step_index": j.step_index,
                    "total_steps": len(j.steps),
                }
                for j in jobs
            ]
        }

    def _tool_pause(self, args: dict[str, Any]) -> dict[str, Any]:
        rec = self.orchestrator.pause_job(str(args["job_id"]), reason=str(args.get("reason") or "Pausa manual"))
        return {"job_id": rec.job_id, "state": rec.state.value, "step_index": rec.step_index}

    def _tool_resume(self, args: dict[str, Any]) -> dict[str, Any]:
        rec = self.orchestrator.run_job(str(args["job_id"]), wait_for_user=bool(args.get("wait_for_user", False)))
        return {"job_id": rec.job_id, "state": rec.state.value, "step_index": rec.step_index}


# ---------------------------------------------------------------------------
# Termux CLI Entrypoint
# ---------------------------------------------------------------------------

def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Autamedica Android Companion Runtime CLI")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_status = sub.add_parser("status", help="Show job queue & bridge health")
    p_status.add_argument("--job-id", default="")

    p_enq = sub.add_parser("enqueue", help="Enqueue a JSON step list into SQLite job queue")
    p_enq.add_argument("flow_name")
    p_enq.add_argument("steps_json")
    p_enq.add_argument("--job-id", default="")

    p_run = sub.add_parser("run", help="Run or resume a queued job")
    p_run.add_argument("job_id")
    p_run.add_argument("--no-wait", action="store_true")

    p_pause = sub.add_parser("pause", help="Pause a running job in AWAITING_USER")
    p_pause.add_argument("job_id")
    p_pause.add_argument("--reason", default="Pausa solicitada por CLI")

    p_resume = sub.add_parser("resume", help="Resume a paused job from its SQLite checkpoint")
    p_resume.add_argument("job_id")

    p_logs = sub.add_parser("logs", help="Show structured job timeline events")
    p_logs.add_argument("--job-id", default="")
    p_logs.add_argument("--limit", type=int, default=30)

    p_flags = sub.add_parser("flags", help="View or set runtime feature flags (key=true|false)")
    p_flags.add_argument("--set", action="append", default=[])

    sub.add_parser("tools", help="List typed Companion tool contracts")

    args = parser.parse_args(argv)
    store = SqliteJobStore()
    flags = FeatureFlags()
    orch = HitlOrchestrator(store=store, flags=flags)
    registry = ToolRegistry(orch)

    if args.cmd == "tools":
        print(json.dumps({"ok": True, "tools": registry.list_contracts()}, indent=2, ensure_ascii=False))
        return 0
    if args.cmd == "flags":
        if args.set:
            updates: dict[str, bool] = {}
            for kv in args.set:
                k, v = kv.split("=", 1)
                updates[k.strip()] = v.strip().lower() in ("1", "true", "yes", "on")
            res = registry.invoke("companion.flags.set", {"flags": updates})
        else:
            res = registry.invoke("companion.flags.get", {})
        print(json.dumps(res.to_dict(), indent=2, ensure_ascii=False))
        return 0 if res.ok else 1
    if args.cmd == "logs":
        events = store.list_events(args.job_id or None, limit=args.limit)
        print(json.dumps({"ok": True, "events": events}, indent=2, ensure_ascii=False))
        return 0
    if args.cmd == "status":
        res = registry.invoke("companion.job.status", {"job_id": args.job_id} if args.job_id else {})
        print(json.dumps(res.to_dict(), indent=2, ensure_ascii=False))
        return 0 if res.ok else 1
    if args.cmd == "enqueue":
        steps = json.loads(args.steps_json)
        res = registry.invoke(
            "companion.job.enqueue",
            {"flow_name": args.flow_name, "steps": steps, "job_id": args.job_id or None},
        )
        print(json.dumps(res.to_dict(), indent=2, ensure_ascii=False))
        return 0 if res.ok else 1
    if args.cmd == "pause":
        res = registry.invoke("companion.job.pause", {"job_id": args.job_id, "reason": args.reason})
        print(json.dumps(res.to_dict(), indent=2, ensure_ascii=False))
        return 0 if res.ok else 1
    if args.cmd in ("run", "resume"):
        rec = orch.run_job(args.job_id, wait_for_user=not getattr(args, "no_wait", False))
        print(
            json.dumps(
                {
                    "ok": rec.state == ExecutionState.COMPLETED,
                    "job_id": rec.job_id,
                    "state": rec.state.value,
                    "step_index": rec.step_index,
                    "pause_reason": rec.pause_reason,
                    "error": rec.error_message,
                },
                indent=2,
                ensure_ascii=False,
            )
        )
        return 0 if rec.state in (ExecutionState.COMPLETED, ExecutionState.AWAITING_USER) else 1
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
