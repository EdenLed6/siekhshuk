"""Find retained raw table exports. GitHub reads only; no supplier requests."""
from collections import Counter
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import subprocess
import sys
import tempfile
from zipfile import ZipFile, BadZipFile

from weekly_evidence import TABLES, DATASET

baseline, output = map(Path, sys.argv[1:])
repo = os.environ["GITHUB_REPOSITORY"]
original = 16314213020
DATE = "2026-12-09"

def api(path):
    cmd = ["gh", "api", "--paginate", "--slurp", path]
    return json.loads(subprocess.check_output(cmd))

def fetch(artifact, path):
    with path.open("wb") as stream:
        subprocess.run(["gh", "api", f"repos/{repo}/actions/artifacts/{artifact}/zip"],
                       stdout=stream, check=True, timeout=180)

def find_json(z, basename):
    entries = [x for x in z.namelist() if PurePosixPath(x).name == basename]
    return json.loads(z.read(entries[0])) if len(entries) == 1 else None

def tracking(paths):
    cmd = ["git","-C",str(baseline),"log","--format=","--name-only","HEAD","--",*paths]
    return sorted(set(subprocess.check_output(cmd,text=True).splitlines())-{""})

all_artifacts = [a for page in api(f"repos/{repo}/actions/artifacts?per_page=100") for a in page["artifacts"]]
entries = {a["id"]:a for a in all_artifacts}
if original not in entries or entries[original]["expired"]:
    raise ValueError("Original saved artifact is unavailable")
caches = [c for page in api(f"repos/{repo}/actions/caches?per_page=100") for c in page["actions_caches"]]
scanned=[]
skipped=[]
with tempfile.TemporaryDirectory() as temp:
    path=Path(temp)/"archive.zip"
    fetch(original,path)
    with ZipFile(path) as z:
        manifest=find_json(z,"manifest.json")
        dataset_index=find_json(z,"chains.json")
        if not manifest or manifest["generatedOn"]!=DATE or len(manifest["chains"])!=29 or not dataset_index:
            raise ValueError("Unexpected original manifest")
        datasets={c["chain"]:c["dataset_id"] for c in dataset_index["chains"]}
        missing=[r for r in manifest["chains"] if r["status"]!="captured"]
        if len(missing)!=12 or any(not DATASET.fullmatch(datasets[r["chain"]]) for r in missing):
            raise ValueError("Unexpected missing cohorts")
    target={}
    chains={}
    for row in missing:
        key=row["chain"]
        dataset=datasets[key]
        chains[key]={"datasetId":dataset,"originalStatus":row["status"],"cacheAtRetention":row.get("tables",[]),
                     "expected":{t:f"{dataset}-{t}.csv.gz" for t in TABLES},"found":[]}
        for table, name in chains[key]["expected"].items():
            target[name]=(key,table)
    total_bytes=0
    limit=768*1024*1024
    for a in sorted(all_artifacts,key=lambda x:(x["id"]!=original,x["size_in_bytes"])):
        if a["expired"]:
            continue
        ident=a["id"]
        if total_bytes + a["size_in_bytes"] > limit:
            skipped.append({"id":ident,"name":a["name"],"reason":"runner download budget"})
            continue
        try:
            if ident!=original:
                fetch(ident,path)
            total_bytes+=a["size_in_bytes"]
            with ZipFile(path) as z:
                members=z.infolist()
                names=[PurePosixPath(x.filename).name for x in members]
                record={"id":ident,"name":a["name"],"memberCount":len(names),"nestedArchives":[],
                        "rawTargets":[]}
                candidates=[(n,x) for n,x in zip(names,members) if n in target or n.endswith(".csv.gz") or ".sample.csv.gz" in n]
                own_manifest=find_json(z,"manifest.json") if candidates else None
                if not isinstance(own_manifest,dict):own_manifest={}
                certificates={f["name"]:(c["chain"],f["sha256"],f["bytes"])
                              for c in own_manifest.get("chains",[]) if isinstance(c,dict) and c.get("status")=="captured"
                              for f in c.get("files",[])}
                for n,x in candidates:
                    if n in target:
                        key,table=target[n]
                        unique=names.count(n)==1
                        with z.open(x) as src:
                            digest=hashlib.file_digest(src,"sha256").hexdigest()
                        verified=(unique and certificates.get(n)==(key,digest,x.file_size))
                        hit={"artifact":ident,"table":table,"filename":n,"hashVerified":verified,
                             "captureDate":own_manifest.get("generatedOn"),"sha256":digest}
                        record["rawTargets"].append(hit)
                        chains[key]["found"].append(hit)
                record["nestedArchives"]=[n for n in names if n.lower().endswith((".zip",".tar",".tgz",".7z",".tar.gz"))]
                scanned.append(record)
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired, BadZipFile) as exc:
            skipped.append({"id":ident,"name":a["name"],"reason":type(exc).__name__})

tracked=tracking(["*.csv","*.csv.gz","*.zip","*.tar.gz","*.tgz","*.7z"])
tracked_raw=[n for n in tracked if PurePosixPath(n).name in target]
for key,row in chains.items():
    day_files={x["table"] for x in row["found"] if x["hashVerified"] and x["captureDate"]==DATE}
    row["verifiedSameDateTables"]=sorted(day_files)
    row["stillMissing"]=sorted(set(TABLES)-day_files)
    print("CHAIN_INVENTORY",key,json.dumps(row,ensure_ascii=False))
summary={"date":DATE,"chains":len(chains),
         "completeRecovered":sum(not x["stillMissing"] for x in chains.values()),
         "verifiedRecoveredTables":sum(len(x["verifiedSameDateTables"]) for x in chains.values()),
         "rawTrackedMatches":tracked_raw,"trackedArchivePaths":tracked,
         "artifactCount":len(all_artifacts),"expiredArtifacts":sum(a["expired"] for a in all_artifacts),
         "scannedArtifacts":len(scanned),"skipped":skipped,
         "nestedArchiveCount":sum(len(a["nestedArchives"]) for a in scanned),
         "cacheKeys":[c["key"] for c in caches],"bytesDownloaded":total_bytes}
print("INVENTORY_SUMMARY",json.dumps(summary,ensure_ascii=False))
output.write_text(json.dumps({"summary":summary,"chains":chains,"artifacts":scanned},ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
