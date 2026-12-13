import copy
import json
import os
import shutil
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import nightly_price_refresh as nightly

YIFAT = 'cerberus:paz_bo|1|345'
HADERA = 'shufersal:shufersal|8|297'


class DirectoryReview(unittest.TestCase):
    def test_valid_rows_survive_ambiguous_pin_duplicate_and_bad_coordinate(self):
        source = next(s for s in nightly.METADATA if s[0]=='branch-directory')
        rel = source[2][0]
        original = json.loads((ROOT/rel).read_bytes())
        previous = next(s for s in original['stores'] if s['id']==YIFAT)
        verified_date = previous.get('retainedAsOf',original['asOf'])
        incoming = copy.deepcopy(original)
        indexed = {s['id']:s for s in incoming['stores']}
        indexed[YIFAT]['name'] = 'מתחם יפעת - אבשלום א'
        indexed[HADERA]['address'] = 'ארבע אגודות1'
        example = dict(indexed[YIFAT], id='cerberus:paz_bo|1|998877',storeId='998877',name='בדיקה')
        bad = dict(example,id='cerberus:paz_bo|1|998878',storeId='998878',lat=999,lon=34)
        duplicate = dict(example,id='cerberus:paz_bo|1|998879',storeId='998879')
        incoming['stores'].extend([example,bad,duplicate,dict(duplicate,name='סתירה')])
        execute = subprocess.run
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/rel
            path.parent.mkdir(parents=True)
            (Path(tmp)/'tests').mkdir()
            shutil.copy(ROOT/'tests/store-map.test.mjs',Path(tmp)/'tests')
            for module in (ROOT/'dist').glob('*.mjs'):
                shutil.copy(module,path.parent.parent)
            shutil.copy(ROOT/'dist/data/local-kiosks.json',path.parent)
            path.write_bytes((ROOT/rel).read_bytes())
            def collect(command,**kwargs):
                if command[0]==sys.executable:
                    path.write_text(json.dumps(incoming),encoding='utf8')
                    return
                return execute(command,**kwargs)
            with patch.object(nightly,'ROOT',Path(tmp)), patch.object(nightly.subprocess,'run',collect), \
                    patch.dict(os.environ,PRICE_DIAGNOSTICS=tmp):
                report = nightly.refresh_metadata(source,True)
                self.assertEqual(report['status'],'partial')
                self.assertEqual(report['reviewCount'],3)
                result=json.loads(path.read_bytes())
                stores={s['id']:s for s in result['stores']}
                self.assertEqual(stores[YIFAT]['name'],'מתחם יפעת -טלי קציר')
                self.assertEqual(stores[YIFAT]['retainedAsOf'],verified_date)
                self.assertEqual(stores[HADERA]['reportedAddress'],'ארבע אגודות1')
                self.assertIn(example['id'],stores)
                self.assertNotIn(bad['id'],stores)
                self.assertNotIn(duplicate['id'],stores)
                self.assertEqual(result['coverage']['reported'],len(original['stores'])+1)
                self.assertEqual(result['coverage']['physical'],original['coverage']['physical']+1)
                self.assertEqual(result['coverage']['byChain'][example['chainId']]['reported'],
                                 original['coverage']['byChain'][example['chainId']]['reported']+1)
                issues=json.loads((Path(tmp)/'branch-directory-review.json').read_bytes())
                self.assertEqual({r['store'] for r in issues},{YIFAT,bad['id'],duplicate['id']})
                incoming['asOf']='2026-12-14'
                self.assertEqual(nightly.refresh_metadata(source,True)['status'],'partial')
                result=json.loads(path.read_bytes())
                held=next(s for s in result['stores'] if s['id']==YIFAT)
                self.assertEqual(held['retainedAsOf'],verified_date)
                self.assertEqual(result['asOf'],incoming['asOf'])
                incoming['stores'] = incoming['stores'][:5]
                self.assertEqual(nightly.refresh_metadata(source,True)['status'],'retained')
                self.assertEqual(json.loads(path.read_bytes()),result)
