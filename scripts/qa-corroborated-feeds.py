"""Run the repository's branch-bounded corroboration on all captured feeds."""
import hashlib
import json
from collections import Counter
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

evidence,candidate,output=map(Path,sys.argv[1:])
load=lambda p:json.loads(p.read_text())
manifest=load(evidence/"manifest.json")
marker=load(candidate/"REVIEW-NOT-PUBLISHED.json")
report=load(candidate/"dist/data/price-refresh-status.json")
as_of=manifest["generatedOn"]
if as_of!="2026-12-09":
    raise ValueError("Unexpected captured inputs")
if report["runId"]!="48357662065-1" or marker["runId"]!=report["runId"] or marker["status"]!="candidate-only" or not report["fullRefresh"]:
    raise ValueError("Unexpected saved candidate")
index=load(candidate/"dist/data/price-ranges.json")
if (index["coverage"].get("produceGeneratedOn") or index["coverage"]["generatedOn"])!=as_of:
    raise ValueError("Candidate snapshot date does not match source export")
if len(manifest["chains"])!=29 or sum(c["status"]=="captured" for c in manifest["chains"])!=17:
    raise ValueError("Unexpected captured chain scope")
for path in ("dist/data/catalog.json","dist/data/branch-prices.json","server/retailer-pricebooks.json",
             "server/produce-observations.json","server/produce-aliases.json","dist/data/branches.json",
             "dist/data/assortment.json","dist/data/price-ranges.json"):
    shutil.copyfile(candidate/path,path)
totals=Counter()
all_strict=Counter()
all_review=Counter()
chains={}
for chain in manifest["chains"]:
    if chain["status"]!="captured":continue
    key=chain["chain"]
    if key in chains:raise ValueError(f"Duplicate chain: {key}")
    for item in chain["files"]:
        name=item["name"]
        if Path(name).name!=name:raise ValueError("Unsafe file")
        with (evidence/name).open("rb") as f:
            if hashlib.file_digest(f,"sha256").hexdigest()!=item["sha256"]:
                raise ValueError(f"Bad evidence hash: {name}")
    with tempfile.TemporaryDirectory() as temp:
        raw=Path(temp)/"events.ndjson"
        subprocess.run([sys.executable,"scripts/export-weekly-shadow.py","--cache",str(evidence),
                        "--chains-json",str(evidence/"chains.json"),"--chain",key,"--as-of",as_of,
                        "--output",str(raw)],check=True,timeout=240)
        proc=subprocess.run(["node","scripts/canonical-weekly-bounded.mjs",str(raw),str(candidate)],
                            check=True,text=True,stdout=subprocess.PIPE,timeout=300)
        result=json.loads(proc.stdout)
    if result["chain"]!=key or result["asOf"]!=as_of or result["approval"] is not False:
        raise ValueError("Unexpected CLI review envelope")
    strict,review=Counter(),Counter()
    seen=set()
    data=Counter(rows=result["rows"])
    for branch in result["branches"]:
        if branch["branch"] in seen:raise ValueError("Duplicate branch")
        seen.add(branch["branch"])
        strict.update(branch["outcomes"])
        review.update(branch["corroborated"]["outcomes"])
        data.update(identities=branch["identities"],preserved=branch["corroborated"]["preservedExisting"],
                    ignoredRows=branch["corroborated"]["redundantRows"])
    if (sum(strict.values())!=data["identities"] or sum(review.values())!=data["identities"]
            or review["available"]-strict["available"]!=data["preserved"]
            or strict["unverified"]-review["unverified"]!=data["preserved"]):
        raise ValueError(f"Invalid corroboration totals: {key}")
    chains[key]=dict(data,strict=dict(strict),review=dict(review))
    totals.update(data)
    all_strict.update(strict)
    all_review.update(review)
    print("CORROBORATED_CHAIN",key,json.dumps(chains[key]),flush=True)
summary=dict(totals,captured=len(chains),asOf=as_of,strict=dict(all_strict),review=dict(all_review))
print("CORROBORATED_SUMMARY",json.dumps(summary),flush=True)
(output/"report.json").write_text(json.dumps({"summary":summary,"chains":chains},indent=2)+"\n")
