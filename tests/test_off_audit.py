"""Independent provider audit fixtures. No credentials, network or live data dependencies."""
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import off_audit as audit
import off_audit_world as export


def checked(body):
    return body + str((-sum(int(n)*(3 if i % 2 == 0 else 1)
                           for i, n in enumerate(reversed(body)))) % 10)


def core(code, **fields):
    return dict(id=code, name="fixture", size="400 מיליליטר", department="drinks", brand="",
                brandBlocked=False, review=False, weighed=False, **fields)


class AuditTests(unittest.TestCase):
    def test_equivalent_gtin_keys_and_significant_package_indicator(self):
        for code in ["80177616", "016229914578", "7290001045688", checked("1729000104568")]:
            self.assertEqual(audit.gtin_key(code), code.zfill(14))
            self.assertEqual(audit.gtin_key(code), audit.gtin_key(code.zfill(14)))
        self.assertNotEqual(audit.gtin_key("7290001045688"), audit.gtin_key(checked("1729000104568")))
        for value in [None, "", "00000000", "7290001045689", 7290001045688,
                      "７２９０００１０４５６８８", " 7290001045688", "1234567", "12345678901",
                      "a290001045688", "72900010456880", "7290001045688\n",
                      checked("272900010456"), checked("040123456789"), checked("2012345"),
                      checked("20099999999"), checked("9712345678901")]:
            self.assertIsNone(audit.gtin_key(value), value)

    def test_off_and_core_collisions_are_quarantined(self):
        code = "016229914578"
        a = core(code)
        b = core("0"+code)
        self.assertEqual(audit.cohorts([a, b])[1], {})
        _, eligible, _ = audit.cohorts([a])
        self.assertEqual(audit.match_rows([{"code": x} for x in (code, "0"+code, code)], eligible),
                         ({}, {code.zfill(14)}))
        for flag in ("weighed", "review", "identityConflict"):
            self.assertEqual(audit.cohorts([{**a, flag: True}])[1], {})

    def test_decimal_units_counts_and_ambiguous_text(self):
        for local, external, status in [
                ("400 מיליליטר", "400 ml", "exact"), ("1 ק״ג", "1000 g", "convertible"),
                ("1.50 ליטר", "150 cL", "convertible"), ("0,33 l", "330 מ״ל", "convertible"),
                ("100 g", "100ml", "dimension"), ("1 יחידות", "355 ml", "missing"),
                ("2 units", "1 kg", "dimension"), ("6*330 מ״ל", "1.98 L", "multipack"),
                ("6 x 330 ml", "330ml x 6", "exact"), ("6×330 ml", "3 x 660 ml", "multipack"),
                ("6 x 330ml", "6 x 0.33 L", "convertible"), ("360 מ״ל", "350 ml", "mismatch"),
                ("500 g", "500g (drained 200g)", "ambiguous"), ("500g", "100g serving", "ambiguous"),
                ("100 ml", "concentrate 100ml/1L", "ambiguous"), ("1", "1L", "ambiguous"),
                ("350", "350", "ambiguous"), ("", "100g", "missing"), ("20g", None, "missing"),
                ("20g", "0g", "ambiguous"), ("1000 g", "1,000 g", "ambiguous"),
                ("2 units", "2.1 units", "ambiguous"), ("0.1kg", "100.00001g", "mismatch")]:
            self.assertEqual(audit.compare_quantity(local, external), status, (local, external))
        self.assertEqual(audit.quantity_status({"size": "1.98 L", "name": "Fanta 6 x 330 ml"},
                                               {"quantity": "1.98L"}), "ambiguous")
        self.assertEqual(audit.quantity_status({}, {}), "missing")

    def test_projection_blocks_irrelevant_fields_and_non_front_images(self):
        row = {"code": "016229914578", "quantity": "1l", "product_name": [
            {"lang": "he", "text": "מי קוקוס"}, {"lang": "en", "text": "Coconut water"}],
            "forbidden": "private", "images": {"front_he": {"imgid": "2", "rev": 5, "x1": 50,
            "forbidden": "private"}, "2": {"uploader": "fixture"}, "3": {"uploader": "private"},
            "ingredients_he": {"rev": 8}, "nutrition_en": {"rev": 2}}}
        projected = audit.project(row)
        self.assertEqual(projected["product_name_he"], "מי קוקוס")
        self.assertEqual(projected["product_name_en"], "Coconut water")
        self.assertEqual(set(projected["images"]), {"2", "front_he"})
        self.assertNotIn("private", json.dumps(projected))
        self.assertEqual(projected["images"]["front_he"]["x1"], 50)

    def test_readonly_replay_missing_input_and_private_artifacts(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d)
            snapshot = path / "test-core.json"
            raw = path / "world.jsonl"
            products = [core("7290001045688"), core("7290110328764"), core("7290112330352")]
            products[0].update(rawSource="local-only", price=693, name="native-only")
            products[1].update(brandBlocked=True)
            products[2].update(brand="native-only")
            snapshot.write_text(json.dumps(products), encoding="utf8")
            source = [dict(code=p["id"], brands=b, rev=1, quantity="40 cl",
                           images={"front_he": {"rev": 1, "imgid": 1}})
                      for p, b in zip(products, ["פרימור", "Yoplait", "טחול"])]
            raw.write_text("".join(json.dumps(x)+"\n" for x in source), encoding="utf8")
            original = {p: hashlib.sha256(p.read_bytes()).hexdigest() for p in (snapshot, raw)}
            args = (snapshot, raw, path/"result", "test-commit", "fixture")
            first = audit.run(*args)
            self.assertEqual(first["all"]["review_first"], 1)
            self.assertEqual(first["food"]["matched"], 3)
            self.assertEqual(first["all"]["brand_veto"], 1)
            self.assertEqual(first["departments"]["drinks"]["native_brand"], 1)
            self.assertEqual(audit.run(*args), first)
            with self.assertRaises(ValueError):
                audit.run(*args, checksum="0"*64)
            for source_file, digest in original.items():
                self.assertEqual(hashlib.sha256(source_file.read_bytes()).hexdigest(), digest)
            for p in (path/"result").glob("*"):
                for unexpected in ("native-only", "local-only", '"price"'):
                    self.assertNotIn(unexpected, p.read_text(encoding="utf8"))
            out = path/"disabled"
            summary = audit.run(snapshot, raw, out, "test", "test", audit=False)
            self.assertEqual(summary["quantity"], {})
            self.assertFalse((out/"quantity.jsonl").exists())
            with self.assertRaises(ValueError):
                audit.save_private(audit.ROOT/"dist", {}, first, [])
            raw.write_text('{"code": "7290001045688"}\n{', encoding="utf8")
            with self.assertRaises(ValueError):
                audit.run(*args)
            self.assertEqual(json.loads((path/"result"/"summary.json").read_text()), first)


class WorldAuditTests(unittest.TestCase):
    def test_private_bulk_transfer_window_bounds_and_integrity(self):
        import io
        stream = b"PAR1"+bytes(range(128))+b"meta"+(4).to_bytes(4, "little")+b"PAR1"
        read = lambda a, b: stream[a:b]
        file = export.Window(len(stream), read, block=17)
        file.seek(-8, io.SEEK_END)
        self.assertEqual(file.read(), stream[-8:])
        file.seek(60)
        self.assertEqual(file.read(32), stream[60:92])
        file.seek(0)
        self.assertEqual(file.read(), stream)
        file.finish(hashlib.sha256(stream).hexdigest())
        with self.assertRaises(ValueError):
            file.finish("0"*64)
        with self.assertRaises(ValueError):
            export.Window(len(stream), lambda a, b: stream[a:b-1])
        for url in ("http://huggingface.co", "https://huggingface.co@other.invalid/", "file:///data",
                    "https://other.invalid/release", "https://huggingface.co:88/release"):
            with self.assertRaises(ValueError):
                export.check_url(url)

    def test_pinned_source_and_cache_are_verified_before_reuse(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d)
            snapshot = path / "core.json"
            out = path / "audit"
            snapshot.write_text(json.dumps([core("7290001045688")]))
            stream = b"PAR1"+b"fixture"+(7).to_bytes(4, "little")+b"PAR1"
            info = dict(version="a"*40, sha256=hashlib.sha256(stream).hexdigest(), bytes=len(stream),
                        url=export.BASE+"a"*40+"/food.parquet")
            packets = []
            def transfer(url, a, b, size):
                packets.append((a, b))
                return stream[a:b]
            def fake_rows(file, wanted, receipt):
                receipt["rows"] = 1
                yield {"code": "7290001045688", "quantity": "400 ml", "rev": 1}

            with patch.object(export,"latest",side_effect=lambda: info.copy()), \
                    patch.object(export,"fetch",side_effect=transfer), \
                    patch.object(export,"parquet_rows",side_effect=fake_rows):
                first = export.world(snapshot, out, "test")
                self.assertTrue(packets)
                packets.clear()
                self.assertEqual(export.world(snapshot, out, "test"), first)
                self.assertFalse(packets)
                (out/"matches.jsonl").write_text("corrupted")
                self.assertEqual(export.world(snapshot, out, "test"), first)
                self.assertTrue(packets)
                packets.clear()
                info["sha256"] = "0"*64
                with self.assertRaises(ValueError):
                    export.world(snapshot, out, "test")
                self.assertEqual(json.loads((out/"summary.json").read_text()), first)


if __name__ == "__main__":
    unittest.main()
