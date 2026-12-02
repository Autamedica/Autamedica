import json
from pathlib import Path

ROOT=Path(__file__).resolve().parent
def load(name):
    return json.loads((ROOT/name).read_text(encoding="utf-8"))

def validate(data_name, ledger_name, expected_i, expected_x, expected_e):
    data=load(data_name)
    ledger=load(ledger_name)
    evidence=ledger["evidence"]
    ids=[x["evidence_id"] for x in evidence]
    assert len(ids)==len(set(ids)), f"duplicate evidence IDs in {ledger_name}"
    known=set(ids)
    for item in data["ingredients"]:
        refs=item.get("evidence", item.get("evidence_ids", []))
        assert refs, f"no evidence for {item['id']}"
        assert set(refs).issubset(known), f"broken refs in {item['id']}: {set(refs)-known}"
        assert item["status"]=="EXTRACTED_REVIEW_REQUIRED"
    for inter in data["interactions"]:
        refs=inter.get("evidence", inter.get("evidence_ids", []))
        assert refs, f"no evidence for {inter['id']}"
        assert set(refs).issubset(known), f"broken refs in {inter['id']}: {set(refs)-known}"
    assert len(data["ingredients"])==expected_i
    assert len(data["interactions"])==expected_x
    assert len(evidence)==expected_e
    assert all(row.get("target_field") and row.get("evidence_scope") for row in evidence)
    return len(data["ingredients"]),len(data["interactions"]),len(evidence)

a=validate("clinical-data-draft.json","evidence-ledger.json",12,14,51)
b=validate("batch-02-clinical-data.json","batch-02-evidence-ledger.json",10,11,34)
for name in ["clinical-data-draft.json","batch-02-clinical-data.json"]:
    data=load(name)
    for item in data["ingredients"]:
        if item["id"]=="metoprolol_succinate_er":
            assert item["formulation"]=="SUCCINATE_EXTENDED_RELEASE_ONLY"
        if item["id"]=="warfarin":
            assert item["posology"]["status"]=="SOURCE_REGIMEN_NOT_FOR_AUTOPRESCRIBING"
for inter in load("batch-02-clinical-data.json")["interactions"]:
    assert inter.get("status","EXTRACTED_REVIEW_REQUIRED")!="NO_KNOWN_INTERACTION"
print("PASS batch 1:",a)
print("PASS batch 2:",b)
print("PASS all profile/interaction evidence references")
print("PASS no duplicate evidence IDs per ledger")
print("PASS every evidence record has field target and scope")
print("PASS formulation-specific / non-autoprescribing dose guards")
print("LIMIT: clinical review still 0; local drafts only")
