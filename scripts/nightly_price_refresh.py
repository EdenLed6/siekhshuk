"""Refresh only verified price sources; preserve previous files on failed or unsafe refresh."""
import argparse
import datetime as dt
import json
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
)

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
        if not sid or not str(code).isdigit() or len(str(code)) > 14:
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
    else:
        raise ValueError("Unknown price format")
    if not rows:
        raise ValueError("Empty price observations")
    return rows

def validate(old, new):
    if len(new) * 5 < len(old) * 4:
        raise ValueError("Price observation coverage fell by more than 20%")
    if len({s for s, _ in new}) * 5 < len({s for s, _ in old}) * 4:
        raise ValueError("Store coverage fell by more than 20%")
    if {c for _, c in old} - {c for _, c in new}:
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

def summary(rows):
    dates = [value[1] for value in rows.values()]
    return {"observations": len(rows), "stores": len({s for s, _ in rows}),
            "oldestPublication": min(dates).isoformat(), "latestPublication": max(dates).isoformat()}

def refresh(source, today):
    name, script, rel, kind, timeout = source
    path = ROOT / rel
    previous = path.read_bytes()
    old = observations(json.loads(previous), kind, today)
    try:
        subprocess.run([sys.executable, str(ROOT / "scripts" / script)], cwd=ROOT, check=True, timeout=timeout)
        candidate = json.loads(path.read_bytes())
        new = observations(candidate, kind, today)
        validate(old, new)
        if old == new:
            atomic_bytes(path, previous)
            status = "unchanged"
        else:
            status = "updated"
        return {"source": name, "status": status, **summary(new)}
    except (subprocess.SubprocessError, OSError, ValueError, TypeError, KeyError, IndexError) as error:
        atomic_bytes(path, previous)
        print(f"::warning::{name} refresh rejected; previous data retained ({type(error).__name__})", flush=True)
        return {"source": name, "status": "retained", "reason": type(error).__name__, **summary(old)}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--run-id", required=True)
    args = parser.parse_args()
    now = dt.datetime.now(dt.timezone.utc)
    today = now.astimezone(ZoneInfo('Asia/Jerusalem')).date()
    results = [refresh(source, today) for source in SOURCES]
    report = {"runId": args.run_id, "attemptedAt": now.isoformat(), "sources": results,
              "scope": "Existing starter-product API snapshots and selected Shufersal full pricebooks; not all products or retailers"}
    dest = ROOT / "dist/data/price-refresh-status.json"
    atomic_bytes(dest, (json.dumps(report, ensure_ascii=False, indent=2) + "\n").encode())
    print(json.dumps(report, ensure_ascii=False), flush=True)
    if all(row["status"] == "retained" for row in results):
        print("::warning::All sources retained their previous prices", flush=True)

if __name__ == "__main__":
    main()
