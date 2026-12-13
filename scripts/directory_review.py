"""Reconcile a new directory with the exact branch identities behind reviewed pins."""
from collections import Counter
import json
from pathlib import Path
import re
import subprocess


def reviewed_ids(stores):
    script = """import {reviewedDuplicateBranches as aliases} from './dist/reviewed-branch-location-data.mjs';
                import {reviewedBranches,withReviewedAddress} from './dist/reviewed-store-locations.mjs';
                import {readFileSync} from 'node:fs';
                const addresses = JSON.parse(readFileSync(0,'utf8')).filter(s=>withReviewedAddress(s).reviewedAddress);
                console.log(JSON.stringify([...reviewedBranches.keys(), ...aliases.keys(),
                  ...Array.from(aliases.values(), row=>row.canonicalId), ...addresses.map(s=>s.id)]));"""
    data = subprocess.check_output(["node", "--input-type=module", "-e", script],
                                   input=json.dumps(stores,ensure_ascii=False).encode(),
                                   cwd=Path(__file__).resolve().parents[1], timeout=30)
    return set(json.loads(data))


def identity(store):
    if not isinstance(store, dict):
        return None
    key = store.get("id")
    return key if isinstance(key, str) and key.strip() else None


def problem(row, old, reviewed):
    parts = [row.get(k) for k in ("chainId", "subChainId", "storeId")]
    if not all(isinstance(v, str) and v for v in parts) or "|".join(parts) != row["id"]:
        return "inconsistent_id"
    if (row.get("status") not in {"physical","delivery","nonRetail","pharmacy","conflictingLocality"}
            or not isinstance(row.get("name"), str) or not row["name"].strip()
            or not all(isinstance(row.get(k), str) for k in ("city", "address"))):
        return "invalid_branch"
    if any(k in row for k in ("lat", "lon", "coordinateSource")):
        lat, lon = row.get("lat"), row.get("lon")
        if not (row["status"] == "physical" and type(lat) in (int,float) and type(lon) in (int,float)
                and 29.35 <= lat <= 33.5 and 34.15 <= lon <= 35.94
                and str(row.get("coordinateSource")).startswith("https://")):
            return "invalid_coordinates"
    if old and reviewed:
        for key in ("status", "name", "city", "address", "coordinateSource", "lat", "lon"):
            if row.get(key) != old.get(key):
                return "reviewed_" + key + "_changed"


def review_directory(prior, candidate):
    old = {s["id"]:s for s in prior["stores"]}
    protected = reviewed_ids(prior["stores"])
    counts = Counter(map(identity, candidate["stores"]))
    result, issues, seen = [], [], set()

    def reject(key, reason):
        previous = old.get(key)
        if previous:
            result.append({**previous, "retainedAsOf":previous.get("retainedAsOf",prior["asOf"])})
        issues.append({"store":key, "reason":reason, "action":"retained" if previous else "omitted"})

    for row in candidate["stores"]:
        key = identity(row)
        if not key:
            reject(None,"missing_id")
            continue
        if key in seen:
            continue
        seen.add(key)
        if counts[key] > 1:
            reject(key,"duplicate_id")
            continue
        previous = old.get(key, {})
        row.pop("retainedAsOf",None)
        if previous.get("status") == row.get("status") == "physical":
            same = all(previous.get(k)==row.get(k) for k in ("name","city","chainId"))
            address = row.get("address")
            if (same and isinstance(address,str) and address != previous.get("address")
                    and re.sub(r"(?<=[א-ת])(?=[0-9]+$)", " ", address) == previous.get("address")):
                row.setdefault("reportedAddress",address)
                row["address"] = previous["address"]
            if (same and row.get("address")==previous.get("address") and previous.get("coordinateSource")
                    and not any(k in row for k in ("coordinateSource","lat","lon"))):
                for k in ("lat","lon","coordinateSource"):
                    row[k] = previous[k]
        issue = problem(row,previous,key in protected)
        if issue:
            reject(key,issue)
        else:
            result.append(row)
    for key in sorted((protected & old.keys()) - seen):
        reject(key,"missing_reviewed_branch")

    fresh = [s for s in result if "retainedAsOf" not in s]
    old_mapped = sum(bool(s.get("coordinateSource")) for s in old.values())
    if not fresh or len(fresh)*5 < len(old)*4:
        raise ValueError("Invalid or incomplete branch listing")
    if sum(bool(s.get("coordinateSource")) for s in fresh)*5 < old_mapped*4:
        raise ValueError("Verified map coverage regressed")
    candidate["stores"] = result
    counts = Counter(s["status"] for s in result)
    chains = Counter(s["chainId"] for s in result)
    physical = Counter(s["chainId"] for s in result if s["status"]=="physical")
    mapped = [s for s in result if s.get("coordinateSource")]
    pins = Counter(s["chainId"] for s in mapped)
    candidate["coverage"] = {
        "reported":len(result), "feeds":len(chains), **counts, "mapped":len(mapped),
        "unmapped":counts["physical"]-len(mapped), "mappedCities":len({s["city"] for s in mapped if s["city"]}),
        "physicalFeeds":len(physical), "mappedFeeds":len(pins),
        "byChain":{c:{"reported":n,"physical":physical[c],"mapped":pins[c]} for c,n in sorted(chains.items())},
    }
    return issues
