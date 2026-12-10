"""Explain date-span and endpoint mismatches from the same offline replay."""
import csv
import gzip
import json
import sys
from collections import Counter
from datetime import date
from pathlib import Path

evidence, review, prior = map(Path, sys.argv[1:])
checked = json.loads((review / "recovered-range-parity.json").read_text())
if checked != json.loads(prior.read_text()):
    raise ValueError("Prior parity output did not reproduce exactly")
quotes = json.loads((review.parent / "drill-quotes.json").read_text())
manifest = json.loads((evidence / "manifest.json").read_text())
capture = {row["chain"]: row["status"] for row in manifest["chains"]}
datasets = {row["chain"]: row["dataset_id"] for row in json.loads((evidence / "chains.json").read_text())["chains"]}
directory = {row["id"]: row["status"] for row in json.loads(Path("dist/data/branches.json").read_text())["stores"]}

date_counts = Counter()
date_details = {}
endpoint_details = {}
pending = {}
for code, branch_quotes in quotes.items():
    row = checked["rows"][code]
    lo, hi, _, old_first, old_last, _, min_branch, max_branch = row["legacy"]
    if row["matches"]["allRequested"]:
        _, _, _, new_first, new_last, _ = row["replay"]
        first_days = (date.fromisoformat(new_first) - date.fromisoformat(old_first)).days
        last_days = (date.fromisoformat(new_last) - date.fromisoformat(old_last)).days
        describe = lambda days: "later" if days > 0 else "earlier" if days < 0 else "same"
        date_counts[f"first-{describe(first_days)}"] += 1
        date_counts[f"last-{describe(last_days)}"] += 1
        date_counts["all-replay-after-legacy-span"] += int(new_first > old_last)
        date_counts["old-start-present-in-replay"] += any(q[1] == old_first for q in branch_quotes.values())
        date_details[code] = {"legacy": [old_first, old_last], "replay": [new_first, new_last],
                              "shiftDays": [first_days, last_days],
                              "replayedPublicationDates": sorted({q[1] for q in branch_quotes.values()})}
        continue
    endpoints = []
    for role, branch, amount in (("min", min_branch, lo), ("max", max_branch, hi)):
        if row["matches"][role + "Source"]:
            continue
        chain, subchain, store = branch.split("|")
        alternatives = sorted(b for b, q in branch_quotes.items() if q[0] == amount and q[2])
        endpoint = {"role": role, "branch": branch, "legacyAgorot": amount,
                    "selectedQuote": branch_quotes.get(branch), "alternateVerifiedBranches": alternatives,
                    "feedCapture": capture.get(chain, "not-in-manifest"),
                    "directoryStatus": directory.get(branch, "not-in-directory"), "rawPriceRows": []}
        endpoints.append(endpoint)
        if capture.get(chain) == "captured":
            pending.setdefault(chain, {}).setdefault((subchain, store, code), []).append(endpoint)
    endpoint_details[code] = endpoints

for chain, requests in pending.items():
    path = evidence / f"{datasets[chain]}-מחירים.csv.gz"
    with gzip.open(path, "rt", encoding="utf-8-sig", newline="") as source:
        for row in csv.DictReader(source):
            key = (row["sub_chain_id"], row["store_id"], row["item_code"].lstrip("0"))
            for endpoint in requests.get(key, ()):
                endpoint["rawPriceRows"].append({k: row.get(k) for k in
                                                   ("item_price", "item_status", "last_seen_date")})

endpoint_counts = Counter()
for endpoints in endpoint_details.values():
    for endpoint in endpoints:
        selected = endpoint["selectedQuote"]
        if selected:
            reason = "different-eligible-price" if selected[0] != endpoint["legacyAgorot"] else "missing-weekly-proof"
        elif endpoint["feedCapture"] != "captured":
            reason = "feed-not-captured"
        elif endpoint["directoryStatus"] != "physical":
            reason = "branch-not-eligible"
        elif endpoint["rawPriceRows"]:
            reason = "raw-rows-no-eligible-quote"
        else:
            reason = "no-exact-branch-gtin-in-saved-export"
        endpoint["reason"] = reason
        endpoint_counts[reason] += 1
        endpoint_counts["has-alternate-verified-branch"] += bool(endpoint["alternateVerifiedBranches"])

if len(date_details) != 213 or len(endpoint_details) != 12:
    raise ValueError("Unexpected cohort sizes")
details = {"dates": date_details, "endpoints": endpoint_details,
           "dateCounts": date_counts, "endpointCounts": endpoint_counts}
(review / "cohort-drilldown.json").write_text(json.dumps(details, indent=2) + "\n")
print("DATE_COUNTS", json.dumps(date_counts))
print("DATE_SHIFT_BOUNDS", json.dumps([
    [min(x["shiftDays"][i] for x in date_details.values()), max(x["shiftDays"][i] for x in date_details.values())]
    for i in range(2)]))
print("ENDPOINT_COUNTS", json.dumps(endpoint_counts))
for code, endpoints in endpoint_details.items():
    for endpoint in endpoints:
        print("ENDPOINT", code, json.dumps(endpoint))
