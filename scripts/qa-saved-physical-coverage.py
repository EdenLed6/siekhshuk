"""Count only selected physical quotes in saved snapshots; keep archive facts separate."""
from collections import Counter
from datetime import date
import gzip
import json
from pathlib import Path
import subprocess
import sys

from nightly_price_refresh import HISTORY_SCOPE, history_fingerprint, observations

inventory, baseline, candidate, output = map(Path, sys.argv[1:])
load = lambda p: json.loads(p.read_text())
chains = load(inventory)["chains"]
if len(chains)!=12 or any(len(c["stillMissing"])!=3 for c in chains.values()):
    raise ValueError("Unexpected missing source inventory")
marker=load(candidate/"REVIEW-NOT-PUBLISHED.json")
refresh=load(candidate/"dist/data/price-refresh-status.json")
if marker["runId"]!="48357662065-1" or marker["status"]!="candidate-only" or refresh["runId"]!=marker["runId"] or refresh["localDate"]!="2026-12-09":
    raise ValueError("Unexpected saved candidate")
as_of=date.fromisoformat(refresh["localDate"])
def resolve(root):
    proc=subprocess.run(["node","scripts/qa-saved-physical-coverage.mjs",str(root),as_of.isoformat(),*chains],
                        check=True,text=True,stdout=subprocess.PIPE,timeout=180)
    result=json.loads(proc.stdout)
    if result.keys()!=chains.keys():
        raise ValueError("Resolver returned an unexpected chain set")
    return result

head=resolve(baseline)
saved=resolve(candidate)
history={chain:{} for chain in chains}
archives=Counter()
for path in sorted((baseline/"price-history").glob("*/*.json.gz")):
    with gzip.open(path,"rt",encoding="utf-8") as f:
        entry=json.load(f)
    kind=entry["kind"]
    facts=observations(entry["sourceData"],kind,as_of)
    if (entry["formatVersion"]!=1 or entry["scope"]!=HISTORY_SCOPE[kind] or path.parent.name!=entry["scope"]
            or path.name!=history_fingerprint(facts)+".json.gz"):
        raise ValueError(f"Invalid archived evidence: {path}")
    archives[kind]+=1
    if kind not in ("catalog","national","retailer","produce"):
        continue
    for (branch,code),(amount,published) in facts.items():
        chain=branch.split("|")[0]
        if chain not in chains:
            continue
        unit="kg" if kind=="produce" else "package"
        code=code if unit=="kg" else code.lstrip("0")
        key=(branch,code,unit,amount,published.isoformat())
        history[chain].setdefault(key,set()).add(kind)

def key(q):
    return (q["branch"],q.get("logical",q["code"]),q["unit"],q["agorot"],q["published"])

def metrics(item):
    package=[q for q in item["quotes"] if q["unit"]=="package"]
    produce=[q for q in item["quotes"] if q["unit"]=="kg"]
    dates=[q["published"] for q in package]
    return {"physicalBranchesInDirectory":len(item["physicalBranches"]),
            "packageBranchesPriced":len({q["branch"] for q in package}),
            "packageBarcodes":len({q["code"] for q in package}),"packageQuotes":len(package),
            "produceBranchesPriced":len({q["branch"] for q in produce}),
            "produceProducts":len({q["logical"] for q in produce}),"produceQuotes":len(produce),
            "packageDates":[min(dates),max(dates)] if dates else [],
            "packageViews":dict(Counter(view for q in package for view in {s["view"] for s in q["sources"]})),
            "excludedStatuses":item["excluded"]}

result={}
for chain,raw in chains.items():
    first,second=head[chain],saved[chain]
    exact_head={key(q) for q in first["quotes"]}
    exact_candidate={key(q) for q in second["quotes"]}
    history_rows=history[chain]
    historic_package=[k for k in history_rows if k[2]=="package"]
    historic_produce=[k for k in history_rows if k[2]=="kg"]
    summary={"PR29":metrics(first),"savedCandidate":metrics(second),
             "exactPackageFactsSharedBetweenSnapshots":sum(k[2]=="package" for k in exact_head & exact_candidate),
             "archivePackageFacts":len(historic_package),"archivePackageBarcodes":len({k[1] for k in historic_package}),
             "archivePackageBranches":len({k[0] for k in historic_package}),
             "archiveProduceFacts":len(historic_produce),
             "archivePackageFactsMatchingPR29Exactly":sum(k in exact_head for k in historic_package),
             "archivePackageFactsMatchingCandidateExactly":sum(k in exact_candidate for k in historic_package),
             "rawExportStillMissing":raw["stillMissing"]}
    result[chain]={"summary":summary,"PR29":first,"savedCandidate":second,
                   "archivedFacts":[[*k,sorted(kinds)] for k,kinds in sorted(history_rows.items())]}
    print("SAVED_CHAIN",chain,json.dumps(summary,ensure_ascii=False))
print("SAVED_SUMMARY",json.dumps({"asOf":as_of.isoformat(),"feeds":len(result),"archives":archives},ensure_ascii=False))
output.write_text(json.dumps({"asOf":as_of.isoformat(),"archives":archives,"chains":result},
                             ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
