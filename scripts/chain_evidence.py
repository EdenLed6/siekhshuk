"""Report weekly branch identity and price parsing gaps without inferring availability."""
import json
import os
from pathlib import Path
from urllib.parse import quote


def audit_chain(chain, stores, dates, branch_prices, zero_status_rows, earliest, today):
    directory = os.environ.get("PRICE_DIAGNOSTICS")
    if not directory:
        return
    missing = set(stores).difference(dates)
    numbers = {number for _, number in dates}
    same_number = sum(number in numbers for _, number in missing)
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
        "missingPhysicalIds": ["|".join(key) for key in sorted(missing)],
        "zeroStatusRows": zero_status_rows,
        "positivePairs": positive,
    }
    root = Path(directory)
    root.mkdir(parents=True, exist_ok=True)
    key = quote(chain, safe="")
    dest = root / ("chain-evidence-" + key + ".json")
    dest.write_text(json.dumps(report, ensure_ascii=False) + "\n", encoding="utf-8")
    if not positive:
        print(f"::warning title=No parsed branch prices::{key} | {reason} | "
              f"{matched}/{len(stores)} exact branches | {same_number} number only | "
              f"{zero_status_rows} status zero rows", flush=True)
