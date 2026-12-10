"""Compare old online amounts to resolved physical prices using only saved inputs."""
import datetime as dt
import hashlib
import importlib.util
import json
import subprocess
import sys
from pathlib import Path

strict_path, simulation_path, evidence, baseline, output = map(Path, sys.argv[1:])
load = lambda path: json.loads(path.read_text())
prior = load(strict_path)
scenario = load(simulation_path)["summary"]
manifest = load(evidence / "manifest.json")
as_of = dt.date.fromisoformat(manifest["generatedOn"])
if as_of.isoformat() != "2026-12-09" or len(manifest["chains"]) != 29:
    raise ValueError("Unexpected prior replay manifest")
datasets = {row["chain"]: row for row in load(evidence / "chains.json")["chains"]}
branches = {}
for row in load(baseline / "dist/data/branches.json")["stores"]:
    if row["status"] == "physical":
        branches.setdefault(row["chainId"], {})[(str(row["subChainId"]), str(row["storeId"]))] = row["id"]
index = load(baseline / "dist/data/price-ranges.json")
online = index["onlineStoreId"]
target = {code for code, r in index["rows"].items() if not code.startswith("produce:")
          and index["stores"][r[6]] == index["stores"][r[7]] == online}
if len(target) != 5504 or any(index["rows"][code][0] != index["rows"][code][1] for code in target):
    raise ValueError("Unexpected legacy cohort")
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
    records = list(export.replay(datasets[name], evidence, target, branches.get(name,{}), as_of))
    if records[0]["sha256"] != verified:
        raise ValueError(f"Replay header hash mismatch: {name}")
    weekly.append(records)
inputs = output.parent / "target-weekly.json"
inputs.write_text(json.dumps({"codes": sorted(target), "weekly": weekly}))
run = subprocess.run(["node", "scripts/qa-missing-physical.mjs", str(baseline), str(inputs), as_of.isoformat()],
                     check=True, text=True, stdout=subprocess.PIPE, timeout=240)
result = json.loads(run.stdout)

def selected(mode):
    return {code:quotes for code,rows in result[mode].items() if (quotes:=[q for q in rows if q["selected"]])}
strict,sim = selected("strict"),selected("simulated")
if sorted(strict) != sorted(prior["legacyOnlineWithPhysical"]) or len(sim) != scenario["scenarioOnlineOnlyWithPhysical"] or not set(strict) <= set(sim):
    raise ValueError("Prior physical overlap did not reproduce")
cases={}
def summary(rows):
    hits={code for code,quotes in rows.items() if any(q["agorot"]==index["rows"][code][0] for q in quotes)}
    return {"barcodesCovered":len(rows),"barcodesMatchingAmount":len(hits),
            "quoteCount":sum(map(len,rows.values())),
            "quotesMatchingAmount":sum(q["agorot"]==index["rows"][code][0] for code,quotes in rows.items() for q in quotes),
            "onlyCheaper":sum(all(q["agorot"]<index["rows"][code][0] for q in quotes) for code,quotes in rows.items()),
            "onlyDearer":sum(all(q["agorot"]>index["rows"][code][0] for q in quotes) for code,quotes in rows.items()),
            "matchingAmountAndLegacyPublicationDate":sum(any(q["agorot"]==index["rows"][code][0] and q["date"]==index["dates"][index["rows"][code][4]] for q in quotes) for code,quotes in rows.items())}
for code in sorted(sim):
    row=index["rows"][code]
    cases[code]={"legacyOnlineAgorot":row[0],"legacyDate":index["dates"][row[4]],
                 "strictPhysical":strict.get(code,[]),"scenarioPhysical":sim[code]}
total={"cohort":len(sim),"capturedFeeds":len(weekly),"strict":summary(strict),"scenario":summary(sim),
       "scenarioOnly":summary({c:q for c,q in sim.items() if c not in strict})}
(output/"report.json").write_text(json.dumps({"summary":total,"codes":cases},indent=2)+"\n")
print("OVERLAP_SUMMARY",json.dumps(total))
