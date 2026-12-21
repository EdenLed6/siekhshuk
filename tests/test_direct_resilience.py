import gzip
import json
import sys
import unittest
from datetime import date
from pathlib import Path
from urllib.error import HTTPError, URLError
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import laib_public as laib
import rami_public as rami
import refresh_retailer_pricebooks as feed

DAY = date(2026, 12, 21)
A, B, C = [f'cerberus:ramilevi|1|{n}' for n in (1, 2, 3)]
CODE = '7290000060880'


def name(n):
    return f'PriceFull7290058140886-001-{n:03}-20261221-121500.gz'


def directory(*names):
    return dict(iTotalDisplayRecords=len(names), aaData=[{'name': n} for n in names])


class DirectResilience(unittest.TestCase):
    def test_unknown_xml_encoding_cannot_erase_accepted_or_reused_peer(self):
        raw = f"""<Root><ChainID>7290058140886</ChainID><SubChainID>001</SubChainID>
        <StoreID>002</StoreID><Items><Item><ItemCode>{CODE}</ItemCode><ItemType>1</ItemType>
        <ItemPrice>3.40</ItemPrice><bIsWeighted>0</bIsWeighted></Item></Items></Root>""".encode()
        bad = b'<?xml version="1.0" encoding="unknown-store-encoding"?>' + raw.replace(b'002', b'001')
        saved = {'codes':[CODE], 'stores':{A:{'asOf':'2026-12-20','prices':[0,280]},
                                          C:{'asOf':str(DAY),'prices':[0,310]}}}
        publications = {A:(name(1), rami.SOURCE, gzip.compress(bad)),
                        B:(name(2), rami.SOURCE, gzip.compress(raw))}
        with patch.object(feed, 'VALID_BRANCHES', {A,B,C}), patch.object(feed,'publications',return_value=publications) as get:
            rows = feed.direct_batch({A,B,C}, saved, DAY, set(), {A,B})
        self.assertEqual(get.call_args.args[1], {A,B})
        self.assertEqual([(sid,info['status'],rec['prices'][CODE]) for sid,rec,info in rows],
                         [(A,'retained',280),(B,'accepted',340),(C,'reused',310)])

    def test_headerless_http_error_preserves_received_files_and_stops(self):
        token = b'<meta name="csrftoken" content="dummy">'
        payload = gzip.compress(b'<Root/>')
        error = HTTPError(rami.ORIGIN,503,'busy',None,None)
        with patch.object(rami,'read',side_effect=[token,token,json.dumps(directory(name(1),name(2),name(3))),
                                                   payload,error]) as read:
            self.assertEqual(set(rami.publications(DAY,{A,B,C})),{A})
            self.assertEqual(read.call_count,5)
        pause = feed.Event()
        sid = 'laib:victory|1|1'
        with patch.object(laib,'_directory',return_value={sid:'test'}), patch.object(laib,'_listing',side_effect=error):
            self.assertEqual(laib.publications(DAY,{sid},pause=pause),{})
        self.assertTrue(pause.is_set())

    def test_identify_unavailable_rami_files_without_asking_for_older_prices(self):
        token = b'<meta name="csrftoken" content="dummy">'
        listing = directory(name(1).replace('20261221','20261220'),name(2)+'.locked')
        with patch.object(rami,'read',side_effect=[token,token,json.dumps(listing)]) as read, patch('builtins.print') as log:
            self.assertEqual(rami.publications(DAY,{A,B,C}),{})
        self.assertEqual(read.call_count,3)
        for reason in ('2026-12-20','locked','missing'):
            self.assertIn(reason,str(log.call_args))

    def test_distinguish_file_listing_timeout_from_branch_directory_timeout(self):
        sid = 'laib:victory|1|1'
        for stage,results in [('branches',[URLError(TimeoutError())]),('files',[[],URLError(TimeoutError())])]:
            with patch.object(laib,'_directory',return_value={sid:'test'}), patch.object(laib,'_listing',side_effect=results) as read, patch('builtins.print') as log:
                self.assertEqual(laib.publications(DAY,{sid}),{})
                self.assertEqual(read.call_count,len(results))
                self.assertIn(stage,str(log.call_args))
