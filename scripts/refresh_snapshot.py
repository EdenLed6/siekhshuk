"""Build the immutable fallback catalog with public observations. Python 3.10+."""
import argparse
import csv
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from threading import Lock
from datetime import datetime, timezone
from decimal import Decimal
import hashlib
import json
from pathlib import Path
import re
import tempfile
import time
from urllib.error import HTTPError
from urllib.parse import urlencode, quote
from urllib.request import Request, urlopen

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


# Serialize request starts across worker threads; respect the upstream budget.
_REQUEST_LOCK = Lock()
_NEXT_REQUEST = 0.0
_RATE_LIMITED = False

def pace():
    global _NEXT_REQUEST
    with _REQUEST_LOCK:
        if _RATE_LIMITED:
            raise RuntimeError("Price API rate limit reached; defer this source")
        delay = _NEXT_REQUEST - time.monotonic()
        if delay > 0:
            time.sleep(delay)
        if _RATE_LIMITED:
            raise RuntimeError("Price API rate limit reached; defer this source")
        _NEXT_REQUEST = time.monotonic() + 2.1

def load(url, cache):
    global _RATE_LIMITED
    path = cache / (hashlib.sha256(url.encode()).hexdigest() + ".json")
    if path.exists():
        return json.loads(path.read_text())
    for attempt in range(3):
        try:
            pace()
            req = Request(url, headers={"Accept": "application/json", "User-Agent": "SiekhShuk/1.0"})
            with urlopen(req, timeout=45) as response:
                result = json.load(response)
            if "error" in result:
                raise ValueError(str(result["error"]))
            with tempfile.NamedTemporaryFile("w", dir=cache, delete=False) as stream:
                json.dump(result, stream, ensure_ascii=False)
                complete_response = Path(stream.name)
            complete_response.replace(path)
            return result
        except (TimeoutError, OSError) as error:
            if isinstance(error, HTTPError) and error.code == 429:
                with _REQUEST_LOCK:
                    _RATE_LIMITED = True
                raise
            if isinstance(error, HTTPError) and error.code < 500:
                raise
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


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
        if store["cityCode"] == 5000 and re.fullmatch(r"[א-ת '׳״\x22\-]+ \d+", key):
            candidates.setdefault(key, []).append(store)
    for batch in sorted_chunks(sorted(candidates), 6):
        literals = ["'" + value.replace("'", "''") + suffix + "'" for value in batch for suffix in ("", " ")]
        params = {"where": "t_ktovet_melea IN (" + ",".join(literals) + ")", "outFields": "oid_ktovet,t_ktovet_melea",
                  "returnGeometry": "true", "outSR": "4326", "f": "json"}
        page = load(GIS + "?" + urlencode(params), cache)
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


def build(cache):
    products = read_featured()
    codes = [p["id"] for p in products]
    exclusions = json.loads((ROOT / "dist/data/branch-exclusions.json").read_text())
    excluded_locations = {(r["chain"], r["storeId"], r["excludedCityCode"]) for r in exclusions}
    stores, conflicts = {}, set()
    origins = {c["chain"]: c["source_url"] for c in load(BASE + "chains", cache)["chains"]}
    with ThreadPoolExecutor(max_workers=3) as pool:
        for city, directory in zip(CITIES, pool.map(lambda city: city_stores(city, cache, excluded_locations), CITIES)):
            stores.update(directory)
        tasks = [(city, batch) for city in CITIES for batch in sorted_chunks(codes, 4)]
        for (city, batch), rows in zip(tasks, pool.map(lambda t: add_price_rows(*t, cache), tasks)):
            print(f"{city} {batch[0]}: {len(rows)} price rows", flush=True)
            for row in rows:
                key = (row["chain"],str(row["sub_chain_id"]),str(row["store_id"]))
                code = row["item_code_bare"]
                if (key not in stores or code not in batch or row["city_code"] != CITIES[city][0]
                        or str(row["is_weighted"]) != "0" or row["item_price"] is None
                        or str(row["item_status"]).strip() == "0"):
                    continue
                amount = Decimal(str(row["item_price"])) * 100
                if not amount.is_finite() or amount <= 0 or amount != amount.to_integral_value():
                    continue
                store = stores[key]
                if not row["as_of"] or (store.get("asOf") and store["asOf"] != row["as_of"]):
                    raise ValueError("Inconsistent file dates for branch " + repr(key))
                store["asOf"] = row["as_of"]
                if code in store["prices"] and store["prices"][code] != int(amount):
                    conflicts.add((key, code))
                store["prices"][code] = int(amount)
    for key, code in conflicts:
        stores[key]["prices"].pop(code, None)
    branches = [s for s in stores.values() if s["prices"]]
    if not branches or set(CITIES.values()) != {(s["cityCode"], s["city"]) for s in branches}:
        raise ValueError("Expected city coverage missing; retaining previous snapshot")
    for s in branches:
        s["retailerSourceUrl"] = origins[s["chainId"]]
    geocode(branches, cache)
    directory = ROOT / 'dist/data/branches.json'
    if directory.exists():
        enrich_coordinates(branches, json.loads(directory.read_text()))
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
            catalog = build(cache)
    out.parent.mkdir(exist_ok=True, parents=True)
    with tempfile.NamedTemporaryFile("w", dir=out.parent, delete=False) as stream:
        json.dump(catalog, stream, ensure_ascii=False, separators=(",", ":"))
        tmp = Path(stream.name)
    tmp.chmod(0o644)
    tmp.replace(out)
    print(f"{len(catalog['products'])} products, {len(catalog['stores'])} physical branches")

if __name__ == "__main__":
    main()
