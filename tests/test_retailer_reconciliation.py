import datetime as dt
import gzip
import io
import json
import sys
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path
from xml.etree import ElementTree as ET

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import nightly_price_refresh as nightly
from retailer_reconciliation import parse_items, check_branch, audit_changes, canonical

DAY = dt.date(2026, 12, 12)
SID = 'shufersal:shufersal|2|114'
CODE = '7290000060880'
OTHER = '7290004131074'


def xml(*items):
    root = ET.Element('Root')
    for code, amount, active, weighted in items:
        node = ET.SubElement(root, 'Item')
        for name, value in [('ItemCode',code), ('ItemPrice',amount), ('ItemStatus',active), ('bIsWeighted',weighted)]:
            ET.SubElement(node, name).text = value
    return root


class TestRetailerReconciliation(unittest.TestCase):
    def test_repeated_outlier_does_not_become_a_new_product(self):
        from retailer_reconciliation import reconcile_items
        original = {CODE:100, OTHER:500}
        doc = xml((CODE,'10','1','0'), (OTHER,'5','1','0'))
        prior, blocked = original, {}
        for _ in range(2):
            prior, blocked, report = reconcile_items(doc, prior, blocked)
            self.assertEqual(prior,{OTHER:500})
            self.assertEqual(blocked,{CODE:100})
            self.assertEqual(report['rejected'][CODE],['price_outlier'])
            self.assertNotIn(CODE,report['added'])
        recovered, blocked, report = reconcile_items(xml((CODE,'1.20','1','0'), (OTHER,'5','1','0')), prior, blocked)
        self.assertEqual(recovered[CODE],120)
        self.assertEqual(blocked,{})

    def test_offline_branch_refresh_keeps_history_and_isolates_a_broken_file(self):
        import refresh_retailer_pricebooks as feed
        ids = [SID, 'shufersal:shufersal|2|118']
        def gtin(n):
            body = str(729000000000+n)
            return body+str(-sum(int(c)*(3 if i%2 else 1) for i,c in enumerate(body))%10)
        codes = [gtin(i) for i in range(7)]
        self.assertTrue(all(canonical(c)==c for c in codes))
        old = {'codes':codes[:6], 'stores':{
            ids[0]:{'asOf':'2026-12-10','prices':[0,500,1,500,2,500,3,500,4,500,5,500]},
            ids[1]:{'asOf':'2026-12-10','file':'prior-118.gz','prices':[0,500]}}}
        doc = xml(*[(code,'5.10','1','0') for code in codes if code!=codes[5]])
        for tag, value in [('ChainID','7290027600007'), ('SubChainID','002'), ('StoreID','114')]:
            ET.SubElement(doc,tag).text=value
        def fake_source(url,timeout):
            if url.startswith(feed.DIRECTORY):
                number = url.split('=')[-1]
                return io.BytesIO(('<a href="https://example.org/pricefull/PriceFull7290027600007-002-'
                                  +number+'-20261211-030000.gz">file</a>').encode())
            return io.BytesIO(gzip.compress(ET.tostring(doc) if '-114-' in url else b'<broken>'))
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            path=root/'server/retailer-pricebooks.json'
            path.parent.mkdir()
            path.write_text(json.dumps(old))
            def simulate(cmd, **kwargs):
                with patch.object(sys,'argv',cmd[1:]):
                    feed.main(DAY)
            with patch.object(nightly,'ROOT',root), patch.object(nightly,'HISTORY_ROOT',root/'history'), \
                    patch.object(feed,'ROOT',root), patch.object(feed,'CACHE',root/'cache'), \
                    patch.object(feed,'STORES',['114','118']), patch.object(feed,'urlopen',side_effect=fake_source), \
                    patch.object(nightly.subprocess,'run',side_effect=simulate), patch('builtins.print') as output, \
                    patch.dict(nightly.os.environ,{'PRICE_DIAGNOSTICS':str(root/'audit')}):
                source=next(s for s in nightly.SOURCES if s[3]=='retailer')
                result=nightly.refresh(source,DAY)
            self.assertEqual(result['status'],'partial',output.call_args_list)
            self.assertEqual(result['retainedBranches'],[ids[1]])
            self.assertTrue(nightly.collection_due({'localDate':DAY.isoformat(),'sources':[result]},'schedule',DAY.isoformat()))
            actual=json.loads(path.read_text())
            facts=nightly.observations(actual,'retailer',DAY)
            self.assertEqual(facts[ids[1],codes[0]],(500,dt.date(2026,12,10)))
            self.assertEqual(facts[SID,codes[6]],(510,dt.date(2026,12,11)))
            self.assertNotIn((SID,codes[5]),facts)
            self.assertEqual(actual['stores'][SID]['withheld'],{codes[5]:'2026-12-11'})
            audit=json.loads((root/'audit/retailer-branches.json').read_text())
            self.assertEqual(audit[SID]['missing'],{codes[5]:['absent_or_unparseable']})
            self.assertEqual(audit[ids[1]]['status'],'retained')
            coverage=json.loads((root/'audit/retailer-coverage.json').read_text())
            self.assertEqual(coverage['lostFromAll'],[codes[5]])
            self.assertEqual(coverage['newAcrossFeed'],[codes[6]])
            self.assertEqual(coverage['retainedBranches'],[ids[1]])
            history=[json.loads(gzip.decompress(p.read_bytes()))['sourceData'] for p in (root/'history').rglob('*.json.gz')]
            self.assertIn(old,history)
            self.assertIn(actual,history)

    def test_rejections_are_distinct_from_unmatched_and_relisting(self):
        for value, status, weight, reason in [
            ('1.111','1','0','invalid_price'), ('5','0','0','explicitly_inactive'),
            ('5','1','1','weighted_or_unknown_unit'), ('60','1','0','price_outlier')]:
            prices, audit = parse_items(xml((CODE,value,status,weight)), {CODE:500,OTHER:100})
            self.assertEqual(prices,{})
            self.assertEqual(audit['missing'][CODE], [reason])
            self.assertEqual(audit['missing'][OTHER], ['absent_or_unparseable'])
        prices, audit = parse_items(xml((CODE,'5','1','0'),(CODE,'6','1','0'),('bad','2','1','0')), {CODE:500})
        self.assertEqual(prices,{})
        self.assertEqual(audit['missing'][CODE], ['conflicting_prices'])
        self.assertEqual(audit['unrecognizedRows'],1)
        prices, audit = parse_items(xml(('0'+CODE,'5.10','1','0'), (OTHER,'8','1','0')), {CODE:500})
        self.assertEqual(prices,{CODE:510,OTHER:800})
        self.assertEqual(audit['added'],[OTHER])
        self.assertEqual(audit['missing'],{})

    def test_branch_limits_and_dates_apply_before_new_products_count(self):
        old = {str(i):100 for i in range(10)}
        check_branch(old,dict(list(old.items())[2:]),'2026-12-11',DAY.isoformat(),DAY)
        for prices, stamp in [({},'2026-12-12'),({**dict(list(old.items())[3:]),'99':200},'2026-12-12'),
                              (old,'2026-12-10'),(old,'2026-12-13')]:
            with self.assertRaises(ValueError):
                check_branch(old,prices,'2026-12-11',stamp,DAY)

    def test_only_a_matching_file_audit_allows_an_individual_removal(self):
        old = {(SID,str(i)):(500,DAY) for i in range(10)}
        new = {k:v for k,v in old.items() if k[1]!='9'}
        new[(SID,'100')] = (750,DAY)
        audit = {SID:{'status':'accepted','missing':{'9':['absent_or_unparseable']},'added':['100'],
                      'asOf':DAY.isoformat(),'file':'full.gz','sha256':'a'*64}}
        candidate = {'stores':{SID:{'file':'full.gz','asOf':DAY.isoformat(),'withheld':{'9':DAY.isoformat()},
                                    'reviewBaseline':{'9':500}}}}
        with self.assertRaises(ValueError):
            nightly.validate(old,new,'retailer')
        checked = audit_changes(old,new,candidate,audit)
        for field, wrong in [('reviewBaseline',{'9':501}),('withheld',{'9':DAY.isoformat(),'100':DAY.isoformat()})]:
            with self.subTest(field=field), self.assertRaises(ValueError):
                audit_changes(old,new,{'stores':{SID:{**candidate['stores'][SID],field:wrong}}},audit)
        nightly.validate(old,new,'retailer',retailer_audit=checked)
        for kind in ('national','catalog','produce'):
            with self.assertRaises(ValueError):
                nightly.validate(old,new,kind,retailer_audit=checked)
        for field, wrong in [('missing',{}),('added',[]),('status','retained'),('file','wrong.gz'),('sha256','')]:
            with self.subTest(field=field), self.assertRaises(ValueError):
                audit_changes(old,new,candidate,{SID:{**audit[SID],field:wrong}})
        with self.assertRaises(ValueError):
            audit_changes(old,new,{'stores':{}},audit)

    def test_price_regression_is_rejected_with_exact_identity_diagnostic(self):
        old={('physical',CODE):(200,DAY)}
        new={('physical',CODE):(200,DAY-dt.timedelta(days=1))}
        with tempfile.TemporaryDirectory() as folder:
            dest=Path(folder)/'ranges.json'
            with self.assertRaisesRegex(ValueError,'date regressed'):
                nightly.validate(old,new,'ranges',diagnostics=dest)
            self.assertEqual(json.loads(dest.read_text()),[{'store':'physical','code':CODE,
                'previous':'2026-12-12','candidate':'2026-12-11'}])
