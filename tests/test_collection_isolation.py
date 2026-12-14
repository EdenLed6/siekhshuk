import datetime as dt
from http.client import IncompleteRead
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'scripts'))
import nightly_price_refresh as nightly
import refresh_assortment as assortment
import refresh_online_prices as online
import refresh_snapshot as regional
import refresh_retailer_pricebooks as retailer


class CollectionIsolation(unittest.TestCase):
    def test_truncated_catalog_retries_before_caching(self):
        with patch.object(assortment,'urlopen',side_effect=[IncompleteRead(b'partial'),io.BytesIO(b'complete')]), \
                patch.object(assortment.time,'sleep'):
            self.assertEqual(assortment.request('https://example.invalid'),b'complete')

    def test_interrupted_retailer_transfer_keeps_prior_branch(self):
        sid='shufersal:shufersal|8|229'
        data={'codes':['123'],'stores':{sid:{'prices':[0,200],'asOf':'2026-12-01'}}}
        with patch.object(retailer,'one',side_effect=IncompleteRead(b'partial')):
            _,book,audit=retailer.safe('229',data,dt.date(2026,12,7))
        self.assertEqual(book,{'prices':{'123':200},'asOf':'2026-12-01'})
        self.assertEqual(audit['reason'],'IncompleteRead')

    def test_disputed_branch_keeps_prices_and_skips_retailer_request(self):
        sid='shufersal:shufersal|8|229'
        data={'codes':['123'],'stores':{sid:{'prices':[0,200],'asOf':'2026-12-01'}}}
        with patch.dict(nightly.os.environ, PRICE_BLOCKED_STORES=json.dumps([sid])), \
                patch.object(retailer,'one') as request:
            _,book,audit=retailer.safe('229',data,dt.date(2026,12,7))
        request.assert_not_called()
        self.assertEqual(book,{'prices':{'123':200},'asOf':'2026-12-01'})
        self.assertEqual(audit['review'],'disputed_branch')

    def test_missing_or_malformed_regional_amount_does_not_abort_batch(self):
        for raw in ['invalid', 'NaN', '0', '-1', '2.345', None]:
            self.assertIsNone(regional.agorot(raw))
        self.assertEqual(regional.agorot('2.49'),249)

    def test_one_review_does_not_repeat_full_collection(self):
        day = dt.date(2026,12,7)
        report = dict(localDate=str(day),fullRefresh=True,sources=[dict(status='partial',reviewCount=1)])
        self.assertFalse(nightly.collection_due(report,'schedule',str(day)))
        self.assertFalse(nightly.full_collection_due(report,day))
        self.assertTrue(nightly.collection_due(report,'workflow_dispatch',str(day)))
        report['sources'].append(dict(status='retained'))
        self.assertTrue(nightly.collection_due(report,'schedule',str(day)))

    def test_catalog_bad_and_duplicate_keys_keep_verified_listing(self):
        prior = json.loads((assortment.ROOT/'dist/data/assortment.json').read_bytes())
        rows = prior['rows'][:15]
        before = {'updated':'2026-01-01','rows':rows}
        incoming = {'updated':'2026-01-02','rows':rows[1:]+[rows[1], [rows[0][0],'','','','']]}
        issues = assortment.review_listings(incoming)
        counts = assortment.preserve_listings(before,incoming)
        self.assertEqual(len(issues),2)
        self.assertEqual(counts['missing'],2)
        self.assertEqual(counts['searchable'],15)
        self.assertEqual(incoming['rows'],rows[2:])
        self.assertEqual({r[0][0] for r in incoming['preserved']},{r[0] for r in rows[:2]})
        with self.assertRaises(ValueError):
            assortment.preserve_listings(before,dict(incoming,rows=rows[:3]))

    def test_online_invalid_book_cannot_rollback_other_stores(self):
        day = dt.date(2026,12,7)
        source = next(s for s in nightly.SOURCES if s[3]=='online')
        old = [dict(chain='Test',chainId='chain',storeId=str(i),subChainId='1',
                    prices={'123':100},asOf='2026-12-06') for i in range(10)]
        def fetch(store, codes, cache):
            if store['storeId']=='1':
                raise ValueError('conflicting dates')
            return dict(store,prices={'123':201},asOf=str(day))
        def collect(cmd, **kwargs):
            with patch.object(sys,'argv',cmd[1:]):
                online.main()
        with tempfile.TemporaryDirectory() as tmp, patch.object(nightly,'ROOT',Path(tmp)), \
                patch.object(nightly,'HISTORY_ROOT',Path(tmp)/'history'), patch.object(online,'ROOT',Path(tmp)), \
                patch.object(online,'fetch_store',fetch), patch.object(nightly.subprocess,'run',collect):
            path=Path(tmp)/source[2]
            path.parent.mkdir(parents=True)
            path.write_text(json.dumps({'stores':old}))
            report=nightly.refresh(source,day)
            self.assertEqual(report['status'],'partial')
            self.assertEqual(report['reviewCount'],1)
            result=json.loads(path.read_bytes())['stores']
            self.assertEqual(result[1],old[1])
            self.assertEqual(result[2]['prices']['123'],201)
            self.assertEqual(report['changedPriceFacts'],9)

    def test_regional_conflicting_dates_are_scoped_to_branch(self):
        issues = {}
        store={'asOf':'2026-12-06','id':'chain/1/1'}
        regional.check_book_date(store,'2026-12-07',issues)
        regional.check_book_date({'id':'chain/1/2'},'2026-12-07',issues)
        self.assertEqual(issues,{'chain|1|1':'inconsistent_dates'})
        with self.assertRaises(ValueError):
            regional.check_book_date(store,None,None)
