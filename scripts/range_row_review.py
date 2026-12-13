"""Quarantine packaged estimates by barcode. Produce requires one coherent archive."""
from datetime import date, timedelta


def _decode(data, row, today):
    if not isinstance(row, list) or len(row) != 8 or any(type(n) is not int for n in row):
        raise ValueError("invalid_row")
    low, high, count, first, last, chains, a, b = row
    if not (0 < low <= high and count >= chains > 0):
        raise ValueError("invalid_values")
    dates, stores = data["dates"], data["stores"]
    if min(first,last,a,b) < 0 or max(first,last) >= len(dates) or max(a,b) >= len(stores):
        raise ValueError("invalid_index")
    start, end = dates[first], dates[last]
    try:
        oldest, latest = date.fromisoformat(start), date.fromisoformat(end)
    except (ValueError, TypeError):
        raise ValueError("invalid_date") from None
    if (oldest.isoformat()!=start or latest.isoformat()!=end or
            not today - timedelta(days=29) <= oldest <= latest <= today):
        raise ValueError("invalid_window")
    left, right = stores[a], stores[b]
    if not all(isinstance(s,str) and s for s in (left,right)):
        raise ValueError("invalid_store")
    online = data.get("onlineStoreId") in (left,right)
    if online and (left != right or count != 1 or not data.get("onlineSourceUrl")):
        raise ValueError("invalid_online_source")
    if (count == 1 and (low != high or start != end or left != right)) or (low != high and left == right):
        raise ValueError("inconsistent_endpoints")
    return online, start, end, left, right


def review_ranges(prior, candidate, today):
    """Repair individual bad records only after checking independent usable coverage."""
    rows, old = candidate["rows"], prior["rows"]
    stores = {sid:i for i,sid in enumerate(candidate["stores"])}
    if len(stores) != len(candidate["stores"]):
        raise ValueError("Ambiguous range store index")
    rejected, switched = {}, set()
    for code,row in rows.items():
        if code.startswith("produce:"):
            continue
        try:
            if not code.isascii() or not code.isdigit():
                raise ValueError("invalid_barcode")
            online, _, end, _, _ = _decode(candidate,row,today)
            if code in old:
                previous = old[code]
                old_online = prior["stores"][previous[6]] == prior.get("onlineStoreId")
                if online != old_online:
                    switched.add(code)
                elif end < prior["dates"][previous[4]]:
                    raise ValueError("date_regressed")
        except ValueError as exc:
            rejected[code] = str(exc)
    if not rejected:
        return []

    valid = rows.keys() - rejected.keys()
    baseline = prior.get("coverage",{}).get("observations",0)
    coverage = candidate["coverage"]
    usable = sum(rows[k][2] for k in valid)
    if (len((valid & old.keys()) - switched) * 5 < len(old) * 4 or
            min(usable,coverage.get("observations",0)) * 5 < baseline * 4):
        raise ValueError("Insufficient usable range coverage before retention")

    issues = []
    for code,reason in rejected.items():
        rejected_row = rows.pop(code)
        issue = {"code":code, "reason":reason, "action":"omitted"}
        if reason == "date_regressed":
            issue.update(previous=prior["dates"][old[code][4]], candidate=candidate["dates"][rejected_row[4]])
        issues.append(issue)
        if code not in old or not code.isascii() or not code.isdigit():
            continue
        try:
            online, start, end, left, right = _decode(prior,old[code],today)
        except ValueError:
            continue
        if left not in stores or right not in stores:
            continue
        if online != (candidate.get("onlineStoreId") in (left,right)):
            continue
        if online and prior["onlineSourceUrl"] != candidate.get("onlineSourceUrl"):
            continue
        dates = candidate["dates"]
        for stamp in (start,end):
            if stamp not in dates:
                dates.append(stamp)
        low,high,count,_,_,chains = old[code][:6]
        rows[code] = [low,high,count,dates.index(start),dates.index(end),chains,stores[left],stores[right]]
        issue.update(action="retained", previous=end)

    packages = [row for code,row in rows.items() if not code.startswith("produce:")]
    online = sum(candidate["stores"][row[6]] == candidate.get("onlineStoreId") for row in packages)
    # Aggregate rows only carry endpoint IDs, so unique branch totals cannot be rebuilt.
    if "branches" in coverage:
        coverage["candidateBranches"] = coverage.pop("branches")
    coverage.update(pricedPackages=len(packages), pricedProduce=len(rows)-len(packages),
                    observations=sum(row[2] for row in rows.values()),
                    onlineOnlyPrices=online, physicalPackageRanges=len(packages)-online)
    return issues
