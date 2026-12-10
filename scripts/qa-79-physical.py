"""Explain the saved coverage gap without fetching price data."""
import datetime as dt
import gzip
import hashlib
import importlib.util
import json
import subprocess
import sys
from collections import Counter
from pathlib import Path

from nightly_price_refresh import HISTORY_SCOPE, history_fingerprint, observations

prior_path, evidence, baseline, candidate, output = map(Path, sys.argv[1:])
load = lambda path: json.loads(path.read_text())
statutory = load(prior_path)["statutoryEvidence"]
codes = statutory["missing"]
if any(statutory["exceptions"][code]["reason"] != "no-source-item" for code in codes):
    raise ValueError("Cohort contains a parser exclusion")
if len(codes) != 79 or len(codes) != len(set(codes)):
    raise ValueError("Unexpected remaining codes")
target = set(codes)
manifest = load(evidence / "manifest.json")
as_of = dt.date.fromisoformat(manifest["generatedOn"])
if as_of.isoformat() != "2026-12-09" or len(manifest["chains"]) != 29:
    raise ValueError("Unexpected saved manifest")
marker = load(candidate / "REVIEW-NOT-PUBLISHED.json")
if marker["runId"] != "48357662065-1" or marker["status"] != "candidate-only":
    raise ValueError("Unexpected saved candidate")
datasets = {row["chain"]: row for row in load(evidence / "chains.json")["chains"]}
capture = {row["chain"]: row["status"] for row in manifest["chains"]}
branches = {}
for root in (baseline, candidate):
    for row in load(root / "dist/data/branches.json")["stores"]:
        if row["status"] == "physical":
            branches.setdefault(row["chainId"], {})[(str(row["subChainId"]), str(row["storeId"]))] = row["id"]
legacy = load(baseline / "dist/data/price-ranges.json")
details = {}
for code in codes:
    row = legacy["rows"][code]
    lo, hi = [legacy["stores"][i] for i in row[6:8]]
    details[code] = {"legacy": {"min": [lo, row[0]], "max": [hi, row[1]], "branches": row[2],
                                "oldest": legacy["dates"][row[3]], "latest": legacy["dates"][row[4]]},
                     "raw": [], "products": [], "archivedExact": []}

spec = importlib.util.spec_from_file_location("weekly_export", "scripts/export-weekly-shadow.py")
export = importlib.util.module_from_spec(spec)
spec.loader.exec_module(export)
original_rows = export.rows
weekly = []
for chain in manifest["chains"]:
    name = chain["chain"]
    if chain["status"] != "captured":
        continue
    verified = {}
    for item in chain["files"]:
        filename = item["name"]
        if Path(filename).name != filename:
            raise ValueError("Unsafe manifest file")
        with (evidence / filename).open("rb") as source:
            checksum = hashlib.file_digest(source, "sha256").hexdigest()
        if checksum != item["sha256"]:
            raise ValueError(f"Manifest hash mismatch: {filename}")
        verified[filename] = checksum
    def trace_rows(path):
        prices = path.name.endswith("-מחירים.csv.gz")
        products = path.name.endswith("-מוצרים.csv.gz")
        for row in original_rows(path):
            if prices or products:
                code = row["item_code"].lstrip("0")
                if code in target:
                    if prices:
                        branch = "|".join((name, row["sub_chain_id"], row["store_id"]))
                        details[code]["raw"].append({
                            "branch": branch, "agorot": export.amount(row["item_price"]),
                            "status": row["item_status"].strip(), "ended": bool(row.get("last_seen_date")),
                            "knownPhysical": branch in physical})
                    else:
                        details[code]["products"].append({"chain": name, "type": row["item_type"],
                            "weighted": row["is_weighted"], "ended": bool(row.get("last_seen_date"))})
            yield row
    stores = branches.get(name, {})
    physical = set(stores.values())
    export.rows = trace_rows
    records = list(export.replay(datasets[name], evidence, target, stores, as_of))
    if records[0]["sha256"] != verified:
        raise ValueError(f"Replay header hash mismatch: {name}")
    weekly.append(records)
export.rows = original_rows
inputs = output.parent / "target-weekly.json"
inputs.write_text(json.dumps({"codes": codes, "weekly": weekly}))
def canonical(root):
    result = subprocess.run(["node", "scripts/qa-missing-physical.mjs", str(root), str(inputs), as_of.isoformat()],
                            check=True, text=True, stdout=subprocess.PIPE, timeout=180)
    return json.loads(result.stdout)
base_result = canonical(baseline)
candidate_result = canonical(candidate)


archives = 0
for path in sorted((baseline / "price-history").glob("*/*.json.gz")):
    with gzip.open(path, "rt", encoding="utf-8") as f:
        record = json.load(f)
    kind = record["kind"]
    facts = observations(record["sourceData"], kind, as_of + dt.timedelta(days=1))
    if record["formatVersion"] != 1 or path.parent.name != record["scope"] or record["scope"] != HISTORY_SCOPE[kind] or path.name != history_fingerprint(facts) + ".json.gz":
        raise ValueError(f"Archive failed integrity checks: {path}")
    archives += 1
    if kind in ("catalog", "national", "retailer"):
        for (branch, rawcode), (agorot, stamp) in facts.items():
            code = rawcode.lstrip("0")
            if code in target:
                details[code]["archivedExact"].append({"branch": branch, "agorot": agorot, "date": str(stamp), "kind": kind, "archive": path.name})

counts = Counter()
for code, item in details.items():
    orig = item["legacy"]
    endpoints = [orig["min"][0], orig["max"][0]]
    endpoint_capture = [capture.get(b.split("|")[0], "not-in-manifest") for b in endpoints]
    item["endpointCapture"] = endpoint_capture
    item["baseByMode"] = {mode: rows.get(code, []) for mode, rows in base_result.items()}
    item["baseOutcomes"] = item["baseByMode"]["simulated"]
    for mode, cases in item["baseByMode"].items():
        counts[f"baseline_{mode}_covered"] += any(q["selected"] for q in cases)
    item["candidateOutcomes"] = {mode: rows.get(code, []) for mode, rows in candidate_result.items()}
    for mode, cases in item["candidateOutcomes"].items():
        counts[f"candidate_{mode}_covered"] += any(q["selected"] for q in cases)
    counts["both_endpoint_feeds_not_captured"] += all(c != "captured" for c in endpoint_capture)
    counts["at_least_one_endpoint_feed_not_captured"] += any(c != "captured" for c in endpoint_capture)
    counts["any_archived_per_branch_price"] += bool(item["archivedExact"])
    counts["archived_price_at_original_endpoint"] += any(
        a["branch"] == branch and a["agorot"] == price
        for a in item["archivedExact"] for branch, price in (orig["min"], orig["max"]))
    raw = item["raw"]
    cases = item["baseOutcomes"]
    counts["any_raw_saved_price"] += bool(raw)
    counts["any_current_raw_saved_price"] += any(not r["ended"] for r in raw)
    counts["any_current_eligible_raw_numeric"] += any(not r["ended"] and r["knownPhysical"] and r["agorot"] and r["status"] in {"", "1", "2"} for r in raw)
    if cases:
        counts.update("canonical_" + status for status in {q["status"] for q in cases})
    if any(q["selected"] for q in cases):
        reason = "physical-overlap"
    elif not raw:
        reason = "no-saved-price-row"
    elif all(r["ended"] for r in raw):
        reason = "only-ended-saved-rows"
    elif cases and all(q["status"] == "stale" for q in cases):
        reason = "only-stale-canonical-quotes"
    elif cases and all(q["status"] == "inactive" for q in cases):
        reason = "only-inactive-canonical-quotes"
    elif not cases:
        reason = "no-canonical-identity"
    else:
        reason = "mixed-canonical-outcomes"
    item["reason"] = reason
    counts["reason_" + reason] += 1

summary = {"barcodes": len(codes), "capturedFeeds": len(weekly), "archives": archives, **counts}
(output / "report.json").write_text(json.dumps({"summary": summary, "codes": details}, indent=2) + "\n")
print("TRACE_SUMMARY", json.dumps(summary))
for code, item in details.items():
    if any(q["selected"] for cases in item["candidateOutcomes"].values() for q in cases) or item["archivedExact"]:
        print("TRACE_CANDIDATE", code, json.dumps(item)[:2200])
