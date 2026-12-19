import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import weekly_offers
import refresh_price_ranges as ranges
from weekly_offers import WeeklyOffers


class WeeklyEndpoints(unittest.TestCase):
    def setUp(self):
        self.ids = [f"c|1|{i}" for i in range(15)]
        self.directory = {"stores": [{"id": sid, "city": str(i), "status": "physical"}
                                     for i, sid in enumerate(self.ids)]}
        self.stamp = "2026-12-10"
        self.candidate = {"stores": self.ids, "dates": [self.stamp], "rows": {}}

    def collect(self, prices, blocked=()):
        empty = {"stores": {}}
        offers = WeeklyOffers(self.directory, {"rows": [["10"], ["11"]]}, {}, empty, empty, blocked, {"10","11"})
        for sid, price in prices.items():
            offers.record(sid, {"10": price, "11": 300}, self.stamp)
        return offers

    def test_endpoint_prices_survive_city_pruning_and_global_rounds(self):
        prices = dict.fromkeys(self.ids, 500)
        baseline = self.collect(prices).pack()
        low, high = [sid for sid in self.ids if 0 not in baseline["stores"].get(sid, [])[::3]][:2]
        prices[low], prices[high] = 125, 990
        self.candidate["rows"]["10"] = [125,990,len(prices),0,0,1,self.ids.index(low),self.ids.index(high)]
        result = self.collect(prices).pack(self.candidate)
        self.assertEqual(result, self.collect(dict(reversed(prices.items()))).pack(self.candidate))
        self.assertEqual(result["stores"][low][:3], [0,125,self.stamp])
        self.assertEqual(result["stores"][high][:3], [0,990,self.stamp])
        self.assertEqual(sum(0 in r[::3] for r in result["stores"].values()), 8)
        with patch.object(weekly_offers, "MAX_OFFERS", 2):
            limited = self.collect(prices).pack(self.candidate)
        self.assertEqual(limited["codes"], ["10","11"])
        self.assertEqual(sum(len(r) for r in limited["stores"].values()), 6)

    def test_same_city_ties_follow_the_range_directory_order_once(self):
        for store in self.directory["stores"]:
            store["city"] = "X"
        winner = self.ids[0]
        prices = dict.fromkeys(reversed(self.ids), 500)
        self.candidate["rows"]["10"] = [500,500,len(prices),0,0,1,0,0]
        result = self.collect(prices).pack(self.candidate)
        self.assertEqual(result["stores"][winner][:3], [0,500,self.stamp])
        self.assertTrue(all(len(set(r[::3]))==len(r[::3]) for r in result["stores"].values()))

    def test_aggregation_prioritizes_only_rows_from_this_run_for_the_same_branch(self):
        for store in self.directory["stores"]:
            store["city"] = "X"
        source = {sid:(str(ranges.TODAY), {"10": 100+i}) for i,sid in enumerate(self.ids)}
        inputs = {"branches.json": self.directory, "assortment.json": {"rows":[["10"]]},
                  "catalog.json": {}, "branch-prices.json": {"stores":{}},
                  "retailer-pricebooks.json": {"stores":{}}}
        with tempfile.TemporaryDirectory() as tmp, patch.object(ranges, "ROOT", Path(tmp)), \
                patch.object(ranges, "DATA", Path(tmp)), \
                patch.object(ranges, "read_json", side_effect=lambda path: inputs[path.name]), \
                patch.object(ranges, "archived_chain", return_value=(source, False, len(source))), \
                patch.object(ranges, "online_quotes", return_value=({}, None)), \
                patch.object(ranges, "dump_json") as publish:
            ranges.aggregate([{"chain": "c"}], Path(tmp), 0, True, allowed={"10"})
        candidate = publish.call_args.args[1]
        weekly_offers.review_weekly_offers(candidate, [], set())
        quotes = candidate["weeklyOffers"]["stores"]
        self.assertEqual(quotes[self.ids[0]], [0,100,str(ranges.TODAY)])
        self.assertEqual(quotes[self.ids[-1]], [0,114,str(ranges.TODAY)])

    def test_range_cannot_supply_a_missing_blocked_or_mismatched_quote(self):
        for store in self.directory["stores"]:
            store["city"] = "X"
        a,b,c,d = self.ids[:4]
        self.candidate["rows"]["10"] = [100,900,3,0,0,1,0,1]
        for prices,blocked in [({b:900,c:500,d:800},{b}),({a:None,b:None,c:500},set()),
                               ({a:101,b:899,c:500},set()),({c:500},set())]:
            with self.subTest(prices=prices):
                offers = self.collect(prices, blocked)
                self.assertEqual(offers.pack(self.candidate), offers.pack())

        self.candidate["dates"] = ["2026-12-11"]
        offers = self.collect({a:100, b:900, c:500})
        self.assertEqual(offers.pack(self.candidate), offers.pack())
