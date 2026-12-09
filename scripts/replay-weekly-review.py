"""Offline per-chain canonical replay; bounded and never a coverage approval."""
import hashlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]

def digest(path):
    h=hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda:f.read(1024*1024),b""):
            h.update(block)
    return h.hexdigest()

def main():
    evidence,output=map(Path,sys.argv[1:3])
    output.mkdir(parents=True,exist_ok=True)
    report={"status":"diagnostic-only","chains":[],"fullCoverageProven":False}
    dest=output/"weekly-replay-summary.json"
    def save():
        dest.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    manifest_file=evidence/"manifest.json"
    if not manifest_file.is_file():
        report["reason"]="no captured weekly manifest";save();return
    manifest=json.loads(manifest_file.read_text())
    report["manifestComplete"]=manifest["complete"]
    report["asOf"]=manifest["generatedOn"]
    save()
    for chain in manifest["chains"]:
        row={"chain":chain["chain"],"capture":chain["status"]}
        report["chains"].append(row)
        if chain["status"]!="captured":
            row["replay"]="skipped";save();continue
        try:
            for entry in chain["files"]:
                name=entry["name"]
                if Path(name).name!=name or digest(evidence/name)!=entry["sha256"]:
                    raise ValueError("Evidence hash mismatch")
            with tempfile.TemporaryDirectory() as d:
                raw=Path(d)/"events.ndjson"
                subprocess.run([sys.executable,str(ROOT/"scripts/export-weekly-shadow.py"),
                    "--cache",str(evidence),"--chains-json",str(evidence/"chains.json"),
                    "--chain",chain["chain"],"--as-of",manifest["generatedOn"],"--output",str(raw)],
                    cwd=ROOT,check=True,timeout=120,capture_output=True,text=True)
                # Never materialize an unbounded NDJSON input in the Node process.
                if raw.stat().st_size>384*1024*1024:
                    row["replay"]="input-over-memory-budget";save();continue
                result=subprocess.run(["node","--max-old-space-size=4096",str(ROOT/"scripts/canonical-source-replay.mjs"),"--weekly",str(raw)],
                    cwd=ROOT,check=True,timeout=120,capture_output=True,text=True)
                data=json.loads(result.stdout)
                row.update(replay="completed",weeklyRows=data["weeklyRows"],physical=data["physical"],rangeCount=data["rangeCount"])
        except (ValueError,KeyError,OSError,subprocess.SubprocessError) as e:
            row.update(replay="failed",reason=type(e).__name__)
            if isinstance(e,subprocess.CalledProcessError):
                row["error"]=(e.stderr or "")[-1500:]
        save()
    report["allCapturedChainsReplayed"]=all(c.get("replay")=="completed" for c in report["chains"])
    save()
if __name__=="__main__":
    main()
