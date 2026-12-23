"""Report weekly branch identity and price parsing gaps without inferring availability."""
import json
import hashlib
import os
import re
from pathlib import Path
from urllib.parse import quote


def _run():
    return os.environ.get("GITHUB_RUN_ID","") + "-" + os.environ.get("GITHUB_RUN_ATTEMPT","")


def _receipt(rows, stamp, run):
    if not isinstance(rows, list) or not rows or not re.fullmatch(r"[0-9]+-[0-9]+", run):
        return None
    names, datasets, chains = set(), set(), []
    for row in rows:
        if not isinstance(row, dict):
            return None
        name, dataset, stores = (row.get(k) for k in ("chain","dataset_id","stores"))
        if (not isinstance(name,str) or not re.fullmatch(r"[A-Za-z0-9_:-]+",name) or name in names
                or not isinstance(dataset,str) or not re.fullmatch(r"[A-Za-z0-9_-]+",dataset)
                or dataset in datasets or type(stores) is not int or stores < 0):
            return None
        names.add(name)
        datasets.add(dataset)
        chains.append(dict(chain=name,dataset_id=dataset,stores=stores))
    data = dict(chains=chains, date=stamp, run=run, source="https://www.over.org.il/api/prices/chains")
    data["sha256"] = hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()
    return data


def save_directory(rows, stamp):
    # Only the public export identifiers travel between jobs, never price observations.
    root = os.environ.get("PRICE_DIAGNOSTICS")
    if not root:
        return
    receipt = _receipt(rows, stamp, _run())
    if receipt:
        Path(root).mkdir(parents=True,exist_ok=True)
        path = Path(root)/"chain-directory.json"
        temp = path.with_suffix(".tmp")
        temp.write_text(json.dumps(receipt),encoding="utf-8")
        temp.replace(path)


def link_directory(report):
    root = os.environ.get("PRICE_DIAGNOSTICS")
    if not root or report["stage"]!="refresh" or "catalog-price-ranges" not in report["pendingWeekly"]:
        return
    path = Path(root)/"chain-directory.json"
    if path.is_file():
        data = json.loads(path.read_bytes())
        if data.get("run")==report["runId"]==_run():
            report["weeklyDirectory"] = data


def pending_directory(report, stamp):
    data = report.get("weeklyDirectory")
    if (isinstance(data,dict) and report.get("runId")==_run() and report.get("stage")=="refresh"
            and "catalog-price-ranges" in report.get("pendingWeekly",[])
            and _receipt(data.get("chains"),stamp,_run())==data):
        return {"chains":data["chains"]}
    return None


def audit_chain(chain, stores, dates, branch_prices, zero_status_rows, earliest, today, *, zero_pairs=None):
    directory = os.environ.get("PRICE_DIAGNOSTICS")
    if not directory:
        return
    missing = set(stores).difference(dates)
    # Alternate IDs are leads only. Prices and status counts still require the exact pair.
    by_number = {}
    pairs = (pair for pair in dates if all(isinstance(part, str) and part.isascii() and part.isdigit()
                                          for part in pair))
    for pair in sorted(pairs):
        stamp = dates[pair]
        by_number.setdefault(pair[1], []).append({
            "pair": "|".join(pair), "coverageDate": stamp, "inWindow": earliest <= stamp <= today,
        })
    candidates = {"|".join(key): by_number.get(key[1], []) for key in sorted(missing)}
    same_number = sum(bool(matches) for matches in candidates.values())
    matched = len(stores) - len(missing)
    dated = {key for key in stores if key in dates and earliest <= dates[key] <= today}
    # Count unique parsed branch and barcode pairs before ranking.
    positive = sum(1 for key in dated for amount in branch_prices.get(key, {}).values()
                   if amount is not None and amount > 0)
    if positive:
        reason = "parsed_prices"
    elif not matched:
        reason = "subchain_mismatch" if same_number else "no_matching_coverage"
    elif not dated:
        reason = "outside_date_window"
    elif zero_status_rows:
        reason = "no_price_with_zero_status_rows"
    else:
        reason = "no_qualifying_prices"
    report = {
        "chain": chain,
        "stage": "weekly_price_parsing",
        "reason": reason,
        "physicalBranches": len(stores),
        "coveragePairs": len(dates),
        "matchedBranches": matched,
        "datedBranches": len(dated),
        "sameNumberOnly": same_number,
        "missingPhysicalIds": list(candidates),
        "sameNumberCandidates": candidates,
        "zeroStatusRows": zero_status_rows,
        "positivePairs": positive,
    }
    if zero_pairs is not None:
        groups = [zero_pairs[key] for key in dated if zero_pairs.get(key)]
        report.update(inWindowZeroStatusPairs=sum(map(len, groups)),
                      inWindowZeroStatusBranches=len(groups),
                      inWindowZeroStatusBarcodes=len(set().union(*groups)))
    root = Path(directory)
    root.mkdir(parents=True, exist_ok=True)
    key = quote(chain, safe="")
    dest = root / ("chain-evidence-" + key + ".json")
    dest.write_text(json.dumps(report, ensure_ascii=False) + "\n", encoding="utf-8")
    if not positive:
        print(f"::warning title=No parsed branch prices::{key} | {reason} | "
              f"{matched}/{len(stores)} exact branches | {same_number} number only | "
              f"{zero_status_rows} status zero rows", flush=True)
