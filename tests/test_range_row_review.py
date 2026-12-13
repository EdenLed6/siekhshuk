import datetime as dt
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import refresh_price_ranges as ranges
from nightly_price_refresh import observations, validate

TODAY = dt.date(2026, 12, 13)


def sample():
    return {"stores":["a","b","online"], "dates":["2026-12-10","2026-12-11"],
            "onlineStoreId":"online","onlineSourceUrl":"https://example.org/413",
            "coverage":{"branches":2,"observations":20,"fullChainArchives":["required"]},
            "rows":{str(i):[100,200,2,0,1,1,0,1] for i in range(10)}}


class RangeRowReview(unittest.TestCase):
    def test_no_immediate_retry_on_rate_limit(self):
        from urllib.error import HTTPError
        limit = HTTPError("https://example.org",429,"rate limited",{},None)
        with tempfile.TemporaryDirectory() as temp, patch.object(ranges.time,"sleep") as delay, \
                patch.object(ranges.urllib.request,"urlopen",side_effect=limit) as request:
            with self.assertRaises(HTTPError):
                ranges.download({"dataset_id":"one"},"test",Path(temp))
        request.assert_called_once()
        delay.assert_not_called()

    def test_bad_and_regressed_rows_preserve_proof_not_indices(self):
        from range_row_review import review_ranges
        prior, current = sample(), sample()
        current["dates"] = ["2026-12-12","2026-12-13","2026-12-08"]
        current["stores"] = ["b","a","online"]
        current["rows"]["0"][0] = -1
        current["rows"]["1"][3:5] = [2,2]
        current["rows"]["2"][1] = 350
        issues = review_ranges(prior,current,TODAY)
        old, new = [observations(d,"ranges",TODAY) for d in (prior,current)]
        validate(old,new,"ranges")
        self.assertEqual([r["action"] for r in issues],["retained","retained"])
        for code in ("0","1"):
            self.assertEqual(old["physical",code],new["physical",code])
        self.assertEqual(new["physical","2"][2],350)
        self.assertEqual(current["coverage"]["observations"],20)
        self.assertEqual(current["coverage"]["fullChainArchives"],["required"])

    def test_unusable_fallback_is_omitted_and_counts_are_accurate(self):
        from range_row_review import review_ranges
        for reason in ("stale","missing","online_source"):
            prior, current = sample(), sample()
            if reason=="stale":
                prior["dates"][0] = "2026-11-01"
            elif reason=="missing":
                prior["stores"][1] = "removed"
            else:
                prior["rows"]["0"] = [200,200,1,0,0,1,2,2]
                prior["onlineSourceUrl"] = "https://example.org/other"
            current["rows"]["0"][6] = -1
            current["rows"]["unknown"] = [100,200,2,0,1,1,0,1]
            issues = review_ranges(prior,current,TODAY)
            self.assertEqual(len(issues),2)
            self.assertNotIn("0",current["rows"])
            self.assertNotIn("unknown",current["rows"])
            self.assertEqual(current["coverage"]["observations"],18)
            self.assertEqual(current["coverage"]["pricedPackages"],9)

    def test_no_masking_incomplete_exports_or_replacing_produce(self):
        from range_row_review import review_ranges
        prior, current = sample(), sample()
        for i in range(3):
            current["rows"][str(i)][0] = 0
        with self.assertRaises(ValueError):
            review_ranges(prior,current,TODAY)
        current = sample()
        current["rows"]["produce:orange"] = [100,200,2,0,1,1,0,1,"42","43"]
        current["rows"]["1"][1] = 0
        review_ranges(prior,current,TODAY)
        self.assertEqual(current["rows"]["produce:orange"],[100,200,2,0,1,1,0,1,"42","43"])

    def test_channel_change_does_not_conceal_coverage_loss(self):
        from range_row_review import review_ranges
        prior, current = sample(), sample()
        current["rows"]["0"][0] = 0
        for code in ("1","2"):
            current["rows"][code] = [100,100,1,0,0,1,2,2]
        with self.assertRaises(ValueError):
            review_ranges(prior,current,TODAY)

    def test_regression_diagnostics_keep_both_dates_and_old_online_scope(self):
        from range_row_review import review_ranges
        prior, current = sample(), sample()
        prior["rows"]["0"] = [100,100,1,1,1,1,2,2]
        current["rows"]["0"] = [200,200,1,0,0,1,2,2]
        issues=review_ranges(prior,current,TODAY)
        self.assertEqual((issues[0]["previous"],issues[0]["candidate"]),("2026-12-11","2026-12-10"))
        self.assertEqual(current["rows"]["0"], prior["rows"]["0"])
        self.assertEqual(current["coverage"]["onlineOnlyPrices"],1)

    def test_optional_failure_does_not_discard_complete_exports(self):
        def collect(chain,table,*args):
            if chain["chain"]=="optional":
                raise OSError("unavailable")
            return Path(__file__)
        with patch.object(ranges,"read_json",return_value=sample()), patch.object(ranges,"download",collect), \
             patch("builtins.print") as output:
            ranges.download_all([{"chain":"optional"},{"chain":"required"}], Path("."),0)
        self.assertEqual([c.args[0] for c in output.call_args_list],["Ready"]*3+["Unavailable"]*3)

    def test_failed_required_download_stops_before_optional_work(self):
        calls = []
        def collect(chain,*args,**kwargs):
            calls.append(chain["chain"])
            raise OSError("terminal error")
        with patch.object(ranges,"read_json",return_value=sample()), patch.object(ranges,"download",collect):
            with self.assertRaisesRegex(ValueError,"required"):
                ranges.download_all([{"chain":"optional"},{"chain":"required"}], Path("."),0)
        self.assertNotIn("optional",calls)

    def test_blocked_store_excludes_packaged_prices_but_uses_verified_produce(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            (root/"server").mkdir()
            blocked, other = "c|1|1","c|1|2"
            stamp=str(ranges.TODAY)
            data={"branches":{"stores":[{"id":k,"status":"physical"} for k in [blocked,other]]},
                  "assortment":{"rows":[["123"]]},"catalog":{"products":[]},
                  "branch-prices":{"codes":["123"],"dates":[stamp],
                                   "stores":{blocked:[0,100,0],other:[0,200,0]}},
                  "server/retailer-pricebooks":{"stores":{}},
                  "server/produce-observations":{"stores":{blocked:{"produce:orange":{
                      "agorot":500,"date":stamp,"code":"32","sourceUrl":"https://example.org"}}}}}
            for name,body in data.items():
                (root/(name+".json")).write_text(json.dumps(body))
            with patch.object(ranges,"DATA",root),patch.object(ranges,"ROOT",root), \
                 patch.dict(ranges.os.environ,PRICE_BLOCKED_STORES=json.dumps([blocked])):
                ranges.aggregate([{"chain":"c","dataset_id":"d"}],root,0,True)
            result=json.loads((root/"price-ranges.json").read_bytes())
            self.assertEqual(result["stores"],[blocked,other])
            self.assertEqual(result["rows"]["123"][:3],[200,200,1])
            self.assertEqual(result["rows"]["produce:orange"][6:8],[0,0])
