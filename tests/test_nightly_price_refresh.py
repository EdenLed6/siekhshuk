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
    def test_rejected_map_restores_directory_before_price_processing(self):
        import json, subprocess, tempfile
        from unittest.mock import patch
        import nightly_price_refresh as nightly
        source = next(s for s in nightly.METADATA if s[0] == "branch-directory")
        store = dict(id="cerberus:paz_bo|1|345", chainId="cerberus:paz_bo", subChainId="1", storeId="345", city="Yifat", address="", name="מתחם יפעת -טלי קציר", status="physical")
        with tempfile.TemporaryDirectory() as folder, patch.object(nightly, "ROOT", Path(folder)):
            path = Path(folder) / source[2][0]
            path.parent.mkdir(parents=True)
            data = {"stores":[store],"coverage":{"physical":1,"byChain":{}}}
            previous = json.dumps(data,indent=2).encode()
            store["name"] = "מתחם יפעת - אבשלום א"
            def run(cmd, **options):
                if cmd[0] == sys.executable:
                    path.write_text(json.dumps(data))
                    return
                self.assertEqual(cmd, ["node","--test","tests/store-map.test.mjs"])
                self.assertTrue(options["check"])
                self.assertEqual(options["cwd"], Path(folder))
                self.assertEqual(json.loads(path.read_bytes())["stores"], [store])
                raise subprocess.CalledProcessError(1,cmd)
            path.write_bytes(previous)
            with patch("directory_review.reviewed_ids", return_value=set()), patch.object(nightly.subprocess, "run", run):
                result = nightly.refresh_metadata(source, True)
            self.assertEqual(result["status"], "retained")
            self.assertEqual(result["reason"], "CalledProcessError")
            self.assertEqual(path.read_bytes(),previous)
            self.assertTrue(nightly.collection_due({"localDate":str(TODAY),"sources":[result]}, "schedule", str(TODAY)))

    def test_weekly_directory_keeps_verified_house_spacing_only_for_same_branch(self):
        import json, tempfile
        from unittest.mock import patch
        import nightly_price_refresh as nightly
        source = next(s for s in nightly.METADATA if s[0] == "branch-directory")
        old = dict(id="shufersal:shufersal|8|297", subChainId="8", storeId="297", name="יוניברס חדרה- ארבע האגודות",
                   chainId="shufersal:shufersal", city="חדרה", address="ארבע אגודות 1", status="physical")
        def directory(store):
            return json.dumps({"stores":[store],"coverage":{"physical":1,"byChain":{}}})
        with tempfile.TemporaryDirectory() as folder, patch.object(nightly, "ROOT", Path(folder)):
            path = Path(folder) / source[2][0]
            path.parent.mkdir(parents=True)
            def publish(store):
                path.write_text(directory(old))
                def run(cmd, **kwargs):
                    if cmd[0] == sys.executable:
                        path.write_text(directory(store))
                    else:
                        self.assertEqual(cmd, ["node","--test","tests/store-map.test.mjs"])
                with patch("directory_review.reviewed_ids", return_value=set()), patch.object(nightly.subprocess, "run", run):
                    self.assertIn(nightly.refresh_metadata(source, True)["status"], ("updated","unchanged"))
                return json.loads(path.read_bytes())["stores"][0]
            incoming = dict(old, address="ארבע אגודות1")
            fixed = publish(incoming)
            self.assertEqual(fixed["address"], old["address"])
            self.assertEqual(fixed["reportedAddress"], incoming["address"])
            for change in [{"address":"ארבע אגודות11"}, {"address":"ארבע אגודות1א"},
                           {"address":"ארבעאגודות1"}, {"name":"אחר"}, {"city":"נתניה"},
                           {"status":"delivery"}, {"id":"shufersal:shufersal|8|298","storeId":"298"}]:
                candidate = {**incoming, **change}
                self.assertEqual(publish(candidate), candidate)

    def test_weekly_range_budget_covers_large_archives_and_fits_the_job(self):
        from nightly_price_refresh import SOURCES, METADATA
        timeout = next(s[-1] for s in SOURCES if s[0] == "catalog-price-ranges")
        self.assertGreaterEqual(timeout, 60 * 60)
        self.assertLessEqual(sum(s[-1] for s in SOURCES + METADATA), 140 * 60)

    def test_weekly_downloads_prioritize_complete_archives_without_changing_aggregation_order(self):
        import refresh_price_ranges as ranges
        from unittest.mock import patch
        chains = [{"chain":c} for c in ("other","required","also-required")]
        with patch.object(ranges, "read_json", return_value={"coverage":{"fullChainArchives":["required","also-required"]}}), \
             patch.object(ranges.concurrent.futures,"ThreadPoolExecutor") as pool, \
             patch.object(ranges.concurrent.futures,"as_completed",return_value=[]):
            ranges.download_all(chains,Path("."),0)
            queue = pool.return_value.__enter__.return_value.submit.call_args_list
        self.assertEqual([call.args[1]["chain"] for call in queue], ["required"]*3+["also-required"]*3+["other"]*3)
        self.assertEqual(chains[0]["chain"],"other")
        self.assertLessEqual(pool.call_args.kwargs["max_workers"],3)

    def test_weekly_catalog_carries_missing_and_changed_products_without_repricing(self):
        import json, tempfile
        from unittest.mock import patch
        import nightly_price_refresh as nightly
        source = next(s for s in nightly.METADATA if s[0] == "assortment-catalog")
        codes = ["036000291452", "7290000066318", "7290000093031", "054881006972", "073899015288", "055500012046"]
        rows = [[code, "Original", "", "1 kg", "Food"] for code in codes]
        candidate = [rows[1][:], *rows[2:]]
        candidate[0][3] = "2 kg"
        with tempfile.TemporaryDirectory() as folder, patch.object(nightly, "ROOT", Path(folder)):
            catalog, labels = [Path(folder) / path for path in source[2]]
            catalog.parent.mkdir(parents=True)
            catalog.write_text(json.dumps({"updated":"2026-12-01", "rows":rows[:5]}))
            labels.write_text('{"featured":{}}')
            def refresh(items, stamp="2026-12-02", featured='{"featured":{}}'):
                def publish(*args, **kwargs):
                    catalog.write_text(json.dumps({"updated":stamp, "rows":items}))
                    labels.write_text(featured)
                with patch.object(nightly.subprocess, "run", publish):
                    return nightly.refresh_metadata(source, True)
            result = refresh(candidate)
            self.assertEqual(result["status"], "updated")
            data = json.loads(catalog.read_bytes())
            self.assertEqual(data["rows"], candidate)
            self.assertEqual(data["preserved"], [[rows[0],"2026-12-01","missing"], [rows[1],"2026-12-01","changed"]])
            self.assertEqual(refresh(candidate)["status"], "unchanged")
            saved = catalog.read_bytes()
            for bad in [candidate[2:], candidate + [rows[2]], [*candidate, ["0036000291452","", "", "", ""]]]:
                self.assertEqual(refresh(bad)["status"], "retained")
                self.assertEqual(catalog.read_bytes(), saved)
            self.assertEqual(refresh(candidate, "2026-11-30")["status"], "retained")
            self.assertEqual(refresh(candidate, featured='{"other":{}}')["status"], "retained")
            self.assertEqual(labels.read_text(), '{"featured":{}}')
            self.assertEqual(refresh(rows, "2026-12-03")["status"], "updated")
            self.assertFalse(json.loads(catalog.read_bytes()).get("preserved"))

    def test_national_refresh_allows_slow_pages_and_restores_on_timeout(self):
        import json, subprocess, tempfile
        from unittest.mock import patch
        import nightly_price_refresh as nightly
        source = next(s for s in nightly.SOURCES if s[0] == "api-national")
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            path = root / source[2]
            path.parent.mkdir(parents=True)
            original = {"codes":["7290000066318"], "dates":["2026-12-05"], "stores":{"test|1|1":[0,500,0]}}
            path.write_text(json.dumps(original))
            def collect(cmd, *, timeout, **kwargs):
                path.write_text("partial")
                if duration > timeout:
                    raise subprocess.TimeoutExpired(cmd, timeout)
                path.write_text(json.dumps({**original, "dates":["2026-12-06"]}))
            with patch.object(nightly, "ROOT", root), patch.object(nightly, "HISTORY_ROOT", root/"history"), \
                    patch.object(nightly.subprocess, "run", side_effect=collect):
                # Four slow runs completed as few as 14 of 28 items in six minutes.
                duration = 720
                self.assertEqual(nightly.refresh(source, TODAY)["status"], "updated")
                validated = path.read_bytes()
                duration = 901
                with patch("builtins.print") as warning:
                    result = nightly.refresh(source, TODAY)
                self.assertIn("previous data retained", warning.call_args.args[0])
                self.assertEqual((result["status"], result["reason"]), ("retained", "TimeoutExpired"))
                self.assertEqual(path.read_bytes(), validated)

    def test_weekly_ranges_keep_their_produce_evidence_across_daily_refreshes(self):
        from nightly_price_refresh import link_range_evidence
        def sources(status, history, produce):
            return [{"source": "api-produce", "history": produce},
                    {"source": "catalog-price-ranges", "status": status, "history": history}]
        previous = sources("retained", "ranges-old", "produce-old")
        for status in ("not-due", "retained", "not-due"):
            current = sources(status, "ranges-old", "produce-new")
            link_range_evidence(current, {"sources": previous})
            self.assertEqual(current[1]["produceHistory"], "produce-old")
            previous = current
        for status in ("updated", "unchanged"):
            current = sources(status, "ranges-new", "produce-new")
            link_range_evidence(current, {"sources": previous})
            self.assertEqual(current[1]["produceHistory"], "produce-new")
        with self.assertRaises(ValueError):
            link_range_evidence(sources("retained", "unrelated", "produce-new"), {"sources": previous})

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
            self.assertRegex(one, r"^physical-regional/[a-f0-9]{64}\.json\.gz$")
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
        self.assertFalse(collection_due(failed,"push",monday.isoformat()))
        self.assertFalse(collection_due(success,"push","2026-12-08"))
        self.assertTrue(collection_due(success,"workflow_dispatch",monday.isoformat()))
        self.assertTrue(full_collection_due({},monday))
        self.assertTrue(full_collection_due(failed,monday))
        self.assertFalse(full_collection_due(success,monday))
        self.assertTrue(collection_due(success,"schedule","2026-12-08"))

    def test_new_produce_without_attributed_photo_keeps_price_identity(self):
        from refresh_produce import produce_photo_fields
        photos = {"produce:orange":{"localPath":"/assets/produce/orange.webp","caption":"Illustrative photo"}}
        self.assertEqual(produce_photo_fields("produce:apple",photos),{"imageStatus":"unavailable"})
        self.assertEqual(produce_photo_fields("produce:orange",photos),{"image":"/assets/produce/orange.webp","imageCaption":"Illustrative photo"})
        with self.assertRaises(ValueError):
            produce_photo_fields("produce:orange",{"produce:orange":{"localPath":"/assets/produce/orange.webp"}})

    def test_regional_429_stops_queued_network_requests_without_retry(self):
        import tempfile
        from unittest.mock import patch
        from urllib.error import HTTPError
        import refresh_snapshot as regional
        url = "https://example.invalid/prices"
        with tempfile.TemporaryDirectory() as directory, patch.object(regional, "_rate_limited", False), patch.object(regional, "_next_request", 0.0), patch.object(regional, "urlopen", side_effect=HTTPError(url,429,"Too Many Requests",{},None)) as request, patch.object(regional.time,"sleep") as sleep:
            with self.assertRaises(HTTPError):
                regional.load(url,Path(directory))
            with self.assertRaises(ValueError):
                regional.load(url+"?next=1",Path(directory))
            request.assert_called_once()
            sleep.assert_not_called()

    def test_retailer_candidate_diagnostics_do_not_hide_missing_codes_behind_new_codes(self):
        from nightly_price_refresh import retailer_coverage_change
        old={("branch1","100"):(500,TODAY),("branch1","200"):(500,TODAY),("branch2","100"):(500,TODAY)}
        new={("branch1","100"):(550,TODAY),("branch1","300"):(500,TODAY),("branch2","100"):(500,TODAY)}
        report=retailer_coverage_change(old,new)
        self.assertEqual(report["barcodes"],{"previous":2,"candidate":2,"missing":1,"added":1})
        self.assertEqual(report["observations"],{"previous":3,"candidate":3,"missing":1,"added":1})
        self.assertEqual(report["branches"][0],{"id":"branch1","previous":2,"candidate":2,"missing":1,"added":1})
        self.assertEqual(report["branches"][1]["missing"],0)
        with self.assertRaisesRegex(ValueError,"Previously covered barcodes disappeared"):
            # Four additional common observations ensure aggregate coverage passes.
            common={("branch2",str(i)):(500,TODAY) for i in range(400,404)}
            validate({**old,**common},{**new,**common},"retailer")

    def test_retailer_diagnostics_include_disappeared_and_new_branches(self):
        from nightly_price_refresh import retailer_coverage_change
        old={("a","100"):(500,TODAY)}
        new={("b","100"):(500,TODAY)}
        report=retailer_coverage_change(old,new)
        self.assertEqual(report["barcodes"]["missing"],0)
        self.assertEqual(report["observations"]["missing"],1)
        self.assertEqual(report["branches"],[
            {"id":"a","previous":1,"candidate":0,"missing":1,"added":0},
            {"id":"b","previous":0,"candidate":1,"missing":0,"added":1}])
