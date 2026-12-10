from collections import Counter
import json
from pathlib import Path
import sys

source,out=map(Path,sys.argv[1:])
report=json.loads(source.read_text())
result={}
for chain,data in report["chains"].items():
    subchains=Counter()
    unresolved={}
    for branch,details in data["branches"].items():
        same_number={row["id"]:row for row in details["currentSameChainAndStoreNumber"]}
        physical={key for key,row in same_number.items() if row["status"]=="physical"}
        if not physical:
            unresolved[branch]={key:{"name":row["name"],"status":row["status"]} for key,row in same_number.items()}
        else:
            candidates={key.split("|")[1] for key in physical}
            subchains[(branch.split("|")[1],",".join(sorted(candidates)))]+=1
    result[chain]={"subchainPairs":[[a,b,n] for (a,b),n in sorted(subchains.items())],
                   "withoutSameNumberPhysical":unresolved}
    print("MAPPING_GAPS",chain,json.dumps(result[chain],ensure_ascii=False))
out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n")
