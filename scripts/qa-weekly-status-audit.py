import json
from pathlib import Path
from collections import Counter
import sys

from audit_weekly_status import audit

class SavedDirectory:
    def __init__(self, path):
        self.path = path
    def read(self, filename):
        return (self.path / filename).read_bytes()
    def open(self, filename):
        return (self.path / filename).open("rb")

evidence, candidate, output = map(Path, sys.argv[1:])
marker = json.loads((candidate / "REVIEW-NOT-PUBLISHED.json").read_text())
if marker["runId"] != "48357662065-1" or marker["status"] != "candidate-only":
    raise ValueError("Unexpected saved candidate")
result = audit(SavedDirectory(evidence),SavedDirectory(candidate))
if result["asOf"] != "2026-12-09" or len(result["chains"]) != 17 or result["approved"] is not False:
    raise ValueError("Unexpected audit result scope")
totals = {}
for chain in result["chains"]:
    for name, status in chain["statuses"].items():
        totals.setdefault(name, Counter()).update(status)
print("STATUS_AUDIT_SUMMARY",json.dumps({"chains":len(result["chains"]),"asOf":result["asOf"],"statuses":totals}))
(output / "report.json").write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n")
