"""Match public Wolt Market delivery zones to retailer pricebooks and CBS localities.

Usage: python3 -B scripts/refresh_online_coverage.py [--cache NEW_DIRECTORY]
Build-only dependency: shapely>=2,<3. Each new run should start with an empty cache.
"""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import tempfile
import time
from urllib.error import HTTPError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

from shapely import make_valid
from shapely.geometry import MultiPolygon, Polygon, shape
from refresh_snapshot import ROOT, endpoint, load, read_featured
from refresh_online_prices import EmptyPricebook, fetch_store


class PublicPage(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = set()
        self.queries = {}
        self.read_state = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "a" and "href" in attrs:
            self.links.add(attrs["href"])
        if tag == "script":
            self.read_state = attrs.get("class") == "query-state" and attrs.get("type") == "application/json"

    def handle_endtag(self, tag):
        if tag == "script":
            self.read_state = False

    def handle_data(self, data):
        if self.read_state:
            for query in json.loads(data)["queries"]:
                self.queries[query["queryKey"][0]] = query["state"].get("data")


def page(url, cache):
    if urlparse(url).netloc != "wolt.com":
        raise ValueError("Unexpected storefront origin")
    path = cache / (url.removeprefix("https://").replace("/", "--") + ".html")
    if not path.exists():
        for attempt in range(3):
            try:
                with urlopen(Request(url, headers={"User-Agent": "SalMekomi/1.0"}), timeout=30) as res:
                    body = res.read().decode()
                if "query-state" not in body:
                    raise ValueError("No public storefront state")
                path.write_text(body)
                break
            except OSError as error:
                if (isinstance(error, HTTPError) and error.code < 500 and error.code != 429) or attempt == 2:
                    raise
                time.sleep(2 ** attempt)
    result = PublicPage()
    result.feed(path.read_text())
    return result


def brand_stores(region_slug, cache):
    url = "https://wolt.com/he/isr/" + region_slug + "/brand/wolt-market"
    try:
        storefront = page(url, cache)
    except HTTPError as error:
        if error.code == 404:
            return set()
        raise
    brand = storefront.queries.get("brand") or {}
    urls = set()
    for section in brand.get("sections", []):
        for item in section.get("items", []):
            target = item.get("link", {}).get("target", "")
            if item.get("venue") and re.fullmatch(r"https://wolt\.com/he/isr/[a-z0-9-]+/venue/[a-z0-9-]+", target):
                urls.add(target)
    return urls


def locality_shapes():
    index = json.loads((ROOT / "dist/data/localities.json").read_text())
    localities = []
    for name, _bbox, polygons in index["entries"]:
        geom = make_valid(MultiPolygon([Polygon(outer, holes) for outer, *holes in polygons]))
        if not geom.is_empty:
            # CBS localities use nonstandard hyphens and spaces in the published text.
            name = re.sub(r"\s*-\s*", "-", name.strip())
            localities.append((name, geom))
    return localities


def overlaps(city_geom, delivery_geom):
    # The bundled municipal polygons are generalized by up to 0.00035 degrees.
    # Require some interior beyond that tolerance. Tangencies and narrow slivers
    # cannot qualify a town. Exact user points use the original venue geometry.
    if not city_geom.intersects(delivery_geom):
        return False
    return not city_geom.intersection(delivery_geom).buffer(-0.0004).is_empty


def wolt_entry(url, directory, localities, cache):
    data = page(url, cache).queries.get("venue", {}).get("venue", {})
    name = data.get("name")
    raw = data.get("delivery_geo_range")
    if (data.get("brand_slug") != "wolt-market" or "homedelivery" not in data.get("delivery_methods", [])
            or not raw or raw["type"] not in ("Polygon", "MultiPolygon") or name not in directory):
        return None
    delivery = shape(raw)
    if delivery.is_empty or not delivery.is_valid:
        raise ValueError("Invalid public delivery area for " + url)
    west, south, east, north = delivery.bounds
    if not (33 < west < east < 36 and 29 < south < north < 34):
        raise ValueError("Delivery area outside Israel for " + url)
    cities = sorted({name for name, city in localities if overlaps(city, delivery)})
    if not cities:
        raise ValueError("No corroborated covered locality for " + url)
    branch = directory[name]
    chain, sub, sid = branch["chain"], str(branch["sub_chain_id"]), str(branch["store_id"])
    return {
        "chainId": chain, "subChainId": sub, "storeId": sid, "name": name, "chain": "וולט מרקט",
        "cities": cities, "coverageUrl": url, "orderUrl": url,
        "priceSourceUrl": f"https://www.over.org.il/api/prices/store/{chain}/{sid}",
        "deliveryArea": {"type": raw["type"], "coordinates": raw["coordinates"]},
        "deliveryNote": "החנות מפרסמת אזור משלוח שחופף לחלק מהיישוב. זמינות לכתובת, מינימום ודמי שירות ומשלוח נקבעים בוולט.",
        "pricebookScope": "venue", "minimumAgorot": None, "deliveryFeeAgorot": None,
        "addressConfirmationRequired": True, "verifiedAt": date.today().isoformat(),
    }


def refresh(cache):
    path = ROOT / "dist/data/online-stores.json"
    config = json.loads(path.read_text())
    prices = load(endpoint("stores", chains="wolt:wolt", limit=1000), cache)
    if prices["truncated"]:
        raise ValueError("Incomplete Wolt pricebook directory")
    candidates = [row for row in prices["stores"] if row["chain"] == "wolt:wolt" and row["store_type"] == "2"
                  and not re.search(r"test|closed|בדיק[תה]|סגור", row["store_name"] or "", re.IGNORECASE)]
    counts = Counter(r["store_name"] for r in candidates)
    directory = {r["store_name"]: r for r in candidates if counts[r["store_name"]] == 1}
    country = page("https://wolt.com/he/isr", cache)
    regions = sorted({path.split("/")[-1] for path in country.links if re.fullmatch(r"/he/isr/[a-z0-9-]+",path)})
    if not regions:
        raise ValueError("No public regions available")
    locs = locality_shapes()
    with ThreadPoolExecutor(max_workers=4) as pool:
        urls = set().union(*pool.map(lambda slug: brand_stores(slug, cache), regions))
        venues = [s for s in pool.map(lambda url: wolt_entry(url, directory, locs, cache), sorted(urls)) if s]
    keys = [s["storeId"] for s in venues]
    if not venues or len(keys) != len(set(keys)):
        raise ValueError("No venues or duplicate pricebook assignments")
    previous = {s["storeId"] for s in config["stores"] if s["chainId"] == "wolt:wolt"}
    missing = previous.difference(keys)
    if missing:
        raise ValueError("Existing published venue no longer matches. Review before replacement: " + repr(missing))
    codes = [p["id"] for p in read_featured()]
    def pricebook(venue):
        try:
            return fetch_store(venue, codes, cache)
        except EmptyPricebook:
            print("Excluded empty published pricebook:", venue["name"], venue["storeId"])
            return None

    with ThreadPoolExecutor(max_workers=3) as pool:
        verified = [s for s in pool.map(pricebook, venues) if s is not None]
    if not verified:
        raise ValueError("No nonempty published Wolt pricebook")
    others = [s for s in config["stores"] if s["chainId"] != "wolt:wolt"]
    config["stores"] = others + sorted(verified, key=lambda s:int(s["storeId"]))
    config["woltSource"] = {"catalogue": "https://wolt.com/he/isr", "localities": "https://gis.cbs.gov.il/arcgis/rest/services/כללי/MapServer/7",
                            "basis": "venue.delivery_geo_range", "verifiedAt": date.today().isoformat()}
    with tempfile.NamedTemporaryFile("w", dir=path.parent, delete=False) as f:
        json.dump(config, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
        temp = Path(f.name)
    temp.chmod(0o644)
    temp.replace(path)
    print(len(verified), "Wolt pricebooks,", len({c for s in verified for c in s["cities"]}), "intersecting localities,",
          sum(len(s["prices"]) for s in verified), "SKU observations")
    print("Directory entries without a matched zone and nonempty pricebook:", sorted(set(directory).difference(s["name"] for s in verified)))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", type=Path)
    options = parser.parse_args()
    with tempfile.TemporaryDirectory() as temporary:
        cache = options.cache or Path(temporary)
        cache.mkdir(parents=True, exist_ok=True)
        refresh(cache)
