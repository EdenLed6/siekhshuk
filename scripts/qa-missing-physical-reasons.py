import json
import sys
from collections import Counter
from pathlib import Path

base, report, out = map(Path, sys.argv[1:])
load = lambda path: json.loads(path.read_text())
directory = {s["id"]: s["status"] for s in load(base / "dist/data/branches.json")["stores"]}
allowed = {str(r[0]).lstrip("0") for r in load(base / "dist/data/assortment.json")["rows"]}
allowed.update(p["id"].lstrip("0") for p in load(base / "dist/data/catalog.json")["products"])
codes = load(report)["codes"]
counts = Counter()
details = {}
for code, item in codes.items():
    if item["reason"] != "no-canonical-identity":
        continue
    rows = [r for r in item["raw"] if not r["ended"]]
    reasons = set()
    for row in rows:
        chain = row["branch"].split("|")[0]
        products = [r for r in item["products"] if r["chain"] == chain and not r["ended"]]
        if code not in allowed:
            reasons.add("outside-legacy-assortment")
        if directory.get(row["branch"]) != "physical":
            reasons.add("branch-not-physical-in-directory")
        good = any(r["type"] == "1" and r["weighted"] == "0" for r in products)
        bad = any(r["type"] != "1" or r["weighted"] != "0" for r in products)
        if not good or bad:
            reasons.add("missing-or-ineligible-package-record")
        if row["status"] == "0":
            reasons.add("inactive-raw-status")
        if not row["agorot"]:
            reasons.add("no-positive-price")
    if not reasons:
        reasons.add("unresolved")
    counts.update(reasons)
    details[code] = sorted(reasons)
    print("GAP_REASON", code, json.dumps(details[code]))
if len(details) != 14:
    raise ValueError("Unexpected no-identity cohort")
print("GAP_REASON_SUMMARY", json.dumps(dict(counts)))
out.write_text(json.dumps({"counts": counts, "codes": details}, indent=2) + "\n")
