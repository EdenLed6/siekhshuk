"""Replay one cached weekly chain into canonical NDJSON, offline only.
Does not change the existing collector, index, or source safeguards.
"""
import argparse
import csv
import gzip
import hashlib
import json
import re
from pathlib import Path
from datetime import date
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[1]
APPEND = "https://www.over.org.il/api/append/"
TABLES = ("מוצרים", "כיסוי יומי", "מחירים")

def load(path):
    return json.loads(path.read_text())

def rows(path):
    with gzip.open(path, "rt", encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream):
            if None in row or any(v is None for v in row.values()):
                raise ValueError("Malformed CSV record")
            yield row

def valid_code(raw):
    if not re.fullmatch(r"[0-9]{8,14}", raw or "") or not raw.strip("0"):
        return None
    padded = raw.zfill(14)
    if (10 - sum(int(c) * (3 if i % 2 == 0 else 1) for i, c in enumerate(padded[:13])) % 10) % 10 != int(padded[13]):
        return None
    return raw.lstrip("0")

def amount(raw):
    if not re.fullmatch(r"[0-9]{1,7}(?:\.[0-9]+)?", raw or ""):
        return None
    whole, _, frac = raw.partition(".")
    if frac[2:].strip("0"):
        return None
    return int(whole) * 100 + int((frac + "00")[:2]) or None

def replay(chain, cache, allowed, stores, as_of):
    dataset = chain["dataset_id"]
    if not re.fullmatch(r"[A-Za-z0-9_-]+", dataset):
        raise ValueError("Invalid dataset identity")
    files = [cache / (dataset + "-" + table + ".csv.gz") for table in TABLES]
    if not all(p.is_file() for p in files):
        raise ValueError("Full cached exports required; partial downloads are not replayed")
    # Read all input files through gzip CRC before writing a complete manifest.
    digests = {}
    for path in files:
        h = hashlib.sha256()
        with path.open("rb") as f:
            for block in iter(lambda: f.read(1024 * 1024), b""):
                h.update(block)
        digests[path.name] = h.hexdigest()
    products, bad = set(), set()
    for r in rows(files[0]):
        code = valid_code(r["item_code"])
        if code not in allowed or r.get("last_seen_date"):
            continue
        (products if r["item_type"] == "1" and r["is_weighted"] == "0" else bad).add(code)
    products -= bad
    coverage = {}
    for r in rows(files[1]):
        pair = (r["sub_chain_id"], r["store_id"])
        if pair not in stores or not r.get("price_file") or not r.get("price_file_time"):
            continue
        stamp = r["price_file_time"][:10]
        day = date.fromisoformat(stamp)
        if stamp != day.isoformat() or day > as_of:
            raise ValueError("Invalid publication date")
        old = coverage.get(pair)
        value = (stamp, r["price_file"])
        if old and old[0] == stamp and old[1] != value[1]:
            raise ValueError("Ambiguous same-day price files")
        if not old or stamp > old[0]:
            coverage[pair] = value
    yield {"type":"header","version":1,"chain":chain["chain"],"asOf":as_of.isoformat(),
           "completeness":"cached-full-files","sha256":digests}
    count = 0
    source = APPEND + dataset + "/download.csv?" + urlencode({"current":"true","table":"מחירים"})
    for r in rows(files[2]):
        raw = r["item_code"]
        code = valid_code(raw)
        pair = (r["sub_chain_id"], r["store_id"])
        if code not in products or pair not in stores or r.get("last_seen_date"):
            continue
        if pair not in coverage:
            raise ValueError("Qualifying row without source publication")
        stamp, filename = coverage[pair]
        cents = amount(r["item_price"])
        status = "inactive" if r["item_status"].strip() == "0" else "available" if r["item_status"].strip() in {"1","2"} and cents else "unverified"
        yield {"type":"event","branch":stores[pair],"channel":"physical","unit":"package",
               "currency":"ILS","code":raw,"date":stamp,"agorot":cents,"status":status,"rawStatus":r["item_status"].strip(),
               "evidence":{"family":"over","view":"weekly","url":source,"file":filename}}
        count += 1
    yield {"type":"end","count":count}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--cache", type=Path, required=True)
    p.add_argument("--chains-json", type=Path, required=True)
    p.add_argument("--chain", required=True)
    p.add_argument("--as-of", type=date.fromisoformat, required=True)
    p.add_argument("--output", type=Path, required=True)
    a=p.parse_args()
    output=a.output.resolve()
    if output == ROOT or ROOT in output.parents:
        p.error("Output must be outside the repository")
    chain=next(c for c in load(a.chains_json)["chains"] if c["chain"]==a.chain)
    stores={(str(s["subChainId"]),str(s["storeId"])):s["id"] for s in load(ROOT/"dist/data/branches.json")["stores"] if s["status"]=="physical" and s["chainId"]==a.chain}
    allowed={str(r[0]).lstrip("0") for r in load(ROOT/"dist/data/assortment.json")["rows"]}
    allowed.update(p["id"].lstrip("0") for p in load(ROOT/"dist/data/catalog.json")["products"])
    # Exclusive creation; incomplete streams are rejected by the JS adapter.
    with output.open("x",encoding="utf-8") as stream:
        for row in replay(chain,a.cache,allowed,stores,a.as_of):
            stream.write(json.dumps(row,ensure_ascii=False,separators=(",",":"))+"\n")

if __name__=="__main__":
    main()
