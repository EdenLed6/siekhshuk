"""Preserve one validated price commit and replay it only across presentation changes."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess


REPORT = "dist/data/price-refresh-status.json"
DATA = {
    REPORT, "dist/data/catalog.json", "dist/data/branch-prices.json",
    "server/retailer-pricebooks.json", "dist/data/online-stores.json",
    "dist/data/online-local.json", "server/produce-observations.json",
    "server/produce-aliases.json", "dist/data/produce.json", "dist/data/price-ranges.json",
    "dist/data/branches.json", "dist/data/assortment.json", "dist/data/featured-labels.json",
    "dist/data/product-identities.json",
}
HISTORY = re.compile(
    r"price-history/(catalog-ranges|online-pricebooks|physical-national|physical-produce|"
    r"physical-regional|physical-shufersal)/[0-9a-f]{64}\.json\.gz"
)
PRESENTATION = {
    "dist/styles.css", "dist/location.css", "dist/pwa.css", "dist/notices.css",
    "dist/search.css", "dist/shopping-flow.css", "dist/basket.css", "dist/comparison.css",
    "dist/shopper.css", "dist/brands.css", "dist/departments.css", "dist/catalog-images.css",
    "dist/product-choice.css", "docs/release.md", "docs/en/release.md",
}


def git(*args):
    return subprocess.check_output(["git", *args])


def revision(ref):
    return git("rev-parse", "--verify", ref).decode().strip()


def changes(base, target):
    fields = git("diff", "--raw", "-z", "--no-renames", base, target, "--").decode().split("\0")
    for entry, path in zip(fields[::2], fields[1::2]):
        before, after, _, _, status = entry.split()
        if after != "100644" or (before, status) not in {(":100644", "M"), (":000000", "A")}:
            raise SystemExit(f"Unexpected file mode or operation for {path}")
        yield path, status


def candidate(expected_base):
    head, *parents = git("rev-list", "--parents", "-1", "HEAD").decode().split()
    if len(parents) != 1:
        raise SystemExit("Expected a price commit with exactly one parent")
    base = parents[0]
    if base != expected_base:
        raise SystemExit("Price commit does not directly follow the verified checkout")
    files = dict(changes(base, head))
    if REPORT not in files:
        raise SystemExit("Missing price refresh report")
    for path, status in files.items():
        if path not in DATA and not (status == "A" and HISTORY.fullmatch(path)):
            raise SystemExit(f"Unexpected file in price commit: {path}")
    patch = git("diff", "--binary", "--full-index", "--no-ext-diff", "--no-textconv",
                "--no-renames", base, head, "--")
    return {"base": base, "candidate": head, "sha256": hashlib.sha256(patch).hexdigest()}, patch


def archive(folder):
    info, patch = candidate(os.environ.get("PRICE_PUBLICATION_BASE"))
    folder.mkdir()
    (folder / "verified.patch").write_bytes(patch)
    (folder / "manifest.json").write_text(json.dumps(info, indent=2) + "\n", encoding="utf-8")


def retry(folder):
    info, patch = candidate(os.environ.get("PRICE_PUBLICATION_BASE"))
    if (json.loads((folder / "manifest.json").read_text(encoding="utf-8")) != info
            or (folder / "verified.patch").read_bytes() != patch):
        raise SystemExit("Recovery bundle does not match the price commit")
    git("fetch", "--no-tags", "origin", "refs/heads/main")
    tip = revision("FETCH_HEAD")
    git("merge-base", "--is-ancestor", info["base"], tip)
    # Inspect both trees before checking out or running anything from the new main.
    files = dict(changes(info["base"], tip))
    if not files or any(path not in PRESENTATION or status != "M" for path, status in files.items()):
        raise SystemExit("No safe presentation-only change. Preserve the verified patch for review.")
    git("switch", "--detach", tip)
    git("cherry-pick", info["candidate"])
    if candidate(tip)[1] != patch:
        raise SystemExit("Replayed price diff differs from the verified patch")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("archive", "retry"))
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    (archive if args.action == "archive" else retry)(args.folder)
