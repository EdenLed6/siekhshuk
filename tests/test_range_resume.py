import gzip
from http.client import IncompleteRead
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from urllib.error import HTTPError
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import refresh_price_ranges as ranges


CHAIN = {"chain": "one", "dataset_id": "d"}
TABLE = "מחירים"
BODY = b"item_code,sub_chain_id,store_id,item_price,item_status\n123,1,2,3.10,1\n"


def response(body=BODY):
    stream = io.BytesIO(body)
    stream.headers = {"Content-Type": "text/csv", "Content-Length": str(len(body))}
    return stream


class RangeResume(unittest.TestCase):
    def test_header_only_price_export_retries_before_receipt(self):
        header = BODY.splitlines(keepends=True)[0]
        self.request.side_effect = [response(header), response(BODY)]
        path = ranges.download(CHAIN, TABLE, self.cache)
        self.assertEqual(gzip.decompress(path.read_bytes()), BODY)
        self.assertEqual(self.request.call_count, 2)

    def test_repeated_header_only_gzip_does_not_enter_cache(self):
        header = gzip.compress(BODY.splitlines(keepends=True)[0])
        streams = [response(header), response(header)]
        for stream in streams:
            stream.headers["Content-Encoding"] = "gzip"
        self.request.side_effect = streams
        with self.assertRaisesRegex(ValueError, "Empty export"):
            ranges.download(CHAIN, TABLE, self.cache)
        self.assertFalse(list(self.cache.glob("*.verified")))
        self.assertFalse(list(self.cache.glob("*.csv.gz")))

    def test_large_required_chains_start_early_without_changing_ties(self):
        chains = [dict(CHAIN, stores=2), dict(chain="large", stores=90)]
        prior = {"coverage":{"fullChainArchives":["one","large"]}}
        with patch.object(ranges, "read_json", return_value=prior), \
             patch.object(ranges.concurrent.futures, "ThreadPoolExecutor") as pool, \
             patch.object(ranges.concurrent.futures, "as_completed", return_value=[]):
            ranges.download_all(chains, self.cache, 0)
            queue = pool.return_value.__enter__.return_value.submit.call_args_list
        self.assertEqual(queue[0].args[1]["chain"], "large")
        self.assertEqual(queue[0].args[2], TABLE)
        self.assertEqual(chains[0]["chain"], "one")

    def test_chunked_export_restarts_without_retaining_partial_bytes(self):
        truncated = response()
        truncated.read = unittest.mock.Mock(side_effect=[BODY, IncompleteRead(b"partial")])
        self.request.side_effect = [truncated, response()]
        path = ranges.download(CHAIN, TABLE, self.cache)
        self.assertEqual(gzip.decompress(path.read_bytes()), BODY)
        self.assertEqual(ranges.download(CHAIN, TABLE, self.cache), path)
        self.assertEqual(self.request.call_count, 2)

    def test_repeated_incomplete_read_never_creates_a_receipt(self):
        self.request.side_effect = IncompleteRead(b"partial")
        with self.assertRaises(IncompleteRead):
            ranges.download(CHAIN, TABLE, self.cache)
        self.assertEqual(self.request.call_count, 2)
        self.assertFalse(list(self.cache.glob("*.verified")))
        self.assertFalse(list(self.cache.glob("*.csv.gz")))

    def test_chain_directory_retries_incomplete_read(self):
        self.request.side_effect = [IncompleteRead(b"["),response(b"[]")]
        self.assertEqual(ranges.chain_directory(self.cache), [])
        self.assertEqual(self.request.call_count, 2)

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.cache = Path(tmp.name)
        self.enterContext(patch.dict(os.environ, PRICE_RANGE_RUN_ID="job-1"))
        self.request = self.enterContext(patch.object(ranges.urllib.request, "urlopen"))
        self.enterContext(patch.object(ranges.time, "sleep"))
        self.enterContext(patch.object(ranges, "DATA", self.cache))
        (self.cache / "price-ranges.json").write_text(json.dumps({"coverage": {"fullChainArchives": ["one"]}}))

    def test_resume_only_untouched_completed_files_from_same_run(self):
        self.request.side_effect = [response(), response(), response()]
        path = ranges.download(CHAIN, TABLE, self.cache)
        self.assertEqual(ranges.download(CHAIN, TABLE, self.cache), path)
        self.request.assert_called_once()
        path.write_bytes(gzip.compress(BODY.replace(b"3.10", b"4.10")))
        ranges.download(CHAIN, TABLE, self.cache)
        self.assertEqual(gzip.decompress(path.read_bytes()), BODY)
        os.environ["PRICE_RANGE_RUN_ID"] = "job-2"
        ranges.download(CHAIN, TABLE, self.cache)
        self.assertEqual(self.request.call_count, 3)

    def test_short_http_body_and_truncated_gzip_never_become_checkpoints(self):
        short = response()
        short.headers["Content-Length"] = str(len(BODY)+8)
        corrupt = response(gzip.compress(BODY)[:-2])
        corrupt.headers["Content-Encoding"] = "gzip"
        self.request.side_effect = [short, corrupt]
        with self.assertRaises((ValueError, OSError, EOFError)):
            ranges.download(CHAIN, TABLE, self.cache)
        self.assertFalse(list(self.cache.glob("*.csv.gz")))

    def test_restart_retrieves_only_the_interrupted_table(self):
        self.request.side_effect = [response(b"item_code,item_type,is_weighted\n123,1,0\n"),
                                    response(b"sub_chain_id,store_id,price_file,snapshot_date\n1,2,x,2026-12-01\n"),
                                    response()]
        ranges.download(CHAIN, "מוצרים", self.cache)
        ranges.download(CHAIN, "כיסוי יומי", self.cache)
        (self.cache / "d-מחירים.csv.part").write_bytes(gzip.compress(BODY)[:-4])
        self.assertEqual(ranges.download_all([CHAIN], self.cache, 0), {"one"})
        self.assertEqual(self.request.call_count, 3)
        prices, partial, count = ranges.archived_chain(CHAIN, self.cache, {"123"}, {("1","2"):"branch"})
        self.assertEqual((prices,partial,count), ({"branch":("2026-12-01",{"123":310})},False,1))

    def test_failed_optional_download_excludes_old_cache(self):
        old = {"chain": "two", "dataset_id": "other"}
        stale = self.cache / "other-מחירים.csv.gz"
        stale.write_bytes(gzip.compress(BODY))
        def fetch(chain, table, *args):
            if chain==old and table==TABLE:
                raise OSError("unavailable")
            return stale
        with patch.object(ranges, "download", side_effect=fetch):
            self.assertEqual(ranges.download_all([old, CHAIN], self.cache, 0), {"one"})

    def test_mandatory_exports_run_even_if_optional_budget_expires(self):
        other = {"chain": "two", "dataset_id": "other"}
        with patch.object(ranges, "download", return_value=Path(__file__)) as fetch:
            done = ranges.download_all([other, CHAIN], self.cache, 0, optional_deadline=0)
        self.assertEqual(done, {"one"})
        self.assertEqual(fetch.call_count, 3)

    def test_rate_limit_prevents_resume_from_hitting_source_again(self):
        self.request.side_effect = HTTPError("https://example.invalid",429,"limit",{},None)
        with self.assertRaises(HTTPError):
            ranges.download(CHAIN, TABLE, self.cache)
        self.assertTrue((self.cache / ".rate-limited").is_file())
        with self.assertRaises(ValueError):
            ranges.download_all([CHAIN], self.cache, 0)
        self.request.assert_called_once()

    def test_transient_error_fetching_chains_recovers_once(self):
        fail = HTTPError("https://example.invalid", 500, "unavailable", {}, None)
        self.request.side_effect = [fail, response(b'{"chains":[]}')]
        self.assertEqual(ranges.chain_directory(self.cache), {"chains": []})
        self.assertEqual(self.request.call_count, 2)

    def test_invalid_csv_never_gets_a_receipt(self):
        self.request.side_effect = [response(b"unavailable"), response(b"unavailable")]
        with self.assertRaises(ValueError):
            ranges.download(CHAIN, TABLE, self.cache)
        self.assertFalse(list(self.cache.glob("*.verified")))

    def test_partial_http_status_retried_from_scratch(self):
        partial = response()
        partial.status = 206
        self.request.side_effect = [partial, response()]
        path = ranges.download(CHAIN, TABLE, self.cache)
        self.assertEqual(gzip.decompress(path.read_bytes()), BODY)
        self.assertEqual(self.request.call_count, 2)
