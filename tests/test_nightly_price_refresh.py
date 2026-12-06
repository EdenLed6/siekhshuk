import datetime as dt
import sys
from pathlib import Path
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from nightly_price_refresh import observations, validate

TODAY = dt.date(2026, 12, 6)
def row(stamp="2026-12-05", cost=500):
    return {"stores": [{"id":"test|1|1","asOf":stamp,"prices":{"7290000066318":cost}}]}

class TestNightlyPriceRefresh(unittest.TestCase):
    def test_positive_integer_price_and_source_date(self):
        self.assertEqual(observations(row(), "catalog", TODAY)[("test|1|1","7290000066318")], (500,dt.date(2026,12,5)))
        for value in (0,-1,1.5,True):
            with self.assertRaises(ValueError):
                observations(row(cost=value), "catalog", TODAY)
        with self.assertRaises(ValueError):
            observations(row("2026-12-07"), "catalog", TODAY)

    def test_date_regression_and_empty_coverage_fail(self):
        old=observations(row(), "catalog", TODAY)
        with self.assertRaises(ValueError):
            validate(old, observations(row("2026-12-04"), "catalog", TODAY))
        with self.assertRaises(ValueError):
            validate(old,{})
        validate(old,observations(row("2026-12-06",550),"catalog",TODAY))

    def test_national_and_retailer_formats(self):
        self.assertEqual(observations({"codes":["7290000066318"],"dates":["2026-12-05"],"stores":{"test|1|1":[0,500,0]}},"national",TODAY),
                         observations(row(),"catalog",TODAY))
        self.assertEqual(observations({"codes":["7290000066318"],"stores":{"test|1|1":{"asOf":"2026-12-05","prices":[0,500]}}},"retailer",TODAY),
                         observations(row(),"catalog",TODAY))
        with self.assertRaises(ValueError):
            observations({"codes":["7290000066318"],"dates":["2026-12-05"],"stores":{"test|1|1":[0,500,9]}},"national",TODAY)

    def test_existing_source_files_match_validation_contract(self):
        import json
        from nightly_price_refresh import ROOT, SOURCES
        from zoneinfo import ZoneInfo
        today = dt.datetime.now(ZoneInfo('Asia/Jerusalem')).date()
        for name, script, path, kind, timeout in SOURCES:
            with self.subTest(source=name):
                rows = observations(json.loads((ROOT/path).read_text()), kind, today)
                self.assertGreater(len(rows), 0)
                validate(rows, rows)
