import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import refresh_price_ranges as ranges


class WeeklyCatalogScope(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.audit = self.root / "diagnostics" / "catalog-price-ranges-skipped.json"
        self.output = self.root / "price-ranges.json"
        self.enterContext(patch.object(ranges, "DATA", self.root))
        self.enterContext(patch.object(ranges, "ROOT", self.root))
        self.enterContext(patch.dict(os.environ, PRICE_DIAGNOSTICS=str(self.audit.parent)))
        (self.root / "server").mkdir()
        self.catalog = {
            "updated": "2026-12-14",
            "rows": [["00123", "new", "brand", "200 g", "food"]],
            "preserved": [
                [["123", "old", "brand", "100 g", "food"], "2026-12-07", "changed"],
                [["00456", "featured", "", "", "food"], "2026-12-07", "missing"],
                [["00789", "שוקולד", "מותג", "150 גרם", "food"], "2026-12-13", "missing"]
            ],
        }
        for name, data in {
            "assortment": self.catalog,
            "catalog": {"products": [{"id": "456"}]},
            "chains": {"chains": []},
            "branches": {"coverage": {"byChain": {}}, "stores": []},
            "branch-prices": {"stores": {}},
            "server/retailer-pricebooks": {"stores": {}},
        }.items():
            ranges.dump_json(self.root / (name + ".json"), data)
        self.args = ["refresh_price_ranges.py", "--cache", str(self.root / "cache"),
                     "--chains-json", str(self.root / "chains.json")]

    def test_weekly_exclusions_keep_code_and_metadata_without_affecting_prices(self):
        with patch.object(sys, "argv", self.args + ["--offline"]), \
                patch.object(ranges, "online_quotes", return_value=({"123": 500}, str(ranges.TODAY))) as lookup:
            with patch.dict(os.environ, PRICE_DIAGNOSTICS=""):
                ranges.main()
            self.assertFalse(self.audit.exists())
            before = self.output.read_bytes()
            ranges.main()
            self.assertEqual(self.output.read_bytes(), before)
            self.assertEqual([call.args[1] for call in lookup.call_args_list], [{"123", "456"}] * 2)
        report = json.loads(self.audit.read_bytes())
        self.assertEqual(report["catalogDate"], "2026-12-14")
        self.assertEqual((report["eligibleCount"], report["skippedCount"]), (2, 1))
        self.assertEqual(report["rows"], [{"code": "00789", "name": "שוקולד", "brand": "מותג",
                                          "size": "150 גרם", "preservedAsOf": "2026-12-13",
                                          "reason": "missing_from_active_catalog"}])

    def test_empty_report_replaces_previous_scope_even_when_download_fails(self):
        self.audit.parent.mkdir()
        self.audit.write_text("stale")
        self.catalog.pop("preserved")
        ranges.dump_json(self.root / "assortment.json", self.catalog)
        with patch.object(sys, "argv", self.args), \
                patch.object(ranges, "download_all", side_effect=TimeoutError("upstream")):
            with self.assertRaisesRegex(TimeoutError, "upstream"):
                ranges.main()
        report = json.loads(self.audit.read_bytes())
        self.assertEqual(report["scope"], "weekly_catalog_eligibility")
        self.assertEqual((report["skippedCount"], report["rows"]), (0, []))
        self.assertFalse(self.output.exists())
