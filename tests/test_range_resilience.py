import datetime
import gzip
from http.client import IncompleteRead
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlparse
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import refresh_price_ranges as ranges
import nightly_price_refresh as nightly
import chain_evidence as evidence


def stream(data):
    result = io.BytesIO(data)
    result.headers = {"Content-Type": "text/csv", "Content-Length": str(len(data))}
    return result


class ExportRecovery(unittest.TestCase):
    def test_receipt_day_survives_utc_midnight_but_never_an_israel_date_change(self):
        stamp=str(ranges.TODAY)
        prior=ranges.TODAY-datetime.timedelta(days=1)
        with patch.dict(os.environ,PRICE_RANGE_CACHE_DAY=stamp),patch.object(ranges,"TODAY",prior):
            self.request.side_effect=[stream(self.body)]
            ranges.download(self.chain,"מחירים",self.cache)
            self.assertEqual(ranges.valid_date(stamp),"")
        self.request.reset_mock()
        with patch.dict(os.environ,PRICE_RANGE_CACHE_DAY=stamp,PRICE_RANGE_VERIFIED_ONLY="1"):
            ranges.download(self.chain,"מחירים",self.retry)
            with patch.dict(os.environ,PRICE_RANGE_CACHE_DAY=str(ranges.TODAY+datetime.timedelta(days=1))):
                with self.assertRaises(ranges.concurrent.futures.CancelledError):
                    ranges.download(self.chain,"מחירים",self.retry)
        self.request.assert_not_called()

    def test_automatic_resume_enforces_pass_cap(self):
        with patch.object(ranges,"MAX_WEEKLY_PASSES",2):
            with self.assertRaisesRegex(ValueError,"No complete chain exports"):
                self.auto_schedule({i:(503,"30") for i in (2,3,5,6)})
        self.assertEqual(len(self.starts),6)

    def test_automatic_resume_invalid_retry_header_stops_immediately(self):
        with self.assertRaisesRegex(ValueError,"No complete chain exports"):
            self.auto_schedule({2:(503,"bad")})
        self.assertEqual(len(self.starts),2)
        self.assertFalse((self.cache/"weekly-retry.json").exists())

    def auto_schedule(self, failures, deadline=1200):
        now=[100]
        starts=[]
        pool=ranges.concurrent.futures.ThreadPoolExecutor
        def request(req,timeout):
            starts.append((now[0],req.full_url))
            if len(starts) in failures:
                code,delay=failures[len(starts)]
                raise HTTPError(req.full_url,code,"busy",{"Retry-After":delay},None)
            return stream(self.body)
        def advance(stop,seconds):
            now[0]+=seconds
        self.request.side_effect=request
        self.enterContext(patch.object(ranges.concurrent.futures,"ThreadPoolExecutor",lambda max_workers:pool(1)))
        self.enterContext(patch.object(ranges.time,"monotonic",lambda:now[0]))
        self.enterContext(patch.object(ranges.time,"time",lambda:now[0]))
        self.enterContext(patch.object(ranges.ExportStop,"wait",advance))
        self.starts=starts
        self.interrupted=set()
        return ranges.download_all(self.chains,self.cache,0,deadline,interruptions=self.interrupted)

    def test_automatic_resume_waits_for_short_503_and_uses_only_missing_tables(self):
        ready=self.auto_schedule({2:(503,"30"),3:(503,"40")})
        self.assertEqual(ready,{"one","two"})
        self.assertEqual(self.interrupted,set())
        self.assertEqual([t for t,_ in self.starts],[100,116,146,186,202,218,234,250])
        self.assertEqual(sum(u==self.starts[0][1] for t,u in self.starts),1)
        self.assertFalse((self.cache/"weekly-retry.json").exists())

    def test_automatic_resume_replays_seven_recorded_export_batches_in_one_job(self):
        # HTTP 503 positions before the 45 required files completed on 23 December 2026.
        outages={2,3,7,12,24,25,28,31,35,42,45,46}
        self.chains=[dict(chain=str(i),dataset_id=str(i),stores=i) for i in range(1,16)]
        required={c["chain"] for c in self.chains}
        self.prior["coverage"]["fullChainArchives"]=sorted(required)
        ranges.dump_json(self.file,self.prior)
        self.assertEqual(self.auto_schedule(dict.fromkeys(outages,(503,"30")),deadline=6700),required)
        self.assertEqual(len(self.starts),57)
        successes=[url for i,(_,url) in enumerate(self.starts,1) if i not in outages]
        self.assertEqual(len(set(successes)),45)
        self.assertEqual(len(list(self.cache.glob("*.csv.verified"))),45)
        for i,((first,_),(second,_)) in enumerate(zip(self.starts,self.starts[1:]),1):
            self.assertGreaterEqual(second-first,30 if i in outages else 16)
        self.assertEqual(self.interrupted,set())
        self.assertFalse((self.cache/".rate-limited").exists())

    def test_automatic_resume_stops_when_no_more_receipts_arrive(self):
        with self.assertRaisesRegex(ValueError,"No complete chain exports"):
            self.auto_schedule({i:(503,"30") for i in range(2,12)})
        self.assertEqual(len(self.starts),5)
        self.assertEqual(len(list(self.cache.glob("*.csv.verified"))),1)
        self.assertEqual(ranges.read_json(self.cache/"weekly-retry.json")["newVerifiedExports"],0)

    def test_automatic_resume_refuses_429_after_progress(self):
        with self.assertRaisesRegex(ValueError,"No complete chain exports"):
            self.auto_schedule({2:(503,"30"),3:(429,"30")})
        self.assertEqual(len(self.starts),3)
        self.assertTrue((self.cache/".rate-limited").exists())
        self.assertFalse((self.cache/"weekly-retry.json").exists())

    def test_automatic_resume_preserves_completed_peer_and_long_cooldown(self):
        self.assertEqual(self.auto_schedule({4:(503,"30"),5:(503,"900")}),{"one"})
        self.assertEqual(len(self.starts),5)
        self.assertEqual(self.interrupted,{"two"})
        self.assertEqual(ranges.read_json(self.cache/"weekly-retry.json")["retryNotBefore"],1078)
        self.assertEqual(ranges.read_json(self.cache/"weekly-retry.json")["newVerifiedExports"],3)

    def test_automatic_resume_does_not_cross_deadline(self):
        self.assertEqual(self.auto_schedule({4:(503,"30"),5:(503,"30")},200),{"one"})
        self.assertEqual(len(self.starts),5)

    def test_automatic_resume_keeps_processing_budget_on_first_pass(self):
        with self.assertRaisesRegex(ValueError,"No complete chain exports"):
            self.auto_schedule({},deadline=125)
        self.assertEqual([t for t,_ in self.starts],[100,116])

    def test_priority_slots_cannot_be_taken_by_a_faster_worker(self):
        stop=ranges.ExportStop()
        stop.pending_priority={"near":3}
        order=[]
        progress=threading.Event()
        wait=stop.start_lock.wait
        def waiting(*args,**kwargs):
            progress.set()
            return wait(*args,**kwargs)
        def start_other():
            stop.before_request("other")
            order.append("other")
            progress.set()
        with patch.object(stop.start_lock,"wait",side_effect=waiting), \
                ranges.concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
            other=pool.submit(start_other)
            try:
                self.assertTrue(progress.wait(5))
                self.assertEqual(order,[])
                with stop.start_lock:
                    stop.before_request("near")
                    order.append("near")
                other.result(timeout=5)
            finally:
                with stop.start_lock:
                    stop.pending_priority.clear()
                    stop.start_lock.notify_all()
        self.assertEqual(order,["near","other"])

    def test_priority_slots_reserved_by_real_receipts_even_with_three_workers(self):
        chains=self.chains+[dict(chain="three",dataset_id="f")]
        self.prior["coverage"]["fullChainArchives"].append("three")
        ranges.dump_json(self.file,self.prior)
        self.request.side_effect=[stream(self.body) for _ in range(9)]
        for chain,count in zip(chains,(3,2,0)):
            for table in ranges.TABLES[:count]:
                ranges.download(chain,table,self.cache)
        stop=ranges.ExportStop()
        progress=threading.Event()
        wait=stop.start_lock.wait
        before=stop.before_request
        def waiting(*args,**kwargs):
            progress.set()
            return wait(*args,**kwargs)
        def start(dataset):
            if dataset=="e":
                self.assertTrue(progress.wait(5))
                self.assertIn("e",stop.pending_priority)
            before(dataset)
        with patch.object(ranges,"ExportStop",return_value=stop),patch.object(stop,"before_request",side_effect=start), \
                patch.object(stop.start_lock,"wait",side_effect=waiting):
            self.assertEqual(ranges.download_all(chains,self.retry,0,interruptions=set()),{"one","two","three"})
        self.assertEqual(stop.pending_priority,{})
        self.assertEqual(self.request.call_count,9)

    def test_priority_slots_release_without_request_and_respect_provider_pause(self):
        stop=ranges.ExportStop()
        stop.pending_priority={"cached":3,"late":3}
        for _ in ranges.TABLES:
            stop.priority_finished("cached")
        self.assertEqual(stop.pending_priority,{"late":3})
        stop.paused=True
        with self.assertRaisesRegex(ranges.concurrent.futures.CancelledError,"paused"):
            stop.before_request("late")
        self.assertIsNone(stop.next_start)

    def test_backoff_shared_pause_then_recover_all_six_files(self):
        now,starts = [100], []
        def request(*args, **kwargs):
            starts.append(now[0])
            if len(starts)==1:
                raise HTTPError("https://example.invalid",503,"busy",{"Retry-After":"40"},None)
            return stream(self.body)
        def advance(stop, seconds):
            now[0]+=seconds
        self.request.side_effect=request
        pool=ranges.concurrent.futures.ThreadPoolExecutor
        with patch.object(ranges.concurrent.futures,"ThreadPoolExecutor",lambda max_workers:pool(1)), \
                patch.object(ranges.time,"monotonic",lambda:now[0]), patch.object(ranges.ExportStop,"wait",advance):
            ready=ranges.download_all(self.chains,self.cache,0,500,interruptions=set())
        self.assertEqual(ready,{"one","two"})
        self.assertEqual(starts,[100,140,156,172,188,204,220])
        self.assertFalse((self.cache/".rate-limited").exists())

    def test_backoff_preserves_inflight_verified_file_and_stops_new_starts(self):
        stop=ranges.ExportStop()
        def request(*args,**kwargs):
            if self.request.call_count==1:
                with self.assertRaises(HTTPError):
                    ranges.download(self.chains[1],"מחירים",self.cache,stop=stop)
                return stream(self.body)
            raise HTTPError("https://example.invalid",503,"busy",{"Retry-After":"900"},None)
        self.request.side_effect=request
        file=ranges.download(self.chain,"מחירים",self.cache,stop=stop)
        self.assertTrue(ranges._validated(file,ranges._metadata(self.chain,"מחירים")))
        with self.assertRaises(ranges.concurrent.futures.CancelledError):
            ranges.download(self.chain,"מוצרים",self.cache,stop=stop)
        self.assertEqual(self.request.call_count,2)

    def test_backoff_waiter_rechecks_extended_slot_and_overlapping_retry_never_shortens_it(self):
        now=[100]
        stop=ranges.ExportStop()
        stop.defer_prices=True
        stop.pause_deadline=500
        stop.interval=16
        waits=[]
        def wait(seconds):
            waits.append(seconds)
            if len(waits)==1:
                self.assertTrue(stop.backoff("45",0))
            now[0]+=seconds
        with patch.object(ranges.time,"monotonic",lambda:now[0]), patch.object(stop,"wait",side_effect=wait):
            stop.before_request("a")
            stop.before_request("b")
            self.assertEqual(waits,[16,29])
            self.assertFalse(stop.backoff("5",0))
            with self.assertRaises(ranges.concurrent.futures.CancelledError):
                stop.before_request("c")
        stop=ranges.ExportStop()
        stop.defer_prices=True
        stop.pause_deadline=500
        with patch.object(ranges.time,"time",return_value=100),patch.object(ranges.time,"monotonic",return_value=100):
            self.assertTrue(stop.backoff("60",0))
            self.assertFalse(stop.backoff("10",0))
            self.assertEqual(stop.retry_at,160)
            self.assertFalse(stop.backoff("?",0))
            self.assertIsNone(stop.retry_at)

    def test_backoff_only_known_503_can_schedule_after_zero_complete_chains(self):
        pool=ranges.concurrent.futures.ThreadPoolExecutor
        for i,(code,delay,expected) in enumerate([(503,"900",1000),(503,"Thu, 01 Jan 1970 00:16:40 GMT",1000),
                                                 (503,"30",130),(503,"?",None),(429,"10",None)]):
            cache=self.root/str(i)
            cache.mkdir()
            self.request.reset_mock()
            self.request.side_effect=HTTPError("https://example.invalid",code,"busy",{"Retry-After":delay},None)
            with patch.object(ranges.concurrent.futures,"ThreadPoolExecutor",lambda max_workers:pool(1)), \
                    patch.object(ranges.time,"time",return_value=100),patch.object(ranges.time,"monotonic",return_value=100):
                with self.assertRaisesRegex(ValueError,"No complete chain exports"):
                    ranges.download_all(self.chains,cache,0,120,interruptions=set())
            self.request.assert_called_once()
            marker=cache/"weekly-retry.json"
            self.assertEqual(json.loads(marker.read_bytes())["retryNotBefore"] if marker.exists() else None,expected)

    def test_backoff_collector_retains_previous_data_and_reports_wait(self):
        def failed(cmd,kind,cache,*args):
            (Path(cache)/"weekly-retry.json").write_text('{"retryNotBefore":123456}')
            raise nightly.subprocess.CalledProcessError(1,cmd)
        with patch.object(nightly,"run_collector",side_effect=failed):
            row=nightly.refresh(next(s for s in nightly.SOURCES if s[3]=="ranges"),ranges.TODAY,full=True)
        self.assertEqual((row["status"],row.get("retryNotBefore")),("retained",123456))
        self.assertEqual(json.loads(self.file.read_bytes()),self.prior)

    def test_verified_recovery_reads_only_complete_same_day_receipts_without_network(self):
        body=json.dumps({'chains':self.chains}).encode()
        self.request.side_effect=[stream(body)]+[stream(self.body) for _ in range(6)]
        ranges.chain_directory(self.cache)
        for chain in self.chains:
            for table in ('מחירים','מוצרים','כיסוי יומי'):
                ranges.download(chain,table,self.cache)
        (self.persistent/'e-מחירים.csv.gz').write_bytes(b'corrupt')
        self.request.reset_mock()
        self.request.side_effect=AssertionError('Verification must be offline')
        with patch.dict(os.environ,PRICE_RANGE_VERIFIED_ONLY='1',PRICE_RANGE_RUN_ID='recovery'):
            self.assertEqual(ranges.chain_directory(self.retry)['chains'],self.chains)
            interrupted=set()
            ready=ranges.download_all(self.chains,self.retry,0,interruptions=interrupted)
            self.assertEqual((ready,interrupted),({'one'},{'two'}))
            with patch.object(ranges,'TODAY',ranges.TODAY+datetime.timedelta(days=1)):
                with self.assertRaises(ValueError):
                    ranges.chain_directory(self.retry)
        self.request.assert_not_called()

    def test_check_other_nearly_complete_chains_before_retrying_the_last_file(self):
        self.request.side_effect = [stream(self.body) for _ in range(4)]
        for chain in self.chains:
            for table in ("מחירים", "כיסוי יומי"):
                ranges.download(chain,table,self.cache)
        calls=[]
        def probe(req,timeout):
            calls.append(urlparse(req.full_url).path.split('/')[-2])
            if calls[-1]=="d":raise HTTPError(req.full_url,503,"busy",{},None)
            return stream(self.body)
        self.request.side_effect=probe
        real_pool=ranges.concurrent.futures.ThreadPoolExecutor
        with patch.object(ranges.concurrent.futures,"ThreadPoolExecutor",lambda max_workers:real_pool(1)):
            ready=ranges.download_all(self.chains,self.retry,0,interruptions=set())
        self.assertEqual(ready,{"two"})
        self.assertEqual(calls,["d","e","d"])

    def test_unwritable_progress_report_does_not_invalidate_complete_exports(self):
        self.request.side_effect = [stream(self.body) for _ in range(6)]
        with patch.dict(os.environ, PRICE_DIAGNOSTICS=str(self.file)):
            self.assertEqual(ranges.download_all(self.chains, self.cache, 0, interruptions=set()), {"one","two"})
        self.assertEqual(ranges.read_json(self.file),self.prior)

    def test_export_503_and_mixed_gateway_outages_limit_replays(self):
        chains = [dict(chain=f"chain{i}",dataset_id=f"d{i}") for i in range(13)]
        required = [c["chain"] for c in chains]
        self.prior["coverage"]["fullChainArchives"] = required
        ranges.dump_json(self.file, self.prior)
        real_pool = ranges.concurrent.futures.ThreadPoolExecutor
        for mixed in (False, True):
            probes = []
            def unavailable(req, timeout):
                probes.append(urlparse(req.full_url).path.split("/")[-2])
                status = 502 if mixed and len(probes) % 2 == 0 else 503
                raise HTTPError(req.full_url, status, "busy", {}, None)
            self.request.side_effect = unavailable
            interrupted = set()
            with self.subTest(mixed=mixed), patch.object(
                    ranges.concurrent.futures,"ThreadPoolExecutor",lambda max_workers:real_pool(1)):
                with self.assertRaisesRegex(ValueError,"No complete chain exports"):
                    ranges.download_all(chains, self.cache, 0, interruptions=interrupted)
                self.assertEqual(interrupted, set(required))
                self.assertEqual(set(probes), {c["dataset_id"] for c in chains})
                self.assertLessEqual(len(probes), 21)
                self.assertFalse(list(self.cache.glob("*.verified")))

    def test_export_503_retry_after_pauses_network_but_keeps_verified_chains(self):
        self.request.side_effect = [stream(self.body) for _ in range(3)]
        for table in ("מחירים", "כיסוי יומי", "מוצרים"):
            ranges.download(self.chains[1], table, self.cache)
        self.request.reset_mock()
        self.request.side_effect = HTTPError("https://example.invalid",503,"busy",{"Retry-After":"900"},None)
        interrupted = set()
        real_pool = ranges.concurrent.futures.ThreadPoolExecutor
        with patch.object(ranges.concurrent.futures,"ThreadPoolExecutor",lambda max_workers:real_pool(1)):
            ready = ranges.download_all(self.chains, self.retry, 0, interruptions=interrupted)
        self.request.assert_called_once()
        self.assertEqual((ready,interrupted), ({"two"},{"one"}))
        self.assertEqual(len(list(self.retry.glob("*.csv.verified"))), 3)

    def test_resume_partial_cooldown_survives_a_complete_archive(self):
        self.request.side_effect = [stream(self.body) for _ in ranges.TABLES]
        for table in ranges.TABLES:
            ranges.download(self.chain,table,self.cache)
        self.request.reset_mock()
        self.request.side_effect = HTTPError("https://example.invalid",503,"busy",{"Retry-After":"900"},None)
        pool=ranges.concurrent.futures.ThreadPoolExecutor
        with patch.object(ranges.concurrent.futures,"ThreadPoolExecutor",lambda max_workers:pool(1)), \
                patch.object(ranges.time,"time",return_value=100),patch.object(ranges.time,"monotonic",return_value=100):
            self.assertEqual(ranges.download_all(self.chains,self.retry,0,120,interruptions=set()),{"one"})
        self.request.assert_called_once()
        self.assertEqual(ranges.read_json(self.retry/"weekly-retry.json"),{"retryNotBefore":1000})

    def test_resume_partial_prefers_verified_progress_and_starts_largest_remaining_stream(self):
        chains=[dict(chain=str(n),dataset_id=str(n),stores=n) for n in (100,70,50,20,10)]
        self.prior["coverage"]["fullChainArchives"]=[c["chain"] for c in chains]
        ranges.dump_json(self.file,self.prior)
        self.request.side_effect=[stream(self.body) for _ in range(6)]
        for chain,count in zip(chains,(3,0,1,2,0)):
            for table in ranges.TABLES[:count]:
                ranges.download(chain,table,self.cache)
        calls=[]
        def probe(req,timeout):
            calls.append(urlparse(req.full_url).path.split('/')[-2])
            return stream(self.body)
        self.request.side_effect=probe
        pool=ranges.concurrent.futures.ThreadPoolExecutor
        with patch.object(ranges.concurrent.futures,"ThreadPoolExecutor",lambda max_workers:pool(1)):
            self.assertEqual(ranges.download_all(chains,self.retry,0,interruptions=set()),set(self.prior["coverage"]["fullChainArchives"]))
        self.assertEqual(calls,["20","50","50","70","70","70","10","10","10"])

    def test_two_verified_receipts_prioritize_only_the_missing_table(self):
        self.request.side_effect = [stream(self.body) for _ in range(4)]
        for chain in self.chains:
            for table in ("מחירים", "כיסוי יומי"):
                ranges.download(chain, table, self.cache)
        # The larger chain has the same number of files but no usable receipts.
        (self.persistent/"d-מחירים.csv.gz").write_bytes(gzip.compress(self.body+b"tampered"))
        receipt = self.persistent/"d-כיסוי יומי.csv.verified"
        ranges.dump_json(receipt, {**ranges.read_json(receipt),"date":self.older})
        calls = []
        def available(req, timeout):
            url = urlparse(req.full_url)
            calls.append((url.path.split("/")[-2],parse_qs(url.query)["table"][0]))
            return stream(self.body)
        self.request.side_effect = available
        chains = [dict(self.chains[0],stores=100),dict(self.chains[1],stores=1)]
        real_pool = ranges.concurrent.futures.ThreadPoolExecutor
        with patch.object(ranges.concurrent.futures,"ThreadPoolExecutor",lambda max_workers:real_pool(1)):
            ready = ranges.download_all(chains, self.retry, 0, interruptions=set())
        self.assertEqual(ready, {"one","two"})
        self.assertEqual(calls[0], ("e","מוצרים"))
        self.assertCountEqual(calls[1:], [("d",table) for table in ("מחירים","כיסוי יומי","מוצרים")])

    def test_zero_complete_exports_still_report_missing_tables_and_absent_chain(self):
        self.request.side_effect = [stream(self.body),stream(self.body)]
        for table in ("מחירים", "כיסוי יומי"):
            ranges.download(self.chain, table, self.cache)
        self.request.side_effect = HTTPError("https://example.invalid",503,"busy",{},None)
        interrupted = set()
        with patch.dict(os.environ, PRICE_DIAGNOSTICS=str(self.root)):
            with self.assertRaisesRegex(ValueError,"No complete chain exports"):
                ranges.download_all(self.chains[:1], self.retry, 0, interruptions=interrupted)
        self.assertEqual(interrupted, {"one","two"})
        self.assertEqual(ranges.read_json(self.file), self.prior)
        report = ranges.read_json(self.root/"weekly-exports.json")["chains"]
        self.assertEqual(set(report), {"one","two"})
        self.assertCountEqual(report["one"]["ready"], ["מחירים","כיסוי יומי"])
        self.assertEqual(report["one"]["missing"], ["מוצרים"])
        self.assertIn("503", str(report["one"]["errors"]["מוצרים"]))
        self.assertEqual(report["two"]["ready"], [])
        self.assertCountEqual(report["two"]["missing"], ["מחירים","כיסוי יומי","מוצרים"])

    def test_all_gateway_errors_do_not_replay_the_same_39_failed_tables(self):
        chains=[dict(chain=f"chain{i}",dataset_id=f"d{i}") for i in range(13)]
        self.prior["coverage"]["fullChainArchives"]=[c["chain"] for c in chains]
        ranges.dump_json(self.file,self.prior)
        self.request.side_effect=HTTPError("https://example.invalid",502,"gateway",{},None)
        real_pool=ranges.concurrent.futures.ThreadPoolExecutor
        interrupted=set()
        with patch.object(ranges.concurrent.futures,"ThreadPoolExecutor",lambda max_workers:real_pool(1)):
            with self.assertRaisesRegex(ValueError,"No complete chain exports"):
                ranges.download_all(chains,self.cache,0,interruptions=interrupted)
        self.assertEqual(interrupted,set(self.prior["coverage"]["fullChainArchives"]))
        self.assertLessEqual(self.request.call_count,21)
        self.assertFalse(list(self.cache.glob("*.verified")))

    def test_gateway_outage_limits_repeats_but_checks_each_chain_and_keeps_recovery(self):
        chains=[dict(chain=f"shop{i}",dataset_id=f"d{i}") for i in range(13)]
        self.prior["coverage"]["fullChainArchives"]=[c["chain"] for c in chains]
        ranges.dump_json(self.file,self.prior)
        requests=[]
        def respond(req,timeout):
            dataset=urlparse(req.full_url).path.split("/")[-2]
            requests.append(dataset)
            if dataset=="d11":
                return stream(self.body)
            raise HTTPError(req.full_url,502,"gateway",{},None)
        self.request.side_effect=respond
        real_pool=ranges.concurrent.futures.ThreadPoolExecutor
        interrupted=set()
        with patch.object(ranges.concurrent.futures,"ThreadPoolExecutor",lambda max_workers:real_pool(1)):
            ready=ranges.download_all(chains,self.cache,0,interruptions=interrupted)
        self.assertEqual(ready,{"shop11"})
        self.assertEqual(interrupted,set(self.prior["coverage"]["fullChainArchives"])-ready)
        self.assertEqual(set(requests),{c["dataset_id"] for c in chains})
        self.assertLess(len(requests),39)
        self.assertEqual(requests.count("d10"),1)
        self.assertEqual(requests.count("d11"),3)
        self.assertGreater(requests.count("d12"),1)

    def test_directory_respects_retry_after_or_stops_if_too_long(self):
        self.request.side_effect=[HTTPError("https://example.invalid",503,"busy",{"Retry-After":"5"},None),
                                  stream(json.dumps({"chains":self.chains}).encode())]
        self.assertEqual(ranges.chain_directory(self.cache)["chains"], self.chains)
        ranges.time.sleep.assert_called_once_with(5)
        self.request.reset_mock()
        self.request.side_effect=HTTPError("https://example.invalid",503,"busy",{"Retry-After":"900"},None)
        with self.assertRaises(HTTPError):
            ranges.chain_directory(self.retry)
        self.assertEqual(self.request.call_count,1)

    def test_directory_timeout_reuses_only_verified_metadata_from_this_collection(self):
        with patch.dict(os.environ, PRICE_DIAGNOSTICS=str(self.cache), GITHUB_RUN_ID="77", GITHUB_RUN_ATTEMPT="1"):
            rows = [dict(c, stores=2, source_url="https://unneeded.example", prices=[1]) for c in self.chains]
            evidence.save_directory(rows, self.stamp)
            report = {"runId":"77-1", "pendingWeekly":["catalog-price-ranges"], "stage":"refresh"}
            evidence.link_directory(report)
            self.assertNotIn("prices", json.dumps(report["weeklyDirectory"]["chains"]))
            path = self.data / "price-refresh-status.json"
            ranges.dump_json(path, report)
            self.request.side_effect = TimeoutError()
            self.assertEqual(ranges.chain_directory(self.retry), {"chains":[dict(c,stores=2) for c in self.chains]})
            self.assertEqual([call.kwargs["timeout"] for call in self.request.call_args_list], [20,90])
            for change in (dict(runId="78-1"),dict(pendingWeekly=[]),dict(stage="weekly")):
                ranges.dump_json(path, dict(report, **change))
                with self.assertRaises(TimeoutError):
                    ranges.chain_directory(self.retry)
            ranges.dump_json(path, report)
            with patch.object(ranges,"TODAY",ranges.TODAY+datetime.timedelta(days=1)):
                with self.assertRaises(TimeoutError):
                    ranges.chain_directory(self.retry)
            self.request.side_effect = HTTPError("https://example.invalid",429,"limited",{},None)
            with self.assertRaises(HTTPError):
                ranges.chain_directory(self.retry)
            report["weeklyDirectory"]["chains"][0]["dataset_id"]="other"
            ranges.dump_json(path,report)
            self.request.side_effect = TimeoutError()
            with self.assertRaises(TimeoutError):
                ranges.chain_directory(self.retry)

    def test_ambiguous_or_invalid_directory_is_not_shared(self):
        with patch.dict(os.environ, PRICE_DIAGNOSTICS=str(self.cache), GITHUB_RUN_ID="77", GITHUB_RUN_ATTEMPT="1"):
            for extra in (self.chain, dict(chain="one",dataset_id="z"), dict(chain="z",dataset_id="d"),
                          dict(chain="z",dataset_id="../prices"), {}):
                evidence.save_directory([dict(self.chain,stores=2),dict(extra,stores=4)], self.stamp)
                report={"runId":"77-1", "pendingWeekly":["catalog-price-ranges"], "stage":"refresh"}
                evidence.link_directory(report)
                self.assertNotIn("weeklyDirectory",report)

    def test_a_second_partial_export_does_not_undo_a_branch_withdrawal(self):
        prior={"withdrawals":{"a":{"123":self.stamp,"124":self.stamp}}}
        candidate={"withdrawals":{"a":{"123":self.older,"125":self.stamp}}}
        result=nightly.branch_withdrawals(prior,candidate,ranges.TODAY)
        self.assertEqual(result,{"a":dict.fromkeys(("123","124","125"),self.stamp)})

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.persistent = self.root / "persistent"
        self.cache = self.root / "first"
        self.cache.mkdir()
        self.retry = self.root / "second"
        self.retry.mkdir()
        self.enterContext(patch.dict(os.environ, PRICE_RANGE_CACHE=str(self.persistent),
                                    PRICE_RANGE_RUN_ID="first", PRICE_DIAGNOSTICS=""))
        self.request = self.enterContext(patch.object(ranges.urllib.request, "urlopen"))
        self.enterContext(patch.object(ranges.time, "sleep"))
        self.chain = {"chain": "one", "dataset_id": "d"}
        self.chains = [self.chain, {"chain": "two", "dataset_id": "e"}]
        self.stamp = str(ranges.TODAY)
        self.older = str(ranges.TODAY - datetime.timedelta(days=1))
        self.body = b"item_code,sub_chain_id,store_id,item_price,item_status\n123,1,2,3.10,1\n"
        self.data = self.root / "dist/data"
        self.data.mkdir(parents=True)
        (self.root / "server").mkdir()
        self.enterContext(patch.object(ranges, "DATA", self.data))
        self.enterContext(patch.object(ranges, "ROOT", self.root))
        self.enterContext(patch.object(nightly, "ROOT", self.root))
        self.enterContext(patch.object(nightly, "HISTORY_ROOT", self.root / "history"))
        self.file = self.data / "price-ranges.json"
        self.prior = {"coverage":{"fullChainArchives":["one","two"],"observations":200},
                      "stores":["one|1|2","two|1|2"],"dates":[self.older],
                      "rows":{str(k):[100,100,2,0,0,2,0,1] for k in range(123,223)}}
        ranges.dump_json(self.file, self.prior)
        self.stores = [{"id":sid,"status":"physical"} for sid in self.prior["stores"]]
        for name,data in {
            "branches":{"stores":self.stores,"coverage":{"byChain":{c["chain"]:{"physical":1} for c in self.chains}}},
            "assortment":{"rows":[["123"],["124"]]},
            "catalog":{"products":[]},
            "branch-prices":{"codes":[],"stores":{}},
            "../../server/retailer-pricebooks":{"codes":[],"stores":{}}
        }.items():
            ranges.dump_json(self.data / (name + ".json"), data)

    def test_slow_streams_leave_room_for_small_chains_and_restart_prioritizes_untouched(self):
        chains = [dict(chain=str(i), dataset_id=str(i), stores=i) for i in (73,99,12,70,4,15)]
        self.prior["coverage"]["fullChainArchives"] = [c["chain"] for c in chains]
        ranges.dump_json(self.file, self.prior)
        def priority():
            with patch.object(ranges.concurrent.futures, "ThreadPoolExecutor") as pool, \
                 patch.object(ranges.concurrent.futures, "as_completed", return_value=[]):
                ranges.download_all(chains, self.cache, 0, interruptions=set())
                calls = pool.return_value.__enter__.return_value.submit.call_args_list
                self.assertLessEqual(pool.call_args.kwargs["max_workers"], 3)
                return [call.args[1]["stores"] for call in calls if call.args[2]=="מחירים"]
        self.assertEqual(priority(), [99,4,12,15,70,73])
        for i in (99,4,12):
            (self.cache / f"{i}-מחירים.csv.part").write_bytes(b"interrupted")
        self.assertEqual(priority()[:3], [15,70,73])
        self.assertEqual([c["stores"] for c in chains], [73,99,12,70,4,15])

    def test_interrupted_price_retries_after_first_pass_and_only_once(self):
        calls = []
        def respond(req, timeout):
            url = urlparse(req.full_url)
            table = parse_qs(url.query)["table"][0]
            if table == "מחירים":
                dataset = url.path.split("/")[-2]
                calls.append(dataset)
                if dataset == "d":
                    raise IncompleteRead(b"cut")
            return stream(self.body)
        self.request.side_effect = respond
        real_pool = ranges.concurrent.futures.ThreadPoolExecutor
        interrupted = set()
        with patch.object(ranges.concurrent.futures, "ThreadPoolExecutor", lambda max_workers: real_pool(1)):
            ready = ranges.download_all(self.chains, self.cache, 0, interruptions=interrupted)
        self.assertEqual(calls, ["d","e","d"])
        self.assertEqual((ready, interrupted), ({"two"}, {"one"}))
        self.assertFalse((self.persistent / "d-מחירים.csv.verified").exists())

    def test_queued_recovery_never_retries_after_rate_limit(self):
        real_pool = ranges.concurrent.futures.ThreadPoolExecutor
        self.request.side_effect = HTTPError("https://example.invalid",429,"limit",{},None)
        with patch.object(ranges.concurrent.futures, "ThreadPoolExecutor", lambda max_workers: real_pool(1)):
            with self.assertRaises(ValueError):
                ranges.download_all(self.chains, self.cache, 0, interruptions=set())
        self.request.assert_called_once()

    def test_limit_stops_network_but_checks_verified_chains_still_waiting(self):
        real_pool = ranges.concurrent.futures.ThreadPoolExecutor
        self.request.side_effect = [stream(self.body) for _ in range(3)]
        for table in ("מחירים","כיסוי יומי","מוצרים"):
            ranges.download(self.chains[1], table, self.cache)
        self.request.reset_mock()
        self.request.side_effect = HTTPError("https://example.invalid",429,"limit",{},None)
        interrupted = set()
        with patch.object(ranges.concurrent.futures, "ThreadPoolExecutor", lambda max_workers: real_pool(1)):
            ready = ranges.download_all(self.chains, self.retry, 0, interruptions=interrupted)
        self.request.assert_called_once()
        self.assertTrue((self.retry/".rate-limited").is_file())
        self.assertEqual((ready,interrupted), ({"two"},{"one"}))
        self.assertEqual(len(list(self.retry.glob("*.csv.verified"))), 3)

    def test_weekly_requests_share_one_start_interval_and_honor_deadline(self):
        now = [100.0]
        def wait(seconds):
            now[0] += seconds
            return False
        stop = ranges.ExportStop()
        stop.interval = 16
        self.request.side_effect = [stream(self.body),stream(self.body)]
        with patch.object(ranges.time, "monotonic", lambda:now[0]), patch.object(stop,"wait",side_effect=wait):
            ranges.download(self.chain, "מחירים", self.cache, 0, stop)
            ranges.download(self.chain, "מחירים", self.cache, 0, stop)
            self.assertEqual(now[0],100)
            ranges.download(self.chain, "מוצרים", self.cache, 0, stop)
            self.assertEqual(now[0],116)
            stop.deadline = 120
            with self.assertRaises(ranges.concurrent.futures.CancelledError):
                ranges.download(self.chain, "כיסוי יומי", self.cache, 0, stop)
            self.assertLessEqual(now[0],120)
        self.assertEqual(self.request.call_count,2)

    def test_deadline_distinguishes_queued_and_interrupted_streams(self):
        stop = ranges.ExportStop()
        stop.deadline = 0
        with self.assertRaisesRegex(ranges.concurrent.futures.CancelledError, "before start"):
            ranges.download(self.chain, "מחירים", self.cache, 0, stop)
        with self.assertRaisesRegex(ranges.concurrent.futures.CancelledError, "during transfer"):
            ranges._copy_export(stream(self.body), io.BytesIO(), stop)
        self.request.assert_not_called()

    def test_full_export_revokes_only_missing_or_inactive_older_core_offers(self):
        core={"codes":["0123","234","345","456"],"dates":[self.older,self.stamp],
              "stores":{"a":[0,100,0,1,200,0,2,300,0,3,400,1]}}
        prices={"234":None,"345":700}
        self.assertEqual(ranges.withdrawn_core(core,"a",prices,self.older),
                         {"123":self.older,"234":self.older})
        self.assertEqual(ranges.withdrawn_core(core,"b",prices,self.older),{})

    def test_new_job_reuses_only_same_day_verified_files_and_directory(self):
        self.request.side_effect = [stream(json.dumps({"chains":self.chains}).encode()),stream(self.body),
                                    TimeoutError(),TimeoutError()]
        ranges.chain_directory(self.cache)
        ranges.download(self.chain,"מחירים",self.cache)
        os.environ["PRICE_RANGE_RUN_ID"]="second"
        self.assertEqual(ranges.chain_directory(self.retry),{"chains":self.chains})
        path = ranges.download(self.chain,"מחירים",self.retry)
        self.assertEqual(gzip.decompress(path.read_bytes()),self.body)
        self.assertEqual(self.request.call_count,4)
        self.request.side_effect=[stream(self.body)]
        (self.persistent/"d-מחירים.csv.gz").write_bytes(gzip.compress(self.body+b"tampered"))
        other=self.root/"other"
        other.mkdir()
        self.assertEqual(gzip.decompress(ranges.download(self.chain,"מחירים",other).read_bytes()),self.body)
        self.assertEqual(self.request.call_count,5)
        with patch.object(ranges,"TODAY",ranges.TODAY+datetime.timedelta(days=1)):
            self.request.side_effect=TimeoutError()
            with self.assertRaises(TimeoutError):
                ranges.download(self.chain,"מחירים",other)
            with self.assertRaises(TimeoutError):
                ranges.chain_directory(other)

    def test_complete_retry_fetches_only_the_missing_table_and_replaces_partial_evidence(self):
        self.prior["rows"]={"123":self.prior["rows"]["123"]}
        self.prior["coverage"]["observations"]=2
        ranges.dump_json(self.file,self.prior)
        calls=[]
        def respond(req,timeout):
            if isinstance(req,str):
                return stream(json.dumps({"chains":self.chains}).encode())
            url=urlparse(req.full_url)
            key=url.path.split("/")[-2],parse_qs(url.query)["table"][0]
            calls.append(key)
            if key==("e","מחירים") and os.environ["PRICE_RANGE_RUN_ID"]=="first":
                raise IncompleteRead(b"stopped")
            return stream({"מחירים": self.body,
                           "מוצרים": b"item_code,item_type,is_weighted\n123,1,0\n",
                           "כיסוי יומי": f"sub_chain_id,store_id,price_file,snapshot_date\n1,2,file,{self.stamp}\n".encode()}[key[1]])
        self.request.side_effect=respond
        def execute(cmd,kind,cache,*args):
            with patch.object(sys,"argv",["refresh_price_ranges.py","--cache",cache]), \
                 patch.object(ranges,"online_quotes",return_value=({},None)):
                ranges.main()
        source=next(s for s in nightly.SOURCES if s[3]=="ranges")
        with patch.object(nightly,"run_collector",side_effect=execute):
            self.assertEqual(nightly.refresh(source,ranges.TODAY,full=True)["status"],"partial")
            self.assertEqual(len(list(self.persistent.glob("*.csv.verified"))),5)
            self.assertFalse(list(self.persistent.glob("*.part")))
            os.environ["PRICE_RANGE_RUN_ID"]="retry"
            calls.clear()
            self.assertEqual(nightly.refresh(source,ranges.TODAY,full=True)["status"],"updated")
        self.assertEqual(calls,[("e","מחירים")])
        result=ranges.read_json(self.file)
        self.assertEqual(result["rows"]["123"][:3],[310,310,2])
        self.assertNotIn("evidence",result["weeklyOffers"])
        self.assertEqual(set(result["weeklyOffers"]["stores"]),set(self.prior["stores"]))

    def test_fresh_chain_directory_supersedes_same_day_copy(self):
        current={"chains":[dict(self.chain,dataset_id="different")]}
        self.request.side_effect=[stream(json.dumps({"chains":self.chains}).encode()),
                                  stream(json.dumps(current).encode())]
        ranges.chain_directory(self.cache)
        self.assertEqual(ranges.chain_directory(self.retry),current)

    def test_invalid_interrupted_and_rate_limited_responses_never_checkpoint(self):
        for error in [IncompleteRead(b"bad"),ValueError("bad CSV")]:
            self.request.side_effect=error
            with self.assertRaises(type(error)):
                ranges.download(self.chain,"מחירים",self.cache)
        self.request.side_effect=HTTPError("https://example.invalid",429,"limit",{},None)
        self.request.reset_mock()
        with self.assertRaises(HTTPError):
            ranges.download(self.chain,"מחירים",self.cache)
        self.request.assert_called_once()
        self.assertFalse(list(self.persistent.glob("*")))

    def partial(self, error=None, old=False):
        def download(chain,table,*args):
            if chain["chain"]=="two" and table=="מחירים":
                raise error or IncompleteRead(b"interrupted")
            return Path(__file__)
        def collect(cmd,kind,cache,*args):
            with patch.object(sys,"argv",["refresh_price_ranges.py","--cache",cache]), \
                 patch.object(ranges,"chain_directory",return_value={"chains":self.chains}), \
                 patch.object(ranges,"download",side_effect=download), \
                 patch.object(ranges,"archived_chain",return_value=({"one|1|2":(
                     self.older if old else self.stamp,{"123":310,"124":None})},False,2)):
                ranges.main()
        with patch.object(nightly,"run_collector",side_effect=collect):
            return nightly.refresh(next(s for s in nightly.SOURCES if s[3]=="ranges"),ranges.TODAY,full=True)

    def test_resume_partial_never_loses_confirmed_chains_or_extends_yesterdays_data(self):
        row=self.partial()
        row["produceHistory"]="original"
        row.update(retryNotBefore=1,newVerifiedExports=2)
        original=self.file.read_bytes()
        today=ranges.TODAY
        sources=[dict(source=s[0],status="updated",history="original") for s in (*nightly.METADATA,*nightly.SOURCES)
                 if s[0]!=row["source"]]
        previous=dict(runId="123-1",localDate=str(today),pendingWeekly=[row["source"]],
                      weeklyRecoveryDate=str(today),sources=[row,*sources])
        def failed(cmd,kind,cache,*args):
            (Path(cache)/"weekly-retry.json").write_text('{"retryNotBefore":123456}')
            raise nightly.subprocess.CalledProcessError(1,cmd)
        def attempt(collect):
            with patch.object(nightly,"run_collector",side_effect=collect):
                rows,_=nightly.collect_stage(previous,today,"weekly","123-1")
            return next(r for r in rows if r["source"]==row["source"])
        def lost(cmd,kind,cache,*args):
            ranges.dump_json(Path(cache)/"weekly-candidate.json",
                             dict(self.prior,coverage=dict(fullChainArchives=["two"]),interruptedChains=["one"],
                                  dates=[self.stamp],rows={"123":[310,310,1,0,0,1,1,1]},
                                  weeklyOffers={"codes":["123"],"stores":{"two|1|2":[0,310,self.stamp]}}))
        for collect in (failed,lost):
            with self.subTest(collect=collect.__name__):
                result=attempt(collect)
                self.assertEqual(self.file.read_bytes(),original)
                self.assertEqual(result["status"],"partial")
                self.assertEqual(result["completedChains"],["one"])
                if collect is failed:
                    self.assertEqual(result["retryNotBefore"],123456)
                else:
                    self.assertNotIn("retryNotBefore",result)
                self.assertNotIn("newVerifiedExports",result)
        def expanded(cmd,kind,cache,*args):
            ranges.dump_json(Path(cache)/"weekly-retry.json",{"retryNotBefore":987654,"newVerifiedExports":2})
            ranges.dump_json(Path(cache)/"weekly-candidate.json",
                             dict(self.prior,coverage=dict(fullChainArchives=["one","two"]),interruptedChains=["three"],
                                  dates=[self.stamp],rows={"123":[310,340,2,0,0,2,0,1]},
                                  weeklyOffers={"codes":["123"],"stores":{"one|1|2":[0,310,self.stamp],
                                                                             "two|1|2":[0,340,self.stamp]}}))
        with self.subTest(collect="mismatched evidence"):
            row["completedChains"]=["two"]
            with self.assertRaisesRegex(ValueError,"evidence"):
                attempt(failed)
            row["completedChains"]=["one"]
        row["verifiedArchivesOn"]=self.older
        self.assertEqual(attempt(failed)["status"],"retained")
        row["verifiedArchivesOn"]=self.stamp
        previous["weeklyRecoveryDate"]=self.older
        self.assertEqual(attempt(failed)["status"],"retained")
        previous["weeklyRecoveryDate"]=str(today)
        source=ranges.read_json(self.file)
        source["coverage"]["fullChainArchives"].append("three")
        ranges.dump_json(self.file,source)
        result=attempt(expanded)
        self.assertEqual(result["completedChains"],["one","two"])
        self.assertEqual(result["retryNotBefore"],987654)
        self.assertEqual(result["newVerifiedExports"],2)
        self.assertEqual(set(ranges.read_json(self.file)["weeklyOffers"]["stores"]),set(self.prior["stores"]))

    def test_incomplete_required_export_retains_aggregate_and_adds_only_exact_healthy_rows(self):
        report=self.partial()
        self.assertEqual(report["status"],"partial")
        self.assertTrue(report["aggregateRetained"])
        self.assertTrue(nightly.retry_needed(report))
        self.assertEqual(report["missingRequiredChains"],["two"])
        self.assertEqual(report["completedChains"],["one"])
        result=ranges.read_json(self.file)
        weekly=result.pop("weeklyOffers")
        self.assertEqual(result,self.prior)
        self.assertEqual(weekly["codes"],["123"])
        self.assertEqual(weekly["stores"],{"one|1|2":[0,310,self.stamp]})
        self.assertEqual(weekly["evidence"],{"fullChainArchives":["one"],"rows":{"123":[310,310,self.stamp,self.stamp]}})
        rows=[report,{"source":"api-produce","history":"fresh"}]
        nightly.link_range_evidence(rows,{"sources":[dict(report,produceHistory="original")]})
        self.assertEqual(report["produceHistory"],"original")

    def test_absent_or_corrupt_archive_isolated_without_weakening_the_full_gate(self):
        with patch.object(ranges,'download',return_value=Path(__file__)):
            with self.assertRaisesRegex(ValueError,'Missing required networks'):
                ranges.download_all(self.chains[:1],self.cache,0)
            interrupted=set()
            ready=ranges.download_all(self.chains[:1],self.cache,0,interruptions=interrupted)
            self.assertEqual(ready,{'one'})
            self.assertEqual(interrupted,{'two'})
        report=self.partial(gzip.BadGzipFile('corrupt archive'))
        self.assertEqual(report['status'],'partial')
        self.assertEqual(report['missingRequiredChains'],['two'])
        self.assertEqual(ranges.read_json(self.file)['rows'],self.prior['rows'])

    def test_shape_error_is_not_a_transport_failure(self):
        self.assertEqual(self.partial(ValueError("Invalid export header"))["status"],"retained")
        self.assertEqual(ranges.read_json(self.file),self.prior)

    def test_regressed_day_does_not_publish_weekly_row(self):
        self.prior["dates"]=[self.stamp]
        ranges.dump_json(self.file,self.prior)
        self.assertEqual(self.partial(old=True)["status"],"retained")
        self.assertEqual(ranges.read_json(self.file),self.prior)
