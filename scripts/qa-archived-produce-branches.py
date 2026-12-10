"""Compare exact archived produce identities with saved branch directories."""
from collections import Counter
from datetime import date
import gzip
import json
from pathlib import Path
import subprocess
import sys
from urllib.parse import parse_qs,urlsplit

from nightly_price_refresh import observations,history_fingerprint

baseline,candidate,output=map(Path,sys.argv[1:])
load=lambda p:json.loads(p.read_text())
as_of=date(2026,12,9)
targets={"cerberus:tivtaam":1161,"bina:zolvebegadol":610,"cerberus:yohananof":1034}
marker=load(candidate/"REVIEW-NOT-PUBLISHED.json")
if marker["runId"]!="48357662065-1" or marker["status"]!="candidate-only":
    raise ValueError("Unexpected saved candidate")
path="dist/data/branches.json"
dirs={"PR29":load(baseline/path),"savedCandidate":load(candidate/path)}
def git(*args):
    return subprocess.check_output(["git","-C",str(baseline),*args])
seen=set()
for rev in git("log","--format=%H","--diff-filter=AMR","--",path).decode().splitlines():
    blob=git("rev-parse",f"{rev}:{path}").strip()
    if blob not in seen:
        seen.add(blob)
        dirs[rev]=json.loads(git("show",f"{rev}:{path}"))
by_id={label:{r["id"]:r for r in d["stores"]} for label,d in dirs.items()}
def projected(label,r):
    return {**{k:r.get(k) for k in ("id","name","city","address","status","coordinateSource")},
            "directoryAsOf":dirs[label].get("asOf"),"version":label}
archive_paths=[]
rows={chain:{} for chain in targets}
for path in sorted((baseline/"price-history/physical-produce").glob("*.json.gz")):
    with gzip.open(path,"rt",encoding="utf-8") as f:
        doc=json.load(f)
    facts=observations(doc["sourceData"],"produce",as_of)
    if doc["kind"]!="produce" or doc["scope"]!="physical-produce" or doc["formatVersion"]!=1 or path.name!=history_fingerprint(facts)+".json.gz":
        raise ValueError(f"Invalid produce archive: {path}")
    archive_paths.append(path.name)
    for (branch,product),(amount,stamp) in facts.items():
        chain=branch.split("|")[0]
        if chain not in targets:continue
        raw=doc["sourceData"]["stores"][branch][product]
        url=raw["sourceUrl"]
        params=parse_qs(urlsplit(url).query)
        c,sub,number=branch.split("|")
        urlMatch=all(params.get(k)==[v] for k,v in {"chain":c,"sub_chain_id":sub,"store_id":number,
                                                  "item_code":str(raw["code"]),"date":stamp.isoformat()}.items())
        item=rows[chain].setdefault((branch,product,amount,stamp.isoformat()),
                                    {"branch":branch,"product":product,"agorot":amount,"publication":stamp.isoformat(),"sources":[]})
        item["sources"].append({"sourceUrl":url,"archive":path.name,"exactBranchCodeDate":urlMatch})

result={}
for chain,entries in rows.items():
    if len(entries)!=targets[chain]:
        raise ValueError(f"Unexpected archived cohort count for {chain}")
    branches={}
    for branch in sorted({r["branch"] for r in entries.values()}):
        c,sub,number=branch.split("|")
        versions=[projected(label,d[branch]) for label,d in by_id.items() if branch in d]
        current_aliases=[projected(label,r) for label in ("PR29","savedCandidate")
                         for r in by_id[label].values()
                         if r["id"]!=branch and r["chainId"]==c and str(r["storeId"])==number]
        branches[branch]={"exactDirectoryRecords":versions,"currentSameChainAndStoreNumber":current_aliases}
    counters=Counter()
    for entry in entries.values():
        b=branches[entry["branch"]]
        exact=b["exactDirectoryRecords"]
        currently_physical=any(r["version"] in ("PR29","savedCandidate") and r["status"]=="physical" for r in exact)
        historically_physical=any(r["status"]=="physical" for r in exact)
        alt_physical=any(r["status"]=="physical" for r in b["currentSameChainAndStoreNumber"])
        counters["sourceUrlMatchesExactIdentity"]+=int(any(src["exactBranchCodeDate"] for src in entry["sources"]))
        counters["exactPhysicalInEitherCurrentDirectory"]+=int(currently_physical)
        counters["exactPhysicalInAnySavedDirectory"]+=int(historically_physical)
        counters["anyExactDirectoryRecord"]+=int(bool(exact))
        counters["alternatePhysicalSameStoreNumber"]+=int(alt_physical)
        counters["withinDateWindow"]+=int(0<=(as_of-date.fromisoformat(entry["publication"])).days<30)
    summary={"archiveFacts":len(entries),"exactArchivedBranchIds":len(branches),
             "publicationSpan":[min(r["publication"] for r in entries.values()),max(r["publication"] for r in entries.values())],
             "exactPhysicalBranchIdsInAnyDirectory":sum(any(r["status"]=="physical" for r in b["exactDirectoryRecords"]) for b in branches.values()),
             "branchIdsWithAlternatePhysicalSameStoreNumber":sum(any(r["status"]=="physical" for r in b["currentSameChainAndStoreNumber"]) for b in branches.values()),
             **counters}
    result[chain]={"summary":summary,"branches":branches,"facts":list(entries.values())}
    print("PRODUCE_CHAIN",chain,json.dumps(summary))
    examples=sorted(branches.items(),key=lambda pair:(not bool(pair[1]["currentSameChainAndStoreNumber"]),pair[0]))
    for branch,data in examples[:4]:
        print("PRODUCE_BRANCH",branch,json.dumps(data,ensure_ascii=False))
print("PRODUCE_AUDIT",json.dumps({"archives":len(archive_paths),"directoryVersions":len(dirs)}))
output.write_text(json.dumps({"archives":archive_paths,"asOf":as_of.isoformat(),"chains":result},ensure_ascii=False)+"\n")
