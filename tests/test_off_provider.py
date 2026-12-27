"""Independent provider checks. Synthetic records only. No HTTP or external rights implied."""
import argparse
import io
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import off_provider as off
import off_images as photos

CODE = "7290001045688"
CORE = dict(id=CODE, name="מיץ תפוזים", rawSource="גניר", size="400 ml")
ROW = dict(code=CODE, brands="פרימור", quantity="40 cl", product_name_en="Orange juice", rev=1)
FRONT = dict(front_he=dict(imgid="1", rev=3, x1=0, y1=0, x2=100, y2=200), **{"1": dict(uploaded_t=5)})


class Review(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name) / "store"
        self.policy = dict(events=[], enabled=dict.fromkeys(off.FEATURES, True))

    def draft(self, **kwargs):
        return off.draft(dict(ROW, **kwargs), CORE, False)

    def invoke(self, action, **kwargs):
        options = dict(action=action, home=self.home, field=None, code=None, image=None,
                       revision=None, reason=None, private_review=False)
        with patch.object(off, "local_snapshot", return_value=[CORE]), patch("builtins.print"):
            off.run(argparse.Namespace(**{**options, **kwargs}))

    def db(self):
        version = off.load(self.home / "active.json")["manifest"]["version"]
        return off.load(self.home / "versions" / version / "database.json")

    def test_bad_consumer_and_names(self):
        for value in ("גניר", "Foo, Bar", "Foo Ltd", "importer", "Foo and Bar", "https://bad.org"):
            self.assertNotEqual(self.draft(brands=value)["brand"][1], "needs-review", value)
        for value in ("No sugar juice", "מיץ ללא גלוטן", "פרימור 500", "name@example.com"):
            self.assertEqual(self.draft(product_name_en=value)["aliases"][0], [])
        self.assertNotEqual(self.draft(quantity="4x100 ml")["brand"][1], "needs-review")
        self.assertEqual(off.draft(ROW, dict(CORE, identityConflict=True), False), {})
        self.assertEqual(off.draft(ROW, dict(CORE, brand="מקומי"), False)["brand"][1], "suppressed")
        self.assertEqual(self.draft()["brand"][1], "needs-review")
        self.assertEqual(self.draft()["quantity"][1], "convertible")

    def test_receipt_and_equivalent_duplicates(self):
        def queue(*rows):
            return list(off.private_queue([CORE], rows, self.policy, False, {}))
        self.assertFalse(queue(ROW, dict(ROW, code="0"+CODE)))
        item = next(q for q in queue(ROW) if q["field"] == "brand")
        with self.assertRaises(ValueError):
            off.approve(item, {"fingerprint": item["fingerprint"]}, off.stamp())
        self.policy["events"].append(off.approve(item, {"fingerprint": item["fingerprint"]}, off.stamp(), True))
        self.assertTrue(any(q["state"] == "stale" for q in queue(dict(ROW, rev=2))))
        self.policy["events"].append(dict(action="reject", code="0"+CODE, field="brand"))
        self.assertTrue(any(q["state"] == "rejected" for q in queue(ROW)))

    def test_image_and_license(self):
        self.assertIsNone(photos.selected(dict(ROW, images={"front_he": FRONT["front_he"]})))
        front = photos.selected(dict(ROW, images=FRONT))
        self.assertEqual(front["id"], "front_he-1-3")
        photos.validate_url(front["url"])
        for url in ("https://bad.invalid/x", front["original"], front["url"]+"?key=x", front["url"].replace("https", "http")):
            with self.assertRaises(ValueError):
                photos.validate_url(url)
        with self.assertRaises(ValueError):
            photos.SafeRedirect().redirect_request(None, None, 302, "", {}, "http://bad.invalid")
        with self.assertRaises((ValueError, OSError)):
            photos.decode(b"not a jpeg")
        with self.assertRaises(ValueError):
            photos.decode(b"x" * (photos.LIMIT+1))
        from PIL import Image
        data = io.BytesIO()
        Image.new("RGB", (200, 400)).save(data, "JPEG")
        raw = data.getvalue()
        (w, h), variants = photos.derivatives(raw)
        self.assertEqual((w, h), (200, 400))
        with Image.open(io.BytesIO(variants[1])) as im:
            self.assertEqual(im.size, (72, 144))
        item = next(q for q in off.private_queue([CORE], [dict(ROW, images=FRONT)], self.policy, False, {})
                    if q["field"] == "photo")
        with self.assertRaises(ValueError):
            off.approve(item, dict(sha256=photos.sha(raw), fingerprint=item["fingerprint"]), off.stamp())
        self.home.mkdir()
        cached = self.home / photos.sha(front["url"].encode())
        cached.write_bytes(raw)
        cached.with_suffix(".sha256").write_text(photos.sha(raw))
        self.assertEqual(photos.fetch_image(front["url"], self.home), raw)
        cached.write_bytes(b"corrupt")
        with self.assertRaises(ValueError):
            photos.fetch_image(front["url"], self.home)

    def test_independent_disable_idempotence_and_removal(self):
        self.invoke("demo")
        first = self.db()
        self.invoke("demo")
        self.assertEqual(first, self.db())
        self.invoke("rollback", version=first["version"])
        self.assertEqual(first["records"][0]["brand"], ROW["brands"])
        self.assertNotIn("quantity", first["records"][0])
        self.invoke("switch", feature="photos", to="off")
        self.assertNotIn("photo", self.db()["records"][0])
        self.invoke("switch", feature="brands", to="off")
        self.assertFalse(self.db()["records"])
        self.invoke("switch", feature="photos", to="on")
        self.assertIn("photo", self.db()["records"][0])
        self.invoke("revoke", code=CODE, field="photo", image="fixture-juice")
        self.assertFalse(self.db()["records"])
        with self.assertRaises((ValueError, FileNotFoundError)):
            self.invoke("rollback", version=first["version"])
        self.invoke("demo")
        self.assertFalse(self.db()["records"])
        self.invoke("switch", feature="master", to="off")
        self.assertFalse(any(self.db()["enabled"].values()))

    def test_withdraw_from_readonly_version_directories(self):
        self.invoke("demo")
        first = self.db()
        folder = self.home / "versions" / first["version"]
        try:
            for directory in (folder, folder / "assets"):
                directory.chmod(0o500)
            self.invoke("revoke", code=CODE, field="photo", image="fixture-juice")
            self.assertFalse(folder.exists())
            self.assertNotIn("photo", self.db()["records"][0])
            self.assertEqual(self.db()["records"][0]["brand"], ROW["brands"])
        finally:
            for directory in (folder, folder / "assets"):
                if directory.exists():
                    directory.chmod(0o700)

    def test_source_edit_and_interruption(self):
        raw = off.encoded(ROW)
        path = self.home.parent / "input"
        path.write_bytes(raw)
        opts = dict(source_date=off.stamp(), rows=path, checksum=photos.sha(raw))
        self.invoke("sync", **opts)
        before = self.db()
        with self.assertRaises(ValueError):
            self.invoke("sync", **dict(opts, checksum="0"*64))
        self.assertEqual(self.db(), before)
        off.save(self.home / "source.json", [dict(ROW, rev=2)])
        with self.assertRaises(ValueError):
            self.invoke("publish")
        with self.assertRaises(ValueError):
            off.writable(off.ROOT / "dist" / "data")


    def test_duplicate_photographs_cannot_escape_in_export(self):
        rows = [dict(ROW, fixtureImage="juice"), dict(ROW, fixtureImage="juice", code="7290112330352")]
        items = [CORE, dict(CORE, id=rows[1]["code"])]
        queue = list(off.private_queue(items, rows, self.policy, True, {}))
        for q in queue:
            if q["field"] == "photo":
                q["approval"] = off.approve(q, {"fingerprint": q["fingerprint"]}, off.stamp(), True)
                q["state"] = "approved"
        with self.assertRaisesRegex(ValueError, "distinct GTINs"):
            off.release(queue, self.policy, True, self.home, 2**31, {})
        self.assertFalse((self.home / "active.json").exists())

    def test_aws_upload_is_not_selected_front(self):
        from email.message import Message
        from unittest.mock import MagicMock
        from PIL import Image
        base = photos.selected(dict(ROW, images=FRONT))
        opener = MagicMock()
        response = opener.open.return_value.__enter__.return_value
        response.status = 200
        response.headers = Message()
        response.headers["Content-Type"] = "application/octet-stream"
        response.geturl.return_value = base["original"]
        response.read.return_value = b"not an image"
        with self.assertRaisesRegex(ValueError, "JPEG signature"):
            photos.fetch_image(base["original"], self.home, opener, original=True)
        data = io.BytesIO()
        Image.new("RGB", (200, 400)).save(data, "JPEG")
        response.read.return_value = data.getvalue()
        self.assertEqual(photos.fetch_image(base["original"], self.home, opener, original=True), data.getvalue())
        response.geturl.return_value = base["url"]
        with self.assertRaisesRegex(ValueError, "requested JPEG"):
            photos.fetch_image(base["url"], self.home, opener)
        with patch.object(photos, "fetch_image", side_effect=[b"upload", b"front"]) as fetch:
            receipt = photos.inspect_selected(base, self.home)
        self.assertEqual(receipt["sha256"], photos.sha(b"front"))
        self.assertEqual(receipt["uploadHash"], photos.sha(b"upload"))
        self.assertTrue(fetch.call_args.args[0].endswith("front_he.3.400.jpg"))

    def test_brand_free_alias_is_independent(self):
        item = next(q for q in off.private_queue([CORE], [dict(ROW, brands="")], self.policy, False, {})
                    if q["field"] == "aliases")
        checks = dict.fromkeys(("package market type flavor formulation count net identity rights "
                                "equivalent_meaning no_extra_claims age_and_variant independent_source").split(), True)
        checks.update(fingerprint=item["fingerprint"], reference="case_1")
        with self.assertRaises(ValueError):
            off.approve(item, checks, off.stamp())
        item["approval"] = off.approve(item, dict(checks, brand_free=True), off.stamp())
        item["state"] = "approved"
        self.policy["enabled"]["brands"] = False
        off.save(self.home/"policy.json", self.policy)
        off.release([item], self.policy, False, self.home, 2**31, {})
        result = self.db()["records"][0]
        self.assertEqual(result["aliases"], ["Orange juice"])
        self.assertFalse(set(result) & {"brand", "quantity", "price", "evidence", "name", "rawSource", "reference"})
