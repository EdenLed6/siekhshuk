import datetime as dt
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import nightly_price_refresh as nightly


TODAY = dt.date(2026, 12, 13)
RETAILER = "retailer-shufersal"
VERIFIED = "cerberus:ramilevi|1|22"
RETAINED = "laib:mshuk|3|262"
SKIPPED = "laib:victory|1|92"


class PricebookRecoveryGuard(unittest.TestCase):
    def setUp(self):
        root=Path(self.enterContext(tempfile.TemporaryDirectory()))
        (root/'dist/data').mkdir(parents=True)
        (root/'server').mkdir()
        self.directory=root/'dist/data/branches.json'
        self.directory.write_text(json.dumps({'stores':[{'id':VERIFIED,'status':'physical'}]}))
        self.books=root/'server/retailer-pricebooks.json'
        self.books.write_text(json.dumps({'stores':{VERIFIED:{'asOf':str(TODAY)},RETAINED:{'asOf':'2026-12-12'}}}))
        self.enterContext(patch.object(nightly,'ROOT',root))
        self.book = dict(source=RETAILER, status="partial", history="physical-shufersal/prior.json.gz",
                         verifiedBranches=[VERIFIED], retainedBranches=[RETAINED], skippedBranches=[SKIPPED],
                         retryBranches=[RETAINED, SKIPPED], latestPublication=str(TODAY), staleAttempts=1)
        rows = [self.book if name == RETAILER else dict(source=name, status="updated", history=name)
                for name, *_ in nightly.SOURCES]
        self.report = dict(localDate=str(TODAY), sources=rows)
        self.failure = dict(source=RETAILER, status="retained", history=self.book["history"],
                            reason="TimeoutExpired")

    def attempt(self, direct_only, result):
        with patch.object(nightly, "refresh", return_value=result) as refresh:
            if direct_only:
                rows, pending = nightly.recover_pricebooks(self.report, TODAY)
            else:
                rows, pending = nightly.collect_stage(self.report, TODAY, "refresh", "81-1", recovery=True)
        self.assertFalse(pending)
        refresh.assert_called_once()
        self.assertEqual(refresh.call_args.args[0][0], RETAILER)
        self.assertEqual(refresh.call_args.kwargs["retry_branches"], {RETAINED, SKIPPED})
        return next(row for row in rows if row["source"] == RETAILER)

    def test_targeted_failure_preserves_same_day_verified_subset(self):
        for direct_only, reason in ((True, "TimeoutExpired"), (False, "TimeoutExpired"),
                                    (True, "CalledProcessError"), (False, "CalledProcessError")):
            with self.subTest(direct_only=direct_only, reason=reason):
                row = self.attempt(direct_only, dict(self.failure, reason=reason))
                self.assertEqual(row["status"], "partial")
                self.assertEqual(row["history"], "physical-shufersal/prior.json.gz")
                self.assertEqual(row["verifiedBranches"], [VERIFIED])
                self.assertEqual(row["retainedBranches"], [RETAINED])
                self.assertEqual(row["skippedBranches"], [SKIPPED])
                self.assertEqual(row["retryBranches"], [RETAINED, SKIPPED])
                self.assertEqual(row["recoveryFailure"], reason)
                self.assertEqual(row["staleAttempts"], 2)
                self.assertTrue(nightly.retry_needed(row))

    def test_changed_baseline_must_not_inherit_prior_verification(self):
        for direct_only in (True, False):
            with self.subTest(direct_only=direct_only):
                row = self.attempt(direct_only, dict(self.failure, history="physical-shufersal/other.json.gz"))
                self.assertEqual(row["status"], "retained")
                self.assertFalse(row.get("verifiedBranches"))

    def test_reject_old_missing_or_extra_books_and_new_directory_dispute(self):
        original=self.books.read_text()
        for stores in ({}, {VERIFIED:{'asOf':'2026-12-12'},RETAINED:{}},
                       {VERIFIED:{'asOf':str(TODAY)}, RETAINED:{},'extra':{}}):
            self.books.write_text(json.dumps({'stores':stores}))
            self.assertEqual(self.attempt(True,self.failure)['status'],'retained')
        self.books.write_text(original)
        self.directory.write_text(json.dumps({'stores':[{'id':VERIFIED,'retainedAsOf':'2026-12-12'}]}))
        self.assertEqual(self.attempt(True,self.failure)['status'],'retained')

    def test_validation_rejection_is_not_transport_recovery(self):
        row=self.attempt(True,dict(self.failure,reason='ValueError'))
        self.assertEqual(row['status'],'retained')
        self.assertFalse(row.get('verifiedBranches'))

    def test_new_success_supersedes_recovery_error(self):
        self.book["recoveryFailure"] = "CalledProcessError"
        for direct_only in (True, False):
            with self.subTest(direct_only=direct_only):
                row = self.attempt(direct_only, dict(source=RETAILER, status="updated",
                    history="physical-shufersal/new.json.gz", verifiedBranches=[VERIFIED, RETAINED, SKIPPED]))
                self.assertEqual(row["status"], "updated")
                self.assertNotIn("recoveryFailure", row)
                self.assertFalse(nightly.retry_needed(row))
