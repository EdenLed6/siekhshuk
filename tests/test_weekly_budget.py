import sys
import unittest
from pathlib import Path
from zlib import crc32

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from weekly_offers import WeeklyOffers


def branch(index, city, lat=None):
    store = {"id": f"shop|1|{index}", "status": "physical", "city": city}
    if lat is not None:
        store.update(lat=lat, lon=34.78, coordinateSource="https://example.invalid")
    return store


def collector(stores, codes, blocked=()):
    empty = {"stores": {}}
    return WeeklyOffers({"stores": stores}, {"rows": [[c] for c in codes]}, {}, empty, empty, blocked, set(codes))


class WeeklyBudget(unittest.TestCase):
    def test_full_catalog_extends_beyond_old_limit_but_stays_bounded(self):
        stores = [branch(i, str(i)) for i in range(8)]
        prices = {str(i): 123 for i in range(1, 31252)}
        offers = collector(stores, prices)
        for store in stores:
            offers.record(store["id"], prices, "2026-12-10")
        result = offers.pack()
        self.assertEqual(len(result["codes"]), len(prices))
        self.assertEqual(sum(len(r) // 3 for r in result["stores"].values()), 250_000)

    def test_distinct_mapped_areas_add_only_newly_observed_prices(self):
        stores = [branch(1, "A", 32.061), branch(2, "A", 32.062), branch(3, "A", 32.12),
                  branch(4, "A", 32.20), branch(5, "A", 32.28), branch(6, "A", 32.34)]
        stores[-1]["retainedAsOf"] = "2026-12-09"
        offers = collector(stores, ["10"], blocked={"shop|1|5"})
        for index, s in enumerate(stores):
            offers.record(s["id"], {"10": None if index == 3 else index + 1}, "2026-12-10")
        chosen = offers.pack()["stores"]
        self.assertEqual(len(chosen), 2)
        self.assertEqual(chosen["shop|1|3"], [0, 3, "2026-12-10"])
        self.assertTrue(set(chosen) & {"shop|1|1","shop|1|2"})

    def test_existing_city_winners_preserved_and_ranking_order_independent(self):
        stores = [branch(i, str(i % 6), 31 + 0.05*i) for i in range(18)]
        def collect(branches):
            offers = collector(branches, ["10"])
            for store in branches:
                offers.record(store["id"], {"10": 105}, "2026-12-10")
            return offers.pack()["stores"]
        chosen = collect(stores)
        self.assertEqual(chosen, collect(stores[::-1]))
        self.assertEqual(len(chosen), 8)
        rank = lambda sid: crc32((sid + "|10").encode())
        winners = [max((s["id"] for s in stores if s["city"]==str(i)), key=rank) for i in range(6)]
        self.assertTrue(set(sorted(winners, key=rank, reverse=True)[:4]) <= set(chosen))

    def test_unmapped_branches_do_not_create_artificial_neighborhoods(self):
        stores = [branch(1, "A"), branch(2, "A"), branch(3, "A", 32.04)]
        stores[-1].pop("coordinateSource")
        offers = collector(stores, ["10"])
        for store in stores:
            offers.record(store["id"], {"10": 115}, "2026-12-10")
        self.assertEqual(len(offers.pack()["stores"]), 1)
