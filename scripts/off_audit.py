"""Read-only, offline comparison of an independently supplied worldwide OFF snapshot."""
from __future__ import annotations

import argparse
from collections import Counter
from dataclasses import dataclass
from decimal import Decimal
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile

FOOD = frozenset("dairy eggs vegetables fruit cheese bakery meat frozen pantry drinks snacks".split())
UNITS = {
    "g": ("mass", 1, "g gram grams gr גרם גרמים גר ג"),
    "kg": ("mass", 1000, "kg kilogram kilograms קילוגרם קילוגרמים קילו קג"),
    "ml": ("volume", 1, "ml milliliter milliliters millilitre millilitres מל מיליליטר מיליליטרים סמק"),
    "cl": ("volume", 10, "cl centiliter centiliters centilitre centilitres סל סנטיליטר"),
    "l": ("volume", 1000, "l lt liter liters litre litres ל ליטר ליטרים"),
    "unit": ("count", 1, "unit units piece pieces pc pcs יחידה יחידות יח"),
}
ALIASES = {s: key for key, (_, _, values) in UNITS.items() for s in values.split()}
AMOUNT = r"([0-9]{1,8}(?:[.,][0-9]{1,6})?)\s*([a-zא-ת]+)"
SINGLE = re.compile(AMOUNT)
MULTIPLE = re.compile(r"([1-9][0-9]{0,4})\s*[x×*]\s*" + AMOUNT)
REVERSED = re.compile(AMOUNT + r"\s*[x×*]\s*([1-9][0-9]{0,4})")
STATES = ("exact", "convertible", "missing", "ambiguous", "dimension", "multipack", "mismatch")
ROOT = Path(__file__).resolve().parents[1]


def gtin_key(code):
    """Reject local/variable-measure, coupon and malformed codes before comparison."""
    if not isinstance(code, str) or len(code) not in (8, 12, 13, 14) or not code.isascii() or not code.isdigit():
        return None
    if not code.strip("0") or sum(int(c)*(3 if i % 2 else 1) for i, c in enumerate(reversed(code))) % 10:
        return None
    key = code.zfill(14)
    if key.startswith("000000"):
        if key[6] in "02":
            return None
    elif key[0] == "9" or key[1:3] in {"02", "04", "98", "99"} or key[1] == "2":
        return None
    return key


@dataclass(frozen=True)
class Amount:
    unit: str
    magnitude: Decimal
    packs: int

    @property
    def dimension(self):
        return UNITS[self.unit][0]

    @property
    def normalized(self):
        return self.magnitude * UNITS[self.unit][1]


def parse_quantity(text):
    if not isinstance(text, str) or len(text) > 128:
        return None
    text = re.sub("['\"׳״’]", "", text.strip().lower())
    packs = 1
    if m := SINGLE.fullmatch(text):
        raw, unit = m.groups()
    elif m := MULTIPLE.fullmatch(text):
        packs, raw, unit = m.groups()
    elif m := REVERSED.fullmatch(text):
        raw, unit, packs = m.groups()
    else:
        return None
    unit = ALIASES.get(unit)
    if not unit:
        return None
    # A separator before a group of three digits might denote thousands.
    if re.fullmatch(r"[1-9][0-9]{0,2},[0-9]{3}", raw):
        return None
    amount = Decimal(raw.replace(",", "."))
    if amount <= 0 or (unit == "unit" and amount != int(amount)):
        return None
    return Amount(unit, amount, int(packs))


def compare_quantity(local, external):
    """Compare like-for-like retail packs. Unknown data never becomes a zero."""
    if not all(isinstance(v, str) and v.strip() for v in (local, external)):
        return "missing"
    a, b = parse_quantity(local), parse_quantity(external)
    if not (a and b):
        return "ambiguous"
    if a.dimension != b.dimension:
        if any(q.unit == "unit" and q.normalized == q.packs == 1 for q in (a, b)):
            return "missing"
        return "dimension"
    if a.packs != b.packs:
        return "multipack"
    if a.normalized != b.normalized:
        return "mismatch"
    return "exact" if a.unit == b.unit else "convertible"


def _string(value):
    return value.strip() if isinstance(value, str) else ""


def _image_selection(raw):
    """Preserve front metadata and its source image only. Count other photos without importing them."""
    if isinstance(raw, list):
        pairs = [(i.get("key"), i) for i in raw if isinstance(i, dict)]
    elif isinstance(raw, dict):
        pairs = list(raw.items())
    else:
        return {}, False
    front, originals = {}, {}
    for key, item in pairs:
        if not isinstance(key, str) or not isinstance(item, dict):
            continue
        selected = re.fullmatch(r"front(?:_[a-z]{2,3})?", key)
        if not selected and not key.isdigit():
            continue
        target = front if selected else originals
        # Ambiguous duplicates cannot establish the selected front or contributor.
        if key in target:
            target[key] = {}
            continue
        target[key] = {k: item[k] for k in ("imgid", "rev", "uploaded_t", "uploader", "angle",
                       "x1", "x2", "y1", "y2", "normalize", "white_magic", "geometry")
                       if isinstance(item.get(k), (str, int, float, bool))}
        sizes = item.get("sizes")
        if isinstance(sizes, dict):
            target[key]["sizes"] = {
                k: {dim: v[dim] for dim in ("h", "w") if isinstance(v.get(dim), int)}
                for k, v in sizes.items() if k in {"100", "200", "400", "full"} and isinstance(v, dict)}
    ids = {str(v.get("imgid")) for v in front.values()}
    return {**front, **{k: originals[k] for k in sorted(ids & originals.keys())}}, bool(pairs and not front)


def project(row):
    names = row.get("product_name")
    if isinstance(names, list):
        localized = {n["lang"]: _string(n.get("text")) for n in names
                     if isinstance(n, dict) and n.get("lang") in ("main", "he", "en")}
    else:
        localized = {"main": _string(names), "he": _string(row.get("product_name_he")),
                     "en": _string(row.get("product_name_en"))}
    images, other = _image_selection(row.get("images"))
    return {"code": row["code"], "product_name": localized.get("main", ""),
            "product_name_he": localized.get("he", ""), "product_name_en": localized.get("en", ""),
            "brands": _string(row.get("brands")), "quantity": _string(row.get("quantity")),
            "rev": row.get("rev") if isinstance(row.get("rev"), (str, int)) else None,
            "last_modified_t": row.get("last_modified_t") if isinstance(row.get("last_modified_t"), int) else None,
            "images": images, "other_images": other or row.get("other_images") is True}


def parquet_rows(source, wanted, receipt=None):
    # Optional pyarrow dependency stays out of the app and normal weekly price jobs.
    import pyarrow.parquet as pq
    data = pq.ParquetFile(source, pre_buffer=False)
    needed = ["brands", "code", "images", "last_modified_t", "product_name", "quantity", "rev"]
    if not set(needed) <= set(data.schema_arrow.names):
        raise ValueError("OFF parquet is missing required columns")
    seen = 0
    for group in range(data.num_row_groups):
        # Process one group at a time so sequential readers can discard earlier bytes.
        batch = data.read_row_group(group, columns=needed, use_threads=False)
        seen += batch.num_rows
        for i, code in enumerate(batch.column("code").to_pylist()):
            if isinstance(code, str) and code.zfill(14) in wanted:
                yield {name: batch.column(name)[i].as_py() for name in needed}
    if seen != data.metadata.num_rows or not seen:
        raise ValueError("Incomplete OFF parquet")
    if receipt is not None:
        receipt["rows"] = seen


def read_rows(path, wanted):
    if path.suffix == ".parquet":
        yield from parquet_rows(path, wanted)
        return
    opener = gzip.open if path.suffix == ".gz" else open
    with opener(path, "rt", encoding="utf-8-sig") as stream:
        for line in stream:
            row = json.loads(line)
            if not isinstance(row, dict):
                raise ValueError("Invalid OFF row")
            code = row.get("code")
            if isinstance(code, str) and code.zfill(14) in wanted:
                yield row


def cohorts(rows):
    active = [r for r in rows if not r["review"] and not r["weighed"]]
    keys = Counter(k for r in rows if (k := gtin_key(r["id"])))
    eligible = {k: r for r in active if (k := gtin_key(r["id"])) and keys[k] == 1
                and not r.get("identityConflict")}
    counts = {"total": len(rows), "active": len(active), "review": sum(r["review"] for r in rows),
              "weighed": sum(r["weighed"] and not r["review"] for r in rows),
              "invalid_or_restricted": sum(not gtin_key(r["id"]) for r in active),
              "local_collision": sum(keys.get(gtin_key(r["id"]), 0) > 1 for r in active),
              "identity_conflict": sum(bool(r.get("identityConflict")) for r in active)}
    return active, eligible, counts


def match_rows(source_rows, wanted):
    matches, collisions = {}, set()
    for row in source_rows:
        key = gtin_key(row.get("code"))
        if key not in wanted or key in collisions:
            continue
        if key in matches:
            del matches[key]
            collisions.add(key)
            continue
        matches[key] = project(row)
    return matches, collisions


def quantity_status(product, row):
    # A retailer title may explicitly describe a multipack even when its numeric
    # size field only gives the aggregate. Never certify a total as a single pack.
    native = product.get("size", "")
    parsed = parse_quantity(native)
    if row.get("quantity") and not (parsed and parsed.packs > 1):
        if any(re.search(r"\d\s*[×*xX]\s*\d", product.get(k, "")) for k in ("name", "fullName")):
            return "ambiguous"
    return compare_quantity(native, row.get("quantity"))


def summarize(rows, matches, collisions, source, audit=True):
    active, eligible, counts = cohorts(rows)
    summary = {"source": source, "denominators": counts, "quantity_audit": audit,
               "departments": {}, "quantity": {k: 0 for k in STATES} if audit else {}}
    index = []
    groups = {}
    for p in active:
        key = gtin_key(p["id"])
        labels = ["all", p["department"]]
        if p.get("featured"):
            labels.append("featured")
        if p["department"] in FOOD:
            labels.append("food")
        group = [groups.setdefault(label, Counter()) for label in labels]
        def count(metric):
            for g in group:
                g[metric] += 1
        count("active")
        if p["brand"]:
            count("native_brand")
        if key not in eligible:
            count("ineligible")
            continue
        count("eligible")
        if key in collisions:
            count("provider_collision")
            continue
        row = matches.get(key)
        if not row:
            count("not_matched")
            continue
        count("matched")
        front = any(k.startswith("front") and re.fullmatch(r"[1-9][0-9]{0,10}", str(v.get("imgid")))
                    and re.fullmatch(r"[1-9][0-9]{0,10}", str(v.get("rev")))
                    for k, v in row["images"].items())
        count("front" if front else "other_image" if row["other_images"] or row["images"] else "no_image")
        if row["product_name_en"] or row["product_name_he"]:
            count("bilingual_name_candidates")
        missing_brand = row["brands"] and not p["brand"]
        if missing_brand:
            count("missing_brand_candidates")
            if p["brandBlocked"]:
                count("brand_veto")
        if audit:
            status = quantity_status(p, row)
            summary["quantity"][status] += 1
            count("quantity_" + status)
            if row["quantity"]:
                count("quantity_present")
            if status in {"exact", "convertible"}:
                count("quantity_agreement")
                if missing_brand and not p["brandBlocked"] and front:
                    count("review_first")
            if status in {"dimension", "multipack", "mismatch"}:
                count("quantity_conflict")
            if status == "missing" and (q := parse_quantity(row["quantity"])) and q.dimension != "count":
                if (c := parse_quantity(p["size"])) and c.unit == "unit" and c.normalized == c.packs == 1:
                    count("possible_unit_detail")
            # References only. Do not write the local listing, title, size or price.
            index.append({"local_ref": p["id"], "off_ref": "https://world.openfoodfacts.org/product/" + row["code"],
                          "revision": row["rev"], "status": status, "rule": "quantity-v1"})
    metrics = ("active", "eligible", "native_brand", "ineligible", "provider_collision",
               "not_matched", "matched", "front", "other_image", "no_image", "bilingual_name_candidates",
               "missing_brand_candidates", "brand_veto")
    if audit:
        metrics += ("quantity_present", "quantity_agreement", "quantity_conflict",
                    "possible_unit_detail", "review_first") + tuple("quantity_" + k for k in STATES)
    for label, group in groups.items():
        result = {k: group[k] for k in metrics}
        if label in ("all", "featured", "food"):
            summary[label] = result
        else:
            summary["departments"][label] = result
    return summary, index


def file_hash(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(4 << 20), b""):
            h.update(block)
    return h.hexdigest()


def save_private(root, matches, summary, index):
    directory = root.resolve()
    if directory == ROOT or ROOT in directory.parents:
        raise ValueError("Audit outputs must be outside the repository")
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    def encode(value):
        return json.dumps(value, ensure_ascii=False, sort_keys=True, allow_nan=False, separators=(",", ":"))+"\n"
    with tempfile.TemporaryDirectory(dir=directory) as stage:
        files = {"matches.jsonl": "".join(encode(matches[k]) for k in sorted(matches))}
        if summary["quantity_audit"]:
            files["quantity.jsonl"] = "".join(encode(item) for item in index)
        for name, body in files.items():
            summary["source"][name] = hashlib.sha256(body.encode()).hexdigest()
        files["summary.json"] = encode(summary)
        for name, body in files.items():
            with (Path(stage)/name).open("x", encoding="utf-8", newline="\n") as f:
                f.write(body)
        for name in files:
            os.replace(Path(stage)/name, directory/name)


def run(core, source, out, commit, version, checksum=None, audit=True):
    if any(p.resolve() in {(out / f).resolve() for f in ("summary.json", "matches.jsonl", "quantity.jsonl")}
           for p in (source, core)):
        raise ValueError("Cannot write over an input")
    before = file_hash(core)
    rows = json.loads(core.read_text(encoding="utf-8-sig"))
    _, eligible, _ = cohorts(rows)
    if not eligible:
        raise ValueError("No eligible catalog entries")
    digest = file_hash(source)
    if checksum and digest != checksum:
        raise ValueError("Source SHA-256 mismatch")
    matches, collisions = match_rows(read_rows(source, eligible), eligible)
    if not matches:
        raise ValueError("No usable matched records. Verify snapshot completeness")
    if before != file_hash(core) or digest != file_hash(source):
        raise ValueError("Snapshot changed while auditing")
    metadata = {"version": version, "sha256": digest, "core_sha256": before, "commit": commit}
    summary, index = summarize(rows, matches, collisions, metadata, audit)
    save_private(out, matches, summary, index)
    return summary


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--core", required=True, type=Path)
    cli.add_argument("--input", required=True, type=Path)
    cli.add_argument("--out", required=True, type=Path)
    cli.add_argument("--commit", required=True)
    cli.add_argument("--version", required=True)
    cli.add_argument("--sha256")
    cli.add_argument("--no-quantity", action="store_true")
    args = cli.parse_args()
    result = run(args.core, args.input, args.out, args.commit, args.version, args.sha256, not args.no_quantity)
    print(json.dumps(result["all"], sort_keys=True))
