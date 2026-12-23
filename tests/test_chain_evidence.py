import datetime
import gzip
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import refresh_price_ranges as ranges
from chain_evidence import audit_chain


class ChainEvidenceTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.cache = Path(tmp.name)
        self.output = self.cache / "reports"
        self.enterContext(patch.dict(os.environ, PRICE_DIAGNOSTICS=str(self.output)))
        self.chain = {"chain":"audit:shop", "dataset_id":"d"}
        self.keys = {("1","2"):"audit:shop|1|2", ("1","3"):"audit:shop|1|3"}
        self.write("מוצרים", "item_code,item_type,is_weighted\n123,1,0\n124,1,0\n")

    def write(self, name, data):
        (self.cache / ("d-" + name + ".csv.gz")).write_bytes(gzip.compress(data.encode()))

    def collect(self, prices, sub="1", stamp=None):
        self.write("כיסוי יומי", f"sub_chain_id,store_id,price_file,snapshot_date\n{sub},2,full,{stamp or ranges.TODAY}\n")
        self.write("מחירים", "sub_chain_id,store_id,item_code,item_price,item_status,last_seen_date\n" + prices)
        return ranges.archived_chain(self.chain, self.cache, {"123","124"}, self.keys)[0]

    def report(self):
        files = list(self.output.glob("chain-evidence-*.json"))
        self.assertEqual(len(files), 1)
        return json.loads(files[0].read_bytes())

    def test_same_store_number_alone_never_bridges_subchains(self):
        self.assertEqual(self.collect("0,2,123,2.30,1,\n", "0"), {})
        result = self.report()
        self.assertEqual(result["reason"], "subchain_mismatch")
        self.assertEqual(result["matchedBranches"], 0)
        self.assertEqual(result["sameNumberOnly"], 1)
        self.assertEqual(result["missingPhysicalIds"], ["1|2","1|3"])

    def test_all_alternate_pairs_are_diagnostics_only_including_stale_coverage(self):
        dates = {("2","2"):"2026-12-21", ("0","2"):"2025-12-22", ("1","02"):"2026-12-22"}
        audit_chain("audit:shop", self.keys, dates, {("2","2"):{"123":230}}, 0,
                    "2026-12-01", "2026-12-22")
        result = self.report()
        self.assertEqual(result["sameNumberCandidates"], {
            "1|2":[{"pair":"0|2","coverageDate":"2025-12-22","inWindow":False},
                   {"pair":"2|2","coverageDate":"2026-12-21","inWindow":True}],
            "1|3":[],
        })
        self.assertEqual(result["sameNumberOnly"], 1)
        self.assertEqual(result["positivePairs"], 0)
        self.assertEqual(result["matchedBranches"], 0)

    def test_malformed_coverage_identifiers_are_not_exposed_as_candidates(self):
        dates = {(None,"2"):"2026-12-20", ("not a public ID","2"):"2026-12-21", ("0","3"):"2026-12-22"}
        audit_chain("audit:shop", self.keys, dates, {}, 0, "2026-12-01", "2026-12-22")
        result = self.report()
        self.assertEqual(result["sameNumberCandidates"]["1|2"], [])
        self.assertEqual(result["sameNumberOnly"], 1)
        self.assertNotIn("not a public ID", json.dumps(result))

    def test_status_zero_counts_only_exact_in_window_pairs_without_exporting_codes(self):
        dates = {("1","2"):"2026-12-01", ("1","3"):"2026-12-22", ("1","4"):"2026-11-30",
                 ("1","5"):"2026-12-23", ("0","2"):"2026-12-22"}
        stores = {**self.keys, ("1","4"):"audit:shop|1|4", ("1","5"):"audit:shop|1|5"}
        codes = {("1","2"):{"123456","234567"}, ("1","3"):{"123456"}, ("1","4"):{"456789"},
                 ("1","5"):{"567890"}, ("0","2"):{"345678"}}
        audit_chain("audit:shop", stores, dates, {}, 7, "2026-12-01", "2026-12-22", zero_pairs=codes)
        result = self.report()
        self.assertEqual(result["zeroStatusRows"], 7)
        self.assertEqual(result["inWindowZeroStatusPairs"], 3)
        self.assertEqual(result["inWindowZeroStatusBranches"], 2)
        self.assertEqual(result["inWindowZeroStatusBarcodes"], 2)
        self.assertEqual(result["sameNumberCandidates"], {})
        for code in set().union(*codes.values()):
            self.assertNotIn(code, json.dumps(result))

    def test_zero_status_duplicates_and_closed_rows_never_create_prices(self):
        data = self.collect("1,2,123,2.30,0,\n1,2,123,2.30,0,\n1,2,124,4.50,1,2025-01-01\n")
        self.assertEqual(data["audit:shop|1|2"][1], {"123":None})
        result = self.report()
        self.assertEqual(result["reason"], "no_price_with_zero_status_rows")
        self.assertEqual(result["zeroStatusRows"], 2)
        self.assertEqual(result["inWindowZeroStatusPairs"], 1)
        self.assertEqual(result["inWindowZeroStatusBranches"], 1)
        self.assertEqual(result["inWindowZeroStatusBarcodes"], 1)
        self.assertEqual(result["positivePairs"], 0)
        self.assertEqual(result["missingPhysicalIds"], ["1|3"])

    def test_only_conflict_free_pairs_count_in_diagnostics(self):
        data = self.collect("1,2,123,2.30,1,\n1,2,123,4.00,1,\n1,2,124,4.30,1,\n")
        self.assertEqual(data["audit:shop|1|2"][1], {"123":None, "124":430})
        result = self.report()
        self.assertEqual(result["positivePairs"], 1)
        self.assertEqual(result["reason"], "parsed_prices")
        self.assertEqual(result["matchedBranches"], 1)

    def test_ended_rows_cannot_be_treated_as_status_zero(self):
        self.collect("1,2,123,2.30,0,2025-01-01\n")
        result = self.report()
        self.assertEqual(result["zeroStatusRows"], 0)
        self.assertEqual(result["reason"], "no_qualifying_prices")

    def test_old_file_cannot_count_as_a_fresh_pair(self):
        self.collect("1,2,123,2.30,1,\n", stamp=ranges.TODAY - datetime.timedelta(days=40))
        result = self.report()
        self.assertEqual(result["reason"], "outside_date_window")
        self.assertEqual(result["matchedBranches"], 1)
        self.assertEqual(result["datedBranches"], 0)
        self.assertEqual(result["positivePairs"], 0)

    def test_future_file_is_not_valid_coverage(self):
        self.collect("1,2,123,2.30,1,\n", stamp=ranges.TODAY + datetime.timedelta(days=2))
        result = self.report()
        self.assertEqual(result["reason"], "no_matching_coverage")
        self.assertEqual(result["matchedBranches"], 0)
        self.assertEqual(result["positivePairs"], 0)
