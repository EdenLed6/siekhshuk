import hashlib
import json
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path

from weekly_replay_partitions import partition_weekly, MAX_INPUT_BYTES

evidence, output, prior_file = map(Path, sys.argv[1:])
output.mkdir(parents=True, exist_ok=True)
manifest = json.loads((evidence / "manifest.json").read_text())
as_of = manifest["generatedOn"]
if as_of != "2026-12-09" or len(manifest["chains"]) != 29 or sum(c["status"] == "captured" for c in manifest["chains"]) != 17:
    raise ValueError("Unexpected saved evidence manifest")

def replay(*inputs):
    result = subprocess.run(["node", "--max-old-space-size=5120", "scripts/qa-saved-coverage.mjs",
                             as_of, *map(str, inputs)], check=True, stdout=subprocess.PIPE,
                            text=True, timeout=240)
    return json.loads(result.stdout)

prior = json.loads(prior_file.read_text())
expected_recovered = prior["recoveredPhysical"]
target_path = output.parent / "recovered-targets.json"
target_path.write_text(json.dumps(expected_recovered))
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
    row.update(rows=input_rows, weekly=dict(weekly),
               recovered=sorted(code for code in targets if chain_delta[code] > 0))
    print(key, input_rows, dict(weekly), len(row["recovered"]), flush=True)

if any(count < 0 for count in counts.values()):
    raise ValueError("Negative global branch count")
recovered = sorted(code for code in targets if counts[code] > 0)
if recovered != expected_recovered or set(quotes_by_code) != set(recovered):
    raise ValueError("Recovered barcode set changed across replay")
parity_counts = Counter()
parity_rows = {}
drill_quotes = {}
for code in recovered:
    lo, hi, branches, first, last, chains_count, min_branch, max_branch = baseline["legacy"][code]
    quotes = quotes_by_code[code]
    if len(quotes) != counts[code]:
        raise ValueError(f"Recovered quote count mismatch: {code}")
    actual_lo = min(q[0] for q in quotes.values())
    actual_hi = max(q[0] for q in quotes.values())
    dates = [q[1] for q in quotes.values()]
    min_source = min_branch in quotes and quotes[min_branch][0] == lo and bool(quotes[min_branch][2])
    max_source = max_branch in quotes and quotes[max_branch][0] == hi and bool(quotes[max_branch][2])
    checks = {
        "branchCount": len(quotes) == branches,
        "minPrice": actual_lo == lo,
        "maxPrice": actual_hi == hi,
        "minSource": min_source,
        "maxSource": max_source,
        "bothSources": min_source and max_source,
        "chainCount": len({b.split("|")[0] for b in quotes}) == chains_count,
        "dateSpan": [min(dates), max(dates)] == [first, last],
    }
    checks["priceAndBranchCount"] = checks["branchCount"] and checks["minPrice"] and checks["maxPrice"]
    checks["allRequested"] = checks["priceAndBranchCount"] and checks["bothSources"]
    checks["allStoredFields"] = checks["allRequested"] and checks["chainCount"] and checks["dateSpan"]
    parity_counts.update({name: int(match) for name, match in checks.items()})
    if checks["priceAndBranchCount"]:
        drill_quotes[code] = quotes
    parity_rows[code] = {
        "matches": checks,
        "legacyEndpointEvidence": {"min": quotes.get(min_branch), "max": quotes.get(max_branch)},
        "legacy": baseline["legacy"][code],
        "replay": [actual_lo, actual_hi, len(quotes), min(dates), max(dates),
                   len({b.split("|")[0] for b in quotes})],
    }
(output / "recovered-range-parity.json").write_text(json.dumps({
    "asOf": as_of, "barcodes": len(recovered), "counts": parity_counts, "rows": parity_rows,
}, indent=2) + "\n")
(output.parent / "drill-quotes.json").write_text(json.dumps(drill_quotes))
print("PARITY", json.dumps(dict(parity_counts)), flush=True)
lost = sorted(code for code in baseline["counts"] if counts[code] == 0)
online_with_physical = sorted(code for code in online if counts[code] > 0)
result = dict(asOf=as_of, manifestComplete=manifest["complete"], chains=chains,
              baselineCoverage=baseline["coverage"], recoveredPhysical=recovered,
              stillMissingPhysical=sorted(targets.difference(recovered)),
              lostExistingShadowPhysical=lost, legacyOnlineWithPhysical=online_with_physical)
(output / "saved-coverage.json").write_text(json.dumps(result, indent=2) + "\n")
print(json.dumps(dict(feeds=len(chains), captured=sum("rows" in row for row in chains),
                      recovered=len(recovered), remaining=len(targets)-len(recovered),
                      lostExistingShadow=len(lost), onlineWithPhysical=len(online_with_physical))))
