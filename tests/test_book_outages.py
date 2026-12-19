import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import refresh_online_prices as online
import refresh_snapshot as regional


def failure(code=500):
    return HTTPError("https://example.invalid", code, "failed", {}, None)


class BookOutages(unittest.TestCase):
    def test_regional_retry_after_also_applies_to_the_next_city(self):
        busy = failure(503)
        busy.headers["Retry-After"] = "5"
        with patch.object(regional, "_rate_limited", False), patch.object(regional, "_next_request", 0), \
                patch.object(regional, "_consecutive_failures", 0), patch("time.monotonic",return_value=100), \
                patch.object(regional,"urlopen",side_effect=[busy,io.BytesIO(b'{"rows":[]}')]), patch("time.sleep") as delay:
            with self.assertRaises(HTTPError):
                regional.fetch_json("https://example.invalid/one")
            self.assertEqual(regional.fetch_json("https://example.invalid/two"), {"rows":[]})
            delay.assert_called_once_with(5)

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.data = self.root / "dist/data"
        self.data.mkdir(parents=True)
        (self.data / "branch-exclusions.json").write_text("[]")
        self.before = [dict(chain="Test", chainId="test", subChainId="1", storeId=str(i),
                            id=f"test/1/{i}", name="Store", address="דיזנגוף 1", city=city, cityCode=i,
                            prices={"123":100}, asOf="2026-12-12", retailerSourceUrl="https://old.invalid",
                            sourceUrl=f"https://example.invalid/{i}")
                       for i, city in [(5000,"City A"), (2,"City B")]]
        self.before[0].update(lat=32.1, lon=34.8, coordinateSource=regional.GIS+"?objectIds=123")
        (self.data / "catalog.json").write_text(json.dumps({"stores":self.before}))

    def test_online_http_error_preserves_only_failed_book(self):
        old = [dict(self.before[0], storeId=str(i), id=f"test/1/{i}") for i in range(10)]
        path = self.data / "online-stores.json"
        path.write_text(json.dumps({"stores":old}))
        audit = self.root / "audit.json"
        def fetch(s, *args):
            if s["storeId"] == "1":
                raise failure()
            return dict(s, asOf="2026-12-13", prices={"123":200})
        with patch.object(online, "ROOT", self.root), patch.object(online, "read_featured", return_value=[{"id":"123"}]), \
                patch.object(online, "fetch_store", fetch), patch.object(sys, "argv", ["online", "--review", str(audit)]):
            online.main()
        rows = json.loads(path.read_bytes())["stores"]
        self.assertEqual(rows[1], old[1])
        self.assertEqual(sum(r["prices"]["123"] == 200 for r in rows), 9)
        self.assertEqual(json.loads(audit.read_bytes()), {"test|1|1":"transport_http_500"})

    def regional_snapshot(self, failed, issues):
        def directory(city, *args):
            if failed == "directory" and city == "b":
                raise failure()
            s = self.before[city == "b"]
            row = {k:v for k,v in s.items() if k not in ("asOf","coordinateSource","lat","lon")}
            if failed == "new_address":
                row["address"] = "דיזנגוף 2"
            return {("test","1",row["storeId"]):dict(row, prices={})}
        def prices(city, batch, *args):
            if failed == "prices" and city == "b" and batch == ["127"]:
                raise TimeoutError()
            store = self.before[city == "b"]
            return [dict(chain="test", sub_chain_id="1", store_id=store["storeId"],
                         city_code=store["cityCode"], item_code_bare=batch[0], item_price="2.50",
                         is_weighted="0", item_status="1", as_of="2026-12-13")]
        def load(url, cache):
            if url.startswith(regional.GIS):
                raise failure()
            return {"chains":[{"chain":"test", "source_url":"https://new.invalid"}]}
        with patch.object(regional, "ROOT", self.root), patch.object(regional, "load", load), \
                patch.object(regional, "CITIES", {"a":(5000,"City A"), "b":(2,"City B")}), \
                patch.object(regional, "read_featured", return_value=[{"id":str(i)} for i in range(123,128)]), \
                patch.object(regional, "city_stores", directory), patch.object(regional, "add_price_rows", prices):
            return regional.build(self.root, issues)

    def test_city_transport_failure_retains_entire_dated_book(self):
        for stage in ("directory","prices"):
            with self.subTest(stage=stage):
                issues = {}
                payload = self.regional_snapshot(stage, issues)
                fresh, retained = payload["stores"]
                self.assertEqual(retained, self.before[1])
                self.assertEqual(fresh["prices"], {"123":250, "127":250})
                self.assertEqual(fresh["coordinateSource"], self.before[0]["coordinateSource"])
                self.assertEqual(fresh["asOf"], "2026-12-13")
                self.assertEqual(payload["oldestAsOf"], "2026-12-12")
                self.assertTrue(issues["test|1|2"].startswith("transport_"))

    def test_without_review_collection_still_fails_closed(self):
        with self.assertRaises(HTTPError):
            self.regional_snapshot("directory", None)

    def test_gis_outage_does_not_move_old_coordinates_to_new_address(self):
        current = self.regional_snapshot("new_address", {})["stores"][0]
        self.assertEqual(current["address"], "דיזנגוף 2")
        self.assertEqual(current["asOf"], "2026-12-13")
        self.assertNotIn("lat", current)
        self.assertNotIn("coordinateSource", current)

    def test_permanent_http_errors_do_not_retry_or_enter_review(self):
        with patch.object(regional, "_next_request", 0), patch.object(regional, "_consecutive_failures", 0), \
                patch.object(regional, "urlopen", side_effect=failure(403)) as fetch:
            with self.assertRaises(HTTPError):
                regional.load("https://example.invalid", self.root)
            self.assertEqual(fetch.call_count, 1)
            with self.assertRaises(HTTPError):
                regional.transport_reason(failure(403))

    def test_regional_retries_are_bounded_across_queued_requests(self):
        with patch.object(regional, "_next_request", 0), patch.object(regional, "urlopen", side_effect=failure()) as fetch, \
                patch.object(regional.time, "sleep"), patch.object(regional, "_consecutive_failures", 0, create=True):
            for i in range(10):
                with self.assertRaises((HTTPError, ValueError)):
                    regional.load("https://example.invalid/" + str(i), self.root)
            self.assertLessEqual(fetch.call_count, 6)
        with patch.object(regional, "_next_request", 0), patch.object(regional.time, "sleep"), \
                patch.object(regional, "urlopen", side_effect=[failure(), io.BytesIO(b'{"rows":[]}')]) as fetch:
            self.assertEqual(regional.load("https://example.invalid", self.root), {"rows":[]})
            self.assertEqual(fetch.call_count, 2)
