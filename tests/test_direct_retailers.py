import datetime as dt
import gzip
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import refresh_retailer_pricebooks as feed
import nightly_price_refresh as nightly

TODAY=dt.date(2026,12,13)
V='laib:victory|1|1'
M='laib:mshuk|1|1'
R='cerberus:ramilevi|1|1'
CODE='7290000060880'
EMPTY={'stores':{},'codes':[]}

def publication(sid=V,sub='001',day='20261213',status='',amount='2.30',edi=None):
    chain={V:'7290696200003',M:'7290661400001',R:'7290058140886'}[sid]
    xml=f"""<Root><ChainID>{edi or chain}</ChainID><SubChainID>{sub}</SubChainID><StoreID>001</StoreID>
    <Items><Item><ItemCode>{CODE}</ItemCode><ItemType>1</ItemType><ItemPrice>{amount}</ItemPrice>
    <ItemStatus>{status}</ItemStatus><bIsWeighted>0</bIsWeighted></Item></Items></Root>"""
    return f'PriceFull{chain}-001-001-{day}-121500.gz','https://example.org/file',gzip.compress(xml.encode())

class Direct(unittest.TestCase):
    def test_direct_routes_never_start_weekly_or_national_collectors(self):
        import os
        import json
        import tempfile
        from datetime import datetime
        from zoneinfo import ZoneInfo
        today=str(datetime.now(ZoneInfo('Asia/Jerusalem')).date())
        with tempfile.TemporaryDirectory() as tmp, patch.object(nightly,'ROOT',Path(tmp)):
            path=Path(tmp)/'dist/data/price-refresh-status.json'
            path.parent.mkdir(parents=True)
            path.write_text(json.dumps({'localDate':today,'sources':[
                {'source':'retailer-shufersal','status':'partial','retryBranches':[M]}]}))
            for arg,schedule in [('--books-only',''),('--recovery','23 7,14 * * *'),('--recovery','47 5,12 * * *')]:
                with patch.dict(os.environ,PRICE_SCHEDULE=schedule),patch.object(sys,'argv',
                    ['nightly','--stage','refresh','--run-id','1-1',arg]),patch.object(
                    nightly,'recover_pricebooks',side_effect=InterruptedError) as direct,patch.object(nightly,'collect_stage') as daily:
                    with self.assertRaises(InterruptedError):nightly.main()
                    direct.assert_called_once()
                    daily.assert_not_called()
            for arg in ('--resume-weekly','--full'):
                with patch.object(sys,'argv',['nightly','--stage','refresh','--run-id','1-1','--books-only',arg]),patch('sys.stderr'):
                    with self.assertRaises(SystemExit):nightly.main()

    def test_second_window_is_direct_only_and_requires_todays_incomplete_report(self):
        schedule='23 7,14 * * *'
        old={'source':'retailer-shufersal','status':'partial','retryBranches':[M]}
        report={'localDate':str(TODAY),'sources':[old,{'source':'api-regional','status':'retained'}]}
        def due(data):
            return nightly.collection_due(data,'schedule',str(TODAY),schedule)
        self.assertFalse(due({}))
        self.assertFalse(due(dict(report,localDate='2026-12-12')))
        self.assertFalse(due(dict(report,pendingWeekly=['catalog-price-ranges'])))
        self.assertTrue(due(report))
        self.assertFalse(due(dict(report,sources=[report['sources'][1]])))
        self.assertIn(schedule,nightly.BOOK_SCHEDULES)
        workflow=(nightly.ROOT/'.github/workflows/nightly-prices.yml').read_text()
        self.assertIn("cron: '"+schedule+"'",workflow)
        self.assertIn('--books-only',workflow)

    def test_shared_host_pauses_across_chains_after_throttling(self):
        from urllib.error import HTTPError
        import laib_public as laib
        for status,headers in [(429,{}),(503,{'Retry-After':'60'})]:
            with patch.object(laib,'_directory',return_value={V:'A',M:'B'}), patch.object(
                    laib,'_listing',side_effect=HTTPError(laib.BASE,status,'busy',headers,None)) as listing:
                rows=feed.publisher_batch([{V},{M}],EMPTY,TODAY,set(),set())
            self.assertEqual([a['status'] for _,_,a in rows],['skipped','skipped'])
            listing.assert_called_once()

    def test_expansion_is_bounded_and_has_distinct_full_ids(self):
        self.assertEqual(len(feed.DIRECT),len(set(feed.DIRECT)))
        city={s for s in feed.DIRECT if s.startswith('citymarket:')}
        self.assertEqual(city,{f'citymarket:citymarket|1|{s}' for s in (1,29,31)})
        self.assertEqual(len(feed.DIRECT)-len(city),32)
        self.assertEqual(len(feed.DIRECT),35)
        self.assertFalse(set(feed.DIRECT)-set(feed.STORES))
        for sid in ('cerberus:ramilevi|1|22','cerberus:ramilevi|1|12','cerberus:ramilevi|1|203',
                    'laib:victory|1|83','laib:victory|1|76','laib:victory|1|92',
                    'laib:mshuk|1|76','laib:mshuk|1|40','laib:mshuk|2|35'):
            self.assertIn(sid,feed.DIRECT)

    def test_late_publications_only_recover_failed_books(self):
        schedule='47 5,12 * * *'
        old={'source':'retailer-shufersal','status':'partial','retainedBranches':[V],'retryBranches':[V]}
        report={'localDate':str(TODAY),'sources':[old,{'source':'api-national','status':'retained'},
                {'source':'catalog-price-ranges','status':'retained'}]}
        self.assertTrue(nightly.collection_due(report,'schedule',str(TODAY),schedule))
        self.assertFalse(nightly.collection_due(dict(report,pendingWeekly=['catalog-price-ranges']),'schedule',str(TODAY),schedule))
        self.assertFalse(nightly.collection_due(report,'schedule','2026-12-14',schedule))
        with patch.object(nightly,'refresh',return_value={'status':'updated','source':old['source']}) as refresh:
            rows,pending=nightly.recover_pricebooks(report,TODAY)
        self.assertEqual(refresh.call_count,1)
        self.assertEqual(refresh.call_args.kwargs['retry_branches'],{V})
        self.assertFalse(pending)
        self.assertEqual(rows[1:],report['sources'][1:])
        self.assertFalse(nightly.collection_due(dict(report,sources=rows),'schedule',str(TODAY),schedule))
        self.assertIn("cron: '"+schedule+"'",(nightly.ROOT/'.github/workflows/nightly-prices.yml').read_text())

    def setUp(self):
        self.enterContext(patch.object(feed,'VALID_BRANCHES',{V,M,R}))

    def test_same_number_three_retailers_independent(self):
        for sid in (V,M,R):
            row=feed.direct_book(sid,publication(sid),EMPTY,{},TODAY)
            self.assertEqual(row['prices'],{CODE:230})
            self.assertEqual(row['asOf'],TODAY.isoformat())

    def test_reject_identity_timestamp_and_invalid_prices(self):
        for item in (publication(M),publication(edi='7290661400001'),publication(sub='002'),
                     publication(day='20261212'),publication(day='20261214'),publication(status='0'),
                     publication(amount='2.345'),publication(amount='0')):
            with self.assertRaises(ValueError):
                feed.direct_book(V,item,EMPTY,{},TODAY)

    def test_internal_codes_cannot_impersonate_public_packages_even_with_a_valid_check_digit(self):
        name,url,data=publication()
        raw=gzip.decompress(data)
        for replacement in [b'<ItemType>0</ItemType>',b'']:
            changed=raw.replace(b'<ItemType>1</ItemType>',replacement)
            with self.assertRaises(ValueError):
                feed.direct_book(V,(name,url,gzip.compress(changed)),EMPTY,{},TODAY)
            extra=changed[changed.index(b'<Item>'):changed.index(b'</Items>')]
            mixed=raw.replace(b'</Items>',extra+b'</Items>')
            with self.assertRaises(ValueError):
                feed.direct_book(V,(name,url,gzip.compress(mixed)),EMPTY,{},TODAY)

    def test_failed_verified_peer_does_not_block_success_or_revive_old_price(self):
        saved={'codes':[CODE],'stores':{V:{'asOf':'2026-12-12','prices':[0,250]}}}
        with patch.object(feed,'publications',return_value={V:publication(sub='002'),M:publication(M)}):
            result={sid:(book,info) for sid,book,info in feed.direct_batch({V,M,R},saved,TODAY,{R},set())}
        self.assertEqual(result[V][1]['status'],'retained')
        self.assertEqual(result[M][0]['prices'][CODE],230)
        self.assertEqual(result[R][1]['status'],'skipped')
        self.assertIsNone(result[R][0])

    def test_retry_carries_only_same_day_success_without_requesting_it_again(self):
        saved={'codes':[CODE],'stores':{V:{'asOf':'2026-12-13','prices':[0,250]},
            M:{'asOf':'2026-12-12','prices':[0,200]}}}
        with patch.object(feed,'publications',return_value={R:publication(R)}) as fetch:
            results={sid:info for sid,book,info in feed.direct_batch({V,M,R},saved,TODAY,set(),{R})}
        self.assertEqual(fetch.call_args.args[1],{R,M})
        self.assertEqual(results[V]['status'],'reused')
        self.assertEqual(results[M]['status'],'retained')
        self.assertEqual(results[R]['status'],'accepted')

    def test_shared_publisher_uses_one_queue_and_separate_branch_results(self):
        with patch.object(feed,'publications',side_effect=[OSError('listing failed'),{M:publication(M)}]) as fetch:
            results=feed.publisher_batch([{V},{M}],EMPTY,TODAY,set(),set())
        self.assertEqual([c.args[1] for c in fetch.call_args_list],[{V},{M}])
        self.assertEqual([(sid,audit['status']) for sid,_,audit in results],[(V,'skipped'),(M,'accepted')])

    def test_retry_failed_publications_when_other_reviews_present(self):
        self.assertTrue(nightly.retry_needed({'source':'retailer-shufersal','status':'partial',
            'reviewCount':2,'retainedBranches':[M],'skippedBranches':[V]}))
        self.assertTrue(nightly.retry_needed({'source':'retailer-shufersal','status':'partial',
            'reviewCount':1,'skippedBranches':[V]}))
