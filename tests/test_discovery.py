"""Directory matches are diagnostics. Only the requested files can be downloaded."""
from datetime import date
import gzip
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import city_public as city
import laib_public as laib
import rami_public as rami

DAY = date(2026, 12, 20)


class Discovery(unittest.TestCase):
    def setUp(self):
        self.path = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.dict(os.environ, PRICE_DIAGNOSTICS=str(self.path), PRICE_BLOCKED_STORES='[]'))
        for module in (rami, city, laib):
            self.enterContext(patch.object(module, '__file__', str(self.path/'scripts'/'provider.py')))

    def directory(self, chain):
        stores = [dict(id=f'{chain}|1|{n}', status='physical', name=f'Shop{n}') for n in range(1,10)]
        stores[2]['status'] = 'online'
        stores[3]['retainedAsOf'] = str(DAY)
        os.environ['PRICE_BLOCKED_STORES'] = json.dumps([stores[4]['id']])
        if chain == 'citymarket:citymarket':
            stores[0]['name'] = city.BRANCHES[stores[0]['id']]
            stores.append(dict(stores[5], id=f'{chain}|2|6'))
        path = self.path/'dist/data/branches.json'
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_text(json.dumps({'stores':stores}))
        return stores[0]['id'],stores[1]['id']

    def check(self, chain, expected):
        path = self.path / ('discovery-'+chain.split(':')[1]+'.json')
        self.assertEqual(json.loads(path.read_bytes()),dict(chain=chain,date=str(DAY),files=expected))

    def test_city_unique_label_and_number_without_subchain_guessing(self):
        chain = 'citymarket:citymarket'
        one,two = self.directory(chain)
        def name(n):
            return f'PriceFull7290000000003-{n:03}-202612200040'
        def row(n):
            label = city.BRANCHES[one] if n == 1 else f'Shop{n}'
            return f'''<tr><td>20-12-2026 00:40</td><td>{label}</td><td>{name(n)}</td><td>Prices</td>
                <td>מלא</td><td>120</td><td><a href="/downloadFile/aaaa{n:04}-bbbb-cccc-dddd-eeeeeeeeeeee">file</a></td></tr>'''
        html = ''.join(row(n) for n in range(1,7))+row(7).replace('Shop7','Elsewhere')+row(8).replace('מלא','חלקי')
        html += row(9)+row(9).replace('aaaa','bbbb')
        with patch.object(city,'download',side_effect=[(html.encode(),None),(b'bytes',name(1)+'.xml.gz')]) as get:
            self.assertEqual(set(city.publications(DAY,{one})),{one})
            self.assertEqual(get.call_count,2)
        self.check(chain,{one:name(1)+'.xml.gz',two:name(2)+'.xml.gz'})

    def test_rami_locked_duplicate_legacy_and_stale_names_are_not_matches(self):
        chain = 'cerberus:ramilevi'
        one,two = self.directory(chain)
        def name(n):
            return f'PriceFull7290058140886-001-{n:03}-20261220-051500.gz'
        names = [name(n) for n in range(1,9)] + [name(6), name(7).replace('051500','121500')+'.locked',
            'PriceFull7290058140886-008-202612201215.gz',name(9).replace('20261220','20261219')]
        data = dict(iTotalDisplayRecords=len(names),aaData=[dict(name=n) for n in names])
        with patch.object(rami,'token',return_value='example'), patch.object(rami,'read',
                side_effect=[b'',b'',json.dumps(data).encode(),gzip.compress(b'test')]) as get:
            self.assertEqual(set(rami.publications(DAY,{one})),{one})
            self.assertEqual(get.call_count,4)
        self.check(chain,{one:name(1),two:name(2)})

    def test_laib_only_one_pair_of_listings_per_chain(self):
        for chain,edi in laib.EDI.items():
            one,two = self.directory(chain)
            def name(n):
                return f'PriceFull{edi}-001-{n:03}-20261220-121500.gz'
            branches = [dict(number=n,name=f'Shop{n}') for n in range(1,8)]
            branches.append(branches[-1])
            files = [dict(branchNumber=n,fileType='pricefull',fileDate='2026-12-20 12:15:00',
                          fileName=name(n)) for n in range(1,8)]
            files[5]['fileName'] = name(6).replace('-001-','-002-')
            with patch.object(laib,'_listing',side_effect=[branches,files]) as listing, patch.object(
                    laib,'_read',return_value=gzip.compress(b'test')) as get:
                self.assertEqual(set(laib.publications(DAY,{one})),{one})
                self.assertEqual(listing.call_count,2)
                get.assert_called_once()
            self.check(chain,{one:name(1),two:name(2)})
