"""Build the immutable fallback catalog with public observations. Python 3.10+."""
import argparse
import csv
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from threading import Lock
from datetime import date, datetime, timezone
from decimal import Decimal
import hashlib
from http.client import IncompleteRead
import json
from pathlib import Path
import re
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, quote
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo
from chain_evidence import save_directory

BASE = "https://www.over.org.il/api/prices/"
GIS = "https://gisn.tel-aviv.gov.il/ArcGIS/rest/services/IView2MapHeb/MapServer/33/query"
ROOT = Path(__file__).resolve().parent.parent
CITIES = {"תל אביב": (5000, "תל אביב-יפו"), "רמת גן": (8600, "רמת גן"),
          "גבעתיים": (6300, "גבעתיים"), "חיפה": (4000, "חיפה"),
          "ירושלים": (3000, "ירושלים"), "באר שבע": (9000, "באר שבע")}
CHAINS = {"shufersal:shufersal": "שופרסל", "cerberus:ramilevi": "רמי לוי",
          "laib:victory": "ויקטורי", "carrefour:carrefour": "קרפור",
          "cerberus:osherad": "אושר עד", "cerberus:tivtaam": "טיב טעם",
          "cerberus:doralon": "AM:PM", "cerberus:yohananof": "יוחננוף",
          "cerberus:yuda_ho": "סופר יודה", "cerberus:keshet": "קשת טעמים"}
COLUMNS = "chain,sub_chain_id,store_id,item_code,item_code_bare,item_price,is_weighted,item_status,as_of,city_code"
EXCLUDED = re.compile(r"אינטרנט|אונליין|ליקוט|משלוחים|סיטונ|\bBE\b|online", re.I)


# Serialize upstream network calls across the regional collector's worker pool.
# A 429 stops subsequent network calls in this process; cached pages remain usable.
_request_lock = Lock()
_next_request = 0.0
_rate_limited = False
_consecutive_failures = 0


class SourcePaused(ValueError):
    pass


def transport_reason(error):
    if isinstance(error, SourcePaused):
        return str(error)
    if isinstance(error, HTTPError):
        if error.code == 429:
            return "transport_rate_limited"
        if error.code < 500:
            raise error
        return f"transport_http_{error.code}"
    return "transport_timeout" if isinstance(error, TimeoutError) else "transport_unavailable"


TRANSPORT_ERRORS = (SourcePaused, URLError, TimeoutError, ConnectionError, IncompleteRead)

def fetch_json(url):
    global _next_request, _rate_limited, _consecutive_failures
    with _request_lock:
        if _rate_limited:
            raise SourcePaused("transport_rate_limited")
        if _consecutive_failures >= 6:
            raise SourcePaused("transport_unavailable")
        delay = _next_request - time.monotonic()
        if delay > 0:
            time.sleep(delay)
        _next_request = time.monotonic() + 2.1
        req = Request(url, headers={"Accept": "application/json", "User-Agent": "SiekhShuk/1.0"})
        try:
            with urlopen(req, timeout=45) as response:
                result = json.load(response)
            _consecutive_failures = 0
            return result
        except (OSError, IncompleteRead) as error:
            if isinstance(error, HTTPError) and error.code == 429:
                _rate_limited = True
            else:
                _consecutive_failures += 1
                if isinstance(error, HTTPError) and error.code == 503:
                    pause = (error.headers or {}).get("Retry-After","0")
                    if not re.fullmatch(r"[0-9]{1,3}",pause) or int(pause)>60:
                        _rate_limited = True
                    else:
                        _next_request = max(_next_request,time.monotonic()+int(pause))
            if not isinstance(error, TRANSPORT_ERRORS):
                raise URLError(error) from error
            raise

def load(url, cache):
    path = cache / (hashlib.sha256(url.encode()).hexdigest() + ".json")
    if path.exists():
        return json.loads(path.read_text())
    for attempt in range(3):
        try:
            result = fetch_json(url)
            break
        except (OSError, IncompleteRead) as error:
            if isinstance(error, HTTPError) and error.code < 500:
                raise
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)
    if "error" in result:
        raise ValueError(str(result["error"]))
    with tempfile.NamedTemporaryFile("w", dir=cache, delete=False) as stream:
        json.dump(result, stream, ensure_ascii=False)
        complete_response = Path(stream.name)
    complete_response.replace(path)
    return result


def endpoint(path, **params):
    return BASE + path + "?" + urlencode(params)


def city_stores(city, cache, excluded_locations):
    code, label = CITIES[city]
    result = load(endpoint("stores", city=city, limit=1000), cache)
    if result["truncated"] or result.get("city_code") != code:
        raise ValueError("Incomplete or unrecognized city directory: " + city)
    stores = {}
    for row in result["stores"]:
        chain = row["chain"]
        name, address = row["store_name"] or "", row["address"] or ""
        if (chain not in CHAINS or row["city_code"] != code or row["store_type"] != "1"
                or (chain, str(row["store_id"]), code) in excluded_locations
                or not address.strip() or address.strip() in {"0", "ללא"}
                or EXCLUDED.search(name) or (chain == "cerberus:doralon" and row["sub_chain_name"] != "AM:PM")):
            continue
        sub, branch = str(row["sub_chain_id"]), str(row["store_id"])
        source = BASE + "store/" + quote(chain, safe="") + "/" + quote(branch, safe="")
        stores[(chain, sub, branch)] = {"id": f"{chain}/{sub}/{branch}", "chainId": chain, "subChainId": sub,
                                       "storeId": branch, "name": name.strip(), "chain": CHAINS[chain],
                                       "city": label, "cityCode": code, "address": address.strip(),
                                       "sourceUrl": source, "prices": {}}
    return stores


def add_price_rows(city, codes, cache):
    query = dict(item_code=",".join(codes), city=city, current="true", columns=COLUMNS, limit=1000)
    rows = []
    while True:
        page = load(endpoint("table/prices_market", **query, offset=len(rows)), cache)
        rows.extend(page["rows"])
        if not page["has_more"]:
            return rows
        if not page["rows"]:
            raise ValueError("Upstream empty page with has_more")


def read_featured():
    with (ROOT / "scripts/featured-products.tsv").open() as f:
        rows = list(csv.DictReader(f, delimiter="\t"))
    for row in rows:
        row["id"] = row.pop("barcode")
        code = row["id"]
        if len(code) != 13 or not code.isascii() or not code.isdigit() or sum(
                int(c) * (1 if i % 2 == 0 else 3) for i, c in enumerate(code)) % 10:
            raise ValueError("Invalid curated GTIN: " + code)
    if len(set(row["id"] for row in rows)) != len(rows):
        raise ValueError("Duplicate curated barcode")
    return rows


def sorted_chunks(items, size):
    return [items[i:i + size] for i in range(0, len(items), size)]


def address_key(text):
    text = re.sub(r"\s+תל אביב(?:[- ]יפו)?$", "", text.strip())
    text = re.sub(r"^רח[׳']\s+", "", text)
    text = re.sub(r"^(\d+)\s+(.+)$", r"\2 \1", text)
    return " ".join(text.split())


def geocode(stores, cache):
    candidates = {}
    for store in stores:
        key = address_key(store["address"])
        if store["cityCode"] == 5000 and not store.get("coordinateSource") and re.fullmatch(r"[א-ת '׳״\x22\-]+ \d+", key):
            candidates.setdefault(key, []).append(store)
    for batch in sorted_chunks(sorted(candidates), 6):
        literals = ["'" + value.replace("'", "''") + suffix + "'" for value in batch for suffix in ("", " ")]
        params = {"where": "t_ktovet_melea IN (" + ",".join(literals) + ")", "outFields": "oid_ktovet,t_ktovet_melea",
                  "returnGeometry": "true", "outSR": "4326", "f": "json"}
        try:
            page = load(GIS + "?" + urlencode(params), cache)
        except TRANSPORT_ERRORS as error:
            print("Municipal geocoding interrupted", transport_reason(error), flush=True)
            break
        if page.get("exceededTransferLimit"):
            raise ValueError("Municipal address result truncated")
        counts = Counter(address_key(f["attributes"]["t_ktovet_melea"]) for f in page["features"])
        for feature in page["features"]:
            attr, geo = feature["attributes"], feature["geometry"]
            key = address_key(attr["t_ktovet_melea"])
            if counts[key] != 1 or key not in candidates:
                continue
            for store in candidates[key]:
                store.update({"lat": round(geo["y"], 7), "lon": round(geo["x"], 7),
                              "coordinateSource": GIS + "?" + urlencode({"objectIds": attr["oid_ktovet"],
                              "returnGeometry": "true", "outSR": 4326, "outFields": "t_ktovet_melea", "f": "json"})})



def enrich_coordinates(stores, directory):
    key_fields = ("chainId", "subChainId", "storeId", "cityCode")
    def key(store):
        return tuple(str(store.get(field, "")) for field in key_fields)
    known = {key(s): s for s in directory["stores"] if s.get("status") == "physical" and
             s.get("coordinateSource") and s.get("lon") is not None and s.get("lat") is not None}
    for store in stores:
        if str(store.get("coordinateSource", "")).startswith(GIS):
            continue
        other = known.get(key(store))
        same_address = other and address_key(other["address"]) == address_key(store["address"])
        for field in ("lat", "lon", "coordinateSource"):
            if same_address:
                store[field] = other[field]
            else:
                store.pop(field, None)


def agorot(value):
    try:
        amount = Decimal(str(value)) * 100
    except ArithmeticError:
        return None
    if not amount.is_finite() or amount <= 0 or amount != amount.to_integral_value():
        return None
    return int(amount)


def active_price_rows(rows):
    """A current status zero cancels the same or older quote for this branch, unit and code."""
    def key(row):
        return (row["chain"], str(row["sub_chain_id"]), str(row["store_id"]),
                str(row["is_weighted"]), str(row["item_code_bare"]).lstrip("0"))

    today = datetime.now(ZoneInfo("Asia/Jerusalem")).date().isoformat()
    withdrawn, candidates = {}, []
    for row in rows:
        if str(row["item_status"]).strip() != "0":
            candidates.append(row)
            continue
        stamp = row.get("as_of")
        try:
            if date.fromisoformat(stamp).isoformat() != stamp or stamp > today:
                continue
        except (TypeError, ValueError):
            continue
        identity = key(row)
        withdrawn[identity] = max(stamp, withdrawn.get(identity, ""))
    for row in candidates:
        cutoff = withdrawn.get(key(row))
        if not cutoff or (row.get("as_of") or "") > cutoff:
            yield row


def check_book_date(store, stamp, issues):
    if not stamp or (store.get("asOf") and store["asOf"] != stamp):
        if issues is None:
            raise ValueError("Inconsistent file dates for branch " + store["id"])
        issues[store["id"].replace("/", "|")] = "inconsistent_dates"
        return
    store["asOf"] = stamp


def build(cache, issues=None):
    products = read_featured()
    codes = [p["id"] for p in products]
    exclusions = json.loads((ROOT / "dist/data/branch-exclusions.json").read_text())
    excluded_locations = {(r["chain"], r["storeId"], r["excludedCityCode"]) for r in exclusions}
    stamp = datetime.now(timezone.utc).date().isoformat()
    chains = load(BASE + "chains", cache)["chains"]
    origins = {c["chain"]: c["source_url"] for c in chains}
    if issues is not None:
        save_directory(chains, stamp)
    prior = ROOT / "dist/data/catalog.json"
    previous = {s["id"]:s for s in json.loads(prior.read_bytes())["stores"]} if prior.exists() else {}

    def collect(city):
        try:
            directory = city_stores(city, cache, excluded_locations)
            records = []
            for batch in sorted_chunks(codes, 4):
                rows = add_price_rows(city, batch, cache)
                print(f"{city} {batch[0]}: {len(rows)} price rows", flush=True)
                scoped = (row for row in rows if row["city_code"] == CITIES[city][0])
                records.extend((batch, row) for row in active_price_rows(scoped))
            return directory, records, None
        except TRANSPORT_ERRORS as error:
            if issues is None:
                raise
            return {}, [], transport_reason(error)

    # A book has only one publication date. Never splice a failed page into a newer book.
    retained, branches = [], []
    with ThreadPoolExecutor(max_workers=3) as pool:
        for city, (stores, records, reason) in zip(CITIES, pool.map(collect, CITIES)):
            if reason:
                print("Retaining city pricebooks", city, reason, flush=True)
                for old in previous.values():
                    if (old["cityCode"], old["city"]) == CITIES[city]:
                        issues[old["id"].replace("/", "|")] = reason
                continue
            conflicts = set()
            for batch, row in records:
                key = (row["chain"],str(row["sub_chain_id"]),str(row["store_id"]))
                code = row["item_code_bare"]
                if (key not in stores or code not in batch or str(row["is_weighted"]) != "0"
                        or row["item_price"] is None):
                    continue
                amount = agorot(row["item_price"])
                if amount is None:
                    continue
                store = stores[key]
                check_book_date(store, row.get("as_of"), issues)
                if code in store["prices"] and store["prices"][code] != amount:
                    conflicts.add((key, code))
                store["prices"][code] = amount
            for key, code in conflicts:
                stores[key]["prices"].pop(code, None)
            branches.extend(s for s in stores.values() if s["prices"])
    if issues:
        branches = [s for s in branches if s["id"].replace("/", "|") not in issues]
        retained = [s for s in previous.values() if s["id"].replace("/", "|") in issues]
    if not branches or set(CITIES.values()) != {(s["cityCode"], s["city"]) for s in branches + retained}:
        raise ValueError("Expected city coverage missing; retaining previous snapshot")
    for s in branches:
        s["retailerSourceUrl"] = origins[s["chainId"]]
        old = previous.get(s["id"])
        if (old and old["cityCode"] == s["cityCode"] and address_key(old["address"]) == address_key(s["address"])
                and str(old.get("coordinateSource", "")).startswith(GIS)
                and old.get("lat") is not None and old.get("lon") is not None):
            for field in ("lat", "lon", "coordinateSource"):
                s[field] = old[field]
    directory = ROOT / 'dist/data/branches.json'
    if directory.exists():
        enrich_coordinates(branches, json.loads(directory.read_text()))
    geocode(branches, cache)
    branches.extend(retained)
    visible = {code for s in branches for code in s["prices"]}
    ordered = sorted(branches, key=lambda s: (s["city"],s["chain"],s["name"],s["id"]))
    return {"asOf": max(s["asOf"] for s in branches),
            "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "oldestAsOf": min(s["asOf"] for s in branches),
            "note": "צילום מצב של מחירי מדף שפורסמו בסניפים נבחרים. המחירים אינם כוללים מבצעים או הנחות מועדון.",
            "sourceUrl": "https://www.over.org.il/api", "products": [p for p in products if p["id"] in visible],
            "stores": ordered}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--review", type=Path)
    parser.add_argument("--cache", type=Path, help="New empty directory per run. Reuse only to resume interrupted run.")
    parser.add_argument("--enrich-coordinates", action="store_true",
                        help="Update only existing snapshot coordinates from the verified physical branch directory.")
    args = parser.parse_args()
    out = ROOT / "dist/data/catalog.json"
    if args.enrich_coordinates:
        catalog = json.loads(out.read_text())
        directory = json.loads((ROOT / "dist/data/branches.json").read_text())
        enrich_coordinates(catalog["stores"], directory)
    else:
        with tempfile.TemporaryDirectory() as temp:
            cache = args.cache or Path(temp)
            cache.mkdir(parents=True, exist_ok=True)
            issues = {} if args.review else None
            catalog = build(cache, issues)
            if args.review:
                args.review.write_text(json.dumps(issues))
    out.parent.mkdir(exist_ok=True, parents=True)
    with tempfile.NamedTemporaryFile("w", dir=out.parent, delete=False) as stream:
        json.dump(catalog, stream, ensure_ascii=False, separators=(",", ":"))
        tmp = Path(stream.name)
    tmp.chmod(0o644)
    tmp.replace(out)
    print(f"{len(catalog['products'])} products, {len(catalog['stores'])} physical branches")

if __name__ == "__main__":
    main()
