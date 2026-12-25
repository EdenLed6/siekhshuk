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
    def test_segula_requires_current_identity_before_leaving_quarantine(self):
        from directory_review import review_directory
        sid = "shufersal:shufersal|8|269"
        directory = json.loads((ROOT/'dist/data/branches.json').read_bytes())
        saved = next(s for s in directory["stores"] if s["id"] == sid)
        others = [s for s in directory["stores"] if s["id"] != sid and not s.get("retainedAsOf")][:6]
        prior = {"asOf": directory["asOf"], "stores": [dict(saved, retainedAsOf=directory["asOf"]), *others]}
        row = dict(saved, address="הרב מסעוד אשר20א", name='יוניברס פ"ת- סגולה', city="פתח תקווה")
        row.pop("retainedAsOf", None)
        fresh = {"stores": [row.copy(), *copy.deepcopy(others)]}
        self.assertEqual(review_directory(prior, fresh), [])
        self.assertNotIn("retainedAsOf", fresh["stores"][0])
        for field, value in (("address", "הרב מסעודאשר20א"), ("address", "הרב מסעוד אשר20ב"), ("name", "סניף אחר"),
                             ("subChainId", "9"), ("city", "עיר אחרת")):
            changed = {"stores": [{**row, field: value}, *copy.deepcopy(others)]}
            with self.subTest(field=field):
                issues = review_directory(prior, changed)
                self.assertEqual(issues[0]["action"], "retained")
                self.assertIn("retainedAsOf", changed["stores"][0])

    def test_reviewed_changes_still_require_exact_current_branch_evidence(self):
        from directory_review import review_directory
        reviewed = {
            YIFAT: ("name", "מתחם יפעת - אבשלום א"),
            "cerberus:paz_bo|1|413": ("name", "פז גולני מצפה טורעאן"),
            "cerberus:paz_bo|1|414": ("name", "נוף הגליל - שאדי חאמ"),
            "shufersal:shufersal|8|129": ("address", "רח' המלאכה 32"),
            "shufersal:shufersal|8|211": ("address", "א.ת חוצות כרמיאל"),
            "shufersal:shufersal|8|269": ("address", "הרב מסעוד אשר20א"),
        }
        directory = json.loads((ROOT/'dist/data/branches.json').read_bytes())
        by_id = {s['id']:s for s in directory['stores']}
        prior = {'asOf':directory['asOf'], 'stores':[dict(by_id[k], retainedAsOf=directory['asOf']) for k in reviewed]}
        rows = copy.deepcopy(prior['stores'])
        for row in rows:
            field, value = reviewed[row['id']]
            row[field] = value
            row.pop('retainedAsOf')
        raw = next(row for row in rows if row['storeId']=='129')
        raw.update(lat=32.284788,lon=34.860205,coordinateSource='https://data.gov.il/he/datasets/moital/iron-branches/f7d9c47e-3414-4524-a187-a0f0e057b08a')
        fresh = {'stores':rows}
        self.assertEqual(review_directory(prior, fresh), [])
        self.assertFalse(any('retainedAsOf' in s for s in fresh['stores']))
        for field, value in [('name','סניף אחר'),('city','עיר אחרת'),('address','כתובת אחרת')]:
            changed = copy.deepcopy(fresh)
            changed['stores'][0][field] = value
            issues = review_directory(prior, changed)
            self.assertEqual(issues,[dict(store=YIFAT,reason='reviewed_'+field+'_changed',action='retained')])
            self.assertIn('retainedAsOf',changed['stores'][0])

    def test_valid_rows_survive_ambiguous_pin_duplicate_and_bad_coordinate(self):
        source = next(s for s in nightly.METADATA if s[0]=='branch-directory')
        rel = source[2][0]
        original = json.loads((ROOT/rel).read_bytes())
        previous = next(s for s in original['stores'] if s['id']==YIFAT)
        verified_date = previous.get('retainedAsOf',original['asOf'])
        incoming = copy.deepcopy(original)
        indexed = {s['id']:s for s in incoming['stores']}
        indexed[YIFAT]['name'] = 'מתחם יפעת -טלי קציר'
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
                self.assertEqual(stores[YIFAT]['name'],'מתחם יפעת - אבשלום א')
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
