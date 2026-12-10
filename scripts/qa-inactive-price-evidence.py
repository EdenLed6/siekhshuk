"""Trace raw status and alternative saved prices for inactive physical identities."""
import datetime as dt
import gzip
import json
import subprocess
import sys
from collections import Counter
from pathlib import Path

from nightly_price_refresh import history_fingerprint, HISTORY_SCOPE, observations

source, baseline, candidate, output = map(Path, sys.argv[1:])
load = lambda path: json.loads(path.read_text())
trace = load(source)["codes"]
cohort = {code: case for code, case in trace.items() if case["reason"] == "only-inactive-canonical-quotes"}
if len(cohort) != 7 or any(not case["baseOutcomes"] or any(q["status"] != "inactive" for q in case["baseOutcomes"]) for case in cohort.values()):
    raise ValueError("Expected seven codes with exclusively inactive canonical outcomes")
if any(q["selected"] for case in cohort.values() for q in case["baseOutcomes"]):
    raise ValueError("Unexpected selected weekly scenario quote")
marker = load(candidate / "REVIEW-NOT-PUBLISHED.json")
if marker["runId"] != "48357662065-1" or marker["status"] != "candidate-only":
    raise ValueError("Unexpected saved candidate")
as_of = dt.date(2026, 12, 9)
paths = {"catalog": "dist/data/catalog.json", "national": "dist/data/branch-prices.json",
         "retailer": "server/retailer-pricebooks.json", "online": "dist/data/online-stores.json"}
details = {code: {"legacy": case["legacy"], "endpointCapture": case["endpointCapture"], "aggregates": [],
                  "currentRaw": [q for q in case["raw"] if not q["ended"]],
                  "endedRawCount": sum(q["ended"] for q in case["raw"]),
                  "canonical": case["baseOutcomes"],
                  "strictSavedCandidate": [q for q in case["candidateOutcomes"]["strict"] if q["selected"]],
                  "records": []} for code, case in cohort.items()}
counts = Counter()
directory = {r["id"]: {k: r.get(k) for k in ("chain", "name", "city", "status")}
             for r in load(baseline / "dist/data/branches.json")["stores"]}
def scan_ranges(data, storage, label):
    counts[storage + "_ranges"] += 1
    for code, item in details.items():
        row = data["rows"].get(code)
        if row is None:
            continue
        lo, hi, branches, first, last, _, min_branch, max_branch = row[:8]
        low, high = data["stores"][min_branch], data["stores"][max_branch]
        item["aggregates"].append({"storage": storage, "file": label,
            "generatedOn": data["coverage"].get("generatedOn"),
            "min": [low, lo], "max": [high, hi], "branchCount": branches,
            "publicationSpan": [data["dates"][first], data["dates"][last]],
            "endpointChainsInFullArchives": {b.split("|")[0]: b.split("|")[0] in data["coverage"].get("fullChainArchives", [])
                                              for b in (low, high)}})
for code, item in details.items():
    item["legacyEndpointDirectory"] = {item["legacy"][role][0]: directory.get(item["legacy"][role][0])
                                        for role in ("min", "max")}
for storage, root in (("PR29", baseline), ("savedCandidate", candidate)):
    scan_ranges(load(root / "dist/data/price-ranges.json"), storage, "dist/data/price-ranges.json")
for path in sorted((baseline / "price-history" / HISTORY_SCOPE["ranges"]).glob("*.json.gz")):
    with gzip.open(path, "rt", encoding="utf-8") as f:
        doc = json.load(f)
    data = doc["sourceData"]
    facts = observations(data, "ranges", as_of + dt.timedelta(days=1))
    if (doc["kind"] != "ranges" or doc["scope"] != HISTORY_SCOPE["ranges"] or doc["formatVersion"] != 1
            or path.name != history_fingerprint(facts) + ".json.gz"):
        raise ValueError(f"Saved range archive failed verification: {path}")
    scan_ranges(data, "archive", path.name)
def collect(facts, kind, storage, label):
    counts[storage + "_" + kind] += 1
    for (branch, code), (agorot, stamp) in facts.items():
        code = code.lstrip("0")
        if code in details:
            age = (as_of - stamp).days
            record = {"branch": branch, "agorot": agorot, "publicationDate": stamp.isoformat(),
                      "withinWindow": 0 <= age < 30, "kind": kind, "storage": storage, "file": label}
            details[code]["records"].append(record)
for storage, root in (("PR29", baseline), ("savedCandidate", candidate)):
    for kind, path in paths.items():
        collect(observations(load(root / path), kind, as_of + dt.timedelta(days=1)), kind, storage, path)

for kind in paths:
    for path in sorted((baseline / "price-history" / HISTORY_SCOPE[kind]).glob("*.json.gz")):
        with gzip.open(path, "rt", encoding="utf-8") as f:
            doc = json.load(f)
        facts = observations(doc["sourceData"], kind, as_of + dt.timedelta(days=1))
        if (doc["kind"] != kind or doc["scope"] != HISTORY_SCOPE[kind] or doc["formatVersion"] != 1
                or path.name != history_fingerprint(facts) + ".json.gz"):
            raise ValueError(f"Saved archive failed verification: {path}")
        collect(facts, kind, "archive", path.name)

def git(*args):
    return subprocess.check_output(["git", "-C", str(baseline), *args])
unsupported = []
for kind, path in paths.items():
    revisions = git("log", "--format=%H", "--diff-filter=AMR", "--", path).decode().splitlines()
    scanned = set()
    for rev in revisions:
        blob = git("rev-parse", f"{rev}:{path}").strip()
        if blob in scanned:
            continue
        scanned.add(blob)
        try:
            facts = observations(json.loads(git("show", f"{rev}:{path}")), kind, as_of + dt.timedelta(days=1))
        except (ValueError, KeyError, TypeError) as exc:
            unsupported.append({"revision": rev, "file": path, "error": str(exc)})
            continue
        collect(facts, kind, "tracked", rev)

# Online records, when present, retain their independent channel and policy.
online_js = """
import fs from 'node:fs';
import path from 'node:path';
import {onlineSnapshotEvents,resolveOnline} from './server/canonical-source-adapters.mjs';
const [, root, asOf] = process.argv;
const data=JSON.parse(fs.readFileSync(path.join(root,'dist/data/online-stores.json'),'utf8'));
const snapshot=onlineSnapshotEvents(data,{asOf});
console.log(JSON.stringify(resolveOnline(snapshot,[],{asOf}).filter(x=>x.status==='available')));
"""
for root in (baseline, candidate):
    result = subprocess.run(["node", "--input-type=module", "-e", online_js, "--", str(root), as_of.isoformat()],
                            check=True, text=True, stdout=subprocess.PIPE)
    for offer in json.loads(result.stdout):
        branch, _, code, _, _ = json.loads(offer["key"])
        if code in details:
            details[code].setdefault("eligibleOnline", []).append({"snapshot": root.name, "branch": branch, "offer": offer})

range_path = "dist/data/price-ranges.json"
seen = set()
for rev in git("log", "--format=%H", "--diff-filter=AMR", "--", range_path).decode().splitlines():
    blob = git("rev-parse", f"{rev}:{range_path}").strip()
    if blob not in seen:
        seen.add(blob)
        scan_ranges(json.loads(git("show", f"{rev}:{range_path}")), "tracked", rev)

totals = {
    "canonicalInactiveIdentities": sum(len(r["canonical"]) for r in details.values()),
    "currentRawStatuses": dict(Counter(q["status"] for r in details.values() for q in r["currentRaw"])),
    "currentRawPositivePrices": sum(bool(q["agorot"]) for r in details.values() for q in r["currentRaw"]),
    "endedRawRows": sum(r["endedRawCount"] for r in details.values()),
    "bothLegacyEndpointsInUncapturedFeeds": sum(all(x != "captured" for x in r["endpointCapture"]) for r in details.values()),
    "oneLegacyEndpointInUncapturedFeeds": sum(sum(x != "captured" for x in r["endpointCapture"]) == 1 for r in details.values()),
    "bothLegacyEndpointsInCapturedFeeds": sum(all(x == "captured" for x in r["endpointCapture"]) for r in details.values()),
    "anyAggregatePriceRecord": sum(bool(r["aggregates"]) for r in details.values()),
    "barcodes": len(cohort),
    "currentPhysicalInSavedCandidate": sum(bool(case["strictSavedCandidate"]) for case in details.values()),
    "anyAlternativeSavedPhysicalObservation": sum(any(r["kind"] != "online" for r in case["records"]) for case in details.values()),
    "historicalPhysicalWithinWindow": sum(any(r["kind"] != "online" and r["withinWindow"] for r in case["records"]) for case in details.values()),
    "anySavedOnlineObservation": sum(any(r["kind"] == "online" for r in case["records"]) for case in details.values()),
    "eligibleOnline": sum(bool(case.get("eligibleOnline")) for case in details.values()),
    "unsupportedTrackedRevisions": len(unsupported), "scanned": dict(counts),
}
output.write_text(json.dumps({"summary": totals, "unsupported": unsupported, "cases": details}, indent=2) + "\n")
print("INACTIVE_SUMMARY", json.dumps(totals))
for code, case in details.items():
    print("INACTIVE_CASE", code, json.dumps({"legacy": case["legacy"], "endpointCapture": case["endpointCapture"],
                                        "directory": case["legacyEndpointDirectory"],
                                        "currentRaw": case["currentRaw"], "canonical": case["canonical"], "endedRawCount": case["endedRawCount"],
                                        "aggregateDates": sorted({a["generatedOn"] for a in case["aggregates"] if a["generatedOn"]}),
                                        "records": case["records"], "eligibleOnline": case.get("eligibleOnline", [])}, ensure_ascii=False))
for item in unsupported:
    print("UNSUPPORTED", json.dumps(item))
