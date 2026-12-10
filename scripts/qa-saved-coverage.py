import hashlib
import json
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path

from weekly_replay_partitions import partition_weekly, MAX_INPUT_BYTES

evidence, output = map(Path, sys.argv[1:])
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

baseline = replay()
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
    chain_delta, weekly = Counter(), Counter()
    with tempfile.TemporaryDirectory() as directory:
        raw = Path(directory) / "events.ndjson"
        subprocess.run([sys.executable, "scripts/export-weekly-shadow.py",
                        "--cache", str(evidence), "--chains-json", str(evidence / "chains.json"),
                        "--chain", key, "--as-of", as_of, "--output", str(raw)],
                       check=True, timeout=240)
        inputs = (partition_weekly(raw, Path(directory) / "parts", parts=16,
                                   max_bytes=128*1024*1024)
                  if raw.stat().st_size > 128*1024*1024 else [(raw, None)])
        input_rows = 0
        for source, expected in inputs:
            result = replay(source)
            if expected is not None and result["rows"] != expected:
                raise ValueError(f"Row count mismatch for {key}")
            input_rows += result["rows"]
            weekly.update(result["weekly"])
            chain_delta.update(result["delta"])
    counts.update(chain_delta)
    row.update(rows=input_rows, weekly=dict(weekly),
               recovered=sorted(code for code in targets if chain_delta[code] > 0))
    print(key, input_rows, dict(weekly), len(row["recovered"]), flush=True)

if any(count < 0 for count in counts.values()):
    raise ValueError("Negative global branch count")
recovered = sorted(code for code in targets if counts[code] > 0)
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
