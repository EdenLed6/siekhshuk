"""Verify saved produce ranges without contacting any price provider."""
from collections import Counter, defaultdict
import csv
from decimal import Decimal
import gzip
import hashlib
from io import TextIOWrapper
from datetime import date
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from urllib.parse import urlsplit
from zipfile import ZipFile

from produce_range_index import rebuild_produce_ranges

repo = os.environ["GITHUB_REPOSITORY"]
today = date(2026, 12, 9)


def saved(artifact, path):
    with path.open("wb") as stream:
        subprocess.run(["gh", "api", f"repos/{repo}/actions/artifacts/{artifact}/zip"],
                       check=True, stdout=stream, timeout=150)
    return ZipFile(path)


with tempfile.TemporaryDirectory() as tmp:
    path = Path(tmp) / "snapshot.zip"
    with saved(16314313014, path) as archive:
        index, produce, directory = [json.loads(archive.read(name)) for name in (
            "dist/data/price-ranges.json", "server/produce-observations.json", "dist/data/branches.json")]
    with saved(16314213020, path) as archive:
        files = archive.namelist()
        raw_types = Counter(Path(name).suffix for name in files)
        csv_names = [name for name in files if name.endswith(".csv.gz")]
        raw_other = [name for name in files if name not in csv_names]
        manifest = json.loads(archive.read(next(n for n in files if Path(n).name == "manifest.json")))
        targets = defaultdict(list)
        for branch, items in produce["stores"].items():
            for key, item in items.items():
                targets[(branch, str(item["code"]).lstrip("0"))].append((key, item))
        raw_matches = set()
        covered = set()
        for chain_info in manifest["chains"]:
            if chain_info["status"] != "captured":
                continue
            chain = chain_info["chain"]
            found = {}
            for record in chain_info["files"]:
                name = record["name"] if "name" in record else record["filename"]
                member = next(n for n in files if Path(n).name == Path(name).name)
                data = archive.read(member)
                assert hashlib.sha256(data).hexdigest() == record["sha256"]
                found[Path(member).name.split("-")[-1].removesuffix(".csv.gz")] = member
            coverage = found["כיסוי יומי"]
            prices = found["מחירים"]
            days = {}
            with archive.open(coverage) as src, gzip.GzipFile(fileobj=src) as unzip, TextIOWrapper(unzip, encoding="utf-8-sig") as stream:
                for row in csv.DictReader(stream):
                    branch = "|".join((chain, row["sub_chain_id"], row["store_id"]))
                    days[branch] = max(days.get(branch, ""), row["price_file_time"][:10])
            with archive.open(prices) as src, gzip.GzipFile(fileobj=src) as unzip, TextIOWrapper(unzip, encoding="utf-8-sig") as stream:
                for row in csv.DictReader(stream):
                    if row.get("last_seen_date"):
                        continue
                    branch = "|".join((chain, row["sub_chain_id"], row["store_id"]))
                    code = row["item_code"].lstrip("0")
                    for key, item in targets.get((branch, code), ()):
                        covered.add((key, branch))
                        if item["date"] == days.get(branch) and row.get("item_price") and Decimal(row["item_price"]) * 100 == item["agorot"]:
                            raw_matches.add((key, branch))


physical = {branch["id"] for branch in directory["stores"] if branch["status"] == "physical"}
replayed = rebuild_produce_ranges(index, produce, directory, today)
scope = {key for key in index["rows"] if key.startswith("produce:")}
assert scope == {key for key in replayed["rows"] if key.startswith("produce:")}
assert all(replayed["rows"][key] == index["rows"][key] for key in index["rows"] if key not in scope)
assert len(scope) == 18
summary = Counter()
report = {}
for key in sorted(scope):
    row = index["rows"][key]
    observations = []
    for branch, items in produce["stores"].items():
        item = items.get(key)
        if item is None:
            continue
        age = (today - date.fromisoformat(item["date"])).days
        if branch not in physical or not 0 <= age < 30:
            summary["ineligible"] += 1
            continue
        observations.append((branch, item))
        summary["eligible"] += 1
        summary["sourceHosts:" + str(urlsplit(item["sourceUrl"]).hostname)] += 1
    summary["weeklyRawMatches"] += sum((key, b) in raw_matches for b, _ in observations)
    summary["weeklyRawFullRanges"] += all((key, b) in raw_matches for b, _ in observations)
    amounts = [item["agorot"] for _, item in observations]
    dates = [item["date"] for _, item in observations]
    low, high = min(amounts), max(amounts)
    min_branch, max_branch = index["stores"][row[6]], index["stores"][row[7]]
    endpoints = {"min": (key, min_branch) in raw_matches,
                 "max": (key, max_branch) in raw_matches}
    summary["rawEndpoints"] += sum(endpoints.values())
    summary["bothRawEndpoints"] += all(endpoints.values())
    summary["oneRawEndpoint"] += sum(endpoints.values()) == 1
    flags = {
        "prices": row[:2] == [low, high],
        "branches": row[2] == len({branch for branch, _ in observations}),
        "chains": row[5] == len({branch.split("|")[0] for branch, _ in observations}),
        "dates": [index["dates"][idx] for idx in row[3:5]] == [min(dates), max(dates)],
        "minSource": any((b, i["agorot"], str(i["code"])) == (min_branch, low, str(row[8])) for b, i in observations),
        "maxSource": any((b, i["agorot"], str(i["code"])) == (max_branch, high, str(row[9])) for b, i in observations),
        "replay": row == replayed["rows"][key],
    }
    summary["fullyMatched"] += all(flags.values())
    report[key] = {"rawEndpoints": endpoints,"weeklyRawMatches": sum((key, b) in raw_matches for b, _ in observations),
                   "agorot": [low, high], "dates": [min(dates), max(dates)],
                   "branches": row[2], "chains": row[5], "flags": flags,
                   "extrema": [{**i, "branch": b} for b, i in observations
                               if (b, i["agorot"]) in [(min_branch, low), (max_branch, high)]]}
summary = {**summary, "ranges": len(scope), "rawTypes": raw_types, "otherSourceFiles": raw_other,
           "csvFiles": len(csv_names), "distinctPhysicalBranches": len(physical.intersection(produce["stores"]))}
Path(sys.argv[1]).write_text(json.dumps({"summary": summary, "ranges": report}, ensure_ascii=False, indent=2))
print("PRODUCE_RANGES", json.dumps({"summary": summary, "ranges": [
    [key, r["agorot"], r["branches"], r["dates"], r["rawEndpoints"], all(r["flags"].values())] for key, r in report.items()]}))
