#!/usr/bin/env python3
"""AutaMedica QA Toolkit Runner (v3 — Matriz Viva).

Safety invariants:
- Dry-run is the default: running without `--live` never invokes ADB, HTTP bridges,
  subprocesses, login flows, payments, or guard toggles, and reports `0/N` live.
- Live execution (`--live --run`) requires explicit write/payment/supervised gates.
- Canonical case statuses only: PASS, FAIL, WARN, BLOCKED, NOT_TESTED.
- No live case may close as PASS without an existing, explicitly inspected
  final screenshot (`final_screenshot_inspected=True`), otherwise it degrades to WARN.
- Mergeado != produccion != APTO (merge alone never equals APTO).
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass, field
import datetime as dt
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from typing import Any, Callable, Mapping, Sequence
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent
CONTRACT_DIR = ROOT.parent
if str(CONTRACT_DIR) not in sys.path:
    sys.path.insert(0, str(CONTRACT_DIR))

from qa_contract import (  # noqa: E402
    CaseStatus,
    check_semantic_color_monochrome,
    collect_live_run_context,
    evaluate_final_screenshot,
    redact_payload,
    redact_text as contract_redact_text,
)

DEFAULT_MATRIX = ROOT / "matrix.json"
DEFAULT_BUILD_GRADLE = ROOT.parents[2] / "apps" / "android" / "app" / "build.gradle.kts"

VALID_KINDS = frozenset(
    {
        "precondition",
        "login",
        "act",
        "act_counterpart",
        "observe",
        "wait_observe",
        "expect_block",
        "query",
        "logcat_check",
        "guard_on",
        "guard_off",
        "secret",
        "admin_accept",
    }
)
VALID_RISKS = frozenset({"read", "write_qa", "guard", "payment"})
VALID_LAYERS = frozenset({"device", "web", "api", "db"})
VALID_EVIDENCE = frozenset({"screenshot", "logcat", "query", "video"})
VALID_BLOCK_MODES = frozenset({"allow", "block", "declare"})
VALID_SELECTOR_STRATEGIES = frozenset({"resource_id", "content_desc", "test_tag", "text", "role"})
VALID_STATUSES = frozenset(status.value for status in CaseStatus)
RANK = {
    CaseStatus.PASS.value: 0,
    CaseStatus.WARN.value: 1,
    CaseStatus.NOT_TESTED.value: 1,
    CaseStatus.BLOCKED.value: 2,
    CaseStatus.FAIL.value: 3,
}

_BEARER_RE = re.compile(r"(?i)\bBearer\s+[A-Za-z0-9._~+/=-]{8,}")
_JWT_RE = re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b")
_PROVIDER_KEY_RE = re.compile(r"\b(?:sb_secret|sb_publishable|sk_live|sk_test|APP_USR)[-_][A-Za-z0-9_-]{8,}\b")
_EXTRA_SECRET_RE = re.compile(
    r"(?i)\b(token|access_token|refresh_token|apikey|api_key|authorization|password|passwd|senha|pin|cvv|cvc|pan|card_number|tarjeta|cartao|secret|client_secret)\b\s*[:=]\s*(?!Bearer\b)[^\s&;,\"']+"
)
_CARD_PAN_RE = re.compile(r"(?<!\d)(?:\d[ -]?){13,19}(?!\d)")
_CUIR_VALID_RE = re.compile(r"^0268\d{37}$")
_CUIR_MENTION_RE = re.compile(
    r"(?i)\bCUIR\b(?:\s*[:#=]\s*([A-Za-z0-9-]{4,})|\s+(?=[A-Za-z0-9-]*\d)([A-Za-z0-9-]{6,}))"
)
_BOUNDS_RE = re.compile(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]")
_QUEUE_WORD_RE = re.compile(r"(?i)\b(?:posici[oó]n|posi[cç][aã]o|fila|turno|espera)\b")
_QUEUE_NUM_RE = re.compile(r"(?:#|\b)\d{1,3}\b")
_PROTECTED_ACCOUNT_IDS = frozenset({"MAXIMILIANO_QA_AR"})
_WRITE_RISKS = frozenset({"write_qa", "guard", "payment"})

FRICTION_RULES: tuple[dict[str, Any], ...] = (
    {
        "id": "cuir-invalido-o-simulado",
        "pattern": re.compile(r"(?i)\bCUIR\b[^.\n]{0,40}\b(?:simulado|mock|dummy|fake|inv[aá]lido|placeholder)\b"),
        "mode": "cuir_check",
    },
    {
        "id": "farmalink-falso-exito",
        "pattern": re.compile(
            r"(?i)(?:farmalink\s+confirmad[oa]|enviad[oa]\s+con\s+[eé]xito\s+a\s+farmalink|farmalink\s+ok\s+sin\s+credenciales)"
        ),
        "requires_blocker": "CUIR_AR_FARMALINK",
    },
    {
        "id": "disclaimer-defensivo",
        "pattern": re.compile(
            r"(?i)(?:(?:n[ãa]o|no)\s+substitui\s+(?:a\s+)?(?:consulta|avalia[cç][ãa]o)\s+m[eé]dic|em\s+caso\s+de\s+emerg[eê]ncia.*(?:ligue|procure)\s*(?:192|SAMU)|ante\s+emergencias.*llame\s+al\s+107)"
        ),
    },
    {
        "id": "placeholder-o-stacktrace",
        "pattern": re.compile(r"(?i)(?:lorem\s+ipsum|\bTODO\b|\bFIXME\b|\bXXX\b|NullPointerException|Traceback\s+\(most\s+recent)"),
    },
    {
        "id": "error-generico-sin-accion",
        "pattern": re.compile(r"(?i)(?:algo\s+sali[oó]\s+mal.*intenta\s+(?:de\s+nuevo|m[aá]s\s+tarde)|error\s+desconocido\s+al\s+emitir)"),
    },
)


def worst_status(current: str, candidate: str) -> str:
    """Return the higher-severity canonical status."""
    cur = normalize_status(current)
    cand = normalize_status(candidate)
    return cand if RANK[cand] > RANK[cur] else cur


def normalize_status(value: str | CaseStatus) -> str:
    """Map legacy or Enum statuses strictly into the 5 canonical QA statuses."""
    if isinstance(value, CaseStatus):
        return value.value
    upper = str(value or "").strip().upper()
    if upper in VALID_STATUSES:
        return upper
    if upper in {"PLANNED", "SKIPPED", "UNRUN"}:
        return CaseStatus.NOT_TESTED.value
    if upper in {"PENDING_INSPECTION", "NEEDS_REVIEW"}:
        return CaseStatus.WARN.value
    raise ValueError(f"Unsupported QA status: {value!r}")


def redact_text(value: str) -> str:
    """Redact PII, auth secrets, tokens, JWTs, provider keys, and card PANs from text."""
    cleaned = contract_redact_text(value)
    cleaned = _BEARER_RE.sub("Bearer [REDACTED_TOKEN]", cleaned)
    cleaned = _JWT_RE.sub("[REDACTED_JWT]", cleaned)
    cleaned = _PROVIDER_KEY_RE.sub("[REDACTED_KEY]", cleaned)
    cleaned = _EXTRA_SECRET_RE.sub(r"\1=[REDACTED_SECRET]", cleaned)

    def _mask_pan(match: re.Match[str]) -> str:
        digits = re.sub(r"\D", "", match.group(0))
        if digits.startswith("0268") and len(digits) == 41:
            return match.group(0)
        return "[REDACTED_CARD]"

    return _CARD_PAN_RE.sub(_mask_pan, cleaned)


def safe(value: Any) -> Any:
    """Recursively redact any JSON-serializable structure without mutating inputs."""
    if isinstance(value, str):
        return redact_text(value)
    if isinstance(value, Mapping):
        return {k: safe(v) for k, v in value.items()}
    if isinstance(value, list):
        return [safe(item) for item in value]
    return redact_payload(value)


def scrub_report(report_data: Mapping[str, Any]) -> dict[str, Any]:
    """Return a deeply redacted copy of a runner report payload."""
    scrubbed = safe(dict(report_data))
    return redact_payload(scrubbed)


def filter_logcat(lines: Sequence[str], patterns: Sequence[str]) -> list[str]:
    """Filter redacted logcat lines matching any regex pattern."""
    compiled = [re.compile(p) for p in patterns]
    hits: list[str] = []
    for raw in lines:
        cleaned = redact_text(str(raw))
        if any(rx.search(cleaned) for rx in compiled):
            hits.append(cleaned)
    return hits


def _parse_xml_root(xml: str) -> ET.Element | None:
    if not xml or not xml.strip():
        return None
    try:
        return ET.fromstring(xml)
    except ET.ParseError:
        return None


def extract_accessibility_nodes(xml: str) -> list[dict[str, Any]]:
    """Extract normalized accessibility metadata and test IDs from UIAutomator XML."""
    root = _parse_xml_root(xml)
    if root is None:
        return []
    nodes: list[dict[str, Any]] = []
    for elem in root.iter():
        if elem.tag not in {"node", "hierarchy"}:
            continue
        attrib = elem.attrib
        resource_id = attrib.get("resource-id", "").strip()
        content_desc = attrib.get("content-desc", "").strip()
        test_tag = (
            attrib.get("test-tag")
            or attrib.get("testTag")
            or attrib.get("view-id-resource-name")
            or ""
        ).strip()
        text = attrib.get("text", "").strip()
        class_name = attrib.get("class", "").strip()
        if not any((resource_id, content_desc, test_tag, text, class_name)):
            continue
        nodes.append(
            {
                "resource_id": resource_id,
                "content_desc": content_desc,
                "test_tag": test_tag,
                "text": text,
                "class_name": class_name,
                "bounds": attrib.get("bounds", "").strip(),
                "clickable": attrib.get("clickable", "false").lower() == "true",
                "enabled": attrib.get("enabled", "true").lower() == "true",
            }
        )
    return nodes


def _iter_descendant_labels(elem: ET.Element) -> list[str]:
    found: list[str] = []
    for child in elem.iter():
        for attr in ("text", "content-desc", "hint"):
            val = (child.attrib.get(attr) or "").strip()
            if val:
                found.append(val)
    return found


def detect_webview_zero_labels(xml: str) -> list[str]:
    """Flag WebView containers rendered with 0 accessible text or content-desc labels."""
    root = _parse_xml_root(xml)
    if root is None:
        return []
    hits: list[str] = []
    for idx, elem in enumerate(root.iter("node")):
        cls_name = (elem.attrib.get("class") or "").strip()
        if cls_name == "android.webkit.WebView" or cls_name.endswith(".WebView"):
            if not _iter_descendant_labels(elem):
                res_id = (elem.attrib.get("resource-id") or f"webview_{idx}").strip()
                hits.append(f"webview-sin-labels:{redact_text(res_id)}")
    return hits


def ui_labels(xml: str) -> list[str]:
    """Collect unique non-empty accessible labels (`text`, `content-desc`, `hint`) from XML."""
    root = _parse_xml_root(xml)
    if root is None:
        return []
    seen: set[str] = set()
    labels: list[str] = []
    for elem in root.iter():
        for attr in ("text", "content-desc", "hint"):
            val = (elem.attrib.get(attr) or "").strip()
            if val and val not in seen:
                seen.add(val)
                labels.append(redact_text(val))
    return labels


def long_texts(xml: str, max_chars: int = 180) -> list[str]:
    """Return UI text labels exceeding `max_chars` that risk visual bloat/truncation."""
    return [label for label in ui_labels(xml) if len(label) > max_chars]


def small_targets(xml: str, min_dp: int = 48, density: float = 3.0) -> list[str]:
    """Detect clickable XML nodes whose hit target is smaller than `min_dp` x `min_dp`."""
    root = _parse_xml_root(xml)
    if root is None or density <= 0:
        return []
    hits: list[str] = []
    for elem in root.iter("node"):
        if elem.attrib.get("clickable", "false").lower() != "true":
            continue
        match = _BOUNDS_RE.search(elem.attrib.get("bounds", ""))
        if not match:
            continue
        x1, y1, x2, y2 = (int(group) for group in match.groups())
        w_dp = abs(x2 - x1) / density
        h_dp = abs(y2 - y1) / density
        if w_dp < min_dp or h_dp < min_dp:
            ident = elem.attrib.get("resource-id") or elem.attrib.get("content-desc") or elem.attrib.get("text") or "node"
            hits.append(f"small-target:{redact_text(ident)}({w_dp:.1f}x{h_dp:.1f}dp)")
    return hits


def queue_numeric(labels: Sequence[str]) -> bool:
    """Confirm queue UI displays a numeric position rather than stuck zero/placeholder."""
    joined = " ".join(labels)
    if not _QUEUE_WORD_RE.search(joined):
        return False
    return bool(_QUEUE_NUM_RE.search(joined))


def _match_any(patterns: Sequence[str], texts: Sequence[str]) -> bool:
    compiled = [re.compile(pat, re.IGNORECASE) for pat in patterns]
    return any(rx.search(txt) for rx in compiled for txt in texts)


def match_selector(node: Mapping[str, Any], selector: Mapping[str, str] | str) -> bool:
    """Match an accessibility/test-id selector against a parsed node dictionary."""
    if isinstance(selector, str):
        needle = selector.strip().lower()
        return any(
            needle in str(node.get(key) or "").lower()
            for key in ("resource_id", "content_desc", "test_tag", "text")
        )
    strategy = str(selector.get("strategy") or "").strip()
    value = str(selector.get("value") or "").strip()
    if not value:
        return False
    val_lower = value.lower()
    if strategy == "resource_id":
        rid = str(node.get("resource_id") or "").strip()
        return rid == value or rid.endswith(f":id/{value}") or rid.endswith(f"/{value}")
    if strategy == "content_desc":
        desc = str(node.get("content_desc") or "").strip().lower()
        return val_lower == desc or val_lower in desc
    if strategy == "test_tag":
        tag = str(node.get("test_tag") or "").strip()
        rid = str(node.get("resource_id") or "").strip()
        return tag == value or rid == value or rid.endswith(f":id/{value}")
    if strategy == "text":
        txt = str(node.get("text") or "").strip().lower()
        return val_lower == txt or val_lower in txt
    if strategy == "role":
        cls_name = str(node.get("class_name") or "").strip().lower()
        return val_lower in cls_name
    return False


def eval_verify(
    verify: Mapping[str, Any] | None,
    labels: Sequence[str],
    nodes: Sequence[Mapping[str, Any]] | None = None,
) -> dict[str, Any]:
    """Evaluate declarative `verify` assertions from matrix steps."""
    hard_fails: list[str] = []
    soft_warns: list[str] = []
    until_matched = False
    if not verify:
        return {
            "passed": True,
            "hard_fails": hard_fails,
            "soft_warns": soft_warns,
            "until_matched": until_matched,
        }

    node_list = list(nodes or ())

    def _eval_block(block: Mapping[str, Any], target_list: list[str]) -> None:
        if block.get("queue_numeric") and not queue_numeric(labels):
            target_list.append("queue_numeric:missing")
        for pat in block.get("text_none", ()):
            if _match_any([pat], labels):
                target_list.append(f"text_none_matched:{pat}")
        for pat in block.get("text_any", ()):
            if not _match_any([pat], labels):
                target_list.append(f"text_any_missing:{pat}")
        for sel in block.get("selectors_present", ()):
            if not any(match_selector(node, sel) for node in node_list):
                target_list.append(f"selector_missing:{sel}")
        for sel in block.get("selectors_absent", ()):
            if any(match_selector(node, sel) for node in node_list):
                target_list.append(f"selector_present_forbidden:{sel}")

    if isinstance(verify.get("hard"), Mapping):
        _eval_block(verify["hard"], hard_fails)
    if isinstance(verify.get("soft"), Mapping):
        _eval_block(verify["soft"], soft_warns)

    for pat in verify.get("signals_ui", ()):
        if not _match_any([pat], labels):
            hard_fails.append(f"signal_missing:{pat}")
    for pat in verify.get("none", ()):
        if _match_any([pat], labels):
            hard_fails.append(f"forbidden_matched:{pat}")
    for pat in verify.get("any", ()):
        if not _match_any([pat], labels):
            hard_fails.append(f"required_missing:{pat}")
    until_patterns = verify.get("until", ())
    if until_patterns:
        until_matched = _match_any(until_patterns, labels)
        if not until_matched:
            hard_fails.append(f"until_unmatched:{until_patterns[0]}")

    return {
        "passed": len(hard_fails) == 0,
        "hard_fails": hard_fails,
        "soft_warns": soft_warns,
        "until_matched": until_matched,
    }


def detect_friction(
    texts: Sequence[str],
    *,
    active_blockers: set[str] | frozenset[str] | None = None,
) -> list[str]:
    """Scan UI/API text for clinical integrity, CUIR 0268, Farmalink honesty, and UX friction."""
    blockers = set(active_blockers or ())
    hits: list[str] = []
    for raw in texts:
        text = str(raw)
        for rule in FRICTION_RULES:
            req_blocker = rule.get("requires_blocker")
            if req_blocker and req_blocker not in blockers:
                continue
            rule_id = rule["id"]
            if rule["pattern"].search(text):
                hits.append(f"{rule_id}:{redact_text(text[:80])}")
                continue
            if rule.get("mode") == "cuir_check":
                for match in _CUIR_MENTION_RE.finditer(text):
                    token = match.group(1) or match.group(2) or ""
                    if token and not _CUIR_VALID_RE.match(token):
                        hits.append(f"{rule_id}:{redact_text(token)}")
    return hits


def check_semantic_ui_friction(
    *,
    xml: str | None = None,
    texts: Sequence[str] = (),
    active_blockers: set[str] | frozenset[str] | None = None,
    color_by_function: Mapping[str, str] | None = None,
    motion_events: Sequence[Mapping[str, Any]] = (),
    max_motion_ms: int = 280,
) -> list[str]:
    """Run unified semantic, Motion, WebView accessibility, target size, and copy friction checks."""
    issues: list[str] = []
    combined_texts = list(texts)
    if xml:
        combined_texts.extend(ui_labels(xml))
        issues.extend(detect_webview_zero_labels(xml))
        issues.extend(small_targets(xml))
    issues.extend(detect_friction(combined_texts, active_blockers=active_blockers))
    if color_by_function:
        for mono in check_semantic_color_monochrome(color_by_function):
            issues.append(f"color-monocromatico-todo-azul:{mono}")
    for idx, event in enumerate(motion_events):
        duration = int(event.get("duration_ms", 0))
        uses_token = bool(event.get("uses_token", True))
        reduced_ok = event.get("respects_reduced_motion", True)
        if not uses_token or duration > max_motion_ms or reduced_ok is False:
            name = redact_text(str(event.get("name") or f"event_{idx}"))
            issues.append(f"motion-sin-tokens:{name}")
    return issues


def check_rows(rows: Sequence[Mapping[str, Any]], expect: Mapping[str, Any]) -> list[str]:
    """Validate backend query rows against `min_rows`, `max_rows`, and expected `fields`."""
    errors: list[str] = []
    row_count = len(rows)
    min_rows = expect.get("min_rows")
    if min_rows is not None and row_count < int(min_rows):
        errors.append(f"min_rows_failed: expected>={min_rows}, got={row_count}")
    max_rows = expect.get("max_rows")
    if max_rows is not None and row_count > int(max_rows):
        errors.append(f"max_rows_failed: expected<={max_rows}, got={row_count}")
    expected_fields = expect.get("fields") or {}
    if expected_fields and row_count == 0:
        errors.append("fields_unverifiable: no rows returned")
        return errors
    for row_idx, row in enumerate(rows):
        for field_name, constraint in expected_fields.items():
            actual = row.get(field_name)
            if isinstance(constraint, list):
                if actual not in constraint:
                    errors.append(f"row[{row_idx}].{field_name}: {actual!r} not in {constraint!r}")
            elif isinstance(constraint, Mapping):
                if "min" in constraint and (actual is None or actual < constraint["min"]):
                    errors.append(f"row[{row_idx}].{field_name}: {actual!r} < min {constraint['min']!r}")
                if "max" in constraint and (actual is None or actual > constraint["max"]):
                    errors.append(f"row[{row_idx}].{field_name}: {actual!r} > max {constraint['max']!r}")
            elif actual != constraint:
                errors.append(f"row[{row_idx}].{field_name}: expected {constraint!r}, got {actual!r}")
    return errors


def enforce_screenshot_inspection(case_result: dict[str, Any]) -> dict[str, Any]:
    """Ensure no live case can close as PASS without a present, inspected final screenshot."""
    if case_result.get("status") != CaseStatus.PASS.value:
        return case_result
    evidence = case_result.get("evidence") or {}
    final_path = evidence.get("final")
    inspected = bool(evidence.get("final_screenshot_inspected"))
    checked = evaluate_final_screenshot(final_path, inspected)
    if checked != CaseStatus.PASS:
        case_result["status"] = CaseStatus.WARN.value
        reasons = list(case_result.get("reasons") or ())
        reasons.append("missing_or_uninspected_final_screenshot")
        case_result["reasons"] = reasons
        case_result["final_screenshot_inspected"] = False
    else:
        case_result["final_screenshot_inspected"] = True
    return case_result


def load_matrix(path: str | Path = DEFAULT_MATRIX) -> dict[str, Any]:
    """Load matrix JSON without network or subprocess side effects."""
    return json.loads(Path(path).read_text(encoding="utf-8"))


def _format_counterpart_ref(cp: Any) -> str:
    if isinstance(cp, Mapping):
        role = cp.get("role") or "counterpart"
        country = cp.get("country") or "ANY"
        return f"<{role}:{country}>"
    return str(cp or "")


def resolve_ref(ref: str | None, case: Mapping[str, Any], accounts_by_id: Mapping[str, Any]) -> dict[str, Any] | None:
    """Resolve `actor` or `counterpart` symbolic references into matrix account records."""
    if not ref:
        return None
    if ref == "actor":
        actor = case.get("actor")
        return accounts_by_id.get(actor) if isinstance(actor, str) else None
    if ref == "counterpart":
        cp = case.get("counterpart")
        if isinstance(cp, str):
            return accounts_by_id.get(cp)
        return dict(cp) if isinstance(cp, Mapping) else None
    return accounts_by_id.get(ref) if isinstance(ref, str) else None


def resolve_case(case: Mapping[str, Any], accounts_by_id: Mapping[str, Any]) -> dict[str, Any]:
    """Resolve step text placeholders (`{actor}`, `{counterpart}`) safely without secrets."""
    actor_id = case.get("actor") or ""
    cp = case.get("counterpart")
    counterpart_label = _format_counterpart_ref(cp)
    resolved_steps: list[dict[str, Any]] = []
    for step in case.get("steps", ()):
        step_copy = dict(step)
        txt = str(step_copy.get("text") or "")
        txt = txt.replace("{actor}", str(actor_id)).replace("{counterpart}", counterpart_label)
        step_copy["text"] = redact_text(txt)
        resolved_steps.append(step_copy)
    copy_case = dict(case)
    copy_case["steps"] = resolved_steps
    copy_case["actor_account"] = accounts_by_id.get(actor_id) if isinstance(actor_id, str) else None
    copy_case["counterpart_account"] = (
        accounts_by_id.get(cp) if isinstance(cp, str) else (dict(cp) if isinstance(cp, Mapping) else None)
    )
    return copy_case


def _validate_selector(sel: Any, ctx: str) -> list[str]:
    if isinstance(sel, str):
        return [] if sel.strip() else [f"{ctx}: empty string selector"]
    if not isinstance(sel, Mapping):
        return [f"{ctx}: selector must be mapping or string"]
    strategy = sel.get("strategy")
    value = sel.get("value")
    errors: list[str] = []
    if strategy not in VALID_SELECTOR_STRATEGIES:
        errors.append(f"{ctx}: invalid selector strategy {strategy!r}")
    if not isinstance(value, str) or not value.strip():
        errors.append(f"{ctx}: selector value must be non-empty string")
    return errors


def validate_matrix(data: Mapping[str, Any], root: Path | None = ROOT) -> list[str]:
    """Validate matrix integrity (v2/v3), QA safety invariants, playbook links, and selectors."""
    errors: list[str] = []
    if data.get("version") not in (2, 3):
        errors.append(f"Unsupported matrix version: {data.get('version')!r}")

    flows = data.get("flows") or []
    flow_ids: set[str] = set()
    for flow in flows:
        fid = flow.get("id")
        if not fid or fid in flow_ids:
            errors.append(f"Duplicate or missing flow id: {fid!r}")
        flow_ids.add(fid)
        pb = flow.get("playbook")
        if pb and root is not None and not (root / pb).exists():
            errors.append(f"Flow {fid} references missing playbook: {pb}")

    accounts = data.get("accounts") or []
    account_ids: set[str] = set()
    forbidden_secret_keys = {"password", "token", "secret", "jwt", "apikey", "pin"}
    for acc in accounts:
        aid = acc.get("id")
        if not aid or aid in account_ids:
            errors.append(f"Duplicate or missing account id: {aid!r}")
        account_ids.add(aid)
        if forbidden_secret_keys.intersection(acc.keys()):
            errors.append(f"Account {aid} contains forbidden credential field")
        if aid in _PROTECTED_ACCOUNT_IDS and not acc.get("protected"):
            errors.append(f"Protected account {aid} must set protected=true")

    blocker_ids = {b.get("id") for b in (data.get("blockers") or []) if b.get("id")}
    query_ids = {q.get("id") for q in (data.get("queries") or []) if q.get("id")}
    cases = data.get("cases") or []
    case_ids = {c.get("id") for c in cases if c.get("id")}
    if not cases:
        errors.append("Matrix contains no cases")

    seen_cases: set[str] = set()
    for case in cases:
        cid = case.get("id")
        if not cid or cid in seen_cases:
            errors.append(f"Duplicate or missing case id: {cid!r}")
            continue
        seen_cases.add(cid)
        if case.get("flow") not in flow_ids:
            errors.append(f"{cid}: unknown flow {case.get('flow')!r}")
        if case.get("actor") not in account_ids:
            errors.append(f"{cid}: unknown actor {case.get('actor')!r}")
        cp = case.get("counterpart")
        if isinstance(cp, Mapping):
            if cp.get("role") not in {"patient", "doctor"} or cp.get("country") not in {"AR", "BR"}:
                errors.append(f"{cid}: invalid counterpart selector {cp!r}")
        elif cp is not None and (not isinstance(cp, str) or cp not in account_ids):
            errors.append(f"{cid}: unknown counterpart {cp!r}")
        if case.get("layer") not in VALID_LAYERS:
            errors.append(f"{cid}: invalid layer {case.get('layer')!r}")
        for ev in case.get("evidence_required") or []:
            if ev not in VALID_EVIDENCE:
                errors.append(f"{cid}: invalid evidence {ev!r}")
        pb = case.get("playbook")
        if pb and root is not None and not (root / pb).exists():
            errors.append(f"{cid}: missing playbook {pb}")
        be = case.get("block_expectation")
        if be is not None and be.get("mode") not in VALID_BLOCK_MODES:
            errors.append(f"{cid}: invalid block_expectation.mode {be.get('mode')!r}")
        for dep in case.get("depends_on") or []:
            if dep not in case_ids:
                errors.append(f"{cid}: unknown dependency {dep!r}")
        for blk in case.get("blockers") or []:
            if blk not in blocker_ids:
                errors.append(f"{cid}: unknown blocker {blk!r}")

        is_protected_actor = case.get("actor") in _PROTECTED_ACCOUNT_IDS or (
            isinstance(cp, str) and cp in _PROTECTED_ACCOUNT_IDS
        )
        steps = case.get("steps") or []
        if not steps:
            errors.append(f"{cid}: case has no steps")
        step_ids: set[str] = set()
        for step in steps:
            sid = step.get("id")
            if not sid or sid in step_ids:
                errors.append(f"{cid}: duplicate or missing step id {sid!r}")
            step_ids.add(sid)
            kind = step.get("kind")
            if kind not in VALID_KINDS:
                errors.append(f"{cid}.{sid}: invalid kind {kind!r}")
            risk = step.get("risk")
            if risk is not None and risk not in VALID_RISKS:
                errors.append(f"{cid}.{sid}: invalid risk {risk!r}")
            if is_protected_actor and risk in _WRITE_RISKS:
                errors.append(f"{cid}.{sid}: write/guard/payment step forbidden on protected account")
            slayer = step.get("layer")
            if slayer is not None and slayer not in VALID_LAYERS:
                errors.append(f"{cid}.{sid}: invalid step layer {slayer!r}")
            qref = step.get("query")
            if kind == "query" and qref not in query_ids:
                errors.append(f"{cid}.{sid}: unknown query {qref!r}")
            for sel in step.get("selectors") or []:
                errors.extend(_validate_selector(sel, f"{cid}.{sid}"))
    return errors


def select_cases(
    data: Mapping[str, Any],
    *,
    flow: str | None = None,
    case_id: str | None = None,
    layer: str | None = None,
    qa_account: str | None = None,
) -> list[dict[str, Any]]:
    """Filter cases by flow, case id, layer, or QA account preserving matrix order."""
    selected: list[dict[str, Any]] = []
    flow_norm = (flow or "").strip().lower()
    case_norm = (case_id or "").strip().lower()
    layer_norm = (layer or "").strip().lower()
    acct_norm = (qa_account or "").strip()

    for case in data.get("cases", ()):
        c_flow = str(case.get("flow") or "").lower()
        c_id = str(case.get("id") or "").lower()
        if flow_norm and flow_norm not in c_flow:
            continue
        if case_norm and case_norm != c_id and case_norm not in c_id:
            continue
        if layer_norm and layer_norm != "all" and str(case.get("layer") or "").lower() != layer_norm:
            continue
        if acct_norm and acct_norm not in {"ALL_MATRIX_DRY", "all", "unknown"}:
            if case.get("actor") != acct_norm and case.get("counterpart") != acct_norm:
                continue
        selected.append(dict(case))
    return selected


def resolve_default_app_version(build_gradle: Path = DEFAULT_BUILD_GRADLE) -> str:
    """Read Android versionName+versionCode from build.gradle.kts without executing Gradle."""
    if not build_gradle.exists():
        return "unverified"
    content = build_gradle.read_text(encoding="utf-8")
    ver_name = re.search(r'versionName\s*=\s*"([^"]+)"', content)
    ver_code = re.search(r"versionCode\s*=\s*(\d+)", content)
    if ver_name and ver_code:
        return f"{ver_name.group(1)}+{ver_code.group(1)}"
    return ver_name.group(1) if ver_name else "unverified"


def build_run_metadata(
    *,
    app_version: str | None = None,
    main_sha: str | None = None,
    qa_account: str | None = None,
    layer: str | None = None,
    final_screenshot_path: str | None = None,
    final_screenshot_inspected: bool = False,
) -> dict[str, Any]:
    """Build sanitized metadata recording app version, main SHA, QA account, layer, and live truth."""
    resolved_ver = (app_version or os.getenv("APK_VERSION") or resolve_default_app_version()).strip()
    resolved_sha = (main_sha or os.getenv("GITHUB_SHA") or "unverified").strip()
    resolved_account = (qa_account or "ALL_MATRIX_DRY").strip()
    resolved_layer = (layer or "all").strip()
    context = collect_live_run_context(
        app_version=resolved_ver,
        main_sha=resolved_sha,
        qa_account=resolved_account,
        layer=resolved_layer,
        final_screenshot_path=final_screenshot_path,
        final_screenshot_inspected=final_screenshot_inspected,
    )
    context["merge_notice"] = (
        "Mergeado != produccion != APTO (merge no equivale a APTO hasta corrida live supervisada)"
    )
    return safe(context)


def plan(
    data: Mapping[str, Any],
    cases: Sequence[Mapping[str, Any]],
    *,
    metadata: Mapping[str, Any] | None = None,
) -> dict[str, Any]:
    """Build a zero-side-effect dry-run execution plan with canonical NOT_TESTED statuses."""
    accounts_by_id = {acc["id"]: acc for acc in data.get("accounts", ())}
    planned_cases: list[dict[str, Any]] = []
    for case in cases:
        resolved = resolve_case(case, accounts_by_id)
        risks = sorted({s.get("risk", "read") for s in resolved["steps"] if s.get("risk")})
        planned_cases.append(
            {
                "id": resolved["id"],
                "flow": resolved["flow"],
                "title": resolved["title"],
                "actor": resolved["actor"],
                "counterpart": resolved.get("counterpart"),
                "country": resolved.get("country"),
                "layer": resolved.get("layer"),
                "supervised": bool(resolved.get("supervised")),
                "risks": risks,
                "blockers": list(resolved.get("blockers") or ()),
                "block_expectation": resolved.get("block_expectation"),
                "playbook": resolved.get("playbook"),
                "status": CaseStatus.NOT_TESTED.value,
                "live": False,
                "step_count": len(resolved["steps"]),
                "steps": [
                    {
                        "id": st["id"],
                        "kind": st["kind"],
                        "layer": st.get("layer") or resolved.get("layer"),
                        "risk": st.get("risk", "read"),
                        "selectors": st.get("selectors", []),
                        "text": st["text"],
                    }
                    for st in resolved["steps"]
                ],
            }
        )
    total = len(planned_cases)
    payload = {
        "schema_version": data.get("version", 3),
        "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(),
        "live": False,
        "live_executed": 0,
        "total_cases": total,
        "denominator": f"0/{total}",
        "metadata": dict(metadata or build_run_metadata()),
        "cases": planned_cases,
    }
    return scrub_report(payload)


def run_cmd(cmd: Sequence[str], *, timeout: int = 30) -> subprocess.CompletedProcess[str]:
    """Run an external command only during explicit live device evidence capture."""
    return subprocess.run(list(cmd), capture_output=True, text=True, timeout=timeout, check=False)


def build_video(
    frames_dir: Path,
    out_path: Path,
    *,
    fps: int = 2,
    runner: Callable[..., Any] = run_cmd,
) -> Path | None:
    """Assemble captured frames into an audit MP4 via ffmpeg if frames exist."""
    frames = sorted(frames_dir.glob("*.png"))
    if not frames:
        return None
    out_path.parent.mkdir(parents=True, exist_ok=True)
    proc = runner(
        [
            "ffmpeg",
            "-y",
            "-framerate",
            str(fps),
            "-pattern_type",
            "glob",
            "-i",
            str(frames_dir / "*.png"),
            "-pix_fmt",
            "yuv420p",
            str(out_path),
        ],
        timeout=120,
    )
    return out_path if getattr(proc, "returncode", 1) == 0 else None


class BridgeDriver:
    """Minimal HTTP client for the external AutaMedica Companion Bridge."""

    def __init__(self, base_url: str = "http://127.0.0.1:8765", token: str | None = None) -> None:
        self.base_url = base_url.rstrip("/")
        self.token = token or os.getenv("AUTAMEDICA_BRIDGE_TOKEN", "")

    def _request(self, path: str, method: str = "GET", payload: Mapping[str, Any] | None = None) -> Any:
        headers = {"Accept": "application/json"}
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        data_bytes = None
        if payload is not None:
            headers["Content-Type"] = "application/json"
            data_bytes = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(f"{self.base_url}{path}", data=data_bytes, headers=headers, method=method)
        with urllib.request.urlopen(req, timeout=15) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            try:
                return json.loads(raw)
            except json.JSONDecodeError:
                return raw

    def ui_xml(self) -> str:
        res = self._request("/v1/ui")
        return res.get("xml", "") if isinstance(res, Mapping) else str(res)

    def screenshot(self, dest_path: Path) -> Path:
        dest_path.parent.mkdir(parents=True, exist_ok=True)
        req = urllib.request.Request(f"{self.base_url}/v1/screenshot", method="GET")
        if self.token:
            req.add_header("Authorization", f"Bearer {self.token}")
        with urllib.request.urlopen(req, timeout=15) as resp:
            dest_path.write_bytes(resp.read())
        return dest_path

    def logcat_tail(self, lines: int = 200) -> list[str]:
        res = self._request(f"/v1/logcat?lines={lines}")
        if isinstance(res, Mapping):
            return [redact_text(str(item)) for item in res.get("lines", [])]
        return [redact_text(str(res))]

    def perform_step(self, step: Mapping[str, Any]) -> dict[str, Any]:
        return self._request("/v1/action", method="POST", payload={"step_id": step.get("id"), "kind": step.get("kind")})


class QueryHook:
    """Read-only backend query abstraction injected during live supervised verification."""

    def __init__(self, handler: Callable[[str, Mapping[str, Any]], Mapping[str, Any]] | None = None) -> None:
        self._handler = handler

    def query(self, query_id: str, context: Mapping[str, Any]) -> dict[str, Any]:
        if self._handler is None:
            return {"rows": [], "error": "query_hook_unconfigured"}
        res = dict(self._handler(query_id, context))
        return safe(res)


class Console:
    """Operator console handling interactive confirmations without exposing or logging inputs."""

    def __init__(self, *, is_tty: bool | None = None, input_fn: Callable[[str], str] = input) -> None:
        self.is_tty = sys.stdin.isatty() if is_tty is None else bool(is_tty)
        self._input_fn = input_fn

    def confirm(self, prompt: str) -> bool:
        if not self.is_tty:
            return False
        answer = self._input_fn(f"{prompt} [y/N]: ").strip().lower()
        return answer in {"y", "yes", "s", "si", "sí"}

    def wait_manual_secret(self, prompt: str) -> bool:
        if not self.is_tty:
            return False
        self._input_fn(f"{prompt} (presiona Enter cuando completes manualmente): ")
        return True

    def inspect_screenshot(self, path: Path | str | None) -> bool:
        if not path or not self.is_tty:
            return False
        return self.confirm(f"Inspeccionaste visualmente el screenshot final {path}?")


@dataclass
class Executor:
    """Execute matrix cases strictly under live gates, redaction, and visual inspection rules."""

    matrix: Mapping[str, Any]
    out_dir: Path
    driver: BridgeDriver | Any
    query_hook: QueryHook | Any
    console: Console
    allow_writes: bool = False
    allow_payment: bool = False
    supervised_token: str | None = None
    inspect_final_default: bool = False
    active_blockers: set[str] = field(init=False)

    def __post_init__(self) -> None:
        self.active_blockers = {
            str(b["id"]) for b in self.matrix.get("blockers", ()) if b.get("active")
        }

    def run_all(self, cases: Sequence[Mapping[str, Any]]) -> list[dict[str, Any]]:
        results_by_id: dict[str, dict[str, Any]] = {}
        ordered_results: list[dict[str, Any]] = []
        for case in cases:
            res = self.run_case(case, results_by_id=results_by_id)
            results_by_id[case["id"]] = res
            ordered_results.append(res)
        return ordered_results

    def run_case(
        self,
        case: Mapping[str, Any],
        *,
        results_by_id: Mapping[str, Mapping[str, Any]] | None = None,
    ) -> dict[str, Any]:
        cid = str(case["id"])
        accounts_by_id = {acc["id"]: acc for acc in self.matrix.get("accounts", ())}
        resolved = resolve_case(case, accounts_by_id)
        case_dir = self.out_dir / cid
        reasons: list[str] = []
        step_results: list[dict[str, Any]] = []
        evidence: dict[str, Any] = {
            "screenshots": [],
            "final": None,
            "final_screenshot_inspected": False,
        }
        status = CaseStatus.PASS.value

        blocked_reason = self._check_case_pre_gates(resolved, results_by_id or {})
        if blocked_reason:
            return scrub_report(
                {
                    "id": cid,
                    "flow": resolved["flow"],
                    "title": resolved["title"],
                    "status": CaseStatus.BLOCKED.value,
                    "live": True,
                    "reasons": [blocked_reason],
                    "steps": [],
                    "evidence": evidence,
                    "final_screenshot_inspected": False,
                }
            )

        try:
            for step in resolved["steps"]:
                step_outcome = self._execute_step(resolved, step, case_dir, evidence)
                step_results.append(step_outcome)
                status = worst_status(status, step_outcome["status"])
                reasons.extend(step_outcome.get("reasons", ()))
                if step_outcome["status"] in (CaseStatus.FAIL.value, CaseStatus.BLOCKED.value):
                    break
        except Exception as exc:
            details = f"{type(exc).__name__}: {exc}"
            reasons.append(f"executor_exception:{redact_text(details)}")
            status = CaseStatus.FAIL.value

        if status == CaseStatus.PASS.value and not evidence["final"]:
            try:
                shot_path = self.driver.screenshot(case_dir / "final.png")
                if shot_path:
                    evidence["final"] = str(shot_path)
                    evidence["screenshots"].append(str(shot_path))
            except Exception as exc:
                reasons.append(f"final_screenshot_capture_failed:{redact_text(f'{type(exc).__name__}: {exc}')}")

        if status == CaseStatus.PASS.value and evidence["final"] and not evidence["final_screenshot_inspected"]:
            evidence["final_screenshot_inspected"] = bool(
                self.inspect_final_default or self.console.inspect_screenshot(evidence["final"])
            )

        result = {
            "id": cid,
            "flow": resolved["flow"],
            "title": resolved["title"],
            "actor": resolved["actor"],
            "layer": resolved.get("layer"),
            "status": status,
            "live": True,
            "reasons": reasons,
            "steps": step_results,
            "evidence": evidence,
        }
        enforce_screenshot_inspection(result)
        return scrub_report(result)

    def _check_case_pre_gates(
        self,
        case: Mapping[str, Any],
        results_by_id: Mapping[str, Mapping[str, Any]],
    ) -> str | None:
        if case.get("supervised") and not self.console.is_tty:
            return "supervised_requires_interactive_tty"
        cp = case.get("counterpart")
        is_protected = case.get("actor") in _PROTECTED_ACCOUNT_IDS or (
            isinstance(cp, str) and cp in _PROTECTED_ACCOUNT_IDS
        )
        if is_protected:
            for step in case.get("steps", ()):
                if step.get("risk") in _WRITE_RISKS:
                    return f"protected_account_read_only:{case.get('actor')}"
        for dep in case.get("depends_on") or ():
            dep_res = results_by_id.get(dep)
            if dep_res and dep_res.get("status") in (CaseStatus.FAIL.value, CaseStatus.BLOCKED.value):
                return f"dependency_blocked:{dep}({dep_res.get('status')})"
        return None

    def _execute_step(
        self,
        case: Mapping[str, Any],
        step: Mapping[str, Any],
        case_dir: Path,
        evidence: dict[str, Any],
    ) -> dict[str, Any]:
        sid = str(step["id"])
        kind = str(step["kind"])
        risk = step.get("risk", "read")
        reasons: list[str] = []

        if risk in {"write_qa", "guard"} and not self.allow_writes:
            return {"id": sid, "kind": kind, "status": CaseStatus.BLOCKED.value, "reasons": ["missing_allow_writes"]}
        if risk == "payment" and not self.allow_payment:
            return {"id": sid, "kind": kind, "status": CaseStatus.BLOCKED.value, "reasons": ["missing_allow_payment"]}

        if kind == "secret":
            if not self.console.wait_manual_secret(step["text"]):
                return {"id": sid, "kind": kind, "status": CaseStatus.BLOCKED.value, "reasons": ["secret_requires_tty"]}
            return {"id": sid, "kind": kind, "status": CaseStatus.PASS.value, "reasons": []}

        if kind == "query":
            qres = self.query_hook.query(str(step["query"]), {"case_id": case["id"], "actor": case["actor"]})
            if qres.get("error"):
                return {
                    "id": sid,
                    "kind": kind,
                    "status": CaseStatus.BLOCKED.value,
                    "reasons": [f"query_error:{qres['error']}"],
                }
            row_errors = check_rows(qres.get("rows", ()), step.get("expect") or {})
            if row_errors:
                return {"id": sid, "kind": kind, "status": CaseStatus.FAIL.value, "reasons": row_errors}
            return {"id": sid, "kind": kind, "status": CaseStatus.PASS.value, "reasons": []}

        if kind == "logcat_check":
            lines = self.driver.logcat_tail()
            verify = step.get("verify") or {}
            forbidden = verify.get("none") or []
            if forbidden:
                hits = filter_logcat(lines, forbidden)
                if hits:
                    return {
                        "id": sid,
                        "kind": kind,
                        "status": CaseStatus.FAIL.value,
                        "reasons": [f"logcat_forbidden_hit:{h[:60]}" for h in hits[:3]],
                    }
            return {"id": sid, "kind": kind, "status": CaseStatus.PASS.value, "reasons": []}

        if kind in {"act", "act_counterpart", "guard_on", "guard_off", "admin_accept"}:
            self.driver.perform_step(step)

        xml = ""
        if hasattr(self.driver, "ui_xml"):
            xml = self.driver.ui_xml() or ""
        labels = ui_labels(xml)
        nodes = extract_accessibility_nodes(xml)
        v_res = eval_verify(step.get("verify"), labels, nodes=nodes)
        friction_hits = check_semantic_ui_friction(
            xml=xml,
            texts=labels,
            active_blockers=self.active_blockers,
        )

        step_status = CaseStatus.PASS.value
        if not v_res["passed"]:
            step_status = CaseStatus.FAIL.value
            reasons.extend(v_res["hard_fails"])
        elif v_res["soft_warns"] or friction_hits:
            step_status = CaseStatus.WARN.value
            reasons.extend(v_res["soft_warns"])
            reasons.extend(friction_hits)

        if kind in {"observe", "wait_observe", "expect_block"} and hasattr(self.driver, "screenshot"):
            shot = self.driver.screenshot(case_dir / f"{sid}.png")
            if shot:
                evidence["screenshots"].append(str(shot))
                evidence["final"] = str(shot)

        return {"id": sid, "kind": kind, "status": step_status, "reasons": reasons}


def summarize_counts(cases_or_results: Sequence[Mapping[str, Any]]) -> dict[str, int]:
    """Compute canonical counts across all 5 CaseStatus values."""
    counts = {status.value: 0 for status in CaseStatus}
    for item in cases_or_results:
        status = normalize_status(item.get("status", CaseStatus.NOT_TESTED.value))
        counts[status] += 1
    return counts


def report(
    matrix_data: Mapping[str, Any],
    results: Sequence[Mapping[str, Any]],
    out_dir: Path,
    *,
    metadata: Mapping[str, Any],
    plan_payload: Mapping[str, Any] | None = None,
) -> tuple[Path, Path]:
    """Write sanitized `results.json`, `plan.json` (when provided), and `report.md`."""
    out_dir.mkdir(parents=True, exist_ok=True)
    counts = summarize_counts(results)
    live_executed = sum(1 for item in results if item.get("live"))
    total = len(results)

    if plan_payload is not None:
        (out_dir / "plan.json").write_text(
            json.dumps(scrub_report(plan_payload), ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )

    results_payload = scrub_report(
        {
            "schema_version": matrix_data.get("version", 3),
            "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(),
            "live": live_executed > 0,
            "live_executed": live_executed,
            "total_cases": total,
            "denominator": f"{live_executed}/{total}",
            "metadata": dict(metadata),
            "summary": counts,
            "results": list(results),
        }
    )
    results_path = out_dir / "results.json"
    results_path.write_text(
        json.dumps(results_payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    scrubbed_meta = results_payload["metadata"]
    denom = matrix_data.get("denominator") or {}
    md_lines = [
        "# AutaMedica QA Report (v3 — Matriz Viva)",
        "",
        f"- **App version / build:** `{scrubbed_meta.get('app_version', 'unverified')}`",
        f"- **Main SHA:** `{scrubbed_meta.get('main_sha', 'unverified')}`",
        f"- **QA account:** `{scrubbed_meta.get('qa_account', 'ALL_MATRIX_DRY')}`",
        f"- **Layer:** `{scrubbed_meta.get('layer', 'all')}`",
        f"- **Live executed:** `{live_executed}/{total}` (baseline legacy: {denom.get('legacy_24_baseline', 24)} -> v2: {denom.get('v2_cases', 61)} -> v3: {total})",
        f"- **Merge / Dry-run rule:** {scrubbed_meta.get('merge_notice', 'Mergeado != produccion != APTO')}",
        "",
        "## Resumen de Estados",
        "",
        "| PASS | FAIL | WARN | BLOCKED | NOT_TESTED |",
        "| ---: | ---: | ---: | ---: | ---: |",
        f"| {counts['PASS']} | {counts['FAIL']} | {counts['WARN']} | {counts['BLOCKED']} | {counts['NOT_TESTED']} |",
        "",
        "## Casos",
        "",
        "| ID | Flow | Layer | Actor | Status |",
        "| --- | --- | --- | --- | --- |",
    ]
    for item in results_payload["results"]:
        md_lines.append(
            f"| `{item['id']}` | `{item.get('flow', '')}` | `{item.get('layer', '')}` | `{item.get('actor', '')}` | `{item['status']}` |"
        )
    report_path = out_dir / "report.md"
    report_path.write_text(redact_text("\n".join(md_lines)) + "\n", encoding="utf-8")
    return results_path, report_path


def capture_live(driver: BridgeDriver, out_dir: Path, label: str = "snapshot") -> dict[str, Any]:
    """Capture a single read-only live UI XML + screenshot snapshot."""
    out_dir.mkdir(parents=True, exist_ok=True)
    xml = driver.ui_xml()
    shot = driver.screenshot(out_dir / f"{label}.png")
    (out_dir / f"{label}.xml").write_text(redact_text(xml), encoding="utf-8")
    return {
        "xml_path": str(out_dir / f"{label}.xml"),
        "screenshot_path": str(shot),
        "labels": ui_labels(xml),
        "webview_issues": detect_webview_zero_labels(xml),
    }


def record_video(driver: BridgeDriver, frames_dir: Path, out_path: Path, count: int = 5) -> Path | None:
    """Capture `count` frames via driver and render MP4 via ffmpeg."""
    for idx in range(count):
        driver.screenshot(frames_dir / f"frame_{idx:03d}.png")
    return build_video(frames_dir, out_path)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="AutaMedica QA Toolkit Runner (dry-run by default)")
    parser.add_argument("--matrix", type=Path, default=DEFAULT_MATRIX, help="Path to matrix.json")
    parser.add_argument("--out", type=Path, default=None, help="Output directory for plan/results/report")
    parser.add_argument("--flow", default=None, help="Filter by flow ID or substring")
    parser.add_argument("--case", default=None, help="Filter by exact or partial case ID")
    parser.add_argument("--layer", default="all", help="Filter/tag layer (all|device|web|api|db)")
    parser.add_argument("--qa-account", default="ALL_MATRIX_DRY", help="QA account context or filter")
    parser.add_argument("--app-version", "--build", dest="app_version", default=None, help="App version+build label")
    parser.add_argument("--main-sha", default=None, help="Reference main commit SHA")
    parser.add_argument("--filter-layer", default=None, help="Optionally filter cases by layer")
    parser.add_argument("--filter-account", default=None, help="Optionally filter cases by QA account")
    parser.add_argument("--validate", action="store_true", help="Validate matrix.json integrity and exit")
    parser.add_argument("--list", action="store_true", help="List flows and matching cases and exit")
    parser.add_argument("--live", action="store_true", help="Enable connection to live Companion Bridge")
    parser.add_argument("--run", action="store_true", help="Execute live steps (requires --live and gates)")
    parser.add_argument("--allow-writes", action="store_true", help="Allow write_qa/guard steps in live run")
    parser.add_argument("--allow-payment", action="store_true", help="Allow payment/secret/admin steps in live run")
    parser.add_argument("--supervised", default=None, help="Operator supervision authorization note")
    parser.add_argument("--inspect-final", action="store_true", help="Confirm final screenshot was visually inspected")
    parser.add_argument("--bridge-url", default="http://127.0.0.1:8765", help="Companion Bridge URL for --live")
    return parser


def _check_live_run_gates(
    args: argparse.Namespace,
    cases: Sequence[Mapping[str, Any]],
) -> str | None:
    """Return error message (for rc 2) when required live run permission flags are absent."""
    risks = {step.get("risk", "read") for case in cases for step in case.get("steps", ())}
    if risks & {"write_qa", "guard"} and not args.allow_writes:
        return "Live run blocked: selected cases include write/guard steps; pass --allow-writes."
    if "payment" in risks and not args.allow_payment:
        return "Live run blocked: selected cases include payment steps; pass --allow-payment."
    if any(case.get("supervised") for case in cases) and not (args.supervised and args.supervised.strip()):
        return "Live run blocked: selected cases require --supervised operator authorization."
    return None


def main(argv: Sequence[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(list(argv) if argv is not None else None)

    if args.run and not args.live:
        print("Error: --run requires --live (dry-run is strictly default).", file=sys.stderr)
        return 2

    data = load_matrix(args.matrix)
    val_errors = validate_matrix(data, root=args.matrix.resolve().parent)
    if args.validate:
        if val_errors:
            for err in val_errors:
                print(f"ERROR: {err}", file=sys.stderr)
            return 1
        print(f"matrix_valid: v{data.get('version')} ({len(data.get('cases', ()))} cases)")
        return 0
    if val_errors:
        for err in val_errors:
            print(f"ERROR: {err}", file=sys.stderr)
        return 1

    cases = select_cases(
        data,
        flow=args.flow,
        case_id=args.case,
        layer=args.filter_layer,
        qa_account=args.filter_account,
    )
    if args.list:
        for flow in data.get("flows", ()):
            print(f"{flow['id']}: {flow['name']}")
        for case in cases:
            print(f"  - {case['id']} [{case.get('layer')}] ({case.get('actor')})")
        return 0

    meta = build_run_metadata(
        app_version=args.app_version,
        main_sha=args.main_sha,
        qa_account=args.qa_account,
        layer=args.layer,
        final_screenshot_inspected=args.inspect_final,
    )
    stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    out_dir = args.out or (ROOT / "runs" / stamp)

    if not args.live:
        dry_plan = plan(data, cases, metadata=meta)
        _, report_path = report(
            data,
            dry_plan["cases"],
            out_dir,
            metadata=meta,
            plan_payload=dry_plan,
        )
        print(f"Dry-run OK: {dry_plan['denominator']} live | report={report_path}")
        return 0

    if args.live and not args.run:
        driver = BridgeDriver(base_url=args.bridge_url)
        snap = capture_live(driver, out_dir, label="readonly_snapshot")
        print(f"Live read-only snapshot OK: {snap['screenshot_path']}")
        return 0

    gate_err = _check_live_run_gates(args, cases)
    if gate_err:
        print(f"Error: {gate_err}", file=sys.stderr)
        return 2

    driver = BridgeDriver(base_url=args.bridge_url)
    executor = Executor(
        matrix=data,
        out_dir=out_dir,
        driver=driver,
        query_hook=QueryHook(),
        console=Console(),
        allow_writes=args.allow_writes,
        allow_payment=args.allow_payment,
        supervised_token=args.supervised,
        inspect_final_default=args.inspect_final,
    )
    results = executor.run_all(cases)
    _, report_path = report(data, results, out_dir, metadata=meta)
    print(f"Live supervised run finished: {len(results)} cases | report={report_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
