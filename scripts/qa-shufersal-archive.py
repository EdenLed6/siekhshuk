"""Inspect saved GitHub evidence for the eight rejected physical PriceFull files."""
from io import BytesIO
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from zipfile import ZipFile

repo = os.environ["GITHUB_REPOSITORY"]
original = {16314213020, 16314313014, 16314511564}
target = re.compile(r"PriceFull7290027600007-00[27]-(?:092|114|118|159|226|229|248|380)-20261209-030000", re.I)
archive_suffixes = (".zip", ".7z", ".tar", ".tar.gz", ".tgz")


def gh(path, *flags):
    return subprocess.check_output(["gh", "api", *flags, f"repos/{repo}/{path}"])


def inspect(value, found, path="$"):
    if isinstance(value, dict):
        for key, child in value.items():
            child_path = f"{path}/{key}"
            if key in {"missingIdentities", "unparseable_code", "absent_or_unparseable"}:
                found.append(child_path)
            inspect(child, found, child_path)
    elif isinstance(value, list):
        for index, child in enumerate(value):
            inspect(child, found, f"{path}/{index}")


pages = json.loads(gh("actions/artifacts?per_page=100", "--paginate", "--slurp"))
artifacts = [record for page in pages for record in page["artifacts"]]
reports = []
with tempfile.TemporaryDirectory() as tmp:
    path = Path(tmp) / "artifact.zip"
    for record in artifacts:
        ident = record["id"]
        result = {"id": ident, "name": record["name"], "expired": record["expired"]}
        reports.append(result)
        if record["expired"]:
            continue
        with path.open("wb") as stream:
            subprocess.run(["gh", "api", f"repos/{repo}/actions/artifacts/{ident}/zip"],
                           stdout=stream, check=True, timeout=150)
        with ZipFile(path) as archive:
            names = archive.namelist()
            result["members"] = len(names)
            result["priceFull"] = [n for n in names if target.search(n)]
            result["nestedArchives"] = [n for n in names if n.lower().endswith(archive_suffixes)]
            result["flaggedJson"] = {}
            for entry in archive.infolist():
                if not entry.filename.endswith(".json") or entry.file_size > 32 * 1024 * 1024:
                    continue
                raw = archive.read(entry)
                if not any(key in raw for key in (b"missingIdentities", b"absent_or_unparseable", b"unparseable_code")):
                    continue
                hits = []
                inspect(json.loads(raw), hits)
                if hits:
                    result["flaggedJson"][entry.filename] = hits[:30]
            if ident in original:
                result["inventory"] = [n for n in names if not n.endswith(".csv.gz")]
git_paths = set(subprocess.check_output(
    ["git", "log", "--format=", "--name-only", "--all", "--"], text=True).splitlines()) - {""}
git_zips = []
for line in subprocess.check_output(["git", "rev-list", "--objects", "--all"], text=True).splitlines():
    oid, _, name = line.partition(" ")
    if not name.lower().endswith(".zip"):
        continue
    with ZipFile(BytesIO(subprocess.check_output(["git", "cat-file", "blob", oid]))) as archive:
        names = archive.namelist()
        git_zips.append({"path": name, "members": len(names),
                         "priceFull": [n for n in names if target.search(n)],
                         "nested": [n for n in names if n.lower().endswith(archive_suffixes)],
                         "possibleReports": [n for n in names if re.search(r"diagnostic|rejection|pricefull|missing.identit", n, re.I)]})
summary = {"gitZipInventory": git_zips, "artifacts": len(reports), "expired": sum(r["expired"] for r in reports),
           "original": [r for r in reports if r["id"] in original],
           "gitPaths": len(git_paths), "gitPriceFull": sorted(n for n in git_paths if target.search(n)),
           "gitArchives": sorted(n for n in git_paths if n.lower().endswith(archive_suffixes)),
           "artifactHits": [r for r in reports if any(r.get(k) for k in ("priceFull", "nestedArchives", "flaggedJson"))]}
assert len(summary["original"]) == 3
Path(sys.argv[1]).write_text(json.dumps({"summary": summary, "inventory": reports}, indent=2))
print(json.dumps(summary))
