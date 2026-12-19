import datetime as dt
import gzip
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import refresh_retailer_pricebooks as feed
import nightly_price_refresh as nightly

OLD = "shufersal:shufersal|2|114"
NEW = "shufersal:shufersal|8|269"
CODE = "7290000060880"
TODAY = dt.date(2026,12,13)


class RetailerExpansion(unittest.TestCase):
    def setUp(self):
        tmp = self.enterContext(tempfile.TemporaryDirectory())
        self.root = Path(tmp)
        self.output = self.root/"server/retailer-pricebooks.json"
        self.output.parent.mkdir()
        self.output.write_text(json.dumps({"codes":[CODE],"stores":{OLD:{"asOf":"2026-12-10","prices":[0,220]}}}))
        self.enterContext(patch.dict(os.environ,PRICE_DIAGNOSTICS=str(self.root/"audit"),PRICE_BLOCKED_STORES="[]"))
        self.enterContext(patch.object(feed,"CACHE",self.root/"cache"))
        self.enterContext(patch.object(feed,"ROOT",self.root))
        self.enterContext(patch.object(nightly,"ROOT",self.root))
        self.enterContext(patch.object(nightly,"HISTORY_ROOT",self.root/"history"))
        self.enterContext(patch.object(feed,"VALID_BRANCHES",{OLD,NEW,NEW.replace("|8|","|2|")}))
        self.enterContext(patch.object(feed,"STORES",["114","269"]))
        self.new_sub = "008"
        self.attempts = []

    def fetch(self,url,timeout):
        if url.startswith(feed.DIRECTORY):
            number=url.split("=")[-1]
            self.attempts.append(number)
            sub=self.new_sub if number=="269" else "002"
            return io.BytesIO(f'<a href="https://example.org/pricefull/PriceFull7290027600007-{sub}-{number}-20261212-030000.gz">link</a>'.encode())
        number="269" if "-269-" in url else "114"
        sub=self.new_sub if number=="269" else "002"
        return io.BytesIO(gzip.compress(f"""<Root><ChainID>7290027600007</ChainID><SubChainID>{sub}</SubChainID>
        <StoreID>{number}</StoreID><Item><ItemCode>{CODE}</ItemCode><ItemPrice>2.30</ItemPrice>
        <ItemStatus>1</ItemStatus><bIsWeighted>0</bIsWeighted></Item></Root>""".encode()))

    def refresh(self):
        def execute(cmd, **kwargs):
            with patch.object(sys,'argv',cmd[1:]):
                feed.main(TODAY)
        with patch.object(feed,"urlopen",side_effect=self.fetch), patch.object(nightly.subprocess,"run",side_effect=execute):
            source=next(s for s in nightly.SOURCES if s[3]=="retailer")
            report=nightly.refresh(source,TODAY)
        stores=json.loads(self.output.read_bytes())["stores"]
        self.assertEqual(stores[OLD]["prices"],[0,230])
        return stores,report

    def test_matching_pricebook_can_join_and_later_outage_is_quarantined(self):
        stores,report=self.refresh()
        self.assertEqual(report["status"],"updated")
        self.assertEqual(stores[NEW]["prices"],[0,230])
        self.new_sub="002"
        stores,report=self.refresh()
        self.assertEqual(report["retainedBranches"],[NEW])
        self.assertEqual(set(stores),{OLD,NEW})

    def test_other_subchain_cannot_replace_the_requested_branch_on_first_download(self):
        self.new_sub="002"
        stores,report=self.refresh()
        self.assertEqual(set(stores),{OLD})
        self.assertEqual(report["status"],"partial")
        self.assertEqual(report["skippedBranches"],[NEW])

    def test_missing_first_file_leaves_other_updates_intact(self):
        original=self.fetch
        def interrupted(url,timeout):
            if url.endswith("=269"):
                raise TimeoutError()
            return original(url,timeout)
        self.fetch=interrupted
        stores,report=self.refresh()
        self.assertEqual(set(stores),{OLD})
        self.assertEqual(report["skippedBranches"],[NEW])

    def test_held_identity_cannot_be_added_even_without_any_price_history(self):
        os.environ["PRICE_BLOCKED_STORES"]=json.dumps([NEW])
        stores,report=self.refresh()
        self.assertNotIn("269",self.attempts)
        self.assertEqual(set(stores),{OLD})
        self.assertEqual(report["skippedBranches"],[NEW])
