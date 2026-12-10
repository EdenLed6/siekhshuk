"""Audit previously saved exact-branch observations without contacting price sources."""
import datetime as dt
import gzip
import hashlib
import json
import sys
from collections import Counter
from pathlib import Path

from nightly_price_refresh import HISTORY_SCOPE, SOURCES, history_fingerprint, observations

drill_file, baseline, candidate, output = map(Path, sys.argv[1:])
drill = json.loads(drill_file.read_text())
endpoints = [
    {"code": code, "role": e["role"], "branch": e["branch"], "legacyAgorot": e["legacyAgorot"],
     "physicalExactMatches": [], "otherPhysicalPrices": [], "otherChannelOrUnit": [], "legacyAggregates": []}
    for code, values in drill["endpoints"].items() for e in values
]
if len(endpoints) != 13 or len({e["code"] for e in endpoints}) != 12:
    raise ValueError("Unexpected endpoint cohort")
keys = {(e["branch"], e["code"]) for e in endpoints}
this_day = dt.date(2026, 12, 10)
scanned = Counter()

def match(data, kind, filename, facts):
    scanned[kind] += 1
    if kind == "ranges":
        for target in endpoints:
            role = target["role"]
            r = data["rows"].get(target["code"])
            if r and data["stores"][r[6 if role == "min" else 7]] == target["branch"]:
                target["legacyAggregates"].append({"file": filename, "agorot": r[0 if role == "min" else 1]})
        return
    rows = {}
    for (branch, code), values in facts.items():
        if kind != "produce" and (branch, code.lstrip("0")) in keys:
            key = (branch, code.lstrip("0"))
            if key in rows and values != rows[key]:
                raise ValueError(f"Conflicting normalized endpoint {key} in {filename}")
            rows[key] = values
    if kind == "produce":
        for branch, items in data["stores"].items():
            for item in items.values():
                key = (branch, str(item["code"]).lstrip("0"))
                if key in keys:
                    rows[key] = (item["agorot"], dt.date.fromisoformat(item["date"]))
    for target in endpoints:
        values = rows.get((target["branch"], target["code"]))
        if values is None:
            continue
        agorot, published = values
        evidence = {"file": filename, "kind": kind, "agorot": agorot, "publicationDate": str(published)}
        if kind in ("online", "produce"):
            target["otherChannelOrUnit"].append(evidence)
        elif agorot == target["legacyAgorot"]:
            target["physicalExactMatches"].append(evidence)
        else:
            target["otherPhysicalPrices"].append(evidence)

marker = json.loads((candidate / "REVIEW-NOT-PUBLISHED.json").read_text())
candidate_report = json.loads((candidate / "dist/data/price-refresh-status.json").read_text())
if marker["runId"] != "48357662065-1" or marker["status"] != "candidate-only" or candidate_report["runId"] != marker["runId"]:
    raise ValueError("Unexpected saved candidate provenance")

for label, root in (("PR29", baseline), ("savedCandidate", candidate)):
    for _, _, path, kind, _ in SOURCES:
        source = json.loads((root / path).read_text())
        match(source, kind, f"{label}/{path}", observations(source, kind, this_day))

for path in sorted((baseline / "price-history").glob("*/*.json.gz")):
    with gzip.open(path, "rt", encoding="utf-8") as stream:
        doc = json.load(stream)
    kind = doc["kind"]
    source = doc["sourceData"]
    facts = observations(source, kind, this_day)
    if doc["formatVersion"] != 1 or path.parent.name != doc["scope"] or doc["scope"] != HISTORY_SCOPE[kind] or path.name != history_fingerprint(facts) + ".json.gz":
        raise ValueError(f"Archive failed integrity checks: {path}")
    match(source, kind, str(path.relative_to(baseline)), facts)

summary = {"scanned": dict(scanned), "archives": sum(scanned.values()) - 2 * len(SOURCES),
           "endpoints": len(endpoints)}
for field in ("physicalExactMatches", "otherPhysicalPrices", "otherChannelOrUnit", "legacyAggregates"):
    summary[field] = sum(bool(target[field]) for target in endpoints)
output.write_text(json.dumps({"summary": summary, "endpoints": endpoints}, indent=2) + "\n")
print("SUMMARY", json.dumps(summary))
for target in endpoints:
    print("EXACT_BRANCH", json.dumps(target))
