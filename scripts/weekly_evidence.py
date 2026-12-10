"""Bounded, offline retention of statutory weekly source files for migration QA.

Copies complete cached chain trios, not partial downloads or checkout data.
The manifest describes captured files, not approval of candidate prices.
"""
import hashlib
import json
import re
import shutil
from pathlib import Path

LIMIT = 256 * 1024 * 1024
TABLES = ("מוצרים", "כיסוי יומי", "מחירים")
ONLINE = re.compile(r"PriceFull7290027600007-002-413-\d{8}-\d{6}\.gz")
DATASET = re.compile(r"[A-Za-z0-9_-]+")

def capture_weekly(cache, output, chains, generated_on, limit=LIMIT):
    cache, output = Path(cache), Path(output)
    if limit < 0 or limit > LIMIT:
        raise ValueError("Invalid evidence budget")
    output.mkdir(parents=True, exist_ok=False)
    manifest = {"version":1, "generatedOn":generated_on, "purpose":"diagnostic-source-evidence",
                "limitBytes":limit, "copiedBytes":0, "chains":[], "online":None}
    # Only the fields required by the offline replay adapter are retained.
    clean = [{"chain":c["chain"],"dataset_id":c["dataset_id"]} for c in chains]
    (output/"chains.json").write_text(json.dumps({"chains":clean},ensure_ascii=False),encoding="utf-8")
    copied = {}
    def retain(files):
        size = sum(p.stat().st_size for p in files)
        if manifest["copiedBytes"] + size > limit:
            return {"status":"budget-exceeded","candidateBytes":size}
        entries = []
        for path in files:
            if path.name in copied:
                raise ValueError("Duplicate evidence filename")
            digest = hashlib.sha256()
            dest = output/path.name
            with path.open("rb") as source, dest.open("xb") as target:
                for block in iter(lambda:source.read(1024*1024),b""):
                    digest.update(block)
                    target.write(block)
            actual = dest.stat().st_size
            if actual != path.stat().st_size:
                raise ValueError("Evidence source changed during copy")
            manifest["copiedBytes"] += actual
            copied[path.name] = True
            entries.append({"name":path.name,"bytes":actual,"sha256":digest.hexdigest()})
        return {"status":"captured","files":entries}
    for chain in clean:
        dataset = chain["dataset_id"]
        if not isinstance(dataset,str) or not DATASET.fullmatch(dataset):
            raise ValueError("Invalid dataset identifier")
        trio = [cache/(dataset+"-"+t+".csv.gz") for t in TABLES]
        record = {"chain":chain["chain"]}
        if not all(p.is_file() and not p.is_symlink() for p in trio):
            record.update(status="missing-full-files", tables=[
                {"table": table, "status": (
                    "unsafe" if path.is_symlink() else
                    "complete-file-present" if path.is_file() else
                    "partial-file-present" if any(p.is_file() and not p.is_symlink() for p in (path.with_suffix(".part"), Path(str(path)+".part"))) else
                    "sample-file-present" if any(p.is_file() and not p.is_symlink()
                        for p in cache.glob(dataset+"-"+table+".*.sample.csv.gz")) else
                    "missing")}
                for table, path in zip(TABLES, trio)
            ])
        else:
            record.update(retain(trio))
        manifest["chains"].append(record)
    candidates = sorted((p for p in cache.iterdir() if ONLINE.fullmatch(p.name) and p.is_file() and not p.is_symlink()),reverse=True)
    manifest["online"] = retain(candidates[:1]) if candidates else {"status":"missing-full-file"}
    manifest["complete"] = all(c["status"]=="captured" for c in manifest["chains"]) and manifest["online"]["status"]=="captured"
    (output/"manifest.json").write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    return manifest
