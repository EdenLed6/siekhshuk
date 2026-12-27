"""Opt-in private audit from the worldwide OFF publisher's pinned food export."""
import argparse
from collections import OrderedDict
import hashlib
import http.client
import io
import json
from pathlib import Path
import re
import struct
import time
import urllib.error
import urllib.request
from urllib.parse import urlsplit

from off_audit import ROOT, cohorts, file_hash, match_rows, parquet_rows, save_private, summarize

DATASET = "openfoodfacts/product-database"
API = "https://huggingface.co/api/datasets/" + DATASET
BASE = "https://huggingface.co/datasets/" + DATASET + "/resolve/"
AGENT = "ChicShuk/1.0 (private OFF audit; https://chicshuk.net/; chic.shuk.inquiries@gmail.com)"
HOSTS = {"huggingface.co", "us.aws.cdn.hf.co", "cas-bridge.xethub.hf.co", "cdn-lfs.hf.co"}
MB = 1024**2
BLOCK = 64 * MB


def check_url(url):
    target = urlsplit(url)
    if target.scheme != "https" or target.netloc not in HOSTS or target.fragment:
        raise ValueError("Unapproved export host")


class Redirects(urllib.request.HTTPRedirectHandler):
    max_redirections = 4

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        check_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch(url, start=None, end=None, size=None):
    check_url(url)
    opener = urllib.request.build_opener(Redirects())
    headers = {"User-Agent": AGENT, "Accept-Encoding": "identity"}
    if start is not None:
        headers["Range"] = f"bytes={start}-{end-1}"
    for attempt in range(3):
        try:
            request = urllib.request.Request(url, headers=headers)
            with opener.open(request, timeout=90) as response:
                check_url(response.geturl())
                if start is None:
                    if response.status != 200 or response.headers.get_content_type() != "application/json":
                        raise ValueError("Incorrect metadata response")
                    data = response.read(2*MB+1)
                    if len(data) > 2*MB:
                        raise ValueError("Oversized metadata")
                    return json.loads(data)
                if response.status != 206 or response.headers.get("Content-Range") != f"bytes {start}-{end-1}/{size}":
                    raise ValueError("Unexpected export range")
                if response.headers.get_content_type() not in ("application/octet-stream", "application/vnd.apache.parquet"):
                    raise ValueError("Incorrect export content type")
                chunk = response.read(end-start+1)
                if len(chunk) != end-start:
                    raise http.client.IncompleteRead(b"", end-start)
                return chunk
        except urllib.error.HTTPError as exc:
            if exc.code not in (408, 500, 502, 503, 504) or exc.headers.get("Retry-After"):
                raise ValueError(f"Export unavailable, HTTP {exc.code}. Retry later.") from None
        except (urllib.error.URLError, http.client.IncompleteRead, TimeoutError, ConnectionError):
            if attempt == 2:
                raise ValueError("Export transfer interrupted") from None
        if attempt < 2:
            time.sleep(2 ** attempt)
    raise ValueError("Export unavailable")


def latest():
    data = fetch(API)
    commit = data["sha"]
    if not re.fullmatch("[a-f0-9]{40}", commit):
        raise ValueError("Invalid dataset revision")
    items = fetch(API+"/tree/"+commit)
    files = [item for item in items if item["path"] == "food.parquet" and item["type"] == "file"]
    if len(files) != 1:
        raise ValueError("Missing or ambiguous food export")
    item = files[0]
    size = item["size"]
    sha256 = item["lfs"]["oid"]
    if not isinstance(size, int) or not MB < size <= 24*1024*MB or size != item["lfs"]["size"]:
        raise ValueError("Invalid export length")
    if not re.fullmatch("[a-f0-9]{64}", sha256):
        raise ValueError("Missing official checksum")
    return {"version": commit, "date": data["lastModified"], "sha256": sha256,
            "url": BASE+commit+"/food.parquet", "bytes": size}


class Window(io.RawIOBase):
    """Seekable view with bounded byte windows. Never persist unprojected columns."""
    def __init__(self, length, read_range, block=BLOCK):
        super().__init__()
        self.length = length
        self.read_range = read_range
        self.block = block
        self.position = self.covered = 0
        self.digest = hashlib.sha256()
        self.blocks = OrderedDict()
        tail = self.read_range(length-8, length)
        footer_size = int.from_bytes(tail[:4], "little") + 8
        if tail[4:] != b"PAR1" or not 8 < footer_size <= min(length-4, 256*MB):
            raise ValueError("Invalid Parquet metadata length")
        self.after = length-footer_size
        self.footer = self.read_range(self.after, length)
        if self.footer[-8:] != tail:
            raise ValueError("Changed Parquet metadata")

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.position

    def seek(self, offset, whence=0):
        pos = (0, self.position, self.length)[whence] + offset
        if not 0 <= pos <= self.length:
            raise ValueError("Invalid position")
        self.position = pos
        return pos

    def _block(self, start):
        if start in self.blocks:
            return self.blocks[start]
        limit = min(start+self.block, self.after)
        payload = self.read_range(start, limit)
        if len(payload) != limit-start:
            raise ValueError("Incomplete export chunk")
        if start == self.covered:
            self.digest.update(payload)
            self.covered = limit
        self.blocks[start] = payload
        if len(self.blocks) > 3:
            self.blocks.popitem(last=False)
        return payload

    def read(self, size=-1):
        cursor = self.position
        end = self.length if size < 0 else min(cursor+size, self.length)
        if end-cursor > 256*MB:
            raise ValueError("Unexpected unbounded Parquet read")
        parts = []
        while cursor < min(end, self.after):
            start = cursor//self.block*self.block
            # Hash skipped columns too. Export requests never encode local GTINs.
            while self.covered < start:
                self._block(self.covered)
            data = self._block(start)
            parts.append(data[cursor-start:end-start])
            cursor += len(parts[-1])
        if cursor < end:
            parts.append(self.footer[cursor-self.after:end-self.after])
        self.position = end
        return b"".join(parts)

    def finish(self, expected):
        while self.covered < self.after:
            self._block(self.covered)
        digest = self.digest.copy()
        digest.update(self.footer)
        if digest.hexdigest() != expected:
            raise ValueError("Export checksum mismatch")


def world(core, out, commit, audit=True):
    directory = out.resolve()
    if directory == ROOT or ROOT in directory.parents or core.resolve().parent == directory and core.name in (
            "matches.jsonl", "quantity.jsonl", "summary.json"):
        raise ValueError("Choose a dedicated private output outside the repository")
    local = file_hash(core)
    rows = json.loads(core.read_text(encoding="utf-8-sig"))
    _, eligible, _ = cohorts(rows)
    if not eligible:
        raise ValueError("No eligible core GTINs")
    info = latest()
    info.update(commit=commit, core_sha256=local,
                rules=[file_hash(Path(__file__).with_name(n)) for n in ("off_audit.py", "off_audit_world.py")])
    result = directory/"summary.json"
    if result.exists():
        previous = json.loads(result.read_text(encoding="utf8"))
        source = previous["source"]
        if (all(source.get(k) == v for k, v in info.items()) and previous["quantity_audit"] == audit
                and all((directory/f).is_file() and source.get(f) == file_hash(directory/f)
                        for f in (["matches.jsonl", "quantity.jsonl"] if audit else ["matches.jsonl"]))):
            return previous
    size = info["bytes"]
    with Window(size, lambda a, b: fetch(info["url"], a, b, size)) as stream:
        matches, collisions = match_rows(parquet_rows(stream, eligible, info), eligible)
        stream.finish(info["sha256"])
    if not matches or file_hash(core) != local:
        raise ValueError("Missing matches or changed local snapshot")
    summary, index = summarize(rows, matches, collisions, info, audit)
    save_private(directory, matches, summary, index)
    return summary


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--core", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--no-quantity", action="store_true")
    parser.add_argument("--authorized-download", action="store_true", required=True)
    args = parser.parse_args()
    report = world(args.core, args.out, args.commit, not args.no_quantity)
    print(json.dumps(report["all"], sort_keys=True))
