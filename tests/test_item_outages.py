import io
from http.client import IncompleteRead
import json
from pathlib import Path
import runpy
import shutil
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
sys.path.insert(0, str(SCRIPTS))
import refresh_produce as produce


def failure(code=500):
    return HTTPError("https://example.invalid", code, "unavailable", {}, None)


def page(code, more=False):
    row = dict(chain="a", sub_chain_id="1", store_id="2", item_code_bare=code, item_price="2.40",
               is_current=True, is_weighted="0", item_status="1", as_of="2026-12-12")
    return io.BytesIO(json.dumps(dict(rows=[row], has_more=more)).encode())


class ItemOutages(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.report = self.root / "review.json"

    def national(self, codes, responses, elapsed=0):
        script = self.root / "scripts/refresh_branch_prices.py"
        script.parent.mkdir()
        shutil.copyfile(SCRIPTS / script.name, script)
        data = self.root / "dist/data"
        data.mkdir(parents=True)
        (data / "catalog.json").write_text(json.dumps({"products":[{"id":v} for v in codes]}))
        store = dict(id="a|1|2", cityCode="1", status="physical")
        (data / "branches.json").write_text(json.dumps({"stores":[store]}))
        clock=[0]
        def timed():
            for response in responses:
                clock[0]+=elapsed
                yield response
        with patch.object(sys, "argv", [str(script), "--review", str(self.report)]), \
                patch.dict("os.environ", PRICE_NATIONAL_SECONDS="840"), patch("time.monotonic",side_effect=lambda:clock[0]), \
                patch("tempfile.gettempdir", return_value=str(self.root)), patch("time.sleep"), \
                patch("urllib.request.urlopen", side_effect=timed()) as fetch:
            runpy.run_path(str(script), run_name="__main__")
        return (fetch.call_count, json.loads(self.report.read_bytes()),
                json.loads((data / "branch-prices.json").read_bytes())["stores"])

    def test_failed_second_page_never_leaks_first_page_or_discards_other_barcodes(self):
        calls, held, stores = self.national(["123","456","789"], [
            failure(), page("123"), page("456", True), failure(), failure(), failure(), page("789")])
        self.assertEqual(calls, 7)
        self.assertEqual(held, {"456":"transport_http_500"})
        self.assertEqual(stores, {"a|1|2":[0,240,0,2,240,0]})

    def test_inactive_row_on_second_page_overrules_older_or_same_day_price(self):
        inactive = json.loads(page("123").getvalue())["rows"][0]
        inactive.update(item_status=0, item_code_bare="0123")
        second = io.BytesIO(json.dumps(dict(rows=[inactive],has_more=False)).encode())
        _, held, stores = self.national(["123","456"], [page("123",True),second,page("456")])
        self.assertEqual(held,{})
        self.assertEqual(stores,{"a|1|2":[1,240,0]})

    def test_national_rate_limit_stops_all_later_calls(self):
        calls, held, stores = self.national(["123","456","789"], [page("123"), failure(429)])
        self.assertEqual(calls, 2)
        self.assertEqual(set(held), {"456","789"})
        self.assertEqual(stores, {"a|1|2":[0,240,0]})

    def test_cut_transfer_isolated_to_one_barcode(self):
        calls, held, stores = self.national(["123","456","789"], [
            page("123"), *[IncompleteRead(b"broken")]*3, page("789")])
        self.assertEqual(calls, 5)
        self.assertEqual(held, {"456":"transport_IncompleteRead"})
        self.assertEqual(stores, {"a|1|2":[0,240,0,2,240,0]})

    def test_produce_recovers_on_complete_response(self):
        with patch.object(produce, "pace"), patch("time.sleep"), \
                patch.object(produce, "urlopen", side_effect=[IncompleteRead(b"broken"), io.BytesIO(b'{"rows":[]}')]) as fetch:
            self.assertEqual(produce.pages("prices_products", {}, self.root), [])
            self.assertEqual(fetch.call_count, 2)

    def test_national_persistent_outage_limits_fanout(self):
        calls, held, _ = self.national(["123","2","3","4","5","6"], [page("123")] + [failure()] * 9)
        self.assertEqual(calls, 10)
        self.assertEqual(len(held), 5)

    def test_short_503_pause_does_not_skip_all_subsequent_barcodes(self):
        error=failure(503)
        error.headers["Retry-After"]="12"
        calls, held, stores = self.national(["123","456","789"], [error,error,error,page("456"),page("789")])
        self.assertEqual(calls,5)
        self.assertEqual(held,{"123":"transport_http_503"})
        self.assertEqual(stores, {"a|1|2":[1,240,0,2,240,0]})

    def test_national_long_retry_after_does_not_replay_early(self):
        error=failure(503)
        error.headers["Retry-After"]="900"
        calls, held, _ = self.national(["123","456","789"], [page("123"),error])
        self.assertEqual(calls, 2)
        self.assertEqual(set(held), {"456","789"})

    def test_national_deadline_retains_only_complete_barcodes(self):
        calls, held, stores = self.national(["123","456","789"], [page("123"),page("456", True)], elapsed=430)
        self.assertEqual(calls, 2)
        self.assertEqual(held, {"456":"transport_deadline","789":"transport_deadline"})
        self.assertEqual(stores, {"a|1|2":[0,240,0]})

    def test_produce_retries_500_then_accepts_complete_alias_page(self):
        with patch.object(produce, "pace"), patch("time.sleep"), \
                patch.object(produce, "urlopen", side_effect=[failure(), io.BytesIO(b'{"rows":[]}')]) as fetch:
            self.assertEqual(produce.pages("prices_products", {}, self.root), [])
            self.assertEqual(fetch.call_count, 2)

    def test_produce_rate_limit_stops_other_workers(self):
        with patch("time.sleep"), patch.object(produce, "urlopen", side_effect=failure(429)) as fetch, \
                patch.object(produce, "next_request", 0.0), patch.object(produce, "rate_limited", False, create=True):
            for chain in ("a","b"):
                with self.assertRaises(HTTPError):
                    produce.pages("prices_market", {"chain":chain}, self.root)
            self.assertEqual(fetch.call_count, 1)

    def test_produce_failed_chain_is_reported_and_other_chains_survive(self):
        def market(pair, cache):
            if pair[0] == "a":
                raise failure()
            return [("b|1|2","produce:banana",240,str(produce.RUN_DATE),"https://example.invalid","456")]

        aliases = [("produce:banana","a","123"), ("produce:banana","b","456")]
        with patch.object(sys,"argv",["produce","--cache",str(self.root),"--review",str(self.report)]), \
                patch.object(produce,"verify_records",return_value=aliases), patch.object(produce,"market",market), \
                patch.object(produce,"save") as save:
            produce.main()
        self.assertEqual(json.loads(self.report.read_bytes()), {"a|produce:banana":"transport_http_500"})
        self.assertEqual(set(save.call_args.args[1]), {"b|1|2"})

    def test_produce_incomplete_alias_list_never_publishes_unverified_mapping(self):
        with patch.object(sys,"argv",["produce","--cache",str(self.root),"--review",str(self.report)]), \
                patch.object(produce,"verify_records",side_effect=failure()), \
                patch.object(produce,"save") as save, patch.object(produce,"market") as fetch:
            with self.assertRaises(HTTPError):
                produce.main()
            save.assert_not_called()
            fetch.assert_not_called()

    def test_produce_key_spanning_batches_is_not_ranked_from_only_one_batch(self):
        aliases = [("produce:banana","a",str(code)) for code in range(19)]
        def market(pair, cache):
            if len(pair[1]) == 1:
                raise failure()
            return [("a|1|2","produce:banana",170,str(produce.RUN_DATE),"https://example.invalid","1")]

        with patch.object(sys,"argv",["produce","--cache",str(self.root),"--review",str(self.report)]), \
                patch.object(produce,"verify_records",return_value=aliases), patch.object(produce,"market",market), \
                patch.object(produce,"save") as save:
            produce.main()
        self.assertEqual(json.loads(self.report.read_bytes()), {"a|produce:banana":"transport_http_500"})
        self.assertEqual(save.call_args.args[1], {})
