"""Private weekly review bound to a successful, immutable main checkout."""
import argparse
from contextlib import contextmanager
import http.client
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

from off_audit import ROOT, file_hash
from off_audit_world import world
from off_provider import load, state, verify, writable

REPO = "EdenLed6/siekhshuk"


def github(path):
    client = http.client.HTTPSConnection("api.github.com", timeout=20)
    try:
        client.request("GET", f"/repos/{REPO}/{path}", headers={"User-Agent": "ChicShuk-weekly/1"})
        response = client.getresponse()
        if response.status != 200:
            raise ValueError(f"Cannot attest catalog, GitHub HTTP {response.status}")
        return json.loads(response.read(1_048_576))
    finally:
        client.close()


def clean_checkout():
    def git(*args):
        return subprocess.check_output(["git", *args], cwd=ROOT).decode().strip()
    commit = git("rev-parse", "HEAD")
    if not re.fullmatch("[a-f0-9]{40}", commit) or git("status", "--porcelain", "--untracked-files=normal"):
        raise ValueError("Require a clean checkout")
    return commit


def validated_head():
    commit = clean_checkout()
    if github("git/ref/heads/main")["object"]["sha"] != commit:
        raise ValueError("Require current main")
    query = f"actions/workflows/ci.yml/runs?head_sha={commit}&branch=main&event=push&per_page=1"
    runs = github(query)["workflow_runs"]
    if len(runs) != 1 or any(runs[0].get(k) != v for k, v in {
            "head_sha": commit, "head_branch": "main", "event": "push",
            "path": ".github/workflows/ci.yml", "status": "completed", "conclusion": "success"}.items()):
        raise ValueError("Require successful main CI for this exact commit")
    return commit


@contextmanager
def exclusive(home):
    lock = home.with_name(home.name + ".off-lock")
    lock.mkdir(mode=0o700)
    try:
        yield
    finally:
        lock.rmdir()


def activate(stage, home):
    """One atomic reader pointer. Restore private working files on a failed replacement."""
    meta = load(stage / "active.json")
    version = meta["manifest"]["version"]
    if not re.fullmatch("[a-f0-9]{64}", version) or meta["manifest"]["fixture"] is not False:
        raise ValueError("Invalid private version")
    target = home / "versions" / version
    target.parent.mkdir(exist_ok=True)
    if not target.exists():
        verify(stage / "versions" / version, meta)
        (stage / "versions" / version).rename(target)
    verify(target, meta)
    replaced = []
    try:
        for name in ("policy.json", "source.json", "queue.json", "active.json"):
            old = home / name
            backup = stage / ("previous-" + name)
            if old.exists():
                shutil.copyfile(old, backup)
            os.replace(stage / name, old)
            replaced.append((old, backup))
    except BaseException:
        for old, backup in reversed(replaced):
            if backup.exists():
                os.replace(backup, old)
            else:
                old.unlink()
        raise
    return version


def snapshot():
    return subprocess.check_output(["node", "--permission", "--allow-fs-read=.", "scripts/off-snapshot.mjs"], cwd=ROOT)


def review(home, commit):
    policy = state(home)
    if policy.get("fixture"):
        raise ValueError("Separate fixtures and live review")
    audit = policy["enabled"]["quantity"] is True if (home / "policy.json").exists() else True
    cache = home.with_name(home.name + ".off-cache")
    if cache.is_symlink() or cache.resolve() != cache:
        raise ValueError("Unsafe cache directory")
    cache.mkdir(exist_ok=True, mode=0o700)
    with tempfile.TemporaryDirectory(dir=home.parent) as private:
        core = Path(private) / "core.json"
        core.write_bytes(snapshot())
        frozen = file_hash(core)
        out = cache / ("audit" if audit else "no-audit")
        if out.resolve() != out:
            raise ValueError("Unsafe audit directory")
        summary = world(core, out, commit, audit=audit)
        source = summary["source"]
        rows = out / "matches.jsonl"
        if (source["commit"] != commit or source["core_sha256"] != frozen
                or source["matches.jsonl"] != file_hash(rows) or summary["quantity_audit"] is not audit
                or (audit and source["quantity.jsonl"] != file_hash(out / "quantity.jsonl"))):
            raise ValueError("Unverified snapshot receipt")
        stage = Path(private) / "review"
        stage.mkdir()
        if (home / "policy.json").exists():
            shutil.copyfile(home / "policy.json", stage / "policy.json")
            if (home / "images").exists() and policy["enabled"]["photos"] and policy["enabled"]["master"]:
                shutil.copytree(home / "images", stage / "images")
        subprocess.run([sys.executable, "scripts/off_provider.py", "sync", "--home", str(stage),
                        "--rows", str(rows), "--checksum", source["matches.jsonl"],
                        "--source-date", source["date"], "--private-review"],
                       check=True, cwd=ROOT, stdout=subprocess.PIPE)
        if (validated_head() != commit or state(home) != policy or file_hash(core) != frozen
                or snapshot() != core.read_bytes() or state(stage)["enabled"]["quantity"] is not audit):
            raise ValueError("Checkout or review policy changed")
        return activate(stage, home)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--authorized-download", action="store_true", required=True)
    parser.add_argument("--home", type=Path, required=True)
    args = parser.parse_args(argv)
    if os.getenv("CI") or os.getenv("GITHUB_ACTIONS") or os.getenv("RUNNER_ENVIRONMENT"):
        raise ValueError("Private local use only")
    # No inherited API tokens, Node hooks, proxy credentials or Git overrides.
    allowed = {"PATH", "SYSTEMROOT", "WINDIR", "TEMP", "TMP", "TMPDIR", "LANG", "LC_ALL",
               "USERPROFILE", "HOME", "LOCALAPPDATA", "APPDATA", "PATHEXT", "PYTHONPATH"}
    for key in list(os.environ):
        if key.upper() not in allowed:
            del os.environ[key]
    os.environ["PYTHONDONTWRITEBYTECODE"] = "1"
    commit = validated_head()
    home = writable(args.home)
    with exclusive(home):
        version = review(home, commit)
    print(json.dumps({"commit": commit, "version": version}))


if __name__ == "__main__":
    main()
