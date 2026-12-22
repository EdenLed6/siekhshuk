import copy
import datetime as dt
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from local_book_guard import feed, nightly, validate

TODAY = dt.date(2026, 12, 13)
CURRENT = str(TODAY)
OLD = "2026-12-12"
R = "cerberus:ramilevi|1|22"
V = "laib:victory|1|1"
M = "laib:mshuk|3|262"
S = "shufersal:shufersal|2|229"
A, B = "7290000060880", "7290004131074"


def book(sid, date, index):
    edi = {R:"7290058140886", M:"7290661400001", V:"7290696200003", S:"7290027600007"}[sid]
    _, sub, number = sid.split('|')
    name = f'PriceFull{edi}-{int(sub):03}-{int(number):03}-{date.replace("-", "")}-120000.gz'
    url = f'https://laibcatalog.co.il/webapi/{edi}/{name}'
    if sid == R:
        url = 'https://www.rami-levy.co.il/he/price-transparency'
    if sid == S:
        url = 'https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=2&storeId=229'
    return dict(file=name, asOf=date, sourceUrl=url, prices=[index,690], withheld={}, reviewBaseline={})


def accepted(row, added):
    return dict(status='accepted', file=row['file'], asOf=row['asOf'], sha256='a'*64,
                added=added, missing={}, rejected={})


class LocalBookGuard(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.object(feed, 'VALID_BRANCHES', {V, M, R, S}))
        direct = dict(source='retailer-shufersal', status='partial', verifiedBranches=[R,S],
                      retainedBranches=[M], skippedBranches=[V], retryBranches=[M,V],
                      stores=3, observations=3, latestPublication=CURRENT, oldestPublication=OLD)
        self.before = dict(runId='42-1', stage='weekly', fullRefresh=True, pendingWeekly=[],
                           attemptedAt='2026-12-13T05:00:00+00:00', localDate=CURRENT,
                           sources=[direct, dict(source='api-national',status='partial')])
        self.after = copy.deepcopy(self.before)
        self.after.update(stage='refresh', verification='direct-retailer-only')
        self.report = self.after['sources'][0]
        self.report.update(verifiedBranches=[V,R,S], skippedBranches=[], retryBranches=[M],
                           observations=4, stores=4)
        self.old = dict(codes=[B], stores={R:book(R,CURRENT,0), M:book(M,OLD,0), S:book(S,OLD,0)})
        self.new = dict(codes=[A,B], stores={R:book(R,CURRENT,1), M:book(M,OLD,1), S:book(S,OLD,1),
                                            V:book(V,CURRENT,0)})
        self.audit = {R:dict(status='reused'), M:dict(status='retained'),
                      S:accepted(self.new['stores'][S],[]), V:accepted(self.new['stores'][V],[A])}

    def check(self, blocked=()):
        return validate(self.before,self.after,self.old,self.new,TODAY,self.audit,set(blocked))

    def test_global_reindex_preserves_other_books_and_existing_shufersal_date(self):
        self.assertEqual(self.check(), {V})

    def test_targeted_recovery_does_not_fetch_a_verified_earlier_shufersal_publication(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        (root/'dist/data').mkdir(parents=True)
        (root/'server').mkdir()
        (root/'dist/data/branches.json').write_text(json.dumps({'stores':[{'id':s} for s in (S,R,M,V)]}))
        self.old['stores'][S]['withheld'] = {A:OLD}
        path = root/'server/retailer-pricebooks.json'
        path.write_text(json.dumps(self.old))
        self.enterContext(patch.object(nightly, 'ROOT', root))
        self.enterContext(patch.object(nightly, 'HISTORY_ROOT', root/'history'))
        self.enterContext(patch.object(feed, 'ROOT', root))
        self.enterContext(patch.object(feed, 'CACHE', root/'cache'))
        self.enterContext(patch.object(feed, 'STORES', ['229',R,M,V]))
        self.enterContext(patch.dict(os.environ, PRICE_BOOK_AUDIT=str(root), PRICE_DIAGNOSTICS='',
                                     PRICE_BLOCKED_STORES='[]'))
        self.before['sources'][0]['history'] = nightly.archive_snapshot(self.old,'retailer',TODAY)
        def collector(cmd,*args):
            with patch.object(sys,'argv',cmd[1:]):
                feed.main(TODAY)
        def direct(sid,publication,saved,audit,today):
            self.assertEqual(sid,V)
            audit.update(self.audit[V])
            return {**self.new['stores'][V], 'prices':{A:690}}
        with patch.object(nightly,'run_collector',side_effect=collector), \
                patch.object(feed,'one',side_effect=TimeoutError) as shufersal, \
                patch.object(feed,'publications',side_effect=lambda day,ids,**kw:{V:1} if V in ids else {}), \
                patch.object(feed,'direct_book',side_effect=direct):
            self.after['sources'],_ = nightly.recover_pricebooks(self.before,TODAY)
        self.audit=json.loads((root/'retailer-branches.json').read_bytes())
        self.new=json.loads(path.read_bytes())
        self.assertEqual(self.check(),{V})
        shufersal.assert_not_called()
        self.assertEqual(self.audit[S]['status'],'reused')
        self.assertEqual(self.new['stores'][S],{**self.old['stores'][S],'prices':[1,690]})

    def test_earlier_shufersal_reuse_rejects_changed_or_unverified_evidence(self):
        self.audit[S]={'status':'reused'}
        self.assertEqual(self.check(),{V})
        for field,value in [('prices',[1,691]),('asOf',CURRENT),('withheld',{A:OLD}),
                            ('reviewBaseline',{A:700}),('file','wrong'),('sourceUrl','https://other.invalid')]:
            with self.subTest(field=field),patch.dict(self.new['stores'][S],{field:value}):
                with self.assertRaises(ValueError):
                    self.check()
        with patch.dict(self.before['sources'][0],verifiedBranches=[R],retainedBranches=[S,M],retryBranches=[S,M,V]):
            with self.assertRaises(ValueError):
                self.check()

    def test_prior_publication_requires_same_day_report_and_matching_branch_evidence(self):
        root=Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(nightly,'HISTORY_ROOT',root))
        row=self.before['sources'][0]
        history=row['history']=nightly.archive_snapshot(self.old,'retailer',TODAY)
        def peers(blocked=frozenset(),retry=frozenset([V,M])):
            return nightly.verified_shufersal_peers(self.before,self.old,history,TODAY,blocked,retry)
        self.assertEqual(peers(),{S})
        self.assertFalse(peers(blocked={S}))
        self.assertFalse(peers(retry={V,M,S}))
        with patch.dict(self.before,localDate=OLD):
            self.assertFalse(peers())
        with patch.dict(self.before,pendingWeekly=['catalog-price-ranges']):
            self.assertFalse(peers())
        for change in [dict(history='other'),dict(status='retained'),dict(verifiedBranches=[R]),
                       dict(retryBranches=[V,M,S]),dict(skippedBranches=[V,S])]:
            with self.subTest(change=change),patch.dict(row,change):
                self.assertFalse(peers())
        with patch.dict(self.old['stores'][S],withheld={A:OLD}):
            self.assertFalse(peers())
        with patch.object(feed,'one',side_effect=TimeoutError) as fetch:
            _,_,audit=feed.safe('229',self.old,TODAY,{S},{S})
            self.assertEqual(audit['status'],'retained')
            fetch.assert_called_once()

    def test_no_new_publication(self):
        self.report.update(verifiedBranches=[R,S], skippedBranches=[V], retryBranches=[M,V],
                           observations=3, stores=3)
        self.new = self.old
        self.audit[V] = dict(status='skipped')
        self.assertEqual(self.check(), set())

    def test_previously_unavailable_current_book_can_be_verified(self):
        self.new['stores'][M] = book(M,CURRENT,1)
        self.audit[M] = accepted(self.new['stores'][M],[])
        self.report.update(verifiedBranches=[R,S,M,V], retainedBranches=[],retryBranches=[],
                           status='updated')
        self.assertEqual(self.check(), {M,V})

    def test_recovering_a_branch_cannot_drop_an_existing_withdrawal(self):
        self.old['stores'][M]['withheld'] = {A:OLD}
        self.new['stores'][M] = book(M,CURRENT,1)
        self.audit[M] = accepted(self.new['stores'][M],[])
        self.report.update(verifiedBranches=[R,S,M,V], retainedBranches=[],retryBranches=[],
                           status='updated')
        with self.assertRaises(ValueError):
            self.check()
        self.new['stores'][M]['withheld'] = {A:CURRENT}
        self.assertEqual(self.check(), {M,V})

    def test_unconfirmed_shufersal_book_cannot_modify_a_price(self):
        self.new['stores'][S]['prices'][1] = 680
        with self.assertRaises(ValueError):
            self.check()

    def test_mixed_run_or_changed_source(self):
        for key, value in [('runId','43-1'),('attemptedAt','later'),('localDate',OLD),
                           ('pendingWeekly',['catalog-price-ranges']), ('verification',None), ('stage','weekly')]:
            with self.subTest(key=key):
                prior = self.after[key]
                self.after[key] = value
                with self.assertRaises(ValueError):
                    self.check()
                self.after[key] = prior
        self.after['sources'][1]['status'] = 'updated'
        with self.assertRaises(ValueError):
            self.check()

    def test_incomplete_or_stale_baseline(self):
        for key, value in [('pendingWeekly',['catalog-price-ranges']),('localDate',OLD)]:
            prior = self.before[key]
            self.before[key] = value
            with self.assertRaises(ValueError):
                self.check()
            self.before[key] = prior

    def test_reused_or_held_book_mutation(self):
        for sid in [R, M, S]:
            for key, value in [('prices',[1,695]), ('prices',[0,690]), ('withheld',{A:OLD}), ('file','changed')]:
                with self.subTest(sid=sid, key=key):
                    row = self.new['stores'][sid]
                    saved = row[key]
                    row[key] = value
                    with self.assertRaises(ValueError):
                        self.check()
                    row[key] = saved

    def test_failed_or_blocked_store_cannot_become_active(self):
        with self.assertRaises(ValueError):
            self.check({V})
        self.report.update(retainedBranches=[], verifiedBranches=[R,M,S,V])
        with self.assertRaises(ValueError):
            self.check()

    def test_previously_verified_branch_cannot_disappear(self):
        self.report.update(retainedBranches=[R,M],retryBranches=[R,M],verifiedBranches=[V,S])
        self.audit[R]['status']='retained'
        with self.assertRaises(ValueError):
            self.check()

    def test_fresh_audit_required(self):
        for key, value in [('sha256','bad'), ('file','bad'), ('status','reused'), ('added',[])]:
            prior = self.audit[V][key]
            self.audit[V][key] = value
            with self.assertRaises(ValueError):
                self.check()
            self.audit[V][key] = prior
        self.new['stores'][V] = book(V,OLD,0)
        self.audit[V] = accepted(self.new['stores'][V],[A])
        with self.assertRaises(ValueError):
            self.check()

    def test_wrong_branch_file_or_source(self):
        row=self.new['stores'][V]
        row['sourceUrl']='https://other.invalid/file'
        with self.assertRaises(ValueError):
            self.check()
        row.update(book(V,CURRENT,0))
        row['file']=row['file'].replace('-001-001-','-001-002-')
        row['sourceUrl']='https://laibcatalog.co.il/webapi/7290696200003/'+row['file']
        self.audit[V]=accepted(row,[A])
        with self.assertRaises(ValueError):
            self.check()
