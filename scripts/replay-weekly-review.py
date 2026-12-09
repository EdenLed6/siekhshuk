"""Offline per-chain canonical replay; bounded and never a coverage approval."""
import argparse
import hashlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path
from weekly_replay_partitions import partition_weekly, MAX_INPUT_BYTES

ROOT=Path(__file__).resolve().parents[1]

def digest(path):
    h=hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda:f.read(1024*1024),b""):
            h.update(block)
    return h.hexdigest()

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('evidence',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--chain',help='Replay only one captured chain; never claims complete coverage')
    args=parser.parse_args()
    evidence,output=args.evidence,args.output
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
        if args.chain and chain["chain"]!=args.chain:continue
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
                def replay_file(path):
                    result=subprocess.run(["node","--max-old-space-size=4096",str(ROOT/"scripts/canonical-source-replay.mjs"),"--weekly",str(path)],
                        cwd=ROOT,check=True,timeout=120,capture_output=True,text=True)
                    return json.loads(result.stdout)
                if raw.stat().st_size<=MAX_INPUT_BYTES:
                    data=replay_file(raw)
                    row.update(replay="completed",weeklyRows=data["weeklyRows"],physical=data["physical"],rangeCount=data["rangeCount"])
                else:
                    partitions=partition_weekly(raw,Path(d)/"partitions")
                    totals={"identities":0,"available":0,"notAvailable":0}
                    states={}
                    details=[]
                    for path,count in partitions:
                        data=replay_file(path)
                        if data["weeklyRows"]!=count:
                            raise ValueError("Canonical replay row count mismatch")
                        weekly=data["physical"]["byView"].get("weekly",{})
                        for key in totals:totals[key]+=weekly.get(key,0)
                        breakdown=data["physical"]["byViewStatus"].get("weekly",{})
                        if sum(breakdown.values())!=weekly.get("identities",0) or breakdown.get("available",0)!=weekly.get("available",0):
                            raise ValueError("Weekly status breakdown mismatch")
                        for status,count in breakdown.items():states[status]=states.get(status,0)+count
                        details.append({"partition":path.stem,"weeklyRows":count,"weekly":weekly,
                            "physical":data["physical"],"rangeCount":data["rangeCount"]})
                    if totals["available"]+totals["notAvailable"]!=totals["identities"]:
                        raise ValueError("Canonical weekly outcome count mismatch")
                    row.update(replay="completed",weeklyRows=sum(count for _,count in partitions),
                        weeklyIdentities=totals,weeklyResolvedStatuses=states,partitions=details,
                        note="Branch-disjoint weekly identities only; repeated physical baselines and range counts are not additive.")
        except (ValueError,KeyError,OSError,subprocess.SubprocessError) as e:
            row.update(replay="failed",reason=type(e).__name__)
            if isinstance(e,subprocess.CalledProcessError):
                row["error"]=(e.stderr or "")[-1500:]
        save()
    captured={c["chain"] for c in manifest["chains"] if c["status"]=="captured"}
    completed={c["chain"] for c in report["chains"] if c.get("replay")=="completed"}
    report["allCapturedChainsReplayed"]=bool(captured) and captured==completed
    save()
if __name__=="__main__":
    main()
