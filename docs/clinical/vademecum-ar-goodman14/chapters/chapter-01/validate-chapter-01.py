import json
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE_DIR = Path(__file__).resolve().parent
CLINICAL_FILE = BASE_DIR / "chapter-01-clinical-data.json"
EVIDENCE_FILE = BASE_DIR / "chapter-01-evidence-ledger.json"
MANIFEST_FILE = BASE_DIR / "chapter-01-manifest.json"
COVERAGE_FILE = BASE_DIR / "chapter-01-coverage.md"

PAGE_MIN = 2
PAGE_MAX = 36


def load_json(path: Path, errors: list[str]):
    if not path.exists():
        errors.append(f"Archivo faltante: {path.name}")
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        errors.append(f"JSON invalido en {path.name}: {exc}")
        return None


def main() -> int:
    errors: list[str] = []
    warnings: list[str] = []

    if not COVERAGE_FILE.exists():
        errors.append(f"Archivo faltante: {COVERAGE_FILE.name}")

    clinical = load_json(CLINICAL_FILE, errors)
    evidence_doc = load_json(EVIDENCE_FILE, errors)
    manifest = load_json(MANIFEST_FILE, errors)

    if errors:
        print("STATUS: FAIL")
        for e in errors:
            print(f"[ERROR] {e}")
        return 1

    # 1. Governance checks
    for name, obj in [("clinical.metadata", clinical["metadata"]), ("evidence.metadata", evidence_doc["metadata"]), ("manifest", manifest)]:
        if obj.get("status") != "EXTRACTED_REVIEW_REQUIRED":
            errors.append(f"{name}.status debe ser EXTRACTED_REVIEW_REQUIRED")
        if obj.get("clinically_reviewed") != 0:
            errors.append(f"{name}.clinically_reviewed debe ser 0")
        if obj.get("production_persisted") is not False:
            errors.append(f"{name}.production_persisted debe ser false")
        if obj.get("deployment_performed") is not False:
            errors.append(f"{name}.deployment_performed debe ser false")

    # 2. Evidence uniqueness & page bounds
    ev_list = evidence_doc.get("evidence", [])
    ev_ids = set()
    ev_pages = set()
    for ev in ev_list:
        eid = ev.get("evidence_id")
        if not eid:
            errors.append("Registro de evidencia sin evidence_id")
            continue
        if eid in ev_ids:
            errors.append(f"evidence_id duplicado: {eid}")
        ev_ids.add(eid)
        page = ev.get("physical_pdf_page")
        if not isinstance(page, int) or not (PAGE_MIN <= page <= PAGE_MAX):
            errors.append(f"{eid}: physical_pdf_page fuera de rango [{PAGE_MIN}, {PAGE_MAX}]: {page}")
        else:
            ev_pages.add(page)
        if ev.get("chapter") != 1:
            errors.append(f"{eid}: chapter debe ser 1")

    # 3. Claims, hooks, interactions uniqueness & referential integrity
    blocks = clinical.get("blocks", {})
    block_a = blocks.get("A_evidence_and_regulatory_criteria", [])
    block_b = blocks.get("B_therapeutic_modalities_clinical_impact", [])
    block_c = blocks.get("C_safety_signals_and_translation_limits", [])
    block_d = blocks.get("D_structural_bridge_and_interactions", {})
    hooks = block_d.get("deferred_clinical_rules_hooks", [])
    interactions = block_d.get("drug_interactions", [])

    all_ids = set()
    referenced_ev_ids = set()

    for item in block_a + block_b + block_c:
        cid = item.get("id")
        if not cid:
            errors.append("Afirmacion sin id")
            continue
        if cid in all_ids:
            errors.append(f"ID duplicado: {cid}")
        all_ids.add(cid)
        eids = item.get("evidence_ids", [])
        if not eids:
            errors.append(f"{cid}: sin evidence_ids")
        for eid in eids:
            if eid not in ev_ids:
                errors.append(f"{cid}: referencia rota a {eid}")
            referenced_ev_ids.add(eid)

    for h in hooks:
        hid = h.get("hook_id")
        if not hid or hid in all_ids:
            errors.append(f"hook_id invalido o duplicado: {hid}")
        all_ids.add(hid)
        for eid in h.get("evidence_ids", []):
            if eid not in ev_ids:
                errors.append(f"{hid}: referencia rota a {eid}")
            referenced_ev_ids.add(eid)

    for inter in interactions:
        iid = inter.get("id")
        if not iid or iid in all_ids:
            errors.append(f"interaction id invalido o duplicado: {iid}")
        all_ids.add(iid)
        for eid in inter.get("evidence_ids", []):
            if eid not in ev_ids:
                errors.append(f"{iid}: referencia rota a {eid}")
            referenced_ev_ids.add(eid)

    orphans = ev_ids - referenced_ev_ids
    if orphans:
        errors.append(f"Evidencias huerfanas no referenciadas: {sorted(orphans)}")

    # 4. Manifest count reconciliation
    counts = manifest.get("counts", {})
    expected_counts = {
        "total_claims": len(block_a) + len(block_b) + len(block_c),
        "block_A_evidence_and_regulatory_criteria": len(block_a),
        "block_B_therapeutic_modalities_clinical_impact": len(block_b),
        "block_C_safety_signals_and_translation_limits": len(block_c),
        "deferred_clinical_rules_hooks": len(hooks),
        "drug_interactions": len(interactions),
        "evidence_records": len(ev_list),
        "unique_evidence_pages": len(ev_pages),
    }
    for k, expected in expected_counts.items():
        actual = counts.get(k)
        if actual != expected:
            errors.append(f"Manifest counts.{k} ({actual}) != real ({expected})")

    print(f"Claims: {expected_counts['total_claims']} (A={len(block_a)}, B={len(block_b)}, C={len(block_c)})")
    print(f"Hooks: {len(hooks)} | Interactions: {len(interactions)}")
    print(f"Evidence records: {len(ev_list)} | Unique physical PDF pages: {len(ev_pages)} {sorted(ev_pages)}")
    print(f"Errors: {len(errors)} | Warnings: {len(warnings)}")

    if errors:
        for e in errors:
            print(f"[ERROR] {e}")
        print("STATUS: FAIL")
        return 1
    if warnings:
        for w in warnings:
            print(f"[WARN] {w}")
        print("STATUS: WARN")
        return 0
    print("STATUS: PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
