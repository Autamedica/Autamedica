import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
profiles = json.loads((ROOT / "clinical-data-draft.json").read_text(encoding="utf-8"))
ledger_doc = json.loads((ROOT / "evidence-ledger.json").read_text(encoding="utf-8"))
manifest = json.loads((ROOT / "build_manifest.json").read_text(encoding="utf-8"))
evidence = ledger_doc["evidence"]

assert len(profiles["ingredients"]) == manifest["ingredients"] == 12
assert len(profiles["interactions"]) == manifest["interactions"] == 14
assert len(evidence) == manifest["evidence"] == 51

evidence_ids = [row["evidence_id"] for row in evidence]
assert len(evidence_ids) == len(set(evidence_ids)), "Duplicate evidence IDs"
known = set(evidence_ids)

for ingredient in profiles["ingredients"]:
    assert ingredient["status"] == "EXTRACTED_REVIEW_REQUIRED"
    assert ingredient.get("evidence"), f"No evidence refs: {ingredient['id']}"
    assert set(ingredient["evidence"]).issubset(known), f"Broken evidence refs: {ingredient['id']}"
    if ingredient.get("posology", {}).get("status") == "NOT_EVALUATED":
        assert "starting" not in ingredient["posology"] and "target" not in ingredient["posology"]

for interaction in profiles["interactions"]:
    assert interaction.get("evidence"), f"No evidence refs: {interaction['id']}"
    assert set(interaction["evidence"]).issubset(known), f"Broken evidence refs: {interaction['id']}"
    assert interaction.get("status", "EXTRACTED_REVIEW_REQUIRED") != "NO_KNOWN_INTERACTION"

metoprolol = next(x for x in profiles["ingredients"] if x["id"] == "metoprolol_succinate_er")
assert metoprolol["formulation"] == "SUCCINATE_EXTENDED_RELEASE_ONLY"
warfarin = next(x for x in profiles["ingredients"] if x["id"] == "warfarin")
assert warfarin["posology"]["status"] == "SOURCE_REGIMEN_NOT_FOR_AUTOPRESCRIBING"

assert manifest["clinically_reviewed"] == 0
assert manifest["production_persisted"] is False
assert manifest["android_backend_connected"] is False

print("PASS: JSON parsable")
print("PASS: 12 ingredient profiles / 14 interactions / 51 evidence records")
print("PASS: all profile and interaction references resolve")
print("PASS: no duplicate evidence IDs")
print("PASS: formulation-specific metoprolol")
print("PASS: warfarin not converted into auto-prescribing")
print("PASS: local only; no clinical review or production persistence")
