"""Refresh only verified price sources; preserve previous files on failed or unsafe refresh."""
import argparse
import datetime as dt
import json
import gzip
import hashlib
from pathlib import Path
import subprocess
import sys
import tempfile
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
SOURCES = (
    ("api-regional", "refresh_snapshot.py", "dist/data/catalog.json", "catalog", 360),
    ("api-national", "refresh_branch_prices.py", "dist/data/branch-prices.json", "national", 360),
    ("retailer-shufersal", "refresh_retailer_pricebooks.py", "server/retailer-pricebooks.json", "retailer", 360),
    ("api-online", "refresh_online_prices.py", "dist/data/online-stores.json", "online", 360),
    ("retailer-online-local", "refresh_online_local.py", "dist/data/online-stores.json", "online", 600),
    ("api-produce", "refresh_produce.py", "server/produce-observations.json", "produce", 900),
    ("catalog-price-ranges", "refresh_price_ranges.py", "dist/data/price-ranges.json", "ranges", 1500),
)
# Full-chain exports are much heavier than normal price requests; refresh weekly.
WEEKLY = {"catalog-price-ranges"}
RELATED = {
    "retailer-online-local": ("dist/data/online-local.json",),
    "api-produce": ("server/produce-aliases.json", "dist/data/produce.json"),
}
HISTORY_LIMIT = 256 * 1024 * 1024
HISTORY_ROOT = ROOT / "price-history"
HISTORY_SCOPE = {"catalog": "physical-regional", "national": "physical-national",
                 "retailer": "physical-shufersal", "online": "online-pricebooks",
                 "produce": "physical-produce", "ranges": "catalog-ranges"}


def date_value(value, today):
    if not isinstance(value, str):
        raise ValueError("Missing source date")
    date = dt.date.fromisoformat(value)
    if date > today:
        raise ValueError("Future price publication date")
    return date

def price(value):
    if type(value) is not int or value <= 0:
        raise ValueError("Price must be a positive integer in agorot")
    return value

def observations(data, kind, today):
    rows = {}
    def put(sid, code, amount, stamp):
        key = (str(sid).replace("/", "|"), str(code))
        if key in rows:
            raise ValueError("Duplicate price identity")
        if not sid or not (str(code).isascii() and str(code).isdigit() and len(str(code)) <= 14 or kind == "produce" and str(code).startswith("produce:")):
            raise ValueError("Invalid store or barcode")
        rows[key] = (price(amount), date_value(stamp, today))

    if kind in ("catalog", "online"):
        for store in data["stores"]:
            sid = store.get("id") or "|".join(str(store[k]) for k in ("chainId", "subChainId", "storeId"))
            for code, amount in store["prices"].items():
                put(sid, code, amount, store["asOf"])
    elif kind in ("national", "retailer"):
        codes = data["codes"]
        if len(codes) != len(set(codes)):
            raise ValueError("Duplicate barcode index")
        for sid, store in data["stores"].items():
            values = store if kind == "national" else store["prices"]
            stride = 3 if kind == "national" else 2
            if len(values) % stride:
                raise ValueError("Incomplete packed price record")
            for i in range(0, len(values), stride):
                idx = values[i]
                if type(idx) is not int or not 0 <= idx < len(codes):
                    raise ValueError("Bad barcode index")
                if kind == "national":
                    di = values[i+2]
                    if type(di) is not int or not 0 <= di < len(data["dates"]):
                        raise ValueError("Bad date index")
                    stamp = data["dates"][di]
                else:
                    stamp = store["asOf"]
                put(sid, codes[idx], values[i+1], stamp)
    elif kind == "produce":
        for sid, items in data["stores"].items():
            for code, item in items.items():
                if not item.get("sourceUrl", "").startswith("https://") or not str(item.get("code", "")).isdigit():
                    raise ValueError("Missing produce source identity")
                put(sid, code, item["agorot"], item["date"])
    elif kind == "ranges":
        dates, stores = data["dates"], data["stores"]
        for code, row in data["rows"].items():
            if len(row) < 8 or not (str(code).isdigit() or str(code).startswith("produce:")):
                raise ValueError("Invalid range record")
            low, high, count, first, last, chains, a, b = row[:8]
            if any(type(x) is not int or x < 0 for x in (first, last, a, b)) or max(first,last) >= len(dates) or max(a,b) >= len(stores):
                raise ValueError("Invalid range indexes")
            if price(low) > price(high) or type(count) is not int or count < 1 or type(chains) is not int or chains < 1:
                raise ValueError("Invalid range values")
            oldest, latest = date_value(dates[first], today), date_value(dates[last], today)
            if oldest > latest:
                raise ValueError("Invalid range date order")
            scope = "online" if stores[a] == stores[b] == data.get("onlineStoreId") else "physical"
            rows[(scope, str(code))] = (low, latest, high, oldest, stores[a], stores[b], count, chains)
    else:
        raise ValueError("Unknown price format")
    if not rows:
        raise ValueError("Empty price observations")
    return rows

def validate(old, new, kind=None):
    if len(new) * 5 < len(old) * 4:
        raise ValueError("Price observation coverage fell by more than 20%")
    if len({s for s, _ in new}) * 5 < len({s for s, _ in old}) * 4:
        raise ValueError("Store coverage fell by more than 20%")
    if kind != "ranges" and {c for _, c in old} - {c for _, c in new}:
        raise ValueError("Previously covered barcodes disappeared")
    if len(old.keys() & new.keys()) * 5 < len(old) * 4:
        raise ValueError("Too many previous price identities disappeared")
    if any(new[k][1] < old[k][1] for k in old.keys() & new.keys()):
        raise ValueError("Source date regressed for an existing price")

def atomic_bytes(path, content):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as out:
        out.write(content)
        temp = Path(out.name)
    temp.chmod(0o644)
    temp.replace(path)

def summary(rows, kind=None):
    latest = [value[1] for value in rows.values()]
    earliest = [value[3] for value in rows.values()] if kind == "ranges" else latest
    return {"rangeRecords" if kind == "ranges" else "observations": len(rows),
            **({} if kind == "ranges" else {"stores": len({s for s, _ in rows})}),
            "oldestPublication": min(earliest).isoformat(), "latestPublication": max(latest).isoformat()}

def archive_snapshot(data, kind, today, *, root=None):
    """Immutable, content-addressed snapshots. Source dates are never replaced by capture dates."""
    root = HISTORY_ROOT if root is None else root
    rows = observations(data, kind, today)
    scope = HISTORY_SCOPE[kind]
    # Ignore collection timestamps: identical reported price facts do not make new history.
    facts = [[sid, code, *values] for (sid, code), values in sorted(rows.items())]
    fingerprint = hashlib.sha256(json.dumps(facts, default=str, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()
    path = root / scope / (fingerprint + ".json.gz")
    if path.exists():
        return str(path.relative_to(root))
    payload = {"formatVersion": 1, "scope": scope, "kind": kind,
               "archivedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
               "sourceData": data}
    packed = gzip.compress(json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode(), compresslevel=9, mtime=0)
    used = sum(p.stat().st_size for p in root.rglob("*.json.gz"))
    if used + len(packed) > HISTORY_LIMIT:
        raise RuntimeError("History storage safety cap reached; no prices will be published without preserving history")
    if used + len(packed) > HISTORY_LIMIT * 0.75:
        print("::warning::Price history exceeds 75% of the configured storage cap; plan free archive migration")
    path.parent.mkdir(parents=True, exist_ok=True)
    atomic_bytes(path, packed)
    return str(path.relative_to(root))

def restore_files(files):
    for path, content in files.items():
        atomic_bytes(path, content)


def refresh(source, today, full=False):
    name, script, rel, kind, timeout = source
    path = ROOT / rel
    files = {p: p.read_bytes() for p in [path, *(ROOT / rel for rel in RELATED.get(name, ()))]}
    prior = json.loads(files[path])
    old = observations(prior, kind, today)
    # Always seed existing verified data before replacing it, including sources not due today.
    baseline = archive_snapshot(prior, kind, today)
    if name in WEEKLY and not full:
        return {"source": name, "status": "not-due", "cadence": "weekly", "history": baseline, **summary(old, kind)}
    try:
        with tempfile.TemporaryDirectory() as cache:
            extra = ["--cache", cache] if name in {"api-produce", "catalog-price-ranges", "retailer-online-local"} else []
            subprocess.run([sys.executable, str(ROOT / "scripts" / script), *extra],
                           cwd=ROOT, check=True, timeout=timeout)
        candidate = json.loads(path.read_bytes())
        new = observations(candidate, kind, today)
        validate(old, new, kind)
        for related in files:
            if related != path:
                payload = json.loads(related.read_bytes())
                if not payload:
                    raise ValueError("Empty dependent source")
        if kind == "ranges":
            previous = prior.get("coverage", {})
            coverage = candidate.get("coverage", {})
            if coverage.get("observations", 0) * 5 < previous.get("observations", 0) * 4:
                raise ValueError("Underlying range observation coverage regressed")
            if set(previous.get("fullChainArchives", [])) - set(coverage.get("fullChainArchives", [])):
                raise ValueError("Previously complete chain export unavailable")
        history = archive_snapshot(candidate, kind, today)
        changed = sum(old.get(key) != value for key, value in new.items())
        removed = len(old.keys() - new.keys())
        # Keep fresh delivery/coverage metadata even when shelf prices are unchanged.
        status = "updated" if any(p.read_bytes() != old_bytes for p, old_bytes in files.items()) else "unchanged"
        return {"source": name, "status": status, "history": history,
                "changedPriceFacts": changed, "removedPriceFacts": removed, **summary(new, kind)}
    except (subprocess.SubprocessError, OSError, ValueError, TypeError, KeyError, IndexError) as error:
        restore_files(files)
        print(f"::warning::{name} refresh rejected; previous data retained ({type(error).__name__}: {error})", flush=True)
        return {"source": name, "status": "retained", "reason": type(error).__name__,
                "history": baseline, **summary(old, kind)}
    except BaseException:
        restore_files(files)
        raise

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--run-id", required=True)
    parser.add_argument("--full", action="store_true", help="Include full-chain range rebuild")
    args = parser.parse_args()
    now = dt.datetime.now(dt.timezone.utc)
    today = now.astimezone(ZoneInfo("Asia/Jerusalem")).date()
    dest = ROOT / "dist/data/price-refresh-status.json"
    full = args.full or today.weekday() == 6 or not dest.exists()
    results = [refresh(source, today, full) for source in SOURCES]
    report = {"runId": args.run_id, "attemptedAt": now.isoformat(), "localDate": today.isoformat(),
              "fullRefresh": full, "sources": results,
              "historyBytes": sum(p.stat().st_size for p in HISTORY_ROOT.rglob("*.json.gz")),
              "historyLimitBytes": HISTORY_LIMIT,
              "scope": "Verified existing price sources; weekly catalog ranges; exact observations and aggregate range history are distinct"}
    atomic_bytes(dest, (json.dumps(report, ensure_ascii=False, indent=2) + "\\n").encode())
    print(json.dumps(report, ensure_ascii=False), flush=True)

if __name__ == "__main__":
    main()
