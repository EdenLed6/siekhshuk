"""Inspect saved branch metadata, crosswalks, and retailer names without supplier requests."""
from collections import Counter
import gzip
import json
from pathlib import Path
import re
import subprocess
import sys
import unicodedata

base,candidate,weekly,prior,out=map(Path,sys.argv[1:])
load=lambda p:json.loads(p.read_text())
marker=load(candidate/"REVIEW-NOT-PUBLISHED.json")
if marker["runId"]!="48357662065-1" or marker["status"]!="candidate-only":
    raise ValueError("Unexpected saved candidate")
targets={}
for chain,data in load(prior)["chains"].items():
    for source,detail in data["branches"].items():
        other={d["id"]:d for d in detail["currentSameChainAndStoreNumber"] if d["status"]=="physical"}
        if other:targets[source]=other
if len(targets)!=127:raise ValueError("Unexpected mapping cohort")

name_pattern=re.compile(r"(?<![\w])(?:bo{2,4}m|ב[וו]+ם)(?![\w])",re.I)
full_id=re.compile(r"^[^|/]+:[^|/]+\|[^|/]+\|[^|/]+$")
observed={source:[] for source in targets}
explicit={source:[] for source in targets}
booom=[]
partial=[]
inspected=Counter()
left=("sourceBranchId","sourceStoreId","vendorBranchId","archiveBranchId","pricebookBranchId","fromBranchId","sourceId","from")
right=("targetBranchId","canonicalBranchId","directoryBranchId","physicalBranchId","toBranchId","targetId","to")
named_fields={"id","name","chain","chainname","chainid","chain_name","store_name","storename","merchant","provider","providerid","title","brand","retailer","network"}
def clean(value):
    return " ".join(unicodedata.normalize("NFKC",value).replace("־","-").split()).casefold() if isinstance(value,str) else ""
def ident(obj):
    for key in ("id","branch","branchId","storeKey","branchKey"):
        value=obj.get(key)
        if isinstance(value,str):
            value=value.replace("/","|")
            if full_id.fullmatch(value): return value
    parts=[obj.get(k) for k in ("chainId","subChainId","storeId")]
    if any(v is None for v in parts):
        parts=[obj.get(k) for k in ("chain","sub_chain_id","store_id")]
    if all(v is not None for v in parts):
        value="|".join(map(str,parts))
        if full_id.fullmatch(value): return value
    return None
def visit(obj,label,kind,path=()):
    if isinstance(obj,list):
        for i,child in enumerate(obj):visit(child,label,kind,path+(str(i),))
        return
    if not isinstance(obj,dict):return
    origin=ident(obj)
    if origin is None and path and full_id.fullmatch(path[-1]):
        origin=path[-1]
    name=next((obj.get(k) for k in ("name","storeName","store_name","branchName") if obj.get(k)),None)
    address=next((obj.get(k) for k in ("address","storeAddress","store_address","fullAddress") if obj.get(k)),None)
    city=obj.get("city") or obj.get("cityName")
    if origin in targets and (name or address):
        observed[origin].append({"file":label,"name":name,"address":address,"city":city,"status":obj.get("status")})
    source_ids={obj[k] for k in left if isinstance(obj.get(k),str) and obj[k] in targets}
    for source in source_ids:
        for key in right:
            dest=obj.get(key)
            if isinstance(dest,str) and dest in targets[source]:
                explicit[source].append({"file":label,"target":dest,"path":path,"fields":[k for k in left if obj.get(k)==source]+[key]})
    for key,value in obj.items():
        if key in targets and isinstance(value,str) and value in targets[key] and any(
            re.search("alias|mapping|crosswalk",part,re.I) for part in (*path,label)):
            explicit[key].append({"file":label,"target":value,"path":path,"fields":["mapKey","mapValue"]})
        if isinstance(value,str) and key.lower() in named_fields and name_pattern.search(value):
            booom.append({"file":label,"kind":kind,"path":path+(key,),"value":value,"recordId":origin})
        if isinstance(value,(dict,list)):visit(value,label,kind,path+(key,))

fixed={"dist/data/branches.json","dist/data/catalog.json","dist/data/online-stores.json","dist/data/online-local.json",
       "dist/data/branch-prices.json","dist/data/assortment.json","dist/data/produce.json","dist/data/price-ranges.json",
       "server/retailer-pricebooks.json","server/produce-observations.json","scripts/online-guest-checks.json"}
def git(*args):
    return subprocess.check_output(["git","-C",str(base),*args])
for file in git("ls-files","*.json").decode().splitlines():
    if re.search(r"(alias|mapping|crosswalk|retailer|store|(?:^|/)chains?)[^/]*\.json$",file,re.I):
        fixed.add(file)
for name,root in (("PR29",base),("savedCandidate",candidate),("savedWeekly",weekly)):
    for file in sorted(fixed | ({"chains.json","manifest.json"} if name=="savedWeekly" else set())):
        if (root/file).is_file():
            visit(load(root/file),f"{name}/{file}","catalog" if file.endswith(("catalog.json","assortment.json","produce.json")) else "identity")
            inspected[name]+=1
for path in sorted((base/"price-history").glob("*/*.json.gz")):
    with gzip.open(path,"rt",encoding="utf-8") as f:
        doc=json.load(f)
    visit(doc["sourceData"],str(path.relative_to(base)),"catalog" if doc["kind"]=="catalog" else "identity")
    inspected["priceArchives"]+=1
for file in ("dist/data/branches.json","dist/data/catalog.json","dist/data/online-stores.json","dist/data/online-local.json",
             "scripts/online-guest-checks.json","server/retailer-pricebooks.json"):
    known=set()
    for revision in git("log","--format=%H","--diff-filter=AMR","--",file).decode().splitlines():
        blob=git("rev-parse",f"{revision}:{file}").strip()
        if blob in known:continue
        known.add(blob)
        visit(json.loads(git("show",f"{revision}:{file}")),f"{revision[:8]}/{file}","catalog" if file.endswith("catalog.json") else "identity")
        inspected["trackedRevisions"]+=1

# Surface textual mapping candidates or retailer mentions separately from proofs.
search=subprocess.run(["git","-C",str(base),"grep","-in","-e","booom","-e","בום","--","docs","scripts","server","dist/data"],
                      stdout=subprocess.PIPE,text=True,encoding="utf-8",check=False,errors="replace")
if search.returncode not in (0,1):raise RuntimeError(search.stderr)
text_hits=[]
for line in search.stdout.splitlines():
    hit=name_pattern.search(line)
    if hit:
        text_hits.append({"path":line.split(":",1)[0],"snippet":line[max(0,hit.start()-55):hit.end()+65]})
for file in (base/"docs").rglob("*.md"):
    for i,line in enumerate(file.read_text(encoding="utf-8").splitlines(),1):
        for source,dests in targets.items():
            if source in line and any(dest in line for dest in dests):
                partial.append({"file":str(file.relative_to(base)),"line":i,"snippet":line})
result={}
for source,destinations in targets.items():
    matches=[]
    for data in observed[source]:
        if not clean(data["name"]) or not clean(data["address"]):continue
        for dest,d in destinations.items():
            if clean(data["name"])==clean(d["name"]) and clean(data["address"])==clean(d["address"]) and (
                    not clean(data["city"]) or not clean(d["city"]) or clean(data["city"])==clean(d["city"])):
                matches.append({"target":dest,"sourceRecord":data})
    result[source]={"physicalCandidates":sorted(destinations),"originalIdMetadata":observed[source],
                    "sameNameAndAddress":matches,"explicitMappings":explicit[source]}
summaries={}
for chain in sorted({k.split("|")[0] for k in result}):
    cases=[data for k,data in result.items() if k.split("|")[0]==chain]
    summaries[chain]={"pairs":len(cases),"originalMetadata":sum(bool(x["originalIdMetadata"]) for x in cases),
                      "sameNameAndAddress":sum(bool(x["sameNameAndAddress"]) for x in cases),
                      "explicitMappings":sum(bool(x["explicitMappings"]) for x in cases)}
    print("ALIAS_CHAIN",chain,json.dumps(summaries[chain]))
for h in booom[:25]:print("BOOOM_MATCH",json.dumps(h,ensure_ascii=False))
print("ALIAS_SUMMARY",json.dumps({"scanned":inspected,"booomStructured":len(booom),"booomText":len(text_hits),
                                 "mappingTextMentions":len(partial)},ensure_ascii=False))
out.write_text(json.dumps({"chains":summaries,"branches":result,"booomStructured":booom,
                           "booomText":text_hits,"mappingTextMentions":partial,"scanned":inspected},
                          ensure_ascii=False,indent=2)+"\n")
