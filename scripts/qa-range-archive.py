"""Inventory saved range candidates and regression diagnostics without source requests."""
import gzip
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from zipfile import ZipFile

repo = os.environ["GITHUB_REPOSITORY"]
original = {16314213020, 16314313014, 16314511564}
keys = (b"regressedPublication", b"Source date regressed", b"candidateDiagnostics",
        b"candidateRangeDiagnostics", b"fullChainArchives")


def get(path, *flags):
    return subprocess.check_output(["gh", "api", *flags, f"repos/{repo}/{path}"])


def check_json(data, name):
    if not any(k in data for k in keys) and not name.endswith("price-refresh-status.json"):
        return None
    value = json.loads(data)
    result = {"tags": [k.decode() for k in keys if k in data]}
    if isinstance(value, dict) and isinstance(value.get("rows"), dict):
        result["ranges"] = len(value["rows"])
        result["generatedOn"] = value.get("generatedOn")
    if name.endswith("price-refresh-status.json"):
        result["rangeSources"] = [s for s in value.get("sources", [])
                                  if s.get("source") in ("catalog-price-ranges", "produce-price-ranges")]
    return result


inventory = []
with tempfile.TemporaryDirectory() as tmp:
    path = Path(tmp) / "artifact.zip"
    pages = json.loads(get("actions/artifacts?per_page=100", "--paginate", "--slurp"))
    for record in [r for page in pages for r in page["artifacts"]]:
        ident = record["id"]
        result = {"id": ident, "name": record["name"], "expired": record["expired"], "hits": {}}
        inventory.append(result)
        if record["expired"]:
            continue
        with path.open("wb") as stream:
            subprocess.run(["gh", "api", f"repos/{repo}/actions/artifacts/{ident}/zip"],
                           stdout=stream, check=True, timeout=150)
        with ZipFile(path) as archive:
            if ident in original:
                result["members"] = archive.namelist()
            result["otherArchives"] = [n for n in archive.namelist() if n.endswith((".zip", ".tgz", ".tar.gz"))]
            for entry in archive.infolist():
                name = entry.filename
                if not name.endswith((".json", ".json.gz")) or entry.file_size > 32 * 1024 * 1024:
                    continue
                data = archive.read(entry)
                if name.endswith(".gz"):
                    data = gzip.decompress(data)
                finding = check_json(data, name)
                if finding is not None:
                    result["hits"][name] = finding
summary = {"count": len(inventory), "expired": sum(r["expired"] for r in inventory),
           "original": [{**r, "members": [n for n in r.get("members", []) if not n.endswith(".csv.gz")]}
                        for r in inventory if r["id"] in original],
           "elsewhere": [r for r in inventory if r["id"] not in original and (r["hits"] or r.get("otherArchives"))]}
assert len(summary["original"]) == 3
Path(sys.argv[1]).write_text(json.dumps({"summary": summary, "inventory": inventory}, indent=2))
print(json.dumps(summary))
