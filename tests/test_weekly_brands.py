import csv
import gzip
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from weekly_brands import collect, FIELDS, TABLE, APPEND, AGG


class WeeklyBrandTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.day = "2026-12-27"
        self.chains = [{"dataset_id": c, "chain": c} for c in ["one", "two"]]
        self.directory = self.root / "directory.json"
        self.directory.write_text(json.dumps({"chains": self.chains}))
        self.receipt(self.directory, {"source": AGG+"chains"})
        for c in ["one", "two"]:
            path = self.root / (c+"-"+TABLE+".csv.gz")
            with gzip.open(path, "wt", encoding="utf-8-sig", newline="") as f:
                w = csv.DictWriter(f, fieldnames=FIELDS)
                w.writeheader()
                for code, end in [("00012345678", ""), ("12345679", self.day), ("12345680", "")]:
                    w.writerow(dict(item_code=code, item_name="חלב", item_type="1", is_weighted="0",
                                    last_seen_date=end, quantity="1", unit_qty="ליטר"))
            self.receipt(path, {"chain": c, "source": APPEND+c+"/download.csv?current=true&table=%D7%9E%D7%95%D7%A6%D7%A8%D7%99%D7%9D"})

    def receipt(self, path, info):
        path.with_suffix(".verified").write_text(json.dumps(dict(
            info, date=self.day, sha256=hashlib.sha256(path.read_bytes()).hexdigest())))

    def build(self):
        return collect(self.root, self.day, {"one", "two"}, {"12345678", "12345679"})

    def test_active_exact_barcodes_only_with_two_different_chain_ids(self):
        rows = self.build()
        self.assertEqual(list(rows), ["12345678"])
        self.assertEqual({r[0] for r in rows["12345678"]}, {"one", "two"})
        self.assertEqual(rows["12345678"][0][4:], ["1", "ליטר", "0", "1"])

    def test_mismatch_stale_or_missing_required_file_defers_identity_update(self):
        with self.assertRaises(ValueError):
            collect(self.root, self.day, {"one", "absent"}, {"12345678"})
        with self.assertRaises(ValueError):
            collect(self.root, "2026-12-28", {"one", "two"}, {"12345678"})
        path = self.root / ("one-"+TABLE+".csv.gz")
        path.write_bytes(path.read_bytes()+b"corruption")
        with self.assertRaises(ValueError):
            self.build()

    def test_duplicate_source_cannot_corroborate_itself(self):
        self.chains[1]["dataset_id"] = "one"
        self.directory.write_text(json.dumps({"chains": self.chains}))
        self.receipt(self.directory, {"source": AGG+"chains"})
        with self.assertRaises(ValueError):
            self.build()
