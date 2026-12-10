from collections import Counter
from datetime import date
import json
from pathlib import Path
import sys

source,out=map(Path,sys.argv[1:])
report=json.loads(source.read_text())
as_of=date.fromisoformat(report["asOf"])
result={}
for chain,data in report["chains"].items():
    physical=set(data["PR29"]["physicalBranches"])
    counts=Counter()
    windows={}
    for branch,code,unit,amount,stamp,sources in data["archivedFacts"]:
        if branch not in physical:
            counts[unit+"OutsidePR29PhysicalDirectory"]+=1
            continue
        counts[unit+"AtKnownPhysicalBranch"]+=1
        counts[unit+"WithinDateWindow"]+=int(0<=(as_of-date.fromisoformat(stamp)).days<30)
        windows.setdefault(unit,set()).add(stamp)
    result[chain]={"counts":dict(counts),"publicationDates":{
        unit:[min(values),max(values)] for unit,values in windows.items()}}
    print("ARCHIVE_SCOPE",chain,json.dumps(result[chain]))
out.write_text(json.dumps(result,indent=2)+"\n")
