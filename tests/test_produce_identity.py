"""Stable source examples for the chain-local weighed product crosswalk."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import refresh_produce as produce


class ProduceIdentity(unittest.TestCase):
    def test_current_weighed_codes_cannot_cross_chains_or_survive_retirement(self):
        rami, carrefour, keshet = 'cerberus:ramilevi', 'carrefour:carrefour', 'cerberus:keshet'
        def item(chain, code, name='תפוזים', weighted=1):
            return dict(chain=chain, item_code_bare=code, item_name=name, is_weighted=weighted,
                        unit_qty='kg', quantity=1)
        short = item(rami, '00122')
        products = [short, item(rami,'7290000000122'), item(carrefour,'1552'),
                    item(keshet,'1552'), item(keshet,'122','מיץ תפוזים'),
                    item(keshet,'122',weighted=0)]
        def pages(table, params, *args):
            if table == 'prices_products':
                return products if params['q']=='תפוז' else []
            self.assertEqual(table,'prices_market')
            # Even if the market still sends 122, only the current product map can authorize it.
            return [dict(chain=rami, sub_chain_id=1, store_id=39, item_code_bare='122',
                         is_weighted=1, item_status=1, is_current=True, item_price='5.60',
                         as_of=produce.RUN_DATE.isoformat())]
        with tempfile.TemporaryDirectory() as directory, patch.object(produce,'pages',side_effect=pages), \
                patch.object(sys,'argv',['refresh_produce','--cache',directory]):
            root=Path(directory)
            (root/'server').mkdir()
            (root/'dist/data').mkdir(parents=True)
            (root/'dist/data/produce-photo-provenance.json').write_text('{}')
            def collect():
                with patch.object(produce,'ROOT',root):
                    produce.main()
                aliases=json.loads((root/'server/produce-aliases.json').read_bytes())
                stores=json.loads((root/'server/produce-observations.json').read_bytes())['stores']
                return aliases,stores
            aliases,stores=collect()
            self.assertEqual(aliases['produce:orange'],{rami:['122','7290000000122'],carrefour:['1552'],keshet:['1552']})
            self.assertEqual(stores[rami+'|1|39']['produce:orange']['code'],'122')
            products.remove(short)
            aliases,stores=collect()
            self.assertEqual(aliases['produce:orange'][rami],['7290000000122'])
            self.assertEqual(stores,{})
            products.extend([short,item(rami,'122','תפוזים ברשת')])
            aliases,stores=collect()
            for key in ('produce:orange','produce:orange-net'):
                self.assertNotIn('122',aliases[key][rami])
            self.assertEqual(stores,{})
