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

    def test_archive_is_immutable_and_deduplicated_by_source_facts(self):
        import gzip, json, tempfile
        from nightly_price_refresh import archive_snapshot
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            one=archive_snapshot(row(), "catalog", TODAY, root=root)
            duplicate=archive_snapshot({**row(), "generatedAt":"another collection time"}, "catalog", TODAY, root=root)
            two=archive_snapshot(row("2026-12-06", 510), "catalog", TODAY, root=root)
            self.assertEqual(one, duplicate)
            self.assertNotEqual(one, two)
            self.assertEqual(len(list(root.rglob("*.json.gz"))), 2)
            self.assertEqual(json.loads(gzip.decompress((root/one).read_bytes()))["sourceData"]["stores"][0]["asOf"], "2026-12-05")

    def test_range_history_is_not_a_branch_quote(self):
        data={"dates":["2026-12-04","2026-12-05"],"stores":["a","b"],"rows":{"7290000066318":[500,700,2,0,1,2,0,1]}}
        result=observations(data,"ranges",TODAY)
        self.assertEqual(result[("physical","7290000066318")][:4],(500,dt.date(2026,12,5),700,dt.date(2026,12,4)))
        data["rows"]["7290000066318"][1]=300
        with self.assertRaises(ValueError):
            observations(data,"ranges",TODAY)

    def test_direct_storefront_collectors_are_paused_and_not_archived(self):
        from nightly_price_refresh import SOURCES, METADATA, PAUSED_SOURCES, archival_source_data
        active = {s[0] for s in SOURCES + METADATA}
        self.assertFalse(active.intersection(PAUSED_SOURCES))
        self.assertIn("retailer-online-local", PAUSED_SOURCES)
        self.assertIn("online-delivery-coverage", PAUSED_SOURCES)
        source = {"stores":[{"chainId":"official","subChainId":"1","storeId":"1","asOf":"2026-12-05","prices":{"7290000066318":500},"deliveryArea":{"private":"irrelevant"}},
                            {"chainId":"direct","subChainId":"online","storeId":"2","pricebookScope":"checkout-snapshot","prices":{"7290000066318":1}}]}
        archive = archival_source_data(source,"online")
        self.assertEqual(len(archive["stores"]),1)
        self.assertNotIn("deliveryArea",archive["stores"][0])
        self.assertEqual(archive["stores"][0]["prices"]["7290000066318"],500)

    def test_bootstrap_and_recovery_avoid_duplicate_successful_runs(self):
        from nightly_price_refresh import collection_due, full_collection_due
        monday = dt.date(2026, 12, 7)
        success = {"localDate":monday.isoformat(),"fullRefresh":True,"sources":[{"status":"updated"},{"status":"permission-review"}]}
        failed = {**success,"sources":[{"status":"retained"}]}
        self.assertTrue(collection_due({}, "push", monday.isoformat()))
        self.assertFalse(collection_due(success,"schedule",monday.isoformat()))
        self.assertFalse(collection_due(success,"push",monday.isoformat()))
        self.assertTrue(collection_due(failed,"schedule",monday.isoformat()))
        self.assertTrue(collection_due(success,"workflow_dispatch",monday.isoformat()))
        self.assertTrue(full_collection_due({},monday))
        self.assertTrue(full_collection_due(failed,monday))
        self.assertFalse(full_collection_due(success,monday))
        self.assertTrue(collection_due(success,"schedule","2026-12-08"))

    def test_full_retailer_publication_can_delist_small_number_of_products(self):
        old = {("chain|1|1", str(i)): (500, TODAY) for i in range(1, 101)}
        new = {k:v for k,v in old.items() if int(k[1]) > 3}
        validate(old,new,"retailer")
        with self.assertRaises(ValueError):
            validate(old,new,"national")
        with self.assertRaises(ValueError):
            validate(old,{k:v for k,v in old.items() if int(k[1]) > 6},"retailer")
        two = {**old,**{("chain|1|2",str(i)):(500,TODAY) for i in range(1,101)}}
        with self.assertRaises(ValueError):
            validate(two,{k:v for k,v in two.items() if k[0]=="chain|1|1" or int(k[1])>21},"retailer")
