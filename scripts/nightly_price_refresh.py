"""Refresh only verified price sources; preserve previous files on failed or unsafe refresh."""
import argparse
import datetime as dt
import json
import gzip
import hashlib
from pathlib import Path
from collections import defaultdict
import subprocess
import sys
import tempfile
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
SOURCES = (
    ("api-regional", "refresh_snapshot.py", "dist/data/catalog.json", "catalog", 600),
    ("api-national", "refresh_branch_prices.py", "dist/data/branch-prices.json", "national", 360),
    ("retailer-shufersal", "refresh_retailer_pricebooks.py", "server/retailer-pricebooks.json", "retailer", 360),
    ("api-online", "refresh_online_prices.py", "dist/data/online-stores.json", "online", 360),
    ("api-produce", "refresh_produce.py", "server/produce-observations.json", "produce", 900),
    ("catalog-price-ranges", "refresh_price_ranges.py", "dist/data/price-ranges.json", "ranges", 1500),
)
# Full-chain exports are much heavier than normal price requests; refresh weekly.
WEEKLY = {"catalog-price-ranges"}
# Do not run commercial storefront collectors until documented permissions are reviewed.
PAUSED_SOURCES = ("online-delivery-coverage", "retailer-online-local")
METADATA = (
    ("branch-directory", "refresh_branches.py", ("dist/data/branches.json",), 900),
    ("assortment-catalog", "refresh_assortment.py", ("dist/data/assortment.json", "dist/data/featured-labels.json"), 600),
)
RELATED = {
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

def retailer_coverage_change(old, new):
    """Aggregate exact identity changes; a net row count cannot reveal delistings."""
    old_codes = {code for _, code in old}
    new_codes = {code for _, code in new}
    def group(rows):
        result = defaultdict(set)
        for sid, code in rows:
            result[sid].add(code)
        return result
    def changes(before, after):
        return {"previous": len(before), "candidate": len(after),
                "missing": len(before - after), "added": len(after - before)}
    old_stores, new_stores = group(old), group(new)
    return {"barcodes": changes(old_codes, new_codes),
            "observations": changes(old.keys(), new.keys()),
            "branches": [{"id": sid, **changes(old_stores.get(sid, set()), new_stores.get(sid, set()))}
                         for sid in sorted(old_stores.keys() | new_stores.keys())]}

def range_candidate_diagnostics(old, new, prior_coverage, candidate_coverage):
    """Count rejected aggregate differences without exposing rejected prices."""
    common=old.keys() & new.keys()
    regressed=sorted(k for k in common if new[k][1]<old[k][1])
    shrink=sorted(k for k in common if new[k][6]<old[k][6])
    removed=sorted(old.keys()-new.keys())
    changed_scope=({c for _,c in old}&{c for _,c in new})-{c for _,c in common}
    return {"previousRows":len(old),"candidateRows":len(new),
            "regressedPublicationCount":len(regressed),
            "regressedPublicationExamples":[{"scope":k[0],"code":k[1],"previousLatest":old[k][1].isoformat(),
                "candidateLatest":new[k][1].isoformat(),"previousBranches":old[k][6],"candidateBranches":new[k][6]} for k in regressed[:25]],
            "smallerBranchCoverageCount":len(shrink),"removedRangeCount":len(removed),
            "removedRangeExamples":[{"scope":k[0],"code":k[1]} for k in removed[:25]],
            "scopeChangedCount":len(changed_scope),
            "previousObservations":prior_coverage.get("observations"),
            "candidateObservations":candidate_coverage.get("observations"),
            "missingCompleteChains":sorted(set(prior_coverage.get("fullChainArchives",[]))-set(candidate_coverage.get("fullChainArchives",[])))}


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

def archival_source_data(data, kind):
    if kind != "online":
        return data
    # Archive statutory price facts, not third-party checkout contents or delivery polygons.
    keys = ("id", "chainId", "subChainId", "storeId", "chain", "asOf", "priceSourceUrl", "prices")
    return {"stores": [{k: s[k] for k in keys if k in s}
                       for s in data["stores"] if s.get("pricebookScope") != "checkout-snapshot"]}

def report_summary(data, rows, kind, today):
    result = summary(rows, kind)
    if kind == "online":
        archived = observations(archival_source_data(data, kind), kind, today)
        result["archivedPriceFacts"] = summary(archived, kind)
        result["excludedCheckoutObservations"] = len(rows) - len(archived)
    return result


def history_fingerprint(rows):
    facts = [[sid, code, *values] for (sid, code), values in sorted(rows.items())]
    return hashlib.sha256(json.dumps(facts, default=str, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()


def audit_history(root, today):
    """Read-only audit of stored price facts, without contacting any source."""
    root = Path(root)
    if not root.is_dir() or root.is_symlink():
        raise ValueError("Missing or unsafe history root")
    counts = {}
    for kind, scope in HISTORY_SCOPE.items():
        folder = root / scope
        if not folder.is_dir() or folder.is_symlink():
            raise ValueError("Missing or unsafe history scope: " + scope)
        files = sorted(folder.glob("*.json.gz"))
        if not files:
            raise ValueError("Empty history scope: " + scope)
        for path in files:
            if path.is_symlink() or not path.is_file():
                raise ValueError("Unsafe history object")
            with gzip.open(path, "rt", encoding="utf-8") as stream:
                payload = json.load(stream)
            if payload.get("formatVersion") != 1 or payload.get("scope") != scope or payload.get("kind") != kind:
                raise ValueError("Invalid history envelope: " + path.name)
            rows = observations(payload["sourceData"], kind, today)
            if path.name != history_fingerprint(rows) + ".json.gz":
                raise ValueError("History fingerprint mismatch: " + path.name)
        counts[scope] = len(files)
    return counts


def audit_refresh_report(report, root, today):
    """Verify report references and their archived publication summaries, not live freshness."""
    root = Path(root)
    kinds = {source[0]: source[3] for source in SOURCES}
    kinds["produce-price-ranges"] = "ranges"
    seen = set()
    for entry in report["sources"]:
        name = entry["source"]
        if name in seen:
            raise ValueError("Duplicate refresh source: " + name)
        seen.add(name)
        if name not in kinds:
            if "history" in entry:
                raise ValueError("Unexpected history reference")
            continue
        kind = kinds[name]
        scope = HISTORY_SCOPE[kind]
        relative = entry.get("history")
        if not isinstance(relative, str):
            raise ValueError("Missing history reference: " + name)
        parts = relative.split("/")
        if len(parts) != 2 or parts[0] != scope or len(parts[1]) != 72 or not parts[1].endswith(".json.gz") or any(c not in "0123456789abcdef" for c in parts[1][:-8]):
            raise ValueError("Invalid history reference: " + name)
        path = root / relative
        if root.is_symlink() or path.parent.is_symlink() or path.is_symlink() or not path.is_file():
            raise ValueError("Missing or unsafe history reference: " + name)
        with gzip.open(path, "rt", encoding="utf-8") as stream:
            payload = json.load(stream)
        if payload.get("formatVersion") != 1 or payload.get("scope") != scope or payload.get("kind") != kind:
            raise ValueError("Invalid history envelope: " + name)
        rows = observations(payload["sourceData"], kind, today)
        if path.name != history_fingerprint(rows) + ".json.gz":
            raise ValueError("History fingerprint mismatch: " + name)
        # Online report totals historically include checkout observations that
        # are deliberately excluded from statutory history. Do not equate them.
        if kind != "online" or "archivedPriceFacts" in entry:
            reported = entry if kind != "online" else entry["archivedPriceFacts"]
            for key, value in summary(rows, kind).items():
                if reported.get(key) != value:
                    raise ValueError("History summary mismatch: " + name + " / " + key)
            if kind == "online":
                excluded = entry.get("excludedCheckoutObservations")
                if type(excluded) is not int or excluded < 0 or entry.get("observations") != len(rows) + excluded:
                    raise ValueError("Online observation partition mismatch")
    if not set(source[0] for source in SOURCES).issubset(seen):
        raise ValueError("Missing required refresh sources")
    return len(seen)


def archive_snapshot(data, kind, today, *, root=None):
    """Immutable, content-addressed snapshots. Source dates are never replaced by capture dates."""
    root = HISTORY_ROOT if root is None else root
    data = archival_source_data(data, kind)
    rows = observations(data, kind, today)
    scope = HISTORY_SCOPE[kind]
    # Ignore collection timestamps: identical reported price facts do not make new history.
    fingerprint = history_fingerprint(rows)
    path = root / scope / (fingerprint + ".json.gz")
    if path.exists() or path.is_symlink():
        # Never silently accept a corrupt or substituted history object.
        if path.is_symlink() or not path.is_file():
            raise ValueError("Unsafe history object")
        with gzip.open(path, "rt", encoding="utf-8") as archived:
            existing = json.load(archived)
        if (existing.get("formatVersion") != 1 or existing.get("scope") != scope
                or existing.get("kind") != kind
                or observations(existing["sourceData"], kind, today) != rows):
            raise ValueError("History object does not match its price identity")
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


def refresh(source, today, full=False, weekly_evidence_dir=None, retailer_diagnostic_dir=None):
    name, script, rel, kind, timeout = source
    path = ROOT / rel
    files = {p: p.read_bytes() for p in [path, *(ROOT / rel for rel in RELATED.get(name, ()))]}
    prior = json.loads(files[path])
    old = observations(prior, kind, today)
    # Always seed existing verified data before replacing it, including sources not due today.
    baseline = archive_snapshot(prior, kind, today)
    if name in WEEKLY and not full:
        return {"source": name, "status": "not-due", "cadence": "weekly", "history": baseline, **report_summary(prior, old, kind, today)}
    candidate_coverage = None
    range_diagnostics = None
    try:
        with tempfile.TemporaryDirectory() as cache:
            extra = ["--cache", cache] if name in {"api-produce", "catalog-price-ranges"} else []
            if name == "retailer-shufersal" and retailer_diagnostic_dir is not None:
                extra += ["--diagnostic-dir", str(retailer_diagnostic_dir)]
            if name == "catalog-price-ranges" and weekly_evidence_dir is not None:
                extra += ["--shadow-evidence-dir", str(weekly_evidence_dir)]
            subprocess.run([sys.executable, str(ROOT / "scripts" / script), *extra],
                           cwd=ROOT, check=True, timeout=timeout)
        candidate = json.loads(path.read_bytes())
        new = observations(candidate, kind, today)
        if kind == "retailer":
            candidate_coverage = retailer_coverage_change(old, new)
        if kind == "ranges":
            range_diagnostics = range_candidate_diagnostics(old, new, prior.get("coverage", {}), candidate.get("coverage", {}))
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
        # A new collection date alone is not a new price observation.
        metadata_changed = any(p.read_bytes() != old_bytes for p, old_bytes in files.items())
        status = "updated" if changed or removed else "unchanged"
        return {"source": name, "status": status, "history": history, "metadataChanged": metadata_changed,
                "changedPriceFacts": changed, "removedPriceFacts": removed, **report_summary(candidate, new, kind, today)}
    except (subprocess.SubprocessError, OSError, ValueError, TypeError, KeyError, IndexError) as error:
        restore_files(files)
        print(f"::warning::{name} refresh rejected; previous data retained ({type(error).__name__}: {error})", flush=True)
        result = {"source": name, "status": "retained", "reason": type(error).__name__,
                  "history": baseline, **summary(old, kind)}
        if candidate_coverage is not None:
            # Counts are diagnostic only; never publish rejected prices or replace
            # the date/coverage of the last verified data.
            result["candidateCoverage"] = candidate_coverage
            print("Rejected retailer candidate coverage: " + json.dumps(candidate_coverage, sort_keys=True), flush=True)
        if range_diagnostics is not None:
            result["candidateRangeDiagnostics"] = range_diagnostics
            print("Rejected range candidate diagnostics: " + json.dumps(range_diagnostics, sort_keys=True), flush=True)
        return result
    except BaseException:
        restore_files(files)
        raise

def sync_produce_ranges(today):
    """Recompute the cheap derived rows after accepted or retained sources.
    
    An unsafe derived index aborts the refresh before any data can be committed.
    The weekly package collection and its coverage checks remain unchanged.
    """
    from produce_range_index import rebuild_produce_ranges
    path = ROOT / "dist/data/price-ranges.json"
    prior = json.loads(path.read_bytes())
    produce = json.loads((ROOT / "server/produce-observations.json").read_bytes())
    directory = json.loads((ROOT / "dist/data/branches.json").read_bytes())
    observations(produce, "produce", today)
    old = observations(prior, "ranges", today)
    candidate = rebuild_produce_ranges(prior, produce, directory, today)
    new = observations(candidate, "ranges", today)
    validate(old, new, "ranges")
    if candidate["coverage"]["observations"] * 5 < prior["coverage"]["observations"] * 4:
        raise ValueError("Underlying range observation coverage regressed")
    # Preserve both the previous and accepted derived facts before publication.
    archive_snapshot(prior, "ranges", today)
    history = archive_snapshot(candidate, "ranges", today)
    changed = sum(old.get(key) != value for key, value in new.items())
    removed = len(old.keys() - new.keys())
    if candidate != prior:
        atomic_bytes(path, (json.dumps(candidate, ensure_ascii=False, separators=(",", ":")) + "\n").encode())
    return {"source": "produce-price-ranges", "status": "updated" if changed or removed else "unchanged",
            "cadence": "daily-derived", "history": history, "metadataChanged": candidate != prior,
            "changedPriceFacts": changed, "removedPriceFacts": removed, **summary(new, "ranges")}


def refresh_metadata(source, full):
    name, script, paths, timeout = source
    files = {ROOT / rel: (ROOT / rel).read_bytes() for rel in paths}
    prior = json.loads(files[ROOT / paths[0]])
    if not full:
        return {"source": name, "status": "not-due", "cadence": "weekly"}
    try:
        with tempfile.TemporaryDirectory() as cache:
            extra = ["--cache", cache] + (["--public-register-only"] if name == "branch-directory" else [])
            subprocess.run([sys.executable, str(ROOT / "scripts" / script), *extra],
                           cwd=ROOT, check=True, timeout=timeout)
        new = json.loads((ROOT / paths[0]).read_bytes())
        if name == "branch-directory":
            old_stores = {s["id"]: s for s in prior["stores"]}
            current = {s["id"]: s for s in new["stores"]}
            if len(current) != len(new["stores"]) or len(current) * 5 < len(old_stores) * 4:
                raise ValueError("Invalid or incomplete branch listing")
            # Preserve previously verified coordinates only for identical store identity and address.
            for key, store in current.items():
                old = old_stores.get(key, {})
                if store.get("status") == old.get("status") == "physical" and all(store.get(k)==old.get(k) for k in ("city","address")) and not store.get("coordinateSource") and old.get("coordinateSource"):
                    for k in ("lat", "lon", "coordinateSource"):
                        store[k] = old[k]
            old_mapped = sum(bool(v.get("coordinateSource")) for v in old_stores.values())
            mapped = [v for v in current.values() if v.get("coordinateSource") and v.get("status") == "physical"]
            if len(mapped) * 5 < old_mapped * 4:
                raise ValueError("Verified map coverage regressed")
            coverage = new["coverage"]
            coverage["mapped"] = len(mapped)
            coverage["unmapped"] = coverage["physical"] - len(mapped)
            coverage["mappedCities"] = len({v["city"] for v in mapped if v.get("city")})
            coverage["mappedFeeds"] = len({v["chainId"] for v in mapped})
            for chain, stats in coverage["byChain"].items():
                stats["mapped"] = sum(v["chainId"] == chain for v in mapped)
            atomic_bytes(ROOT / paths[0], (json.dumps(new, ensure_ascii=False, separators=(",", ":")) + "\n").encode())
        else:
            keys = {str(r[0]).lstrip("0") for r in new["rows"]}
            prior_keys = {str(r[0]).lstrip("0") for r in prior["rows"]}
            if len(keys) != len(new["rows"]) or len(keys & prior_keys) * 5 < len(prior_keys) * 4:
                raise ValueError("Incomplete product catalog")
            if not json.loads((ROOT / paths[1]).read_bytes()):
                raise ValueError("Empty featured labels")
        return {"source": name, "status": "updated" if any(p.read_bytes()!=b for p,b in files.items()) else "unchanged", "cadence": "weekly"}
    except (subprocess.SubprocessError, OSError, ValueError, TypeError, KeyError, IndexError) as error:
        restore_files(files)
        print(f"::warning::{name} retained ({type(error).__name__}: {error})", flush=True)
        return {"source": name, "status": "retained", "cadence": "weekly", "reason": type(error).__name__}

def collection_due(previous, event, local_date):
    """One successful collection per local day; manual dispatch may explicitly override."""
    if event == "workflow_dispatch":
        return True
    # The push trigger exists for bootstrap only. Editing the workflow must not
    # cause another upstream collection after a partial report or rate limit.
    if event == "push":
        return not previous
    sources = previous.get("sources", [])
    return (previous.get("localDate") != local_date or not sources
            or any(source.get("status") == "retained" for source in sources))

def recovery_result(previous, name, today, full, weekly=False):
    """Reuse only successful reports for the same local day and cadence."""
    if previous.get("localDate") != today.isoformat():
        return None
    matches = [row for row in previous.get("sources", []) if row.get("source") == name]
    if len(matches) != 1:
        return None
    row = matches[0]
    if row.get("status") not in {"updated", "unchanged", "not-due"}:
        return None
    if row["status"] == "not-due" and (not weekly or full):
        return None
    return {**row, "reusedFromRun": row.get("reusedFromRun") or previous.get("runId")}


def full_collection_due(previous, today, force=False):
    # Retry a failed weekly/initial full collection on the same local day.
    return (force or today.weekday() == 6 or not previous
            or (previous.get("localDate") == today.isoformat()
                and previous.get("fullRefresh") is True
                and any(source.get("status") == "retained" for source in previous.get("sources", []))))

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--run-id", required=True)
    parser.add_argument("--full", action="store_true", help="Include weekly directory, assortment, delivery and range rebuild")
    parser.add_argument("--weekly-evidence-dir", type=Path, help="Optional bounded source evidence from the same weekly collection")
    parser.add_argument("--retailer-diagnostic-dir", type=Path, help="Optional bounded missing-identity diagnostics")
    parser.add_argument("--recovery", action="store_true", help="Skip redundant nightly collection when a successful report already exists")
    args = parser.parse_args()
    now = dt.datetime.now(dt.timezone.utc)
    today = now.astimezone(ZoneInfo("Asia/Jerusalem")).date()
    dest = ROOT / "dist/data/price-refresh-status.json"
    previous = json.loads(dest.read_text()) if dest.exists() else {}
    if args.recovery and not collection_due(previous, "schedule", today.isoformat()):
        print("A successful local-day refresh already exists; no duplicate collection.")
        return
    full = full_collection_due(previous, today, args.full)
    # Weekly metadata precedes price refreshes, which depend on the branch and product indexes.
    results = []
    for source in METADATA:
        reused = recovery_result(previous, source[0], today, full, weekly=True) if args.recovery else None
        results.append(reused if reused is not None else refresh_metadata(source, full))
    for source in SOURCES:
        reused = recovery_result(previous, source[0], today, full, weekly=source[0] in WEEKLY) if args.recovery else None
        results.append(reused if reused is not None else refresh(source, today, full, args.weekly_evidence_dir, args.retailer_diagnostic_dir))
    # Always synchronize weighed ranges, even when the weekly package index is not due or retained.
    results.append(sync_produce_ranges(today))
    results.extend({"source": name, "status": "permission-review", "reason": "Direct storefront collection paused pending permission review"} for name in PAUSED_SOURCES)
    report = {"runId": args.run_id, "attemptedAt": now.isoformat(), "localDate": today.isoformat(),
              "fullRefresh": full, "sources": results,
              "historyBytes": sum(p.stat().st_size for p in HISTORY_ROOT.rglob("*.json.gz")),
              "historyLimitBytes": HISTORY_LIMIT,
              "scope": "Statutory price sources, weekly assortment and broad ranges; direct storefront collection paused pending permission review; exact observations and aggregate range history are distinct"}
    atomic_bytes(dest, (json.dumps(report, ensure_ascii=False, indent=2) + "\n").encode())
    print(json.dumps(report, ensure_ascii=False), flush=True)

if __name__ == "__main__":
    main()
