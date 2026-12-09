"""Copy only reviewed candidate inputs to a diagnostic artifact, not a deployment."""
import json
import os
from pathlib import Path
import shutil
import sys

ROOT = Path(__file__).resolve().parents[1]
FILES = ("dist/data/catalog.json", "dist/data/branch-prices.json",
         "server/retailer-pricebooks.json", "server/produce-observations.json",
         "server/produce-aliases.json", "dist/data/produce.json", "dist/data/branches.json",
         "dist/data/assortment.json", "dist/data/featured-labels.json",
         "dist/data/price-ranges.json", "dist/data/price-refresh-status.json")

def main():
    dest=Path(sys.argv[1]).resolve()
    if dest==ROOT or ROOT in dest.parents:
        raise ValueError("Review artifact must remain outside repository")
    report=json.loads((ROOT/"dist/data/price-refresh-status.json").read_text())
    expected=os.environ["GITHUB_RUN_ID"]+"-"+os.environ["GITHUB_RUN_ATTEMPT"]
    if report["runId"]!=expected or report["fullRefresh"] is not True:
        raise ValueError("Not a fresh full candidate from this run")
    dest.mkdir(parents=True,exist_ok=False)
    for rel in FILES:
        target=dest/rel
        target.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(ROOT/rel,target)
    # Do not expose checkout records or raw delivery-area evidence in artifacts.
    online=json.loads((ROOT/"dist/data/online-stores.json").read_text())
    keys=("id","chainId","subChainId","storeId","chain","name","pricebookScope","asOf","priceSourceUrl","prices","cities","coverageByCity","coverageUrl")
    safe={"stores":[{k:s[k] for k in keys if k in s} for s in online["stores"]
                    if s.get("pricebookScope") in {"delivery","venue","fulfillment","reference"}]}
    (dest/"dist/data/online-stores.json").write_text(json.dumps(safe,ensure_ascii=False),encoding="utf-8")
    (dest/"REVIEW-NOT-PUBLISHED.json").write_text(json.dumps({
        "runId":expected,"retained":[s["source"] for s in report["sources"] if s["status"]=="retained"],
        "status":"candidate-only","online":"statutory pricebook projection; excludes checkout and delivery-area evidence"
    },ensure_ascii=False,indent=2),encoding="utf-8")
if __name__=="__main__":
    main()
