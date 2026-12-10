"""Read retailer identity metadata only. No price, store-price or checkout endpoints."""
import json
from pathlib import Path
import re
import sys
import urllib.error
import urllib.request

base,weekly,out=map(Path,sys.argv[1:])
load=lambda p:json.loads(p.read_text())
source="https://www.over.org.il/api/prices/chains"
identity=re.compile(r"(?<!\w)(?:bo{2,4}m|ב[וו]+ם)(?!\w)|514848209|(?:אמיר.{0,12}אלי|אלי.{0,12}אמיר).{0,5}להב|מחירים של פעם|(?:amir.{0,18}eli|eli.{0,18}amir).{0,8}lahav",re.I)
lahav=re.compile(r"להב|lahav",re.I)
def match(rows):
    return {"records":len(rows),
            "BOOOM":[r for r in rows if identity.search(json.dumps(r,ensure_ascii=False))],
            "otherLahav":[r for r in rows if lahav.search(json.dumps(r,ensure_ascii=False)) and not identity.search(json.dumps(r,ensure_ascii=False))]}
directory=load(base/"dist/data/branches.json")
branches=[{k:r.get(k) for k in ("id","chain","name","city","address","status")} for r in directory["stores"]]
saved_chains=load(weekly/"chains.json")["chains"]
result={"savedBranchDirectory":match(branches),"savedWeeklyRegistry":match(saved_chains)}
try:
    req=urllib.request.Request(source,headers={"Accept":"application/json","User-Agent":"SiekhShuk retailer metadata check"})
    with urllib.request.urlopen(req,timeout=20) as response:
        if response.geturl().rstrip("/")!=source:
            raise ValueError("Unexpected metadata destination")
        live=json.load(response)
    if not isinstance(live,dict) or not isinstance(live.get("chains"),list) or not live["chains"]:
        raise ValueError("Unexpected chain metadata response")
    keys=("chain","chain_id","name","chain_name","dataset_id","datasetId","source","account","stores","store_count")
    relevant=[{k:r[k] for k in keys if k in r and isinstance(r[k],(str,int))} for r in live["chains"]]
    if sum(bool(r) for r in relevant)!=len(relevant) or not any(r.get("dataset_id") or r.get("datasetId") for r in relevant):
        raise ValueError("Missing dataset metadata in chain response")
    result["OVERMetadata"]={"url":source,"status":"read",**match(relevant)}
except (urllib.error.URLError,TimeoutError,ValueError) as e:
    result["OVERMetadata"]={"url":source,"status":"unavailable","reason":str(e)}
out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
print("BOOOM_AUDIT",json.dumps(result,ensure_ascii=False))
