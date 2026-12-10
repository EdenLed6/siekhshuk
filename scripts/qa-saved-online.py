"""Compare saved online prices without requesting any new price data."""
import datetime as dt
import gzip
import hashlib
import json
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path
from xml.etree import ElementTree

from nightly_price_refresh import observations, history_fingerprint
from refresh_price_ranges import ONLINE_ID, online_quotes

base, candidate, evidence, output = map(Path, sys.argv[1:])
load = lambda path: json.loads(path.read_text())
manifest = load(evidence / "manifest.json")
marker = load(candidate / "REVIEW-NOT-PUBLISHED.json")
if manifest["generatedOn"] != "2026-12-09" or marker["runId"] != "48357662065-1" or marker["status"] != "candidate-only":
    raise ValueError("Unexpected saved evidence")
as_of = dt.date.fromisoformat(manifest["generatedOn"])
index = load(base / "dist/data/price-ranges.json")
if index["onlineStoreId"] != ONLINE_ID:
    raise ValueError("Unexpected legacy online branch")
targets = {code: row for code, row in index["rows"].items()
           if not code.startswith("produce:") and index["stores"][row[6]] == index["stores"][row[7]] == ONLINE_ID}
if len(targets) != 5504:
    raise ValueError("Unexpected legacy online code count")
snapshot_js = """
import fs from 'node:fs';
import {onlineSnapshotEvents,resolveOnline} from './server/canonical-source-adapters.mjs';
const [,asOf]=process.argv;
const data=JSON.parse(fs.readFileSync(0,'utf8'));
const view=onlineSnapshotEvents(data,{asOf});
console.log(JSON.stringify({books:view.books,excluded:view.excluded,eligible:resolveOnline(view,[],{asOf}).filter(q=>q.status==='available')}));
"""
def snapshot(data, label):
    proc = subprocess.run(["node", "--input-type=module", "-e", snapshot_js, "--", as_of.isoformat()],
                          input=json.dumps(data), check=True, text=True, stdout=subprocess.PIPE)
    resolved = json.loads(proc.stdout)
    rows = {}
    for quote in resolved.pop("eligible"):
        branch, _, code, _, _ = json.loads(quote["key"])
        if code in targets:
            rows.setdefault(code, []).append({"branch": branch, "agorot": quote["agorot"],
                                              "date": quote["date"], "evidence": quote["evidence"]})
    raw = {}
    book_scope = {}
    for book in data["stores"]:
        branch = "|".join(str(book[k]) for k in ("chainId","subChainId","storeId"))
        scope = book.get("pricebookScope", "unspecified")
        for rawcode, amount in book.get("prices", {}).items():
            code = rawcode.lstrip("0")
            if code in targets:
                raw.setdefault(code, []).append({"branch": branch, "scope": scope, "agorot": amount,
                                                "date": book.get("asOf")})
                book_scope.setdefault(scope,set()).add(code)
    info = {"rawOverlap":len(raw), "eligibleOverlap":len(rows),
            "exactLegacyBranchOverlap":sum(any(q["branch"] == ONLINE_ID for q in offers) for offers in rows.values()),
            "matchingAmountAtAnyEligibleBranch":sum(any(q["agorot"] == targets[c][0] for q in offers) for c,offers in rows.items()),
            "rawOverlapByScope":{scope:len(codes) for scope,codes in book_scope.items()}}
    print("SNAPSHOT", label, json.dumps(info))
    return {"summary":info, "raw":raw, "eligible":rows, **resolved}

snapshots = {name:snapshot(load(root / "dist/data/online-stores.json"), name)
             for name,root in (("PR29",base),("savedCandidate",candidate))}
archive_dir = base / "price-history/online-pricebooks"
for path in sorted(archive_dir.glob("*.json.gz")):
    with gzip.open(path,"rt",encoding="utf-8") as stream:
        archive=json.load(stream)
    data=archive["sourceData"]
    if archive["kind"] != "online" or archive["scope"] != "online-pricebooks" or archive["formatVersion"] != 1 or path.name != history_fingerprint(observations(data,"online",as_of+dt.timedelta(days=1)))+".json.gz":
        raise ValueError(f"Online archive failed verification: {path}")
    snapshots[path.name]=snapshot(data,path.name)

online=manifest["online"]
statutory={"capture":online["status"]}
if online["status"]=="captured":
    names=list(evidence.glob("PriceFull7290027600007-002-413-*.gz"))
    if len(names)!=1 or len(online["files"])!=1:
        raise ValueError("Unexpected number of saved online files")
    path=names[0]
    entry=online["files"][0]
    if path.name != entry["name"] or not re.fullmatch(r"PriceFull7290027600007-002-413-\d{8}-\d{6}\.gz",path.name):
        raise ValueError("Unexpected saved online filename")
    with path.open("rb") as f:
        if hashlib.file_digest(f,"sha256").hexdigest()!=entry["sha256"]:
            raise ValueError("Saved online file hash mismatch")
    prices,published=online_quotes(evidence,set(targets),offline=True)
    matching={code:amount for code,amount in prices.items() if amount==targets[code][0]==targets[code][1]}
    date_match=sum(published==index["dates"][targets[code][3]]==index["dates"][targets[code][4]] for code in matching)
    with gzip.open(path,"rb") as f:
        root=ElementTree.parse(f).getroot()
    statuses=Counter((x.findtext("ItemStatus") or "").strip() for x in root.iter("Item")
                     if (x.findtext("ItemCode") or "").lstrip("0") in matching)
    statutory.update({"file":path.name,"sha256":entry["sha256"],"published":published,
                      "withinFreshnessWindow":0<=(as_of-dt.date.fromisoformat(published)).days<30,
                      "qualifiedLegacyParser":len(prices),"matchingLegacyAmount":len(matching),
                      "matchingLegacyAmountAndDate":date_match,"matchingRowsByRawStatus":dict(statuses),
                      "prices":prices,"missing":sorted(set(targets)-set(prices))})
print("STATUTORY",json.dumps({k:v for k,v in statutory.items() if k not in ("prices","missing")}))
output.write_text(json.dumps({"targetCount":len(targets),"asOf":as_of.isoformat(),"snapshotEvidence":snapshots,
                              "statutoryEvidence":statutory},indent=2)+"\n")
