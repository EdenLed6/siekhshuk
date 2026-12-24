"""Refresh only verified price sources; preserve previous files on failed or unsafe refresh."""
import argparse
import datetime as dt
import json
import os
import re
import gzip
import hashlib
from pathlib import Path
from collections import Counter, defaultdict
import subprocess
import sys
import tempfile
import time
from zoneinfo import ZoneInfo
from retailer_reconciliation import audit_changes
from directory_review import review_directory
from chain_evidence import link_directory
from price_row_review import review_price_rows
from range_row_review import review_ranges
from weekly_offers import isolated_offers, review_weekly_offers

ROOT = Path(__file__).resolve().parents[1]
SOURCES = (
    ("api-regional", "refresh_snapshot.py", "dist/data/catalog.json", "catalog", 600),
    ("api-national", "refresh_branch_prices.py", "dist/data/branch-prices.json", "national", 900),
    ("retailer-shufersal", "refresh_retailer_pricebooks.py", "server/retailer-pricebooks.json", "retailer", 360),
    ("api-online", "refresh_online_prices.py", "dist/data/online-stores.json", "online", 360),
    ("api-produce", "refresh_produce.py", "server/produce-observations.json", "produce", 900),
    ("catalog-price-ranges", "refresh_price_ranges.py", "dist/data/price-ranges.json", "ranges", 3600),
)
# Full-chain exports are much heavier than normal price requests; refresh weekly.
WEEKLY = {"catalog-price-ranges"}
# Extra time is available only when daily and weekly jobs have separate budgets.
SPLIT_LIMITS = {"api-regional":900, "api-national":1200, "catalog-price-ranges":7800}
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

def validate(old, new, kind=None, *, retailer_audit=None, diagnostics=None):
    if len(new) * 5 < len(old) * 4:
        raise ValueError("Price observation coverage fell by more than 20%")
    if len({s for s, _ in new}) * 5 < len({s for s, _ in old}) * 4:
        raise ValueError("Store coverage fell by more than 20%")
    reconciled = kind == "retailer" and retailer_audit == old.keys() - new.keys()
    if kind != "ranges" and not reconciled and {c for _, c in old} - {c for _, c in new}:
        raise ValueError("Previously covered barcodes disappeared")
    if len(old.keys() & new.keys()) * 5 < len(old) * 4:
        raise ValueError("Too many previous price identities disappeared")
    regressions = [k for k in old.keys() & new.keys() if new[k][1] < old[k][1]]
    if regressions:
        if diagnostics is not None:
            facts = [{"store":k[0], "code":k[1], "previous":old[k][1].isoformat(),
                      "candidate":new[k][1].isoformat()} for k in sorted(regressions)]
            atomic_bytes(diagnostics, json.dumps(facts).encode())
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
    if kind == "ranges" and "weeklyOffers" in data:
        # The derived comparison subset is not part of the aggregate history fingerprint.
        return {key:value for key,value in data.items() if key != "weeklyOffers"}
    if kind != "online":
        return data
    # Archive statutory price facts, not third-party checkout contents or delivery polygons.
    keys = ("id", "chainId", "subChainId", "storeId", "chain", "asOf", "priceSourceUrl", "prices")
    return {"stores": [{k: s[k] for k in keys if k in s}
                       for s in data["stores"] if s.get("pricebookScope") != "checkout-snapshot"]}

def archive_snapshot(data, kind, today, *, root=None):
    """Immutable, content-addressed snapshots. Source dates are never replaced by capture dates."""
    root = HISTORY_ROOT if root is None else root
    data = archival_source_data(data, kind)
    rows = observations(data, kind, today)
    scope = HISTORY_SCOPE[kind]
    # Ignore collection timestamps: identical reported price facts do not make new history.
    facts = [[sid, code, *values] for (sid, code), values in sorted(rows.items())]
    fingerprint = hashlib.sha256(json.dumps(facts, default=str, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()
    path = root / scope / (fingerprint + ".json.gz")
    if path.exists():
        return path.relative_to(root).as_posix()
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
    return path.relative_to(root).as_posix()

def restore_files(files):
    for path, content in files.items():
        atomic_bytes(path, content)


def review_summary(name, issues):
    if not issues:
        return {}
    root = os.environ.get("PRICE_DIAGNOSTICS")
    if root:
        Path(root).mkdir(parents=True, exist_ok=True)
        atomic_bytes(Path(root) / (name + "-review.json"), json.dumps(issues, ensure_ascii=False).encode())
    return {"reviewCount": len(issues), "reviewsByReason": dict(Counter(i["reason"] for i in issues))}


def run_collector(cmd, kind, cache, timeout, options):
    if kind == "national":
        options["env"] = {**os.environ, "PRICE_NATIONAL_SECONDS": str(timeout - 60)}
    if kind != "ranges":
        return subprocess.run(cmd, cwd=ROOT, check=True, timeout=timeout, **options)
    # Each invocation uses a private working directory. Only verified inputs may be shared.
    env = {**options.get("env", os.environ), "PRICE_RANGE_RUN_ID":os.urandom(16).hex()}
    # Give slow streams one continuous window. Reserve a single short restart
    # for the verified cache, and leave the final 20 job minutes for publication.
    first = min(timeout, max(3600, timeout - 1200))
    for attempt, limit in enumerate((first, timeout - first)):
        try:
            (Path(cache)/"weekly-candidate.json").unlink(missing_ok=True)
            if attempt or first >= timeout:
                env["PRICE_RANGE_FINAL_SECONDS"] = str(max(0, limit - 600))
            return subprocess.run(cmd, cwd=ROOT, check=True, timeout=limit,
                                  env={**env, "PRICE_RANGE_OPTIONAL_SECONDS":str(max(0, limit - 600))})
        except subprocess.TimeoutExpired:
            if attempt or first >= timeout or (Path(cache)/'.rate-limited').exists() or not any(Path(cache).glob('*.csv.gz')):
                raise
            print("::warning::Resuming interrupted exports from this run after receipt checks", flush=True)


def check_collector_output(candidate, kind, failures):
    """Reject broken containers before row review. Keep programming errors fatal."""
    if not isinstance(failures, dict) or any(not isinstance(v, str) or not v for v in failures.values()):
        raise ValueError("Invalid failed-book report")
    if not isinstance(candidate, dict):
        raise ValueError("Invalid price source document")
    if kind == "ranges":
        if not isinstance(candidate["rows"], dict) or not isinstance(candidate["coverage"], dict):
            raise ValueError("Invalid range index or coverage")
    elif kind in {"national", "retailer", "produce"}:
        stores = candidate["stores"]
        expected = list if kind == "national" else dict
        if not isinstance(stores, dict) or any(not isinstance(v, expected) for v in stores.values()):
            raise ValueError("Invalid branch price index")
    elif not isinstance(candidate["stores"], list):
        raise ValueError("Invalid pricebook list")


def branch_withdrawals(prior, candidate, today):
    cutoff = str(today - dt.timedelta(days=30))
    merged = {}
    for data in (prior, candidate):
        for sid, codes in data.get("withdrawals", {}).items():
            for code, stamp in codes.items():
                if stamp >= cutoff:
                    store = merged.setdefault(sid, {})
                    store[code] = max(stamp, store.get(code, ""))
    return merged


def verified_shufersal_peers(report, prior, baseline, today, blocked, retry):
    """An isolated books-only retry may carry a file verified today but published yesterday."""
    if not report or not retry or report.get("localDate") != today.isoformat() or report.get("pendingWeekly"):
        return set()
    rows = [r for r in report["sources"] if r["source"] == "retailer-shufersal"]
    if len(rows) != 1 or rows[0]["status"] != "partial" or rows[0].get("history") != baseline:
        return set()
    row = rows[0]
    verified = set(row.get("verifiedBranches", []))
    held = set(row.get("retainedBranches", []))
    skipped = set(row.get("skippedBranches", []))
    expected_retry = (held | skipped) - blocked
    if ((verified | held) != prior["stores"].keys() or verified & (held | blocked)
            or skipped & prior["stores"].keys() or set(row.get("retryBranches", [])) != expected_retry
            or set(retry) != (expected_retry | held)):
        return set()
    yesterday = (today - dt.timedelta(days=1)).isoformat()
    peers = {sid for sid in verified if sid.startswith("shufersal:shufersal|")
             and prior["stores"][sid]["asOf"] == yesterday}
    # The history fingerprint covers prices. Check the original exclusions and file metadata too.
    if peers and json.loads(gzip.decompress((HISTORY_ROOT / baseline).read_bytes()))["sourceData"] != prior:
        return set()
    return peers


def refresh(source, today, full=False, blocked_stores=frozenset(), *, retry_branches=(), books_report=None,
            weekly_report=None):
    name, script, rel, kind, timeout = source
    path = ROOT / rel
    files = {p: p.read_bytes() for p in [path, *(ROOT / rel for rel in RELATED.get(name, ()))]}
    prior = json.loads(files[path])
    confirmed = set()
    if weekly_report is not None:
        confirmed = set(weekly_report["completedChains"])
        evidence = prior.get("weeklyOffers", {}).get("evidence", {}).get("fullChainArchives", [])
        if (kind != "ranges" or not confirmed or confirmed != set(evidence)
                or weekly_report.get("verifiedArchivesOn") != today.isoformat()):
            raise ValueError("Weekly resume evidence does not match the published report")
    old = observations(prior, kind, today)
    # Always seed existing verified data before replacing it, including sources not due today.
    baseline = archive_snapshot(prior, kind, today)
    if name in WEEKLY and not full:
        return {"source": name, "status": "not-due", "cadence": "weekly", "history": baseline, **summary(old, kind)}
    candidate_coverage = None
    retry_at = None
    retry_details = {}
    branch_report = {}
    audit_root = os.environ.get("PRICE_DIAGNOSTICS")
    if kind == "retailer" and not audit_root:
        audit_root = os.environ.get("PRICE_BOOK_AUDIT")
    if audit_root:
        Path(audit_root).mkdir(parents=True, exist_ok=True)
    try:
        with tempfile.TemporaryDirectory() as cache:
            extra = ["--cache", cache] if name in {"api-produce", "catalog-price-ranges"} else []
            failures = Path(cache) / "failed-books.json"
            if kind in {"catalog", "online", "national", "produce"}:
                extra += ["--review", str(failures)]
            if kind == "retailer":
                audit = Path(audit_root or cache) / "retailer-branches.json"
                extra = ["--audit", str(audit)]
                if retry_branches:
                    extra.extend(["--retry-branches", *sorted(retry_branches)])
                peers = verified_shufersal_peers(books_report, prior, baseline, today, blocked_stores, retry_branches)
                if peers:
                    extra.extend(["--verified-shufersal", *sorted(peers)])
            options = {}
            if blocked_stores and kind in {"retailer", "ranges"}:
                options["env"] = {**os.environ, "PRICE_BLOCKED_STORES": json.dumps(sorted(blocked_stores))}
            try:
                run_collector([sys.executable, str(ROOT / "scripts" / script), *extra], kind, cache, timeout, options)
            finally:
                marker = Path(cache) / "weekly-retry.json"
                if kind == "ranges" and marker.is_file():
                    cooldown = json.loads(marker.read_bytes())
                    retry_at = cooldown["retryNotBefore"]
                    if type(retry_at) is int and retry_at > 0:
                        retry_details["retryNotBefore"] = retry_at
                        progress = cooldown.get("newVerifiedExports")
                        if type(progress) is int and progress >= 0:
                            retry_details["newVerifiedExports"] = progress
            staged = Path(cache) / "weekly-candidate.json"
            interrupted = kind == "ranges" and staged.is_file()
            candidate = json.loads((staged if interrupted else path).read_bytes())
            if kind == "retailer":
                branch_report = json.loads(audit.read_bytes())
                if not isinstance(branch_report, dict) or any(not isinstance(v, dict) for v in branch_report.values()):
                    raise ValueError("Invalid retailer branch report")
                for sid, entry in branch_report.items():
                    if entry.get("status") != "reused":
                        continue
                    original = prior["stores"][sid]
                    updated = candidate["stores"][sid]
                    if (not retry_branches or sid in retry_branches or sid in blocked_stores
                            or (original["asOf"] != today.isoformat() and sid not in peers) or
                            {**original,"prices":None} != {**updated,"prices":None}):
                        raise ValueError("Cannot reuse a failed or changed publication")
                skipped = sorted(sid for sid, entry in branch_report.items() if entry.get("status") == "skipped")
                for sid in skipped:
                    if sid in prior["stores"] or sid in candidate["stores"]:
                        raise ValueError("Only an absent first publication may be skipped")
                    del branch_report[sid]
            failed_books = json.loads(failures.read_bytes()) if failures.exists() else {}
        check_collector_output(candidate, kind, failed_books)
        if confirmed and not confirmed.issubset(candidate["coverage"]["fullChainArchives"]):
            raise ValueError("Weekly resume missing previously verified archives")
        issues = []
        if interrupted:
            if path.read_bytes() != files[path]:
                raise ValueError("Unexpected aggregate write during interrupted exports")
            weekly, issues = isolated_offers(prior, candidate, blocked_stores, today)
            # Only the verified subset changes. National totals, dates and history stay pinned.
            payload = {**prior, "weeklyOffers":weekly}
            payload.pop("withdrawals", None)
            if withdrawals := branch_withdrawals(prior, candidate, today):
                payload["withdrawals"] = withdrawals
            atomic_bytes(path, (json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n").encode())
            missing = candidate["interruptedChains"]
            print("::warning::National ranges retained. Interrupted exports: " + ", ".join(missing), flush=True)
            return {"source":name, "status":"partial", "history":baseline, "aggregateRetained":True,
                    "verifiedArchivesOn":today.isoformat(),
                    "missingRequiredChains":missing, "completedChains":weekly["evidence"]["fullChainArchives"],
                    **retry_details,
                    "metadataChanged":files[path] != path.read_bytes(), "changedPriceFacts":0, "removedPriceFacts":0,
                    **review_summary(name, issues), **summary(old, kind)}
        if kind == "ranges":
            if withdrawals := branch_withdrawals(prior, candidate, today):
                candidate["withdrawals"] = withdrawals
            issues = review_ranges(prior, candidate, today)
            review_weekly_offers(candidate, issues, blocked_stores)
        elif kind != "retailer":
            aliases = json.loads((ROOT / RELATED[name][0]).read_bytes()) if kind == "produce" else None
            if kind == "produce" and (not isinstance(aliases, dict) or
                                      any(not isinstance(v, dict) for v in aliases.values())):
                raise ValueError("Invalid produce alias index")
            issues = review_price_rows(prior, candidate, kind, today, produce_aliases=aliases,
                                       blocked_stores=blocked_stores, failed_books=failed_books)
        details = review_summary(name, issues)
        if kind in ("national", "produce"):
            # Recovered rows remain in the archive, never in the active shopping projection.
            held = {}
            for issue in issues:
                if issue["action"] == "retained" and issue.get("code"):
                    held.setdefault(issue["store"], []).append(issue["code"])
            if held:
                candidate["unverified"] = held
        if failed_books:
            missing = Counter(reason for reason in failed_books.values() if reason.startswith("transport_"))
            if missing:
                details["transportFailures"] = dict(missing)
        if issues or (kind == "ranges" and candidate.get("withdrawals")):
            atomic_bytes(path, (json.dumps(candidate, ensure_ascii=False, separators=(",", ":")) + "\n").encode())
        new = observations(candidate, kind, today)
        if kind == "retailer":
            candidate_coverage = retailer_coverage_change(old, new)
            if audit_root:
                previous_codes = {code for _, code in old}
                candidate_codes = {code for _, code in new}
                changes = {"lostFromAll": sorted(previous_codes - candidate_codes),
                           "newAcrossFeed": sorted(candidate_codes - previous_codes),
                           "retainedBranches": sorted(s for s, a in branch_report.items() if a["status"] == "retained")}
                atomic_bytes(Path(audit_root) / "retailer-coverage.json", json.dumps(changes).encode())
        checked = audit_changes(old, new, candidate, branch_report) if kind == "retailer" else None
        validate(old, new, kind, retailer_audit=checked,
                 diagnostics=Path(audit_root) / (name + "-regressions.json") if audit_root else None)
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
        if issues or details.get("transportFailures"):
            status = "partial"
        if kind == "retailer":
            retained = sorted(s for s,r in branch_report.items() if r["status"] == "retained")
            details = {"candidateCoverage":candidate_coverage, "retainedBranches":retained}
            details["verifiedBranches"] = sorted(s for s,r in branch_report.items() if r["status"] in ("accepted","reused"))
            details["retryBranches"] = sorted(s for s in retained+skipped if s not in blocked_stores)
            if skipped:
                details.update(skippedBranches=skipped,reviewCount=len(skipped),
                               reviewsByReason={"first_publication_unavailable":len(skipped)})
                status = "partial"
            if retained:
                status = "partial"
                print("::warning::Retained prior files for " + ", ".join(retained), flush=True)
        return {"source": name, "status": status, "history": history, "metadataChanged": metadata_changed,
                "changedPriceFacts": changed, "removedPriceFacts": removed, **details, **summary(new, kind)}
    except (subprocess.SubprocessError, OSError, ValueError, TypeError, KeyError, IndexError) as error:
        restore_files(files)
        print(f"::warning::{name} refresh rejected; previous data retained ({type(error).__name__}: {error})", flush=True)
        result = {"source": name, "status": "retained", "reason": type(error).__name__,
                  "history": baseline, **summary(old, kind)}
        if confirmed:
            # The exact same-day files are restored above. Do not merge partial candidates.
            result = {**weekly_report, "reason":type(error).__name__}
            result.pop("retryNotBefore",None)
            result.pop("newVerifiedExports",None)
        if retry_details:
            result.update(retry_details)
            print("::warning::Weekly exports paused after HTTP 503. Earliest retry (Unix time)",retry_at,flush=True)
        if candidate_coverage is not None:
            # Counts are diagnostic only; never publish rejected prices or replace
            # the date/coverage of the last verified data.
            result["candidateCoverage"] = candidate_coverage
            print("Rejected retailer candidate coverage: " + json.dumps(candidate_coverage, sort_keys=True), flush=True)
        return result
    except BaseException:
        restore_files(files)
        raise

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
            review = Path(cache) / "catalog-review.json"
            diagnostics = review_summary(name, json.loads(review.read_bytes())) if review.exists() else {}
        new = json.loads((ROOT / paths[0]).read_bytes())
        if name == "branch-directory":
            diagnostics = review_summary(name, review_directory(prior, new))
        else:
            from refresh_assortment import preserve_listings
            labels = json.loads((ROOT / paths[1]).read_bytes())
            previous_labels = json.loads(files[ROOT / paths[1]])
            if not labels or not isinstance(labels, dict) or not previous_labels.items() <= labels.items():
                raise ValueError("Missing or changed featured labels")
            diagnostics["catalogReview"] = preserve_listings(prior, new)
        atomic_bytes(ROOT / paths[0], (json.dumps(new, ensure_ascii=False, separators=(",", ":")) + "\n").encode())
        if name == "branch-directory":
            # Validate the candidate while the directory backup is still available.
            # The full suite runs again against the final publication.
            subprocess.run(["node", "--test", "tests/store-map.test.mjs"],
                           cwd=ROOT, check=True, timeout=90)
        status = "updated" if any(p.read_bytes()!=b for p,b in files.items()) else "unchanged"
        return {"source": name, "status": "partial" if diagnostics.get("reviewCount") else status, "cadence": "weekly", **diagnostics}
    except (subprocess.SubprocessError, OSError, ValueError, TypeError, KeyError, IndexError) as error:
        restore_files(files)
        print(f"::warning::{name} retained ({type(error).__name__}: {error})", flush=True)
        return {"source": name, "status": "retained", "cadence": "weekly", "reason": type(error).__name__}

def retry_needed(source):
    # Retrying a known row conflict immediately repeats the same upstream requests.
    return (source.get("status") == "retained" or bool(source.get("aggregateRetained")) or bool(source.get("transportFailures"))
            or (source.get("source")=="retailer-shufersal" and
                bool(source.get("retryBranches",source.get("retainedBranches") or source.get("skippedBranches"))))
            or any(key.startswith("transport_") for key in source.get("reviewsByReason", {}))
            or (source.get("status") == "partial" and not source.get("reviewCount")))


BOOK_RECOVERY = "47 5,12 * * *"
BOOK_SCHEDULES = {BOOK_RECOVERY, "23 7,14 * * *"}


def recover_verified_subset(old, result, today, blocked):
    """A failed retry restored its exact input. Preserve the prior exclusions too."""
    verified = set(old.get("verifiedBranches", []))
    if (result.get("status") != "retained" or result.get("reason") not in {"TimeoutExpired", "CalledProcessError"}
            or old.get("status") != "partial" or not old.get("history") or old["history"] != result.get("history")
            or old.get("latestPublication") != today.isoformat() or not old.get("retryBranches")
            or "retainedBranches" not in old or not verified or verified.intersection(blocked)
            or verified.intersection(old["retainedBranches"]) or verified.intersection(old["retryBranches"])
            or verified.intersection(old.get("skippedBranches", []))):
        return result
    books = json.loads((ROOT / "server/retailer-pricebooks.json").read_bytes())["stores"]
    if (set(books) != verified.union(old["retainedBranches"])
            or any(books[sid].get("asOf") != today.isoformat() for sid in verified)):
        return result
    print("::warning::Retailer recovery failed. Keeping only the previously verified subset and exclusions.",
          result["reason"], flush=True)
    return {**old, "recoveryFailure":result["reason"]}


def recover_pricebooks(previous,today):
    if not collection_due(previous,"schedule",str(today),BOOK_RECOVERY):
        raise ValueError("No eligible same-day retailer recovery")
    directory = json.loads((ROOT / "dist/data/branches.json").read_bytes())
    blocked = {s["id"] for s in directory["stores"] if "retainedAsOf" in s}
    source = next(s for s in SOURCES if s[3]=="retailer")
    results = []
    for row in previous["sources"]:
        if row["source"] in PAUSED_SOURCES:
            continue
        if row["source"] == source[0]:
            failed = set(row.get("retryBranches",[])) | set(row.get("retainedBranches",[]))
            refreshed = refresh(source,today,blocked_stores=blocked,retry_branches=failed,books_report=previous)
            refreshed = recover_verified_subset(row, refreshed, today, blocked)
            track_freshness(refreshed,row,today)
            row = refreshed
        results.append(row)
    return results,[]


MORNING = "37 6 * * *"


def weekly_recovery_due(previous, local_date):
    if (previous.get("localDate") != local_date or previous.get("pendingWeekly")
            or previous.get("weeklyRecoveryDate") == local_date):
        return False
    rows = [s for s in previous.get("sources", []) if s.get("source") == "catalog-price-ranges"]
    if len(rows) != 1:
        return False
    row = rows[0]
    progress = row.get("newVerifiedExports")
    if "newVerifiedExports" in row and (type(progress) is not int or progress <= 0):
        return False
    if row.get("status") == "partial":
        if (not row.get("aggregateRetained") or row.get("verifiedArchivesOn") != local_date
                or not row.get("completedChains") or not row.get("missingRequiredChains")
                or progress is None):
            return False
    elif row.get("status") != "retained" or row.get("aggregateRetained"):
        return False
    retry_at = row.get("retryNotBefore")
    return type(retry_at) is int and 0 < retry_at <= time.time()


def weekly_fallback_due(previous, local_date):
    """A delayed local request can replace only an eligible morning continuation."""
    if (previous.get("pendingWeekly") != [] or not re.fullmatch(r"[0-9]+-[0-9]+", str(previous.get("runId", "")))
            or not weekly_recovery_due(previous, local_date)):
        return False
    row = next(s for s in previous["sources"] if s.get("source") == "catalog-price-ranges")
    if "newVerifiedExports" not in row:
        return False
    if row["status"] == "partial":
        completed, missing = row["completedChains"], row["missingRequiredChains"]
        if row["aggregateRetained"] is not True or not isinstance(completed,list) or not isinstance(missing,list):
            return False
        chains = completed + missing
        return all(isinstance(c,str) and c.strip() for c in chains) and len(set(chains)) == len(chains)
    return True


def collection_due(previous, event, local_date, schedule=""):
    """One successful collection per local day; manual dispatch may explicitly override."""
    if event == "workflow_dispatch":
        return True
    # The push trigger exists for bootstrap only. Editing the workflow must not
    # cause another upstream collection after a partial report or rate limit.
    if event == "push":
        return not previous
    sources = previous.get("sources", [])
    missing = previous.get("localDate") != local_date or not sources
    if event=="schedule" and schedule in BOOK_SCHEDULES:
        return not missing and not previous.get("pendingWeekly") and any(
            row.get("source")=="retailer-shufersal" and retry_needed(row) for row in sources)
    # A delayed midnight job can follow the local fallback. Leave partial retries to 03:15.
    if event == "schedule" and schedule in {"0 0 * * *", MORNING}:
        return missing or (schedule == MORNING and weekly_recovery_due(previous, local_date))
    return (missing or bool(previous.get("pendingWeekly"))
            or any(retry_needed(source) and source.get("source") not in WEEKLY for source in sources))


WEEKLY_NAMES = WEEKLY | {source[0] for source in METADATA}


def weekly_due(previous, today, force=False):
    same_day = previous.get("localDate") == today.isoformat()
    if force or not previous or (today.weekday() == 6 and not same_day):
        return set(WEEKLY_NAMES)
    pending = set(previous.get("pendingWeekly", ())) & WEEKLY_NAMES
    # Same-day retries require a separate resume. Carry failures across midnight.
    pending.update(row["source"] for row in previous.get("sources", [])
                   if row.get("source") in WEEKLY_NAMES and retry_needed(row)
                   and (not same_day or row["source"] not in WEEKLY))
    return pending


def track_freshness(row, previous, today):
    stamp = row.get("latestPublication")
    if row["status"] == "not-due":
        return
    if retry_needed(row) or (stamp and stamp < today.isoformat() and stamp == previous.get("latestPublication")):
        row["staleAttempts"] = previous.get("staleAttempts", 0) + 1
        if row["staleAttempts"] >= 2:
            print(f"::warning::{row['source']} needs attention after {row['staleAttempts']} attempts. "
                  f"Latest source date {stamp or 'unavailable'}", flush=True)

def full_collection_due(previous, today, force=False):
    # Retry a failed weekly/initial full collection on the same local day.
    return (bool(weekly_due(previous, today, force)) or today.weekday() == 6
            or (previous.get("localDate") == today.isoformat()
                and previous.get("fullRefresh") is True
                and any(retry_needed(source) for source in previous.get("sources", []))))

def link_range_evidence(results, previous):
    """Keep the produce snapshot that was used to build the weekly index."""
    current = {s["source"]: s for s in results}
    ranges = current["catalog-price-ranges"]
    if ranges["status"] in {"updated", "unchanged", "partial"} and not ranges.get("aggregateRetained"):
        ranges["produceHistory"] = current["api-produce"]["history"]
        return
    prior = {s["source"]: s for s in previous.get("sources", [])}
    old = prior.get("catalog-price-ranges", {})
    if old.get("history") != ranges["history"]:
        raise ValueError("No matching weekly range history")
    # The pre-link report used the same produce snapshot, verified by the range tests.
    ranges["produceHistory"] = old.get("produceHistory") or prior["api-produce"]["history"]


def collect_stage(previous, today, stage, run_id, force=False, recovery=False, resume_weekly=False):
    prior = {row["source"]:row for row in previous.get("sources", [])}
    same_day = previous.get("localDate") == today.isoformat()
    if resume_weekly:
        ranges = prior.get("catalog-price-ranges", {})
        interrupted = (ranges.get("status") == "retained" or ranges.get("aggregateRetained")
                       or "catalog-price-ranges" in previous.get("pendingWeekly", []))
        if stage != "refresh" or force or not same_day or not interrupted:
            raise ValueError("Resume requires today's interrupted weekly update and no full refresh")
        weekly = WEEKLY.copy()
    elif stage == "weekly":
        if previous.get("runId") != run_id or not same_day or not previous.get("pendingWeekly"):
            raise ValueError("Weekly stage needs this run's published daily report")
        weekly = set(previous["pendingWeekly"]) & WEEKLY
    else:
        weekly = weekly_due(previous, today, force)
    if "catalog-price-ranges" in weekly:
        retry_at = prior.get("catalog-price-ranges", {}).get("retryNotBefore")
        if type(retry_at) is int and retry_at > time.time():
            if resume_weekly:
                raise ValueError("Weekly provider cooldown has not elapsed")
            weekly.remove("catalog-price-ranges")
            print("::warning::Weekly provider cooldown still active. Skipping exports.", flush=True)
    # Validate directory disputes before daily prices. The expensive range exports
    # wait until publication, except when bootstrapping without prior evidence.
    pending = sorted(weekly & WEEKLY) if stage == "refresh" and previous else []
    weekly.difference_update(pending)
    results = []
    for source in METADATA:
        name = source[0]
        if name in weekly:
            row = refresh_metadata(source, True)
            track_freshness(row, prior.get(name, {}), today)
        elif name in prior and (same_day or retry_needed(prior[name]) or prior[name]["status"] == "partial"):
            row = prior[name].copy()
        else:
            row = {"source":name, "status":"not-due", "cadence":"weekly"}
        results.append(row)
    directory = json.loads((ROOT / "dist/data/branches.json").read_bytes())
    blocked = {s["id"] for s in directory["stores"] if "retainedAsOf" in s}
    for source in SOURCES:
        name = source[0]
        old = prior.get(name, {})
        if name in WEEKLY:
            collect = name in weekly
        else:
            reuse = recovery and same_day and old and not retry_needed(old) and "branch-directory" not in weekly
            collect = stage != "weekly" and not reuse and not resume_weekly
        if collect:
            if previous and stage != "all" and name in SPLIT_LIMITS:
                source = (*source[:-1], SPLIT_LIMITS[name])
            options = {}
            if (name == "catalog-price-ranges" and stage == "weekly" and same_day
                    and previous.get("weeklyRecoveryDate") == today.isoformat()
                    and old.get("verifiedArchivesOn") == today.isoformat()
                    and old.get("status") == "partial" and old.get("aggregateRetained")):
                options["weekly_report"] = old
            if (name=="retailer-shufersal" and recovery and same_day and old.get("status")=="partial"
                    and old.get("retryBranches") and "branch-directory" not in weekly):
                options["retry_branches"] = set(old["retryBranches"]) | set(old.get("retainedBranches",[]))
            row = refresh(source, today, name in WEEKLY, blocked, **options)
            if options.get("retry_branches"):
                row = recover_verified_subset(old, row, today, blocked)
            track_freshness(row, old, today)
        elif name in WEEKLY and (not old or (not same_day and not retry_needed(old))):
            row = refresh(source, today, False, blocked)
            if old.get("staleAttempts"):
                row["staleAttempts"] = old["staleAttempts"]
        else:
            row = old.copy()
            # Legacy reports lack a verification date. A pending daily stage can carry yesterday's row.
            if (resume_weekly and name == "catalog-price-ranges" and previous.get("pendingWeekly") == []
                    and row.get("aggregateRetained") and row.get("status") == "partial"):
                row.setdefault("verifiedArchivesOn",today.isoformat())
        results.append(row)
    ranges = next(r for r in results if r["source"] == "catalog-price-ranges")
    if "catalog-price-ranges" in weekly or not ranges.get("produceHistory"):
        link_range_evidence(results, previous)
    return results, pending


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--run-id", required=True)
    parser.add_argument("--books-only", action="store_true", help="Retry missing direct books from today's published report")
    parser.add_argument("--stage", choices=("refresh", "weekly", "all"), default="all")
    parser.add_argument("--resume-weekly", action="store_true", help="Retry only interrupted weekly exports from today's published report")
    parser.add_argument("--full", action="store_true", help="Include weekly directory, assortment, delivery and range rebuild")
    parser.add_argument("--recovery", action="store_true", help="Skip redundant nightly collection when a successful report already exists")
    args = parser.parse_args()
    now = dt.datetime.now(dt.timezone.utc)
    today = now.astimezone(ZoneInfo("Asia/Jerusalem")).date()
    dest = ROOT / "dist/data/price-refresh-status.json"
    previous = json.loads(dest.read_text()) if dest.exists() else {}
    schedule = os.environ.get("PRICE_SCHEDULE","")
    missed = os.environ.get("MISSED_DAY")
    weekly_day = os.environ.get("WEEKLY_DAY")
    if weekly_day:
        if (weekly_day != today.isoformat() or missed or not args.recovery or args.books_only
                or args.full or args.resume_weekly or args.stage == "all"):
            parser.error("Weekly fallback requires a standalone recovery for today")
        if args.stage == "refresh":
            if not weekly_fallback_due(previous, weekly_day):
                parser.error("Weekly fallback no longer due")
            schedule = MORNING
        elif previous.get("weeklyRecoveryDate") != weekly_day:
            parser.error("Weekly fallback requires its verified daily stage")
    if missed and args.stage == "refresh":
        if (missed != today.isoformat() or previous.get("localDate", "") >= missed
                or not args.recovery or args.books_only or args.full or args.resume_weekly):
            parser.error("Nightly fallback requires a missing report for today's date")
    if args.books_only and (args.full or args.resume_weekly or args.stage != "refresh"):
        parser.error("--books-only requires a standalone refresh without weekly options")
    if args.recovery and args.stage != "weekly" and not collection_due(previous, "schedule", today.isoformat(),schedule):
        print("A successful local-day refresh already exists; no duplicate collection.")
        return
    direct = args.books_only or (args.recovery and args.stage=="refresh" and schedule in BOOK_SCHEDULES)
    if (args.recovery and args.stage == "refresh" and schedule == MORNING
            and weekly_recovery_due(previous, today.isoformat())):
        args.resume_weekly = True
    if direct:
        results,pending = recover_pricebooks(previous,today)
    else:
        results, pending = collect_stage(previous, today, args.stage, args.run_id, args.full, args.recovery, args.resume_weekly)
    full = not pending and all(row["status"] != "not-due" for row in results)
    results.extend({"source": name, "status": "permission-review", "reason": "Direct storefront collection paused pending permission review"} for name in PAUSED_SOURCES)
    report = {"runId": args.run_id, "attemptedAt": previous["attemptedAt"] if args.stage == "weekly" or args.resume_weekly else now.isoformat(),
              "localDate": today.isoformat(), "pendingWeekly":pending, "stage":args.stage,
              "fullRefresh": full, "sources": results,
              "historyBytes": sum(p.stat().st_size for p in HISTORY_ROOT.rglob("*.json.gz")),
              "historyLimitBytes": HISTORY_LIMIT,
              "scope": "Statutory price sources, weekly assortment and broad ranges; direct storefront collection paused pending permission review; exact observations and aggregate range history are distinct"}
    if args.resume_weekly or previous.get("weeklyRecoveryDate") == today.isoformat():
        report["weeklyRecoveryDate"] = today.isoformat()
    if direct:
        report.update(attemptedAt=previous["attemptedAt"],fullRefresh=previous["fullRefresh"],
                      verification="direct-retailer-only",verifiedAt=now.isoformat())
    link_directory(report)
    atomic_bytes(dest, (json.dumps(report, ensure_ascii=False, indent=2) + "\n").encode())
    if os.environ.get("PRICE_DIAGNOSTICS"):
        subprocess.run(["node", "scripts/price-coverage-gap.mjs"], cwd=ROOT, check=True, timeout=90)
    print(json.dumps(report, ensure_ascii=False), flush=True)

if __name__ == "__main__":
    main()
