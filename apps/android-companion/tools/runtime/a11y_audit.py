#!/usr/bin/env python3
"""Automated Android Accessibility (WCAG / Material / TalkBack) Auditor for Autamedica Companion.

Inspects a compact Accessibility Tree snapshot (/v1/ui/compact) and flags actionable
accessibility defects in <50ms without screenshots or LLM vision tokens:
- Clickable/checkable controls missing accessible labels (text / description / stateDescription)
- Touch targets smaller than 48dp x 48dp (scaled by device densityDpi)
- Editable fields without hint or label
- Interactive controls clipped outside root viewport bounds
- Visible validation errors (node.error)
- Screens lacking semantic heading / paneTitle landmarks
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))


def _has_labeled_child(bounds: list[int], elements: list[dict[str, Any]], self_ref: str) -> bool:
    if len(bounds) != 4:
        return False
    l, t, r, b = bounds
    for other in elements:
        if other.get("ref") == self_ref:
            continue
        label = str(other.get("text") or other.get("description") or other.get("stateDescription") or "").strip()
        if not label:
            continue
        ob = other.get("bounds")
        if isinstance(ob, list) and len(ob) == 4:
            if ob[0] >= l - 4 and ob[1] >= t - 4 and ob[2] <= r + 4 and ob[3] <= b + 4:
                return True
    return False


def audit_ui_compact(compact: dict[str, Any], density_dpi: int = 420) -> dict[str, Any]:
    """Run deterministic WCAG/Material/TalkBack accessibility checks on a /v1/ui/compact payload."""
    elements = list(compact.get("elements") or [])
    root_bounds = compact.get("bounds") if isinstance(compact.get("bounds"), list) and len(compact.get("bounds", [])) == 4 else None
    scale = max(0.75, float(density_dpi or 420) / 160.0)
    # 1dp rounding tolerance so standard 48dp Material targets don't false-positive at fractional DPIs (e.g. 352dpi)
    min_touch_px = max(1, int(47.0 * scale))

    findings: list[dict[str, Any]] = []
    has_heading = False
    visible_interactive = 0

    for el in elements:
        if el.get("visible") is False:
            continue
        ref = str(el.get("ref") or "")
        cls = str(el.get("class") or "")
        bounds = el.get("bounds") if isinstance(el.get("bounds"), list) and len(el.get("bounds", [])) == 4 else None
        text = str(el.get("text") or "").strip()
        desc = str(el.get("description") or "").strip()
        hint = str(el.get("hint") or "").strip()
        state_desc = str(el.get("stateDescription") or "").strip()
        err = str(el.get("error") or "").strip()
        clickable = bool(el.get("clickable"))
        checkable = bool(el.get("checkable"))
        editable = bool(el.get("editable"))
        enabled = el.get("enabled", True) is not False

        if el.get("heading") or el.get("paneTitle"):
            has_heading = True

        if err:
            findings.append({
                "severity": "info",
                "rule": "validation_error_visible",
                "ref": ref,
                "class": cls,
                "message": f"Campo con error de validación visible: {err}",
                "bounds": bounds,
            })

        if editable and not (hint or desc or text):
            findings.append({
                "severity": "medium",
                "rule": "editable_missing_label",
                "ref": ref,
                "class": cls,
                "message": "Campo editable sin hint, contentDescription ni texto visible",
                "bounds": bounds,
            })

        if (clickable or checkable) and enabled:
            visible_interactive += 1
            has_label = bool(text or desc or state_desc or hint)
            if not has_label and bounds is not None:
                has_label = _has_labeled_child(bounds, elements, ref)
            if not has_label:
                findings.append({
                    "severity": "high",
                    "rule": "missing_accessible_label",
                    "ref": ref,
                    "class": cls,
                    "viewId": el.get("viewId", ""),
                    "message": "Control interactivo sin texto ni contentDescription (inaccesible para TalkBack)",
                    "bounds": bounds,
                })

            if bounds is not None:
                w = int(bounds[2]) - int(bounds[0])
                h = int(bounds[3]) - int(bounds[1])
                if w > 0 and h > 0 and (w < min_touch_px or h < min_touch_px):
                    w_dp = round(w / scale, 1)
                    h_dp = round(h / scale, 1)
                    findings.append({
                        "severity": "medium",
                        "rule": "small_touch_target",
                        "ref": ref,
                        "class": cls,
                        "label": (text or desc or hint)[:60],
                        "sizeDp": [w_dp, h_dp],
                        "message": f"Área táctil pequeña ({w_dp}x{h_dp}dp < 48x48dp recomendados)",
                        "bounds": bounds,
                    })

                if root_bounds is not None and w > 0 and h > 0:
                    if (
                        bounds[0] < root_bounds[0] - 4
                        or bounds[1] < root_bounds[1] - 4
                        or bounds[2] > root_bounds[2] + 4
                        or bounds[3] > root_bounds[3] + 4
                    ):
                        findings.append({
                            "severity": "medium",
                            "rule": "clipped_offscreen",
                            "ref": ref,
                            "class": cls,
                            "label": (text or desc or hint)[:60],
                            "message": "Control interactivo parcialmente recortado fuera del viewport",
                            "bounds": bounds,
                        })

    if len(elements) >= 5 and not has_heading:
        findings.append({
            "severity": "low",
            "rule": "missing_screen_heading",
            "ref": "",
            "class": "",
            "message": "La pantalla no expone ningún nodo con heading=true ni paneTitle para navegación TalkBack",
        })

    counts = {"high": 0, "medium": 0, "low": 0, "info": 0}
    for f in findings:
        sev = f.get("severity", "info")
        if sev in counts:
            counts[sev] += 1

    penalty = counts["high"] * 15 + counts["medium"] * 7 + counts["low"] * 3
    score = max(0, 100 - penalty)

    return {
        "ok": True,
        "package": str(compact.get("package") or ""),
        "displayId": int(compact.get("displayId", 0)),
        "elementCount": len(elements),
        "interactiveCount": visible_interactive,
        "densityDpi": density_dpi,
        "minTouchPx": min_touch_px,
        "score": score,
        "summary": counts,
        "findings": findings[:80],
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Autamedica Android Accessibility Auditor")
    parser.add_argument("--display-id", type=int, default=0)
    parser.add_argument("--all-windows", action="store_true")
    args = parser.parse_args(argv)

    from bridge import CompanionBridge

    bridge = CompanionBridge()
    compact = bridge.ui_compact(display_id=args.display_id, visible_only=True, all_windows=args.all_windows)
    dpi = 420
    try:
        dev = bridge.device_info()
        dpi = int(dev.get("densityDpi") or 420)
    except Exception:
        pass
    report = audit_ui_compact(compact, density_dpi=dpi)
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
