"""Inspect saved Shufersal 413 price, delivery, and ordering evidence."""
from collections import Counter
import gzip
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
from xml.etree import ElementTree

from nightly_price_refresh import history_fingerprint, observations
from datetime import date

baseline,candidate,evidence,prior,output = map(Path,sys.argv[1:])
load = lambda path: json.loads(path.read_text())
report = load(prior)
prices = report["statutoryEvidence"]["prices"]
if len(prices) != 5425:
    raise ValueError("Unexpected Shufersal cohort")
marker = load(candidate/"REVIEW-NOT-PUBLISHED.json")
manifest = load(evidence/"manifest.json")
if marker["runId"]!="48357662065-1" or marker["status"]!="candidate-only" or manifest["generatedOn"]!="2026-12-09":
    raise ValueError("Unexpected saved inputs")
online = manifest["online"]
if online["status"]!="captured" or len(online["files"])!=1:
    raise ValueError("Missing statutory pricebook")
entry = online["files"][0]
fname = entry["name"]
if not re.fullmatch(r"PriceFull7290027600007-002-413-\d{8}-\d{6}\.gz",fname):
    raise ValueError("Unexpected statutory pricebook")
path = evidence/fname
with path.open("rb") as f:
    if hashlib.file_digest(f,"sha256").hexdigest()!=entry["sha256"] or entry["sha256"]!=report["statutoryEvidence"]["sha256"]:
        raise ValueError("Pricebook hash mismatch")
with gzip.open(path,"rb") as f:
    xml = ElementTree.parse(f).getroot()
if tuple(xml.findtext(key) for key in ("ChainID","SubChainID","StoreID")) != ("7290027600007","002","413"):
    raise ValueError("Wrong retailer/branch")
item_status=Counter()
cohort_codes=set()
for item in xml.iter("Item"):
    code = (item.findtext("ItemCode") or "").lstrip("0")
    if code in prices:
        cohort_codes.add(code)
        item_status[(item.findtext("ItemStatus") or "").strip()] += 1
if cohort_codes != set(prices):
    raise ValueError("Pricebook cohort mismatch")

paths=("scripts/online-guest-checks.json","dist/data/online-local.json","dist/data/online-stores.json","dist/data/branches.json")
# Collect source records with Shufersal identity and retain their linkage fields.
observed=[]
stats=Counter()
def shufersal(row):
    return any("shufersal" in str(row.get(k,"")).lower() or "שופרסל" in str(row.get(k,""))
               for k in ("id","chainId","providerId","name","chain","orderUrl","coverageUrl"))
def payload(row):
    out={k:v for k,v in row.items() if k not in {"prices","priceSourceUrls","deliveryArea"}}
    out["deliveryAreaPresent"]=bool(row.get("deliveryArea"))
    out["matchedPriceCodes"]=sorted(set(prices).intersection(str(c).lstrip("0") for c in row.get("prices",{})))
    return out
def visit(data,path,label):
    stats[path]+=1
    for field in ("providers","stores"):
        for row in data.get(field,[]):
            if not shufersal(row):continue
            out=payload(row)
            if path.endswith("branches.json") and str(row.get("storeId"))!="413":continue
            observed.append({"path":path,"version":label,"record":out})
for label,root in (("PR29",baseline),("savedCandidate",candidate)):
    for path in paths:
        if (root/path).is_file():visit(load(root/path),path,label)
for path in sorted((baseline/"price-history/online-pricebooks").glob("*.json.gz")):
    with gzip.open(path,"rt",encoding="utf-8") as file:
        doc=json.load(file)
    if doc["kind"]!="online" or doc["scope"]!="online-pricebooks" or doc["formatVersion"]!=1 or path.name!=history_fingerprint(observations(doc["sourceData"],"online",date(2026,12,10)))+".json.gz":
        raise ValueError(f"Invalid archive: {path}")
    visit(doc["sourceData"],"dist/data/online-stores.json",path.name)
def git(*args):
    return subprocess.check_output(["git","-C",str(baseline),*args])
for path in paths:
    seen=set()
    for rev in git("log","--format=%H","--diff-filter=AMR","--",path).decode().splitlines():
        blob=git("rev-parse",f"{rev}:{path}").strip()
        if blob in seen:continue
        seen.add(blob)
        visit(json.loads(git("show",f"{rev}:{path}")),path,rev)
def exact_413(r):
    return r.get("id")=="shufersal:shufersal|2|413" or (
        r.get("chainId")=="shufersal:shufersal" and str(r.get("subChainId","")).lstrip("0")=="2"
        and str(r.get("storeId","")).lstrip("0")=="413")
exact=[x for x in observed if exact_413(x["record"])]
guest=[x for x in observed if x["record"].get("id")=="shufersal-guest"]
areas=[x for x in exact if any(x["record"].get(k) for k in ("cities","deliveryAreaPresent","serviceAreas"))]
priced={code for x in observed for code in x["record"]["matchedPriceCodes"]}
summary={"pricebook":fname,"cohort":len(prices),"rowsByRawStatus":dict(item_status),
         "xmlFields":sorted({x.tag for x in xml.iter()}),"savedSnapshotCounts":dict(stats),
         "guestCities":sorted({c for x in guest for c in x["record"].get("cities",[])}),
         "guestDates":sorted({x["record"]["verifiedAt"] for x in guest if x["record"].get("verifiedAt")}),
         "guestChecksWithExact413":sum(exact_413(x["record"]) for x in guest),
         "exact413DirectoryRecords":sum(x["path"].endswith("branches.json") for x in exact),
         "exact413WithDeliveryArea":len(areas),"shufersalSnapshotCohortPriceOverlap":len(priced)}
output.write_text(json.dumps({"summary":summary,"savedRecords":observed},ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
print("DELIVERY_SUMMARY",json.dumps(summary,ensure_ascii=False))
for record in observed:
    if record["version"] in ("PR29","savedCandidate"):
        print("DELIVERY_RECORD",json.dumps(record,ensure_ascii=False))
