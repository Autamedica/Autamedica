import json
from pathlib import Path
R=Path(__file__).resolve().parent
def j(n): return json.loads((R/n).read_text(encoding="utf-8"))
master=j("pilot-master-draft.json")
manifest=j("pilot-master-manifest.json")
profiles=master["ingredients"]; interactions=master["interactions"]; evidence=master["evidence"]; entities=master["interaction_entities"]
assert len(profiles)==22==manifest["ingredients"]
assert len(interactions)==25==manifest["interactions"]
assert len(evidence)==85==manifest["evidence"]
assert len(entities)==29==manifest["interaction_entities"]
assert len({x["id"] for x in profiles})==len(profiles)
assert len({x["id"] for x in interactions})==len(interactions)
assert len({x["evidence_id"] for x in evidence})==len(evidence)
eids={x["evidence_id"] for x in evidence}
for item in profiles:
    assert item["status"]=="EXTRACTED_REVIEW_REQUIRED"
    assert item.get("evidence") and set(item["evidence"]).issubset(eids), item["id"]
for edge in interactions:
    refs=edge.get("evidence",[])
    assert refs and set(refs).issubset(eids), edge["id"]
profile_ids={x["id"] for x in profiles}
entity_ids={x["entity_id"] for x in entities}
endpoints=set()
for edge in interactions:
    endpoints.update(edge.get("a",[])); endpoints.update(edge.get("b",[]))
unresolved=endpoints-profile_ids-entity_ids
assert not unresolved, f"untyped interaction endpoints: {sorted(unresolved)}"
assert sum(x["entity_type"]=="DRUG_CLASS" for x in entities)==12
assert sum(x["entity_type"]=="ACTIVE_INGREDIENT" for x in entities)==16
assert sum(x["entity_type"]=="SUPPLEMENT_OR_NUTRIENT" for x in entities)==1
assert manifest["clinically_reviewed"]==0
assert manifest["production_persisted"] is False
assert manifest["migrations_created"] is False
assert manifest["deployment_performed"] is False
print("PASS: 22 active ingredient / combination profiles")
print("PASS: 25 interaction relationships")
print("PASS: 85 evidence records, unique IDs")
print("PASS: all profile and interaction evidence refs resolved")
print("PASS: all interaction endpoints typed (29 external/class/nutrient entities)")
print("PASS: class / external ingredient / supplement counts")
print("PASS: no medical approval, production write, migration or deployment")
