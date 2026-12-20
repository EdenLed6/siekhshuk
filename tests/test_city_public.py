from datetime import date
import gzip
import sys
from pathlib import Path
import unittest
from unittest.mock import patch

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
