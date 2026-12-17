import datetime
import gzip
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import nightly_price_refresh as nightly
import refresh_price_ranges as ranges


class WeeklyOffersTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.data = self.root / "dist/data"
        self.data.mkdir(parents=True)
        (self.root / "server").mkdir()
        self.path = self.data / "price-ranges.json"
        self.enterContext(patch.object(ranges, "DATA", self.data))
        self.enterContext(patch.object(ranges, "ROOT", self.root))
        self.enterContext(patch.object(nightly, "ROOT", self.root))
        self.enterContext(patch.object(nightly, "HISTORY_ROOT", self.root / "history"))
        self.enterContext(patch.dict(os.environ, PRICE_BLOCKED_STORES='["c|1|3"]', PRICE_DIAGNOSTICS=""))
        self.stamp = str(ranges.TODAY)
        self.older = str(ranges.TODAY - datetime.timedelta(days=2))
        self.chain = {"chain": "c", "dataset_id": "test"}
        self.stores = [{"id": "c|1|" + str(i), "status": "physical", "city": str(i // 2)}
                       for i in range(1, 9)]
        self.stores[3]["retainedAsOf"] = self.older
        self.stores[4]["status"] = "online"
        for name, doc in {
            "branches": {"stores": self.stores},
            "assortment": {"rows": [[str(i)] for i in range(10, 20)],
                           "preserved": [[["0017"], self.older, "changed"]]},
            "catalog": {"products": [], "stores": []},
            "branch-prices": {"codes": ["0014"], "dates": [self.stamp], "stores": {"c|1|1": [0, 100, 0]}},
        }.items():
            ranges.dump_json(self.data / (name + ".json"), doc)
        ranges.dump_json(self.root / "server/retailer-pricebooks.json", {"codes": ["15"], "stores": {
            "c|1|1": {"asOf": self.older, "prices": [0, 100], "withheld": {"16": self.older}}}})

    def collect(self, source, partial=False):
        with patch.object(ranges, "archived_chain", return_value=(source, partial, 20)):
            ranges.aggregate([self.chain], self.root, 0, True)
        return json.loads(self.path.read_bytes())

    def test_real_archive_only_exact_accepted_rows_with_branch_day(self):
        tables = {
            "מוצרים": "item_code,item_type,is_weighted,last_seen_date\n" +
                      "".join(f"00{i},1,0,\n" for i in range(10, 19)) + "19,1,1,\n",
            "כיסוי יומי": "sub_chain_id,store_id,price_file,price_file_time\n" +
                          "".join(f"1,{i},yes,{self.older if i == 1 else self.stamp}\n" for i in range(1, 6)),
            "מחירים": "sub_chain_id,store_id,item_code,item_price,item_status,last_seen_date\n" +
                      "".join(f"1,{i},10,{i}.00,1,\n" for i in range(1, 6)) +
                      "1,1,11,3,1,\n1,1,11,4,1,\n1,1,12,1,0,\n1,1,13,1,1,2020-01-01\n" +
                      "".join(f"1,1,{i},1,1,\n" for i in range(14, 21)),
        }
        for name, body in tables.items():
            (self.root / f"test-{name}.csv.gz").write_bytes(gzip.compress(body.encode()))
        ranges.aggregate([self.chain], self.root, 0, True)
        result = json.loads(self.path.read_bytes())
        self.assertEqual(result["weeklyOffers"], {"codes": ["10", "18"], "stores": {
            "c|1|1": [0, 100, self.older, 1, 100, self.older], "c|1|2": [0, 200, self.stamp]}})
        self.assertNotIn("weeklyOffers", nightly.archival_source_data(result, "ranges"))

    def test_partial_source_and_fallback_never_seed_offers(self):
        for source, partial in [({"c|1|2": (self.stamp, {"10": 200})}, True), (None, False)]:
            result = self.collect(source, partial)
            self.assertNotIn("weeklyOffers", result)
            self.assertIn("14", result["rows"])

    def test_newer_archive_cannot_reinstate_withdrawn_or_regional_pairs(self):
        ranges.dump_json(self.data / "catalog.json", {"products": [], "stores": [
            {"id": "c/1/1", "prices": {"0012": 400}}]})
        candidate = self.collect({"c|1|1": (self.stamp, {"12": 300, "16": 500, "18": 200})})
        self.assertEqual(candidate["weeklyOffers"]["codes"], ["18"])
        self.assertEqual(candidate["rows"]["16"][0], 500)
        nightly.review_weekly_offers(candidate, [{"code": "18", "action": "omitted"}], set())
        self.assertNotIn("weeklyOffers", candidate)

    def test_round_robin_prioritizes_new_codes_and_distinct_cities(self):
        import weekly_offers
        source = {"c|1|" + str(i): (self.stamp, {"10": 100, "14": 200, "15": 300}) for i in [6, 7, 8]}
        with patch.object(weekly_offers, "MAX_OFFERS", 1):
            self.assertEqual(self.collect(source)["weeklyOffers"]["codes"], ["10"])
        with patch.object(weekly_offers, "MAX_OFFERS", 4):
            first = self.collect(source)["weeklyOffers"]
            self.stores.reverse()
            ranges.dump_json(self.data / "branches.json", {"stores": self.stores})
            self.assertEqual(first, self.collect(source)["weeklyOffers"])
            self.assertEqual(first["codes"], ["10", "14", "15"])
            self.assertEqual(sum(len(rows) for rows in first["stores"].values()), 12)
            self.assertEqual({int(sid[-1]) // 2 for sid, rows in first["stores"].items() if 0 in rows[::3]}, {3, 4})

    def test_nightly_retention_remaps_indexes_and_failure_restores_prior(self):
        codes = {str(i): 100 for i in range(10, 17)}
        prior = self.collect({"c|1|2": (self.stamp, codes)})
        candidate = self.collect({"c|1|2": (self.stamp, {k:v for k,v in codes.items() if k != "10"}),
                                  "c|1|6": (self.older, {"10": 100})})
        ranges.dump_json(self.path, prior)
        source = next(s for s in nightly.SOURCES if s[3] == "ranges")
        with patch.object(nightly, "run_collector", side_effect=lambda *a: ranges.dump_json(self.path, candidate)):
            result = nightly.refresh(source, ranges.TODAY, full=True)
            self.assertEqual(result["status"], "partial")
            final = self.path.read_bytes()
            filtered = json.loads(final)["weeklyOffers"]
            self.assertEqual(filtered["codes"], list(codes)[1:])
            self.assertEqual(filtered["stores"], {"c|1|2": sum(([i,100,self.stamp] for i in range(6)), [])})
            candidate["weeklyOffers"]["stores"]["c|1|2"][1] = 999
            self.assertEqual(nightly.refresh(source, ranges.TODAY, full=True)["status"], "retained")
            self.assertEqual(self.path.read_bytes(), final)
