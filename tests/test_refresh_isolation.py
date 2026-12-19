import datetime as dt
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import nightly_price_refresh as nightly


class RefreshIsolation(unittest.TestCase):
    def setUp(self):
        self.day = dt.date(2026, 12, 14)
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(nightly, "ROOT", self.root))
        self.enterContext(patch.object(nightly, "HISTORY_ROOT", self.root / "history"))
        self.sources = {s[3]: s for s in nightly.SOURCES}
        self.files = {k:self.root / s[2] for k,s in self.sources.items()}
        data = self.root / "dist/data"
        data.mkdir(parents=True)
        (data / "branches.json").write_text('{"stores":[]}')
        self.prior = {
            "national": {"codes":["123","456"], "dates":["2026-12-13"], "stores":{"a":[0,500,0]},
                         "sourceUrl":"https://example.invalid/prices"},
            "online": {"stores":[{"id":"b", "asOf":"2026-12-13", "prices":{"123":500}}]},
            "ranges": {"stores":["a"], "dates":["2026-12-13"], "rows":{"123":[500,500,1,0,0,1,0,0]},
                       "coverage":{"observations":1}},
        }
        for key,value in self.prior.items():
            self.files[key].write_bytes(json.dumps(value).encode())

    def test_failed_barcode_remains_for_history_only_until_new_success(self):
        source=self.sources["national"]
        path=self.files["national"]
        previous=dict(self.prior["national"],stores={"a":[0,500,0,1,300,0]})
        path.write_bytes(json.dumps(previous).encode())
        def collect(cmd,kind,cache,*args):
            data=dict(previous,stores={"a":[1,450,0]})
            path.write_bytes(json.dumps(data).encode())
            (Path(cache)/"failed-books.json").write_text('{"123":"transport_timeout"}')
        with patch.object(nightly,"run_collector",collect):
            report=nightly.refresh(source,self.day)
        self.assertEqual(report["status"],"partial")
        data=json.loads(path.read_bytes())
        self.assertEqual(data["unverified"],{"a":["123"]})
        self.assertEqual(data["stores"]["a"],[1,450,0,0,500,0])
        with patch.object(nightly,"run_collector",lambda *args:path.write_bytes(json.dumps(previous).encode())):
            self.assertEqual(nightly.refresh(source,self.day)["status"],"updated")
        self.assertNotIn("unverified",json.loads(path.read_bytes()))

    def test_bad_national_structure_does_not_block_next_daily_source(self):
        def collect(cmd,kind,*args):
            if kind == "national":
                data = dict(self.prior[kind],stores=[])
            else:
                data = {"stores":[{"id":"b", "asOf":str(self.day), "prices":{"123":600}}]}
            self.files[kind].write_bytes(json.dumps(data).encode())

        report = {"localDate":str(self.day), "sources":[
            {"source":"catalog-price-ranges","status":"updated","produceHistory":"verified"}]}
        before = self.files["national"].read_bytes()
        selected = tuple(self.sources[k] for k in ("national","online","ranges"))
        with patch.object(nightly, "SOURCES", selected), patch.object(nightly, "run_collector", collect):
            rows,pending = nightly.collect_stage(report,self.day,"refresh","101-1")
        self.assertEqual(pending,[])
        statuses = {r["source"]:r["status"] for r in rows}
        self.assertEqual(statuses["api-national"],"retained")
        self.assertEqual(statuses["api-online"],"updated")
        self.assertEqual(self.files["national"].read_bytes(),before)
        self.assertEqual(json.loads(self.files["online"].read_bytes())["stores"][0]["prices"]["123"],600)

    def test_weekly_bad_index_or_coverage_retains_prior_range_and_evidence(self):
        source = self.sources["ranges"]
        previous = self.prior["ranges"]
        before = self.files["ranges"].read_bytes()
        history = nightly.archive_snapshot(previous,"ranges",self.day)
        report = {"runId":"101-1","localDate":str(self.day),"pendingWeekly":[source[0]],"sources":[
            {"source":source[0],"status":"not-due","history":history,"produceHistory":"old"},
            {"source":"api-produce","status":"updated","history":"new"}]}
        selected = (self.sources["produce"],source)
        for field in ("rows","coverage"):
            def collect(*args):
                self.files["ranges"].write_bytes(json.dumps(dict(previous,**{field:[]})).encode())
            with self.subTest(field=field), patch.object(nightly, "run_collector", collect), \
                    patch.object(nightly, "SOURCES", selected):
                rows,pending = nightly.collect_stage(report,self.day,"weekly","101-1")
                ranges = next(r for r in rows if r.get("source")==source[0])
                self.assertEqual((ranges["status"],ranges["produceHistory"]),("retained","old"))
                self.assertEqual(self.files["ranges"].read_bytes(),before)
                self.assertEqual(pending,[])

    def test_unreadable_failure_receipt_cannot_publish_or_abort_other_sources(self):
        before = self.files["national"].read_bytes()
        def collect(cmd,kind,cache,*args):
            (Path(cache) / "failed-books.json").write_text('{"456":null}')
            self.files[kind].write_bytes(json.dumps(dict(self.prior[kind],dates=[str(self.day)])).encode())
        with patch.object(nightly, "run_collector", collect):
            result = nightly.refresh(self.sources["national"],self.day)
        self.assertEqual(result["status"],"retained")
        self.assertEqual(self.files["national"].read_bytes(),before)

    def test_broken_retailer_receipt_keeps_verified_branches(self):
        path = self.files["retailer"]
        path.parent.mkdir(exist_ok=True)
        original = json.dumps({"codes":["123"],"stores":{"a":{"asOf":str(self.day),"prices":[0,550]}}}).encode()
        path.write_bytes(original)
        def collect(cmd,kind,cache,*args):
            Path(cmd[cmd.index("--audit")+1]).write_text('[]')
        with patch.object(nightly,"run_collector",collect), \
                patch.dict(nightly.os.environ,PRICE_DIAGNOSTICS=str(self.root/"review")):
            result=nightly.refresh(self.sources["retailer"],self.day)
        self.assertEqual(result["status"],"retained")
        self.assertEqual(path.read_bytes(),original)

    def test_history_limit_remains_a_hard_stop(self):
        with patch.object(nightly,"HISTORY_LIMIT",0), patch.object(nightly,"run_collector") as collect:
            with self.assertRaisesRegex(RuntimeError,"History storage"):
                nightly.refresh(self.sources["national"],self.day)
            collect.assert_not_called()
