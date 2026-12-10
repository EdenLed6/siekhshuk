"""Inspect tracked Git blobs for raw source exports without executing archive contents."""
from collections import Counter
from io import BytesIO
import json
from pathlib import Path, PurePosixPath
import subprocess
import sys
from zipfile import ZipFile

base,prior,output=map(Path,sys.argv[1:])
cohort=json.loads(prior.read_text())["chains"]
datasets={row["datasetId"]:key for key,row in cohort.items()}
if len(datasets)!=12:
    raise ValueError("Unexpected dataset cohort")
def git(*args):
    return subprocess.check_output(["git","-C",str(base),*args])
paths={}
for line in git("rev-list","--objects","--all","HEAD").decode("utf-8").splitlines():
    oid,sep,name=line.partition(" ")
    if sep:
        paths[oid]=name
archive_paths=[]
raw_paths=[]
matches=[]
nested=[]
skipped=[]
def matches_dataset(name):
    return next((chain for dataset,chain in datasets.items() if dataset in name),None)
def scan_zip(data,name,depth=0):
    with ZipFile(BytesIO(data)) as z:
        members=z.infolist()
        archive_paths.append({"path":name,"members":len(members)})
        for item in members:
            diskname=PurePosixPath(item.filename).name
            chain=matches_dataset(diskname)
            if chain:
                matches.append({"path":name+"!"+item.filename,"chain":chain})
            if diskname.lower().endswith((".zip",".7z",".tgz",".tar.gz")):
                if diskname.lower().endswith(".zip") and depth<2 and item.file_size<40*1024*1024:
                    scan_zip(z.read(item),name+"!"+item.filename,depth+1)
                else:
                    nested.append(name+"!"+item.filename)
for oid,name in paths.items():
    lower=name.lower()
    chain=matches_dataset(PurePosixPath(name).name)
    if chain:
        raw_paths.append({"path":name,"chain":chain})
    if not lower.endswith((".zip",".tar.gz",".tgz",".7z")):
        continue
    size=int(git("cat-file","-s",oid))
    if not lower.endswith(".zip") or size>128*1024*1024:
        skipped.append({"path":name,"size":size})
        continue
    scan_zip(git("cat-file","blob",oid),name)
summary={"trackedPaths":len(paths),"trackedDatasetMatches":raw_paths,"archivesInspected":archive_paths,
         "archiveDatasetMatches":matches,"unopenedNestedArchives":nested,"skipped":skipped}
output.write_text(json.dumps(summary,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
print("TRACKED_ARCHIVES",json.dumps(summary,ensure_ascii=False))
