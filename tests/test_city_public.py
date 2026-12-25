from datetime import date
import gzip
import json
import os
import tempfile
import sys
from pathlib import Path
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import city_public as city
import local_book_guard as guard
import refresh_retailer_pricebooks as feed

DAY = date(2026, 12, 20)
SID = 'citymarket:citymarket|1|29'
EMPTY = {'stores': {}, 'codes': []}
NAME = 'PriceFull7290000000003-029-202612200040'
LINK = '/downloadFile/828c0000-1111-2222-3333-444444444444'
ROW = f'''<tr><td>20-12-2026 00:40</td><td>סיטי מרקט עין גנים, עין גנים 65 פתח תקווה</td>
<td>{NAME}</td><td>Prices</td><td>מלא</td><td>870.4</td><td><a href="{LINK}">file</a></td></tr>'''
ITEM = '''<Item><ItemCode>7290000066318</ItemCode><ItemType>1</ItemType>
<BisWeighted>0</BisWeighted><ItemStatus>1</ItemStatus><ItemPrice>9.90</ItemPrice></Item>'''
XML = f'''<Root><ChainId>7290000000003</ChainId><SubChainId>001</SubChainId>
<StoreId>029</StoreId><Items Count="1">{ITEM}</Items></Root>'''


def book(xml=XML, name=NAME, saved=EMPTY):
    publication = name+'.xml.gz', city.directory(DAY), gzip.compress(xml.encode())
    return feed.direct_book(SID, publication, saved, {}, DAY)


class CityPublicTests(unittest.TestCase):
    def test_branch_listing_diagnostics_are_specific_and_never_export_supplier_content(self):
        cases = [
            (ROW.replace('029-', '002-'), 'prefix_not_seen'),
            (ROW.replace('<td>', '<th>'), 'prefix_unparsed'),
            (ROW.replace('20261220', '20261219'), 'invalid_filename_or_date'),
            (ROW.replace('<td>870.4</td>', ''), 'column_count'),
            (ROW.replace('00:40', '00:39'), 'timestamp_mismatch'),
            (ROW.replace('65', 'private-label'), 'label_mismatch'),
            (ROW.replace('Prices', 'Promo'), 'not_full_prices'),
            (ROW.replace(LINK, 'https://example.org/private'), 'invalid_link'),
            (ROW + ROW.replace('828c', '828d'), 'ambiguous_latest'),
        ]
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, PRICE_DIAGNOSTICS=folder,
                                                                  PRICE_BLOCKED_STORES='[]'):
            path = Path(folder) / 'discovery-citymarket.json'
            for html, reason in cases:
                with self.subTest(reason=reason), patch.object(city,'download',return_value=(html.encode(),None)) as fetch:
                    self.assertEqual(city.publications(DAY,{SID}),{})
                    fetch.assert_called_once()
                    text = path.read_text(encoding='utf8')
                    audit = json.loads(text)
                    self.assertNotIn(SID,audit['files'])
                    self.assertEqual(audit['selectionIssues'][SID],reason)
                    self.assertNotIn('private',text)
                    self.assertNotIn(LINK,text)
            city._discover(DAY,ROW)
            audit = json.loads(path.read_bytes())
            self.assertEqual(audit['files'][SID],NAME+'.xml.gz')
            self.assertNotIn(SID,audit['selectionIssues'])

    def test_backoff_applies_to_the_entire_shared_directory(self):
        for code, headers in [(429, {}), (503, {'Retry-After':'60'})]:
            failure=HTTPError(city.BASE,code,'busy',headers,None)
            with patch.object(city,'download',side_effect=[(ROW.encode(),None),failure]) as get:
                self.assertEqual(city.publications(DAY,set(city.BRANCHES)),{})
                self.assertEqual(get.call_count,2)
        with patch.object(city,'download') as get:
            with self.assertRaises(ValueError):
                city.publications(DAY,{'citymarket:citymarket|2|1'})
            get.assert_not_called()

    def test_one_directory_and_isolated_files_with_equal_barcodes(self):
        holon = 'citymarket:citymarket|1|1'
        carmel = 'citymarket:citymarket|1|31'
        ids = {SID,holon,carmel}
        self.assertEqual(set(feed.DIRECT) & ids, ids)
        listing = ROW
        responses = {}
        for number,label in [('001','סיטי מרקט חולון, שנקר 25 חולון'),('031','מתוק בשוק הכרמל בע"מ, דניאל 25 תל אביב')]:
            path = LINK.replace('828c',number+'c')
            listing += ROW.replace('סיטי מרקט עין גנים, עין גנים 65 פתח תקווה', label).replace('029-',number+'-').replace(LINK,path)
            responses[city.BASE+path]=(gzip.compress(XML.replace('029',number).encode()), NAME.replace('029-',number+'-')+'.xml.gz')
        responses[city.directory(DAY)]=(listing.encode(),None)
        def fetch(url,limit):
            if url==city.BASE+LINK:raise TimeoutError
            return responses[url]
        with patch.object(city,'download',side_effect=fetch) as get:
            rows=feed.direct_batch(ids,EMPTY,DAY,set(),set())
        self.assertEqual(get.call_count,4)
        self.assertEqual({s:a['status'] for s,b,a in rows},{SID:'skipped',holon:'accepted',carmel:'accepted'})
        for s,b,a in rows:
            if s!=SID:
                self.assertEqual(b['prices'],{'7290000066318':990})
                guard._official_file(s,b)
        with self.assertRaises(ValueError):
            feed.direct_book(carmel,(NAME.replace('029-','031-')+'.xml.gz',city.directory(DAY),
                                     gzip.compress(XML.encode())),EMPTY,{},DAY)

    def test_retry_does_not_download_successful_or_blocked_branches(self):
        holon = 'citymarket:citymarket|1|1'
        carmel = 'citymarket:citymarket|1|31'
        saved={'stores':{SID:{**book(),'prices':[0,990]}},'codes':['7290000066318']}
        with patch.object(city,'download',return_value=(ROW.encode(),None)) as get:
            rows=feed.direct_batch({SID,holon,carmel},saved,DAY,{holon},{carmel})
        get.assert_called_once()
        self.assertEqual({s:a['status'] for s,b,a in rows},{SID:'reused',holon:'skipped',carmel:'skipped'})

    def test_latest_unique_official_full_file_only(self):
        old = ROW.replace('0040', '0037').replace('00:40', '00:37').replace('828c', '828b')
        self.assertEqual(city.select(ROW+old, DAY), (NAME+'.xml.gz', LINK))
        for row in [ROW.replace('Prices','Promo'), ROW.replace('מלא','חלקי'),
                    ROW.replace('029-', '001-'), ROW.replace('20261220', '20261219'),
                    ROW.replace('7290000000003', '0000000000000'), ROW.replace('00:40','00:41'),
                    ROW.replace('65','99'), ROW.replace(LINK,'//example.org/'),
                    ROW + ROW.replace('828c','828b'), old + ROW.replace(LINK,'/other')]:
            with self.subTest(row=row), self.assertRaises(ValueError):
                city.select(row, DAY)

    def test_current_file_and_backup_require_exact_identity(self):
        self.assertIn(SID, feed.DIRECT)
        result = book()
        self.assertEqual(result['prices'], {'7290000066318':990})
        guard._official_file(SID, result)
        for change in [dict(sourceUrl='https://example.org/'),dict(asOf='2026-12-19'),
                       dict(file=NAME.replace('029-', '031-')+'.xml.gz')]:
            with self.assertRaises(ValueError):
                guard._official_file(SID, {**result, **change})
        with self.assertRaises(ValueError):
            book(name=NAME.replace('0040','0037'), saved={'stores':{SID:result}})

    def test_wrong_xml_or_unverified_packages_never_qualify(self):
        for before, after in [('029','031'), ('001<','000<'), ('7290000000003','0000000000000'),
                              ('Count="1"', 'Count="2"'), ('<ItemType>1','<ItemType>0'),
                              ('<ItemStatus>1','<ItemStatus>0'), ('<BisWeighted>0','<BisWeighted>1'),
                              ('<Item>', '<Item><bIsWeighted>0</bIsWeighted>'),
                              ('<Root>', '<Root><StoreID>031</StoreID>')]:
            with self.subTest(before=before), self.assertRaises(ValueError):
                book(XML.replace(before, after))

    def test_download_name_mismatch_and_failure_are_isolated(self):
        with patch.object(city, 'download', side_effect=[(ROW.encode(), None),
                          (gzip.compress(XML.encode()), NAME+'.xml.gz')]) as get:
            sid, data, audit = feed.direct_batch({SID}, EMPTY, DAY, set(), set())[0]
            self.assertEqual((sid, audit['status'], data['prices']), (SID, 'accepted', {'7290000066318':990}))
            self.assertEqual(get.call_args.args[0], city.BASE + LINK)
            guard._official_file(sid, data)
        with patch.object(city, 'download', side_effect=[(ROW.encode(), None),(b'bytes','wrong.gz')]):
            result = feed.direct_batch({SID}, EMPTY, DAY, set(), set())
            self.assertEqual(result[0][2]['status'],'skipped')
        with patch.object(city, 'download', side_effect=TimeoutError):
            saved={'stores':{SID:{**book(),'prices':[0,990]}},'codes':['7290000066318']}
            self.assertEqual(feed.direct_batch({SID},saved,DAY,set(),set())[0][2]['status'],'retained')
        with patch.object(city, 'download') as get:
            self.assertEqual(feed.direct_batch({SID},EMPTY,DAY,{SID},set())[0][2]['status'],'skipped')
            get.assert_not_called()
