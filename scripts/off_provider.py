"""Local-only OFF review, release and rollback. No write path in the storefront."""
import argparse
import datetime as dt
import json
import os
import re
import subprocess
import tempfile
from pathlib import Path

from off_audit import quantity_status, gtin_key, project
from off_images import LICENSE, derivatives, inspect_selected, selected, sha

ROOT = Path(__file__).resolve().parents[1]
RULE = "independent-front-v1"
FIELDS = ("brand", "aliases", "photo", "quantity")
FEATURES = ("master", "photos", "brands", "aliases", "quantity")
RULES = ["scripts/off_audit.py", "scripts/off_provider.py", "scripts/off_images.py", "scripts/off-snapshot.mjs",
         "dist/brand-picker.mjs", "dist/brand-aliases.mjs", "dist/brand-food.mjs", "dist/brand-nonfood.mjs",
         "dist/shopping-eligibility.mjs", "dist/catalog-search.mjs", "dist/product-identities.mjs",
         "dist/product-visuals.mjs", "dist/off-credits.mjs", "dist/off-provider.mjs"]
PROTECTED = ["dist/data/" + x + ".json" for x in ("assortment", "catalog", "product-identities", "produce")]
BAD = re.compile(r"[\x00-\x1f<>@/\\:{}\[\]#=\u202a-\u202e\u2066-\u2069]|www\.|\w+\.\w{2,}\b|"
                 r"\b(?:null|unknown|none|undefined|test|מותג|כללי|יצרן|יבואן|משווק|ספק|manufacturer|importer|"
                 r"distributed|distributor|supplier|ללא מותג|לא ידוע)\b", re.I)
CLAIM = re.compile(r"ללא|נטול|כשר|טבעוני|אורגני|דל |מופחת|צמחוני|גלוטן|לקטוז|פרווה|מהדרין|free|vegan|organic|kosher|gluten|lactose|sugar|diet|protein|halal|vitamin|zero|vegetarian", re.I)
LICENCES = {"database": "https://opendatacommons.org/licenses/odbl/1-0/",
            "contents": "https://opendatacommons.org/licenses/dbcl/1-0/", "photos": LICENSE}


def encoded(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode()


def digest(obj):
    return sha(encoded(obj))


def load(path):
    return json.loads(path.read_bytes())


def save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
        temp.write(encoded(value))
        temp.flush()
        os.fsync(temp.fileno())
    os.replace(temp.name, path)


def stamp():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")


def clock(date):
    d = dt.datetime.fromisoformat(date.replace("Z", "+00:00"))
    if d.tzinfo is None:
        raise ValueError("Use an explicit UTC offset")
    return int(d.timestamp())


def fingerprints(files):
    return {f: sha((ROOT / f).read_bytes()) for f in files}


def clean(text, limit=100):
    return (isinstance(text, str) and 1 < len(text) <= limit and text == text.strip()
            and any(c.isalpha() for c in text) and not BAD.search(text) and not CLAIM.search(text))


def consumer(value):
    return clean(value, 50) and not re.search(r"[,;|+]|\band\b| בע.?מ| ltd\b| inc\b| בעמ| ושות|תעשיות", value, re.I)


def local_snapshot():
    return json.loads(subprocess.check_output(["node", "--permission", "--allow-fs-read=.", "scripts/off-snapshot.mjs"], cwd=ROOT))


def unique(rows, field):
    result = {}
    for r in rows:
        key = gtin_key(r.get(field))
        if key:
            result[key] = None if key in result else r
    return result


def demo():
    # Synthetic regression assertions explicitly supplied for the private demonstration.
    specs = [
        ("7290001045688", "400 ml", "פרימור", "מיץ פרימור תפוז סחוט", "Primor squeezed orange drink", "juice"),
        ("7290112330352", "200 g", "טחול", "", "", "yogurt"),
        ("7290110328764", "200 g", "Yoplait", "", "", ""),
        ("016229914578", "1 L", "Foco", "פוקו משקה קוקוס טבעי", "Foco pure coconut water", ""),
    ]
    return [dict(code=code, quantity=size, brands=brand, product_name_he=he, product_name_en=en,
                 fixtureImage=image, rev=1) for code, size, brand, he, en, image in specs]


def identity(r, p):
    if not p or not r or p.get("review") or p.get("weighed") or p.get("identityConflict"):
        return "ineligible"
    if not gtin_key(p["id"]) or gtin_key(p["id"]) != gtin_key(r["code"]):
        return "identifier"
    if not re.fullmatch(r"[1-9][0-9]{0,14}", str(r.get("rev", ""))):
        return "revision"
    return quantity_status(p, r)


def draft(r, p, fixture):
    why = identity(r, p)
    if not p or why in ("ineligible", "identifier", "revision"):
        return {}
    brand = r.get("brands") or ""
    if not isinstance(brand, str):
        brand = ""
    aliases = list(dict.fromkeys(t for k in ("product_name_he", "product_name_en", "product_name")
                                 if isinstance(t := r.get(k), str) and clean(t, 95) and not re.search(r"\d", t)))
    photo = ({"id": "fixture-" + r["fixtureImage"], "original": "/assets/visuals/" + r["fixtureImage"] + ".webp"}
             if fixture and r.get("fixtureImage") in ("yogurt", "juice") else selected(r))
    label = p.get("brand")
    company = brand and brand.casefold() in {str(p.get(k) or "").strip().casefold()
                                            for k in ("rawSource", "manufacturer", "importer")}
    conflict = p.get("brandBlocked") or company or label and brand and label.casefold() != brand.casefold()
    status = "needs-review" if why in ("exact", "convertible") else "pack-" + why
    return {
        "quantity": (r.get("quantity") or "", why),
        "brand": (brand, "suppressed" if label or p.get("brandBlocked") else
                  status if not company and consumer(brand) else "rejected"),
        "aliases": (aliases, status if aliases and not conflict and (not brand or consumer(brand)) else "suppressed"),
        "photo": (photo, status if photo and not p.get("exactPhoto") else "suppressed"),
    }


def state(home):
    if (home / "policy.json").exists():
        return load(home / "policy.json")
    return {"events": [], "enabled": dict.fromkeys(FEATURES, False)}


def blocked(policy, code, field, rev, image=None):
    return any(ev["action"] in ("reject", "revoke") and gtin_key(ev["code"]) == gtin_key(code)
               and ev["field"] in ("sku", field) and ev.get("revision") in (None, str(rev))
               and ev.get("image") in (None, image) for ev in policy["events"])


def private_queue(core, records, policy, fixture, rules):
    local = unique(core, "id")
    for key, r in unique(records, "code").items():
        p = local.get(key)
        if not r or not p:
            continue
        code, rev = r["code"], str(r.get("rev", ""))
        base = digest([RULE, rules, p, r, fixture])
        for field, (value, status) in draft(r, p, fixture).items():
            if field == "quantity" and not policy["enabled"]["quantity"]:
                continue
            image = value["id"] if field == "photo" and value else None
            reason = status
            fp = digest([base, field])
            previous = next((e for e in reversed(policy["events"]) if e["code"] == code
                             and e["field"] == field and e["action"] == "approve"), None)
            approval = None
            if blocked(policy, code, field, rev, image):
                status = "rejected"
            elif field != "quantity" and status == "needs-review" and previous:
                if previous["fingerprint"] == fp:
                    approval = previous
                    status = "approved"
                else:
                    status = "stale"
            yield dict(code=code, revision=rev, url="https://world.openfoodfacts.org/product/"+code,
                       field=field, value=value, state=status, reason=reason, rule=RULE, fingerprint=fp,
                       image=image, approval=approval, independent=field == "aliases" and not r.get("brands"), priority=bool(field == "brand" and reason == "needs-review"
                       and r.get("images") and selected(r)))


def approve(item, evidence, now, fixture=False):
    if item["field"] == "quantity" or item["state"] not in ("needs-review", "stale"):
        raise ValueError("Cannot approve this field")
    if evidence.get("fingerprint") != item["fingerprint"]:
        raise ValueError("Decision does not bind to this input")
    if not fixture:
        checks = ["package", "market", "type", "flavor", "formulation", "count", "net", "identity", "rights"]
        checks += {"brand": ["readable_front", "consumer_brand"], "photo": [
            "readable_front", "selected_crop", "no_people", "no_third_party_barrier", "complete_pack"],
            "aliases": ["equivalent_meaning", "no_extra_claims", "age_and_variant", "independent_source"]}[item["field"]]
        if item["field"] == "aliases" and item["independent"]:
            checks.append("brand_free")
        if not all(evidence.get(k) is True for k in checks) or not re.fullmatch(
                r"[A-Za-z0-9_-]{4,64}", evidence.get("reference", "")):
            raise ValueError("Missing independent manual verification or private reference")
        if item["field"] == "photo":
            if evidence.get("license") != LICENSE or evidence.get("uploader_checked") is not True:
                raise ValueError("Photo license and attribution review required")
            for k in ("author", "title", "notices"):
                if not clean(evidence.get(k), 180):
                    raise ValueError("Photo title, author and rights notices required")
            if not re.fullmatch("[a-f0-9]{64}", evidence.get("sha256", "")):
                raise ValueError("Check the downloaded bytes")
    return {**item, "approval": None, "action": "approve", "state": "approved", "at": now,
            "method": "test-fixture" if fixture else "human", "evidence": evidence}


def render_photo(item, fixture, home, assets):
    info = item["value"]
    event = item["approval"]
    evidence = event["evidence"]
    if fixture:
        raw = (ROOT / "dist" / info["original"][1:]).read_bytes()
    else:
        path = home / "images" / sha(evidence["url"].encode())
        upload = home / "images" / sha(info["original"].encode())
        if sha(upload.read_bytes()) != evidence["uploadHash"]:
            raise ValueError("Original changed since review")
        raw = path.read_bytes()
        if sha(raw) != evidence["sha256"]:
            raise ValueError("Image bytes have changed since review")
    (width, height), variants = derivatives(raw, fixture)
    paths = []
    for blob in variants:
        path = sha(blob) + ".webp"
        assets[path] = blob
        paths.append("/off/assets/" + path)
    return dict(id=info["id"], original=info["original"], revision=info.get("revision", "1"),
                title="Local test illustration" if fixture else evidence["title"],
                license="ChicShuk fixture" if fixture else LICENSE, path=paths[0], small=paths[1],
                changes="Local test illustration" if fixture else "Selected front, resized to 400 and 144 px bounds, WebP",
                width=width, height=height, sha256=sha(variants[0]), originalHash=sha(raw),
                author="ChicShuk" if fixture else evidence["author"], notices="" if fixture else evidence["notices"],
                verified=event["at"], retrieved=event["at"] if fixture else evidence["retrieved"])


def release(queue, policy, fixture, home, expires, checks):
    """Only this allowlist crosses the private review boundary."""
    flags = policy["enabled"]
    assets, records, approved = {}, {}, {}
    if flags["master"]:
        for item in queue:
            if item["state"] == "approved":
                approved.setdefault(item["code"], {})[item["field"]] = item
    for code, fields in sorted(approved.items()):
        row = {}
        if "brand" in fields and flags["brands"]:
            row["brand"] = fields["brand"]["value"]
        # Never emit a name containing an unapproved or disabled consumer brand.
        if "aliases" in fields and flags["aliases"] and (row.get("brand") or (
                fields["aliases"]["independent"] and fields["aliases"]["approval"]["evidence"].get("brand_free") is True)):
            row["aliases"] = fields["aliases"]["value"]
        if "photo" in fields and flags["photos"]:
            row["photo"] = render_photo(fields["photo"], fixture, home, assets)
        if row:
            first = next(iter(fields.values()))
            records[code] = dict(code=code, revision=first["revision"], url=first["url"],
                                 checked=max(x["approval"]["at"] for x in fields.values()), **row)
    owners = {}
    for rec in records.values():
        if "photo" in rec:
            for key in ("originalHash", "sha256"):
                if owners.setdefault((key, rec["photo"][key]), rec["code"]) != rec["code"]:
                    raise ValueError("Same photograph assigned to distinct GTINs")
    enabled = {k: flags[k] and flags["master"] for k in ("photos", "brands", "aliases")}
    payload = dict(expires=expires, fixture=fixture, enabled=enabled, records=list(records.values()),
                   licenses={} if fixture else LICENCES,
                   source="ChicShuk local examples" if fixture else "Open Food Facts contributors")
    version = digest([payload, checks, sorted(assets), digest(policy)])
    payload["version"] = version
    manifest = {k: payload[k] for k in ("version", "expires", "enabled", "fixture")}
    folder = home / "versions"
    folder.mkdir(exist_ok=True)
    target = folder / version
    metadata = dict(manifest=manifest, database=digest(payload), assets=sorted(assets), checks=checks,
                    policy=sha((home / "policy.json").read_bytes()))
    if target.exists():
        verify(target, metadata)
    else:
        with tempfile.TemporaryDirectory(dir=folder) as tmp:
            stage = Path(tmp) / "new"
            (stage / "assets").mkdir(parents=True)
            for key, blob in assets.items():
                (stage / "assets" / key).write_bytes(blob)
            save(stage / "database.json", payload)
            save(stage / "seal.json", metadata)
            verify(stage, metadata)
            stage.rename(target)
    save(home / "active.json", metadata)
    return version


def verify(folder, meta):
    if load(folder / "seal.json") != meta or sha((folder / "database.json").read_bytes()) != meta["database"]:
        raise ValueError("Modified snapshot")
    for key in meta["assets"]:
        if not re.fullmatch(r"[0-9a-f]{64}\.webp", key) or sha((folder / "assets" / key).read_bytes()) != key[:64]:
            raise ValueError("Modified image")


def purge(home, policy):
    for folder in (home / "versions").glob("*"):
        if not re.fullmatch(r"[a-f0-9]{64}", folder.name):
            continue
        if not permitted(load(folder / "database.json"), policy):
            if home.resolve() not in folder.resolve().parents or folder.is_symlink():
                raise ValueError("Invalid version path")
            # Synced folders can have the Windows read-only flag. Handle only our two
            # validated directories and recognized release files, never a recursive tree.
            assets = folder / "assets"
            if folder.resolve().parent != (home / "versions").resolve() or (
                    assets.is_symlink() or assets.resolve().parent != folder.resolve()):
                raise ValueError("Unexpected asset directory")
            if any(child.name not in ("assets", "database.json", "seal.json")
                   for child in folder.iterdir()):
                raise ValueError("Unexpected private version contents")
            files = list(assets.iterdir()) if assets.exists() else []
            if any(not re.fullmatch(r"[a-f0-9]{64}\.webp", f.name) or f.is_symlink() or not f.is_file()
                   for f in files):
                raise ValueError("Unexpected private asset")
            for directory in (folder, assets):
                if directory.exists() and not directory.stat().st_mode & 0o200:
                    directory.chmod(0o700)
            for file in files:
                file.unlink()
            if assets.exists():
                assets.rmdir()
            (folder / "seal.json").unlink(missing_ok=True)
            (folder / "database.json").unlink()
            folder.rmdir()


def permitted(db, policy):
    return not any(blocked(policy, r["code"], f, r["revision"], r.get("photo", {}).get("id"))
                   for r in db["records"] for f in FIELDS if f in r)


def rollback(home, version, policy, checks, now):
    if not re.fullmatch(r"[0-9a-f]{64}", version):
        raise ValueError("Bad version")
    folder = home / "versions" / version
    meta = load(folder / "seal.json")
    verify(folder, meta)
    if (meta["manifest"]["version"] != version or meta["manifest"]["expires"] <= clock(now)
            or meta["checks"] != checks or meta["policy"] != sha((home / "policy.json").read_bytes())
            or not permitted(load(folder / "database.json"), policy)):
        raise ValueError("Rollback is no longer permitted")
    save(home / "active.json", meta)


def writable(home):
    home = home.resolve()
    if ROOT == home or ROOT in home.parents or len(home.parts) < 3:
        raise ValueError("Use a dedicated private directory outside the checkout")
    if home.exists() and not (home / "policy.json").exists() and any(home.iterdir()):
        raise ValueError("Expected an empty directory")
    home.mkdir(mode=0o700, parents=True, exist_ok=True)
    return home


def run(args):
    now = stamp()
    home = writable(Path(args.home))
    path = home / "policy.json"
    initial = not path.exists()
    policy = state(home)
    if initial and args.action not in ("demo", "sync"):
        raise ValueError("Initialize with demo or sync")
    if args.action == "demo" and not initial and policy.get("fixture") and clock(policy["sourceDate"]) + 14*86400 <= clock(now):
        policy["sourceDate"] = now
    if args.action == "demo" and initial:
        policy.update(fixture=True, enabled=dict.fromkeys(FEATURES, True), sourceDate=now)
    fixture = policy.get("fixture", False)
    if args.action == "demo" and not fixture or args.action == "sync" and fixture:
        raise ValueError("Use different directories for fixtures and real sources")
    if args.action == "sync":
        if not args.source_date or not args.rows or not args.checksum:
            raise ValueError("Supply dated filtered JSONL and its pinned SHA256")
        source = Path(args.rows)
        if sha(source.read_bytes()) != args.checksum or clock(args.source_date) > clock(now):
            raise ValueError("Incorrect source receipt")
        if policy.get("sourceDate") and clock(args.source_date) < clock(policy["sourceDate"]):
            raise ValueError("Source regression")
        policy.update(fixture=False, sourceDate=args.source_date, sourceHash=args.checksum)
        if initial:
            policy["enabled"]["quantity"] = True
        if clock(args.source_date) + 14*86400 <= clock(now) and policy["enabled"]["master"]:
            raise ValueError("Stale source may only be audited offline")
        rows = [json.loads(line) for line in source.read_bytes().splitlines() if line]
        if not rows or any(set(r) - {"code","rev","last_modified_t","product_name","product_name_he","product_name_en",
                                      "brands","quantity","images","other_images"} for r in rows):
            raise ValueError("Empty or unsupported source columns")
        rows = [project(r) for r in rows]
        policy["normalizedSource"] = digest(rows)
    else:
        rows = demo() if fixture else load(home / "source.json")
    expires = clock(policy["sourceDate"]) + 14*86400
    checks = fingerprints(RULES + PROTECTED)
    if not fixture:
        checks["source"] = digest(rows)
        if checks["source"] != policy["normalizedSource"]:
            raise ValueError("Source changed outside verified ingestion")
    if args.action == "rollback":
        rollback(home, args.version or "", policy, checks, now)
        return
    core = local_snapshot()
    rules = {key: checks[key] for key in RULES}
    def evaluate():
        return list(private_queue(core, rows, policy, fixture, rules))
    queue = evaluate()
    if args.action == "demo" and fixture:
        for item in queue:
            if item["state"] in ("needs-review", "stale"):
                policy["events"].append(approve(item, {"fingerprint": item["fingerprint"]}, now, True))
    if args.action == "switch":
        if not args.feature or not args.to:
            raise ValueError("Supply --feature and --to")
        policy["enabled"][args.feature] = args.to == "on"
    if args.action in ("approve", "reject", "revoke", "inspect"):
        if not gtin_key(args.code) or not args.field:
            raise ValueError("Provide a valid code and field")
        item = next((q for q in queue if q["code"] == args.code and q["field"] == args.field), None)
        if args.action == "inspect":
            if args.field != "photo" or not item or item["state"] not in ("needs-review", "stale") or fixture:
                raise ValueError("No selected photo for inspection")
            receipt_path = home / "receipts" / (item["fingerprint"] + ".json")
            receipt = dict(inspect_selected(item["value"], home / "images"), retrieved=now, fingerprint=item["fingerprint"],
                           code=item["code"], image=item["image"], revision=item["revision"])
            if receipt_path.exists():
                prior = load(receipt_path)
                if any(receipt[k] != prior[k] for k in ("sha256", "uploadHash", "original", "url")):
                    raise ValueError("Unexpected change of image bytes")
                receipt["retrieved"] = prior["retrieved"]
            save(receipt_path, receipt)
            print(json.dumps(receipt))
            return
        if args.action == "approve":
            if not item or fixture or not args.evidence:
                raise ValueError("Missing candidate or review")
            evidence = load(Path(args.evidence))
            if args.field == "photo":
                receipt = load(home / "receipts" / (item["fingerprint"] + ".json"))
                if receipt["sha256"] != evidence.get("sha256"):
                    raise ValueError("Inspected image differs")
                if receipt["fingerprint"] != item["fingerprint"] or receipt["original"] != item["value"]["original"]:
                    raise ValueError("Mismatched receipt")
                evidence.update(receipt)
            policy["events"].append(approve(item, evidence, now))
        else:
            if args.image and args.field != "photo":
                raise ValueError("An image block applies to photo only")
            if item and args.image and args.image != item["image"] and not any(
                    ev.get("image") == args.image and ev["code"] == args.code for ev in policy["events"]):
                raise ValueError("Unknown image identifier")
            policy["events"].append(dict(code=args.code, field=args.field, revision=args.revision,
                                         fingerprint=item["fingerprint"] if item else None,
                                         url="https://world.openfoodfacts.org/product/"+args.code,
                                         action=args.action, at=now, method="manual", image=args.image,
                                         rule=RULE, reason=args.reason or "explicit-block"))
    if not fixture and policy["enabled"]["master"] and not args.private_review and args.action not in ("revoke", "reject"):
        raise ValueError("Only --private-review is supported")
    queue = evaluate()
    if not fixture and clock(now) >= expires and args.action not in ("revoke", "reject", "sync"):
        raise ValueError("Source expired")
    if fingerprints(RULES + PROTECTED) != {k:v for k,v in checks.items() if k!="source"}:
        raise ValueError("Snapshot changed during review")
    if args.action == "sync":
        save(home / "source.json", rows)
    save(path, policy)
    save(home / "queue.json", sorted(queue, key=lambda item: not item["priority"]))
    if args.action in ("reject", "revoke"):
        purge(home, policy)
        retained, removed = set(), set()
        for receipt in (home / "receipts").glob("*.json"):
            record = load(receipt)
            urls = (record["url"], record["original"])
            if blocked(policy, record["code"], "photo", record["revision"], record["image"]):
                removed.update(urls)
                receipt.unlink()
            else:
                retained.update(urls)
        for url in removed - retained:
            cached = home / "images" / sha(url.encode())
            cached.unlink(missing_ok=True)
            cached.with_suffix(".sha256").unlink(missing_ok=True)
    version = release(queue, policy, fixture, home, expires, checks)
    print(json.dumps(dict(version=version, fixture=fixture, fields=len(queue),
                          approved=sum(i["state"]=="approved" for i in queue))))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["demo","sync","publish","switch","inspect","approve","reject","revoke","rollback"])
    parser.add_argument("--home", required=True)
    for key in ("code","image","revision","reason","version","evidence","rows","source-date","checksum"):
        parser.add_argument("--"+key)
    parser.add_argument("--feature", choices=FEATURES)
    parser.add_argument("--to", choices=["on","off"])
    parser.add_argument("--field", choices=(*FIELDS, "sku"))
    parser.add_argument("--private-review", action="store_true")
    options = parser.parse_args()
    store = writable(Path(options.home))
    lock = store.with_name(store.name + ".off-lock")
    lock.mkdir(mode=0o700)
    try:
        run(options)
    finally:
        lock.rmdir()
