"""Read saved exact branch and package identities without querying price sources."""
import gzip
import json
import subprocess
import sys
from collections import Counter
from pathlib import Path

trace, reason_file, base, candidate, output = map(Path, sys.argv[1:])
load = lambda p: json.loads(p.read_text())
codes = load(trace)["codes"]
reasons = load(reason_file)["codes"]
if Counter(reason[0] for reason in reasons.values() if len(reason) == 1) != {
    "branch-not-physical-in-directory": 7, "missing-or-ineligible-package-record": 7
} or len(reasons) != 14:
    raise ValueError("Unexpected branch/package cohort")
marker = load(candidate / "REVIEW-NOT-PUBLISHED.json")
if marker["runId"] != "48357662065-1" or marker["status"] != "candidate-only":
    raise ValueError("Unexpected saved candidate")
directory_path = "dist/data/branches.json"
directory_sources = {}
for name, root in (("PR29", base), ("savedCandidate", candidate)):
    directory_sources[name] = load(root / directory_path)
commits = subprocess.check_output(["git", "-C", str(base), "log", "--format=%H", "--", directory_path],
                                  text=True).splitlines()
for sha in commits:
    data = subprocess.check_output(["git", "-C", str(base), "show", f"{sha}:{directory_path}"])
    directory_sources[sha] = json.loads(data)

def branch_fields(row):
    return {key: row.get(key) for key in ("id", "chain", "name", "city", "address", "status", "coordinateSource")}

catalog_sources = {
    name: load(root / "dist/data/catalog.json") for name, root in (("PR29", base), ("savedCandidate", candidate))
}
for archive in sorted((base / "price-history/physical-regional").glob("*.json.gz")):
    with gzip.open(archive, "rt", encoding="utf-8") as f:
        catalog_sources[archive.name] = json.load(f)["sourceData"]

result = {}
for code, reason in reasons.items():
    row = codes[code]
    current = [raw for raw in row["raw"] if not raw["ended"]]
    branches = sorted({r["branch"] for r in current})
    chains = sorted({branch.split("|")[0] for branch in branches})
    item = {"reason": reason[0], "currentPriceRows": current}
    if reason[0] == "branch-not-physical-in-directory":
        matches = {}
        for branch in branches:
            records = [{"version": version, "asOf": snapshot.get("asOf"), **branch_fields(s)}
                       for version, snapshot in directory_sources.items()
                       for s in snapshot["stores"] if s["id"] == branch]
            alternatives = [{"version": version, **branch_fields(s)}
                            for version in ("PR29", "savedCandidate")
                            for s in directory_sources[version]["stores"]
                            if s["id"] != branch and s["chainId"] == branch.split("|")[0]
                            and str(s["storeId"]) == branch.split("|")[2]]
            matches[branch] = {"exactRecords": records, "sameChainAndNumberOtherIds": alternatives}
        item["branches"] = matches
        item["physicalNow"] = any(s["status"] == "physical"
            for data in matches.values() for s in data["exactRecords"] if s["version"] in ("PR29", "savedCandidate"))
    else:
        item["priceChainProducts"] = {chain: [p for p in row["products"] if p["chain"] == chain] for chain in chains}
        item["otherChainProducts"] = [p for p in row["products"] if p["chain"] not in chains]
        item["catalogMatches"] = [
            {"snapshot": name, "product": p} for name, data in catalog_sources.items()
            for p in data["products"] if str(p["id"]).lstrip("0") == code
        ]
        item["activeExactPackageChains"] = [
            chain for chain, records in item["priceChainProducts"].items()
            if any(not r["ended"] and r["type"] == "1" and r["weighted"] == "0" for r in records)
            and not any(not r["ended"] and (r["type"] != "1" or r["weighted"] != "0") for r in records)
        ]
    result[code] = item
    compact = {**item}
    if "catalogMatches" in compact:
        compact["catalogMatches"] = [{"snapshot": v["snapshot"], "title": v["product"].get("name"),
                                      "unit": v["product"].get("unit")} for v in item["catalogMatches"]]
    if "branches" in compact:
        compact["branches"] = {key: {"exactRecords": list({(r["status"], r["name"], r["city"]): r
                                    for r in val["exactRecords"]}.values()),
                                    "sameChainAndNumberOtherIds": val["sameChainAndNumberOtherIds"]}
                               for key, val in item["branches"].items()}
    print("CASE", code, json.dumps(compact, ensure_ascii=False))
print("AUDIT", json.dumps({"cases": len(result), "directoryVersions": len(directory_sources),
                          "catalogSnapshots": len(catalog_sources)}))
output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
