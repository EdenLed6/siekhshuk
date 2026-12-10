"""Check already saved candidate prices for the legacy physical coverage gap."""
from collections import Counter
from io import BytesIO
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from zipfile import ZipFile

repo = os.environ["GITHUB_REPOSITORY"]
day = "2026-12-09"
inputs = [
    "REVIEW-NOT-PUBLISHED.json", "dist/data/catalog.json", "dist/data/branch-prices.json",
    "server/retailer-pricebooks.json", "server/produce-observations.json",
    "dist/data/branches.json", "server/produce-aliases.json", "dist/data/assortment.json",
]


def download(ident):
    return ZipFile(BytesIO(subprocess.check_output(
        ["gh", "api", f"repos/{repo}/actions/artifacts/{ident}/zip"], timeout=150)))


with download(16428320355) as archive:
    scope = json.loads(archive.read("report.json"))
details = scope["barcodes"]
captured = {code for code, row in details.items() if row["capture"] == ["captured", "captured"]}
assert len(details) == 12718 and len(captured) == 11901
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    with download(16314313014) as archive:
        for name in inputs:
            assert archive.namelist().count(name) == 1
            path = root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(archive.read(name))
    marker = json.loads((root / "REVIEW-NOT-PUBLISHED.json").read_text())
    assert marker["runId"] == "48357662065-1" and marker["status"] == "candidate-only"
    targets = root / "targets.json"
    targets.write_text(json.dumps({"codes": sorted(details), "weekly": []}))
    cases = json.loads(subprocess.check_output(
        ["node", "scripts/qa-missing-physical.mjs", str(root), str(targets), day], timeout=150
    ))["snapshots"]

counts = Counter()
results = {}
for code, legacy in details.items():
    quotes = cases.get(code, [])
    assert len({quote["branch"] for quote in quotes}) == len(quotes)
    valid = [quote for quote in quotes if quote["selected"]]
    group = "captured" if code in captured else "missingExport"
    counts[group + "_total"] += 1
    counts[group + "_covered"] += bool(valid)
    counts[group + "_facts"] += len(valid)
    counts[group + "_noObservations"] += not quotes
    counts[group + "_onlyUnselected"] += bool(quotes and not valid)
    if valid:
        endpoints = set(legacy["legacyEndpoints"])
        overlap = endpoints.intersection(q["branch"] for q in valid)
        counts[group + "_hasOriginalBranch"] += bool(overlap)
        counts[group + "_hasBothOriginalBranches"] += overlap == endpoints
        results[code] = {"legacyEndpoints": legacy["legacyEndpoints"], "qualifyingQuotes": valid}
    for view in {ev["view"] for quote in valid for ev in quote["evidence"]}:
        counts[group + "_withView_" + view] += 1
for group in ("captured", "missingExport"):
    assert counts[group + "_total"] == sum(counts[group + "_" + key] for key in (
        "covered", "noObservations", "onlyUnselected"))
assert len(results) == counts["captured_covered"] + counts["missingExport_covered"]
report = {"asOf": day, "summary": counts, "qualifying": results}
Path(sys.argv[1]).write_text(json.dumps(report, indent=2))
print("CANDIDATE_GAP", json.dumps(counts))
