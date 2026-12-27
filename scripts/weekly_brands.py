"""Rebuild identity metadata only from this week's verified product tables."""
import argparse
import json
from pathlib import Path
import re
import subprocess
import tempfile
from urllib.parse import urlencode

from refresh_price_ranges import AGG, APPEND, DATA, ROOT, _validated, read_json, rows

TABLE = "מוצרים"
FIELDS = ("item_code", "last_seen_date", "item_name", "manufacturer_item_description",
          "manufacturer_name", "quantity", "unit_qty", "is_weighted", "item_type")


def verified(path, receipt):
    return not path.is_symlink() and not path.with_suffix(".verified").is_symlink() and _validated(path, receipt)


def collect(cache, day, required, codes):
    directory = cache / "directory.json"
    if not verified(directory, {"source": AGG+"chains", "date": day}):
        raise ValueError("Unverified weekly directory")
    chains = read_json(directory)["chains"]
    if (len({c["chain"] for c in chains}) != len(chains) or
            len({c["dataset_id"] for c in chains}) != len(chains)):
        raise ValueError("Ambiguous chain directory")
    sources = []
    for chain in chains:
        name, dataset = chain["chain"], chain["dataset_id"]
        if not re.fullmatch(r"[a-zA-Z0-9_-]+", dataset):
            raise ValueError("Invalid dataset identifier")
        path = cache / (dataset+"-"+TABLE+".csv.gz")
        source = APPEND+dataset+"/download.csv?"+urlencode({"current": "true", "table": TABLE})
        if verified(path, {"chain": name, "date": day, "source": source}):
            sources.append((name, path))
    if len(required)<2 or not required.issubset({name for name, _ in sources}):
        raise ValueError("Missing required verified product table")
    evidence = {}
    for name, path in sorted(sources):
        count = 0
        for row in rows(path):
            if not all(key in row for key in FIELDS):
                raise ValueError("Incomplete product table schema")
            code = (row["item_code"] or "").lstrip("0")
            if code not in codes or row["last_seen_date"] or None in row:
                continue
            values = [row[key] for key in FIELDS[2:]]
            if any(value is None or len(value)>1024 for value in values):
                continue
            evidence.setdefault(code, []).append([name, *values])
            count += 1
        if not count and name in required:
            raise ValueError("No usable catalog rows for required chain")
    return evidence


def refresh(cache, day, diagnostics):
    report = read_json(DATA / "price-refresh-status.json")
    if report["localDate"] != day or report["stage"] != "weekly":
        raise ValueError("Expected a matching weekly report")
    required = set(read_json(DATA / "price-ranges.json")["coverage"]["fullChainArchives"])
    codes = {row[0].lstrip("0") for row in read_json(DATA / "assortment.json")["rows"]}
    evidence = collect(cache, day, required, codes)
    target = DATA / "product-identities.json"
    with tempfile.TemporaryDirectory(dir=DATA) as directory:
        raw = Path(directory) / "titles.json"
        candidate = Path(directory) / "identities.json"
        raw.write_text(json.dumps(evidence, ensure_ascii=False), encoding="utf8")
        subprocess.run(["node", "scripts/brand-archive.mjs", raw, day, candidate], check=True, cwd=ROOT)
        audit = subprocess.run(["node", "scripts/brand-coverage.mjs", "--candidate", candidate],
                               capture_output=True, text=True, encoding="utf8", check=True, cwd=ROOT)
        metrics = json.loads(audit.stdout)["metrics"]
        diagnostics.mkdir(exist_ok=True, parents=True)
        (diagnostics/"brand-coverage.json").write_text(json.dumps({"date": day, **metrics}), encoding="utf8")
        print("Weekly brand coverage", metrics["active"]-metrics["unresolved"], "/", metrics["active"])
        candidate.replace(target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("cache", type=Path)
    parser.add_argument("day")
    parser.add_argument("diagnostics", type=Path)
    args = parser.parse_args()
    refresh(args.cache, args.day, args.diagnostics)
