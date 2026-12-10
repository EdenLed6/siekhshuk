"""Attribute historical price endpoints in the already-saved strict coverage cohort."""
from collections import Counter, defaultdict
from io import BytesIO
import json
import os
from pathlib import Path
import subprocess
import sys
from zipfile import ZipFile

repo = os.environ["GITHUB_REPOSITORY"]
base = "dfa314dd2343f729e6a824277ebb94a160185fef"


def evidence(ident, name):
    data = subprocess.check_output(
        ["gh", "api", f"repos/{repo}/actions/artifacts/{ident}/zip"], timeout=150
    )
    with ZipFile(BytesIO(data)) as archive:
        members = [n for n in archive.namelist() if Path(n).name == name]
        if len(members) != 1:
            raise ValueError(f"Expected one {name} in saved artifact {ident}")
        return json.loads(archive.read(members[0]))


strict = evidence(16391332636, "saved-coverage.json")
scenario = evidence(16398241498, "sensitivity.json")
index = json.loads(subprocess.check_output(
    ["git", "show", f"{base}:dist/data/price-ranges.json"]
))
rows = index["rows"]
stores = index["stores"]
legacy = {code for code, row in rows.items() if code.isascii() and code.isdigit()
          and not (stores[row[6]] == stores[row[7]] == index["onlineStoreId"])}
missing = set(strict["stillMissingPhysical"])
scenario_missing = set(scenario["legacyPhysicalStillMissing"])
capture = {row["chain"]: row["capture"] for row in strict["chains"]}
wanted = {chain for chain, status in capture.items() if status == "missing-full-files"}
assert strict["asOf"] == "2026-12-09"
assert len(legacy) == 32935 and len(missing) == 12718 and missing <= legacy
assert len(strict["stillMissingPhysical"]) == len(missing)
assert not strict["lostExistingShadowPhysical"]
assert scenario_missing <= missing and len(scenario_missing) == 179 and len(wanted) == 12
assert sum(status == "captured" for status in capture.values()) == 17

groups = Counter()
by_chain = defaultdict(set)
sole_endpoint_chain = Counter()
both_endpoints_same_missing_chain = Counter()
residual_missing = defaultdict(set)
details = {}
for code in sorted(missing):
    row = rows[code]
    branches = [stores[i] for i in row[6:8]]
    sources = [branch.split("|")[0] for branch in branches]
    implicated = wanted.intersection(sources)
    states = [capture.get(chain, "outside-manifest") for chain in sources]
    groups["anyMissingExport"] += bool(implicated)
    groups["bothEndpointsMissingExport"] += all(chain in wanted for chain in sources)
    groups["onlyOneEndpointMissingExport"] += sum(chain in wanted for chain in sources) == 1
    groups["withoutMissingExportEndpoint"] += not implicated
    groups["outsideManifestEndpoint"] += "outside-manifest" in states
    if len(implicated) == 1:
        sole_endpoint_chain.update(implicated)
    if sources[0] == sources[1] and sources[0] in wanted:
        both_endpoints_same_missing_chain[sources[0]] += 1
    for chain in implicated:
        by_chain[chain].add(code)
        if code in scenario_missing:
            residual_missing[chain].add(code)
    details[code] = {"legacyEndpoints": branches, "capture": states}
assert groups["anyMissingExport"] == groups["bothEndpointsMissingExport"] + groups["onlyOneEndpointMissingExport"]
assert len(set().union(*by_chain.values())) == groups["anyMissingExport"]
assert groups["anyMissingExport"] + groups["withoutMissingExportEndpoint"] == len(missing)
summary = {"strictMissing": len(missing), "strictCovered": len(legacy) - len(missing), **groups}
ranking = []
seen = set()
for chain in sorted(wanted, key=lambda key: (-len(by_chain[key]), key)):
    ranking.append({"chain": chain, "distinctBarcodes": len(by_chain[chain]),
                    "onlyMissingExportChainAtEndpoints": sole_endpoint_chain[chain],
                    "bothEndpointsSameMissingChain": both_endpoints_same_missing_chain[chain],
                    "scenarioStillMissing": len(residual_missing[chain]),
                    "additionalDistinctInRankOrder": len(by_chain[chain] - seen)})
    seen.update(by_chain[chain])
assert sum(r["additionalDistinctInRankOrder"] for r in ranking) == groups["anyMissingExport"]
summary["scenarioStillMissingWithMissingExportEndpoint"] = len(set().union(*residual_missing.values()))
report = {"summary": summary, "ranking": ranking, "barcodes": details}
Path(sys.argv[1]).write_text(json.dumps(report, indent=2))
print("MISSING_EXPORT_PRIORITY", json.dumps({"summary": summary, "ranking": ranking}))
