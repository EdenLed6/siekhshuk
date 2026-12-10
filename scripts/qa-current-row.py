import hashlib
import json
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path

from weekly_replay_partitions import partition_weekly

evidence, output, strict_path = map(Path, sys.argv[1:])
output.mkdir(parents=True, exist_ok=True)
manifest = json.loads((evidence / "manifest.json").read_text())
as_of = manifest["generatedOn"]
if as_of != "2026-12-09" or len(manifest["chains"]) != 29 or sum(c["status"] == "captured" for c in manifest["chains"]) != 17:
    raise ValueError("Unexpected saved evidence manifest")

def replay(*inputs):
    result = subprocess.run(["node", "--max-old-space-size=5120", "scripts/qa-current-row.mjs",
                             as_of, *map(str, inputs)], check=True, stdout=subprocess.PIPE,
                            text=True, timeout=240)
    return json.loads(result.stdout)

prior = json.loads((strict_path / "saved-coverage.json").read_text())
endpoint_sets = json.loads((strict_path / "cohort-drilldown.json").read_text())["endpoints"]
if len(endpoint_sets) != 12 or sum(map(len, endpoint_sets.values())) != 13:
    raise ValueError("Unexpected strict endpoint cohort")
target_path = output.parent / "recovered-targets.json"
target_path.write_text(json.dumps(sorted(endpoint_sets)))
# Node uses an empty input argument for the baseline.
baseline = replay("", target_path)
quotes_by_code = {}
verified_files = {}
targets = set(baseline["coverage"]["uncoveredCodes"]["missingPhysical"])
online = set(baseline["coverage"]["uncoveredCodes"]["legacyOnlineOnly"])
counts = Counter(baseline["counts"])
chains = []
seen = set()
for chain in manifest["chains"]:
    key = chain["chain"]
    if key in seen:
        raise ValueError(f"Duplicate manifest chain {key}")
    seen.add(key)
    row = {"chain": key, "capture": chain["status"]}
    chains.append(row)
    if chain["status"] != "captured":
        continue
    for item in chain["files"]:
        name = item["name"]
        if Path(name).name != name:
            raise ValueError(f"Invalid evidence path for {key}")
        with (evidence / name).open("rb") as source:
            if hashlib.file_digest(source, "sha256").hexdigest() != item["sha256"]:
                raise ValueError(f"Evidence hash mismatch for {key}: {name}")
    verified_files[key] = {item["name"]: item["sha256"] for item in chain["files"]}
    chain_delta, weekly = Counter(), Counter()
    promoted = 0
    with tempfile.TemporaryDirectory() as directory:
        raw = Path(directory) / "events.ndjson"
        subprocess.run([sys.executable, "scripts/export-weekly-shadow.py",
                        "--cache", str(evidence), "--chains-json", str(evidence / "chains.json"),
                        "--chain", key, "--as-of", as_of, "--output", str(raw)],
                       check=True, timeout=240)
        with raw.open("rb") as stream:
            header = json.loads(stream.readline())
        if header.get("sha256") != verified_files[key]:
            raise ValueError(f"Export header differs from verified manifest for {key}")
        inputs = (partition_weekly(raw, Path(directory) / "parts", parts=16,
                                   max_bytes=128*1024*1024)
                  if raw.stat().st_size > 128*1024*1024 else [(raw, None)])
        input_rows = 0
        for source, expected in inputs:
            result = replay(source, target_path)
            if expected is not None and result["rows"] != expected:
                raise ValueError(f"Row count mismatch for {key}")
            input_rows += result["rows"]
            promoted += result["promoted"]
            weekly.update(result["weekly"])
            for code, branch, amount, date, files in result["quotes"]:
                if branch.split("|")[0] != key:
                    raise ValueError(f"Recovered target leaked across chains: {branch}")
                quotes = quotes_by_code.setdefault(code, {})
                if branch in quotes:
                    raise ValueError(f"Recovered branch repeated: {branch}/{code}")
                quotes[branch] = (amount, date, {"upstreamFiles": sorted({name for name in files if name}),
                                          "verifiedExports": verified_files[key]} if any(files) else {})
            chain_delta.update(result["delta"])
    counts.update(chain_delta)
    row.update(rows=input_rows, promoted=promoted, weekly=dict(weekly),
               recovered=sorted(code for code in targets if chain_delta[code] > 0))
    print(key, input_rows, dict(weekly), len(row["recovered"]), flush=True)

if any(count < 0 for count in counts.values()):
    raise ValueError("Negative global branch count")
if baseline["coverage"] != prior["baselineCoverage"] or sum("rows" in row for row in chains) != 17:
    raise ValueError("Strict baseline or capture scope differs")

strict = set(prior["recoveredPhysical"])
recovered = {code for code in targets if counts[code] > 0}
lost = {code for code in baseline["counts"] if counts[code] == 0}
index = json.loads(Path("dist/data/price-ranges.json").read_text())
legacy_physical = set(index["rows"]).difference(online)
legacy_physical = {code for code in legacy_physical if not code.startswith("produce:")}
if len(legacy_physical) != baseline["coverage"]["oldPhysical"]:
    raise ValueError("Legacy physical range count mismatch")
rows = {}
matched = 0
for code, endpoints in endpoint_sets.items():
    quotes = quotes_by_code.get(code, {})
    if len(quotes) != counts[code]:
        raise ValueError(f"Endpoint quote count mismatch for {code}")
    lo, hi, legacy_count, first, last, _, min_branch, max_branch = baseline["legacy"][code]
    amounts = [q[0] for q in quotes.values()]
    dates = [q[1] for q in quotes.values()]
    verified = []
    for endpoint in endpoints:
        branch = endpoint["branch"]
        q = quotes.get(branch)
        match = bool(q and q[0] == endpoint["legacyAgorot"] and q[2])
        verified.append({"role": endpoint["role"], "branch": branch, "exactMatch": match, "quote": q})
        matched += match
    source_pair = all(branch in quotes and quotes[branch][0] == amount and quotes[branch][2]
                      for branch, amount in ((min_branch, lo), (max_branch, hi)))
    prices = bool(amounts and min(amounts) == lo and max(amounts) == hi)
    branch_count = len(quotes) == legacy_count
    rows[code] = {"endpoints": verified, "branchCountMatch": branch_count,
                  "extremaMatch": prices, "bothLegacySources": source_pair,
                  "aggregateMatch": branch_count and prices and source_pair,
                  "dateSpanMatch": bool(dates and min(dates) == first and max(dates) == last),
                  "legacyBranchCount": legacy_count, "scenarioBranchCount": len(quotes),
                  "legacyMinMax": [lo, hi], "scenarioMinMax": [min(amounts), max(amounts)] if amounts else None}
# Each exact physical branch belongs to just one partition and one chain.
available = sum(row.get("weekly", {}).get("available", 0) for row in chains)
strict_available = sum(row.get("weekly", {}).get("available", 0) for row in prior["chains"])
strict_covered = baseline["coverage"]["commonPhysical"] + len(strict) - len(set(prior["lostExistingShadowPhysical"]) & legacy_physical)
scenario_covered = sum(counts[code] > 0 for code in legacy_physical)
summary = {
    "capturedFeeds": sum("rows" in row for row in chains),
    "promotedBlankRows": sum(row.get("promoted", 0) for row in chains),
    "strictAvailableWeeklyIdentities": strict_available, "scenarioAvailableWeeklyIdentities": available,
    "legacyPhysicalTotal": len(legacy_physical), "strictLegacyPhysicalCovered": strict_covered,
    "scenarioLegacyPhysicalCovered": scenario_covered,
    "newlyCoveredComparedWithStrict": len(recovered - strict),
    "strictRecoveriesLost": len(strict - recovered),
    "legacyBaselineLosses": len(lost & legacy_physical),
    "strictOnlineOnlyWithPhysical": len(prior["legacyOnlineWithPhysical"]),
    "scenarioOnlineOnlyWithPhysical": sum(counts[code] > 0 for code in online),
    "matchingOriginalEndpoints": matched, "originalEndpoints": 13,
    "aggregateMatchesAmong12": sum(row["aggregateMatch"] for row in rows.values()),
    "allOriginalSourcesAmong12": sum(row["bothLegacySources"] for row in rows.values()),
    "branchCountMatchesAmong12": sum(row["branchCountMatch"] for row in rows.values()),
    "extremaMatchesAmong12": sum(row["extremaMatch"] for row in rows.values()),
    "dateSpanMatchesAmong12": sum(row["dateSpanMatch"] for row in rows.values()),
}
result = {"summary": summary, "cohort": rows, "chains": chains,
          "newlyCoveredLegacyPhysical": sorted(recovered - strict),
          "strictRecoveredNowMissing": sorted(strict - recovered),
          "legacyPhysicalStillMissing": sorted(code for code in legacy_physical if not counts[code])}
(output / "sensitivity.json").write_text(json.dumps(result, indent=2) + "\n")
print("SCENARIO", json.dumps(summary))
for code, row in rows.items():
    print("ENDPOINT_SCENARIO", code, json.dumps(row))
