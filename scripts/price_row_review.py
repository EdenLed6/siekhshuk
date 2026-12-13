"""Isolate bad observations before validating and archiving a refreshed source."""
from collections import Counter
from datetime import date
from urllib.parse import parse_qs, urlsplit


def _valid_code(code):
    return isinstance(code, str) and code.isascii() and code.isdigit() and len(code) <= 14


def _date_error(stamp, today, previous=None):
    try:
        parsed = date.fromisoformat(stamp)
    except (TypeError, ValueError):
        return "invalid_date"
    if parsed.isoformat() != stamp or parsed > today:
        return "invalid_date"
    if previous and stamp < previous:
        return "date_regression"


def _amount_error(amount):
    if type(amount) is not int or not 0 < amount <= 2**53-1:
        return "invalid_price"


def _books(data, record=None):
    result = {}
    duplicates = set()
    for store in data["stores"]:
        if not isinstance(store,dict):
            if record is None:
                raise ValueError("Invalid prior store")
            record(None,None,"invalid_store",False)
            continue
        triple = [store.get(k) for k in ("chainId", "subChainId", "storeId")]
        key = str(store.get("id") or "").replace("/", "|")
        if all(part is not None and str(part) for part in triple):
            address = "|".join(map(str, triple))
            key = address if not key or key == address else None
        if not key or not isinstance(store.get("prices"), dict):
            if record is None:
                raise ValueError("Invalid prior pricebook")
            record(key,None,"invalid_store",False)
            continue
        if key in result:
            duplicates.add(key)
        result[key] = store
    for key in duplicates:
        if record is None:
            raise ValueError("Duplicate prior pricebook")
        record(key,None,"duplicate_store",False)
        del result[key]
    return result


def _review_books(prior, candidate, kind, today, blocked, record, failures):
    old, books = _books(prior), _books(candidate, record)
    for sid, reason in failures.items():
        if sid in old:
            books[sid] = old[sid]
        else:
            books.pop(sid, None)
        record(sid, None, reason, sid in old, old.get(sid, {}).get("asOf"))
    last_offers = []
    def keep_book(sid, keys):
        # The date and source apply to the entire book. Never relabel an old
        # amount with a new date, or restore a code missing from this export.
        previous = old.get(sid)
        if not previous or not keys & previous["prices"].keys():
            books.pop(sid, None)
            return False
        prices = {k:v for k,v in previous["prices"].items() if k in keys}
        books[sid] = {**previous, "prices":prices}
        return True

    for sid, store in list(books.items()):
        if sid in failures:
            continue
        previous = old.get(sid, {})
        prices = store["prices"]
        keys = set(prices)
        stamp = store.get("asOf")
        source_fields = ("sourceUrl",) if kind == "catalog" else ("priceSourceUrl", "pricebookScope")
        same_source = all(previous.get(k) == store.get(k) for k in source_fields)
        issue = "disputed_branch" if sid in blocked else _date_error(stamp, today, previous.get("asOf"))
        if issue:
            kept = keep_book(sid, keys)
            record(sid, None, issue, kept, previous.get("asOf"), stamp)
            continue
        for code in sorted(keys):
            issue = _amount_error(prices[code]) if _valid_code(code) else "invalid_code"
            if not issue:
                continue
            del prices[code]
            known = code in previous.get("prices", {})
            retained = known and previous["asOf"] == stamp and same_source
            if retained:
                prices[code] = previous["prices"][code]
            entry = record(sid, code, issue, retained, previous.get("asOf"), stamp)
            if known and not retained:
                last_offers.append((sid, code, keys, entry))

    # Prefer other current offers. Fall back to a dated book only to prevent
    # the loss of a barcode's last known observation.
    counts = Counter(k for store in books.values() for k in store["prices"])
    for sid, code, keys, entry in last_offers:
        if not counts[code]:
            counts.subtract(books[sid]["prices"].keys())
            keep_book(sid, keys)
            counts.update(books[sid]["prices"].keys())
            entry["action"] = "retained_book"
    candidate["stores"] = list(books.values())
    if kind == "catalog" and books:
        dates = [store["asOf"] for store in books.values()]
        candidate.update(asOf=max(dates), oldestAsOf=min(dates))


def _review_national(prior, candidate, today, blocked, record):
    codes, dates = candidate["codes"], candidate["dates"]
    if not all(map(_valid_code, codes)) or len({c.lstrip("0") for c in codes}) != len(codes):
        raise ValueError("Ambiguous barcode dictionary")
    for sid, values in candidate["stores"].items():
        if len(values) % 3:
            raise ValueError("Incomplete packed price record")
        old = prior["stores"].get(sid, [])
        previous = {prior["codes"][i]:(amount,prior["dates"][di])
                    for i,amount,di in zip(old[::3],old[1::3],old[2::3])}
        counts = Counter(i for i in values[::3] if type(i) is int)
        accepted = []
        for index, amount, di in zip(values[::3],values[1::3],values[2::3]):
            if type(index) is not int or not 0 <= index < len(codes):
                record(sid, None, "invalid_code_index", False)
                continue
            code = codes[index]
            stamp = dates[di] if type(di) is int and 0 <= di < len(dates) else None
            before = previous.get(code, (None,None))
            if counts[index] == 0:
                continue
            if counts[index] > 1:
                issue = "duplicate_observation"
                counts[index] = 0
            elif sid in blocked:
                issue = "disputed_branch"
            else:
                issue = _date_error(stamp, today, before[1]) or _amount_error(amount)
            if issue:
                record(sid, code, issue, code in previous, before[1], stamp)
                if code not in previous:
                    continue
                amount, stamp = before
                if stamp not in dates:
                    dates.append(stamp)
                di = dates.index(stamp)
            accepted.extend((index,amount,di))
        candidate["stores"][sid] = accepted


def _produce_error(item, sid, code, window, aliases, today, before=None):
    if not isinstance(item, dict) or not code.startswith("produce:"):
        return "invalid_produce"
    stamp, raw = item.get("date"), item.get("code")
    issue = _date_error(stamp, today, before) or _amount_error(item.get("agorot"))
    if issue:
        return issue
    if window and not window["from"] <= stamp <= window["through"]:
        return "outside_freshness"
    chain = sid.split("|")[0]
    if not isinstance(raw,str) or not raw.isdigit() or (
            aliases is not None and raw not in aliases.get(code,{}).get(chain,[])):
        return "unknown_alias"
    url = item.get("sourceUrl")
    if not isinstance(url,str) or not url.startswith("https://"):
        return "missing_source"
    try:
        source = urlsplit(url)
    except ValueError:
        return "invalid_source"
    if not source.hostname:
        return "invalid_source"
    if source.hostname == "www.over.org.il":
        query = parse_qs(source.query)
        identity = [query.get(k) for k in ("chain","sub_chain_id","store_id","item_code","date")]
        if identity != [[v] for v in [*sid.split("|"),raw,stamp]]:
            return "source_mismatch"
    if source.hostname == "prices.shufersal.co.il":
        if chain != "shufersal:shufersal" or parse_qs(source.query).get("storeId") != [sid.split("|")[-1]]:
            return "source_mismatch"


def _review_produce(prior, candidate, today, blocked, aliases, record, failures):
    for sid, rows in candidate["stores"].items():
        for code, item in list(rows.items()):
            if sid.split("|")[0] + "|" + code in failures:
                continue  # Discard the entire failed batch in _restore_failed_items.
            previous = prior["stores"].get(sid, {}).get(code)
            before = previous.get("date") if previous else None
            scope = (sid, code, candidate.get("freshness"), aliases, today)
            issue = "disputed_branch" if sid in blocked else _produce_error(item, *scope, before)
            if not issue:
                continue
            retain = previous is not None and not _produce_error(previous, *scope)
            record(sid, code, issue, retain, before, item.get("date") if isinstance(item,dict) else None)
            if retain:
                rows[code] = previous.copy()
            else:
                del rows[code]


def _restore_failed_items(prior, candidate, kind, failures, today, aliases, record):
    if not failures:
        return
    if kind == "national":
        if not prior.get("sourceUrl") or prior["sourceUrl"] != candidate.get("sourceUrl"):
            raise ValueError("Cannot reuse prices from a different source")
        codes, dates = candidate["codes"], candidate["dates"]
        if not failures.keys() <= set(codes):
            raise ValueError("Unknown failed barcode")
        for sid, values in candidate["stores"].items():
            if any(codes[i] in failures for i in values[::3]):
                raise ValueError("Partial barcode response in candidate")
        for sid, values in prior["stores"].items():
            for i, price, di in zip(values[::3],values[1::3],values[2::3]):
                code = prior["codes"][i]
                if code not in failures:
                    continue
                stamp = prior["dates"][di]
                if stamp not in dates:
                    dates.append(stamp)
                candidate["stores"].setdefault(sid, []).extend((codes.index(code), price, dates.index(stamp)))
                record(sid, code, failures[code], True, stamp)
    elif kind == "produce":
        if not aliases or not candidate.get("freshness"):
            raise ValueError("Missing evidence for produce recovery")
        for sid in prior["stores"].keys() | candidate["stores"].keys():
            old = prior["stores"].get(sid, {})
            rows = candidate["stores"].get(sid, {})
            for code in old.keys() | rows.keys():
                reason = failures.get(sid.split("|")[0] + "|" + code)
                if not reason:
                    continue
                rows.pop(code, None)
                before = old.get(code)
                keep = before is not None and not _produce_error(before, sid, code, candidate["freshness"], aliases, today)
                if keep:
                    candidate["stores"].setdefault(sid, {})[code] = before.copy()
                record(sid, code, reason, keep, before.get("date") if before else None)


def _identities(data, kind):
    if kind == "national":
        return {(sid,data["codes"][i]) for sid,values in data["stores"].items() for i in values[::3]}
    if kind == "produce":
        return {(sid,code) for sid,items in data["stores"].items() for code in items}
    return {(sid,code) for sid,store in _books(data).items() for code in store["prices"]}


def review_price_rows(prior, candidate, kind, today, *, produce_aliases=None, blocked_stores=frozenset(), failed_books=None):
    """Modify the candidate only. Call observations() and validate() afterwards."""
    issues = []
    def record(sid, code, reason, keep, before=None, stamp=None):
        item = {"store":sid, "code":code, "reason":reason, "action":"retained" if keep else "omitted",
                "previous":before, "candidate":stamp if isinstance(stamp,str) else None}
        issues.append(item)
        return item

    if kind in ("catalog","online"):
        _review_books(prior, candidate, kind, today, blocked_stores if kind=="catalog" else (), record, failed_books or {})
    elif kind == "national":
        _review_national(prior, candidate, today, blocked_stores, record)
    elif kind == "produce":
        _review_produce(prior, candidate, today, blocked_stores, produce_aliases, record, failed_books or {})
    else:
        return []
    if kind in ("national", "produce"):
        _restore_failed_items(prior, candidate, kind, failed_books, today, produce_aliases, record)
    retained = [r for r in issues if r["action"]!="omitted"]
    if retained:
        old = _identities(prior,kind)
        books = {r["store"] for r in retained if r["code"] is None or r["action"]=="retained_book"}
        held = {(r["store"],r["code"]) for r in retained}
        fresh = {k for k in _identities(candidate,kind) & old if k not in held and k[0] not in books}
        # A store-level timestamp affects the entire book. A single such
        # failure is isolated only if every other prior identity is present.
        one_book = len(books) == 1 and all(sid in books for sid, _ in old - fresh)
        if not fresh or (not one_book and len(old)-len(fresh) > max(1,len(old)//5)):
            raise ValueError("Insufficient valid observations before retention")
    return issues
