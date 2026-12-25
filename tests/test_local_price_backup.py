import datetime as dt
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError, URLError

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import local_price_backup as backup

DAY = dt.date(2026,12,13)
BASE, NEW = 'a'*40, 'b'*40
ROW = dict(source='retailer-shufersal', status='partial',retryBranches=['laib:mshuk|3|262'],
           retainedBranches=['laib:mshuk|3|262'],verifiedBranches=['laib:victory|1|1'])
REPORT = dict(localDate=str(DAY),pendingWeekly=[],runId='123-1',sources=[ROW])


class LocalBackup(unittest.TestCase):
    def test_local_city_log_only_forwards_known_branch_and_exact_reason(self):
        prefix='::warning::City Market file unavailable citymarket:citymarket|1|'
        reasons=('prefix_not_seen','prefix_unparsed','invalid_filename_or_date','column_count',
                 'timestamp_mismatch','label_mismatch','not_full_prices','invalid_link','ambiguous_latest')
        allowed=[prefix+sid+' '+reason for sid in ('1','29','31') for reason in reasons]
        blocked=[prefix+'29 prefix_not_seen https://example.org',prefix+'99 prefix_not_seen',
                 prefix+'29 private',prefix+'29',prefix+'29 label_mismatch\x00','unrelated output']
        result=backup.subprocess.CompletedProcess([],0,stdout='\n'.join(allowed+blocked).encode())
        isolated=[p for p in sys.path if Path(p).resolve()!=backup.SCRIPTS]
        with patch.object(sys,'path',isolated.copy()), patch.dict(sys.modules), \
                patch.object(backup.subprocess,'run',return_value=result), patch.object(backup,'read',return_value={}), \
                patch.object(backup,'validate_candidate',return_value=[]) as validate, \
                patch('sys.stdout',new_callable=io.StringIO) as out:
            sys.modules.pop('city_public',None)
            self.assertEqual(backup.collect(Path('work'),DAY,REPORT),[])
            self.assertEqual(sys.path,isolated)
        validate.assert_called_once_with(Path('work'),DAY,REPORT,{},{})
        self.assertEqual(out.getvalue().splitlines(),allowed)

    def verify_delivery(self, replies):
        with patch.object(backup,'running',return_value=False), patch.object(backup,'remote',return_value=BASE), \
                patch.object(backup,'today',return_value=DAY), patch.object(backup,'git',return_value=NEW), \
                patch.object(backup,'api',return_value={'number':1}), patch.object(backup,'checked',return_value=True), \
                patch.object(backup,'publish') as publish, patch.object(backup,'read',return_value=REPORT), \
                patch.object(backup,'build_opener') as opener, patch.object(backup.time,'sleep') as pause:
            self.open=opener.return_value.open
            self.open.side_effect=replies
            self.pause=pause
            try:
                backup.deliver(Path('.'),BASE,DAY,['branch'])
            finally:
                publish.assert_called_once()
                opener.assert_called_with(unittest.mock.ANY)
                self.assertIsInstance(opener.call_args.args[0],backup.NoRedirect)

    def test_live_report_identifies_backup_and_waits_for_exact_evidence(self):
        stale=dict(REPORT,sources=[dict(ROW,retryBranches=[])])
        def site(request,timeout):
            if isinstance(request,str) or not request.get_header('User-agent','').startswith('ChicShuk'):
                raise HTTPError('site',403,'forbidden',{},None)
            self.assertEqual(request.full_url,backup.SITE+'data/price-refresh-status.json?commit='+NEW)
            self.assertFalse(request.has_header('Authorization'))
            return io.BytesIO(json.dumps(stale if self.open.call_count==1 else REPORT).encode())
        self.verify_delivery(site)
        self.assertEqual(self.open.call_count,2)
        self.pause.assert_called_once_with(15)

    def test_live_report_transient_errors_never_republish(self):
        self.verify_delivery([HTTPError('site',503,'busy',{},None),URLError('temporary'),
                              io.BytesIO(json.dumps(REPORT).encode())])
        self.assertEqual(self.open.call_count,3)
        self.assertEqual(self.pause.call_count,2)
        with self.assertRaises(TimeoutError):
            self.verify_delivery([io.BytesIO(b'{}') for _ in range(20)])
        self.assertEqual(self.open.call_count,20)
        self.assertEqual(self.pause.call_count,19)

    def test_live_report_hard_stop_on_denial_redirect_or_cooldown(self):
        for code in (301,401,403,429,503):
            with self.subTest(code=code), self.assertRaisesRegex(RuntimeError,'HTTP '+str(code)):
                self.verify_delivery([HTTPError('site',code,'stop',{'Retry-After':'600'} if code==503 else {},None)])
            self.open.assert_called_once()
            self.pause.assert_not_called()

    def test_only_pending_same_day_report(self):
        self.assertTrue(backup.due(REPORT, DAY))
        for row in (dict(ROW,status='updated'),dict(ROW,retryBranches=[]),dict(ROW,status='retained')):
            self.assertFalse(backup.due(dict(REPORT,sources=[row]), DAY))
        for changes in (dict(localDate='2026-12-12'),dict(pendingWeekly=['catalog-price-ranges']),
                        dict(sources=[]),dict(runId='fake'),dict(sources=[ROW,ROW])):
            self.assertFalse(backup.due(dict(REPORT,**changes), DAY))

    def test_publication_rechecks_day_main_head_and_competing_refresh(self):
        for base,head,day,busy in ((NEW,NEW,DAY,False),(BASE,BASE,DAY,False),
                                  (BASE,NEW,DAY+dt.timedelta(days=1),False),(BASE,NEW,DAY,True)):
            with self.subTest(base=base,head=head,day=day,busy=busy):
                with patch.object(backup,'today',return_value=day),patch.object(backup,'running',return_value=busy), \
                     patch.object(backup,'git') as git,patch.object(backup,'remote',return_value=base), \
                     patch.object(backup,'api',return_value=dict(state='open',base=dict(ref='main'),head=dict(sha=head))):
                    with self.assertRaises(RuntimeError):
                        backup.publish(Path('.'),DAY,BASE,NEW,123)
                    git.assert_not_called()

    def test_failed_checks_and_missing_check_never_merge(self):
        for conclusion in ('failure','skipped','cancelled','timed_out'):
            with patch.object(backup,'api',return_value={'workflow_runs':[
                    dict(head_sha=NEW,event='pull_request',status='completed',conclusion=conclusion,id=1)]}):
                with self.assertRaises(RuntimeError):
                    backup.checked(NEW)
        with patch.object(backup,'api',return_value={'workflow_runs':[]}):
            self.assertFalse(backup.checked(NEW))
        with patch.object(backup,'api',side_effect=[{'workflow_runs':[
                dict(head_sha=NEW,event='pull_request',status='completed',conclusion='success',id=1)]},{'jobs':[]}]):
            with self.assertRaises(RuntimeError):
                backup.checked(NEW)

    def test_publication_only_fast_forwards_checked_commit(self):
        with patch.object(backup,'today',return_value=DAY),patch.object(backup,'running',return_value=False), \
             patch.object(backup,'remote',return_value=BASE),patch.object(backup,'git') as git, \
             patch.object(backup,'api',return_value=dict(state='open',base=dict(ref='main'),head=dict(sha=NEW))):
            backup.publish(Path('.'),DAY,BASE,NEW,123)
            git.assert_called_once_with(Path('.'),'push','origin',NEW+':refs/heads/main')

    def test_exact_data_paths(self):
        files={backup.REPORT,backup.BOOKS,'price-history/physical-shufersal/'+'b'*64+'.json.gz'}
        backup.check_paths(files)
        for extra in ('scripts/run.py','dist/server/index.js','price-history/other/a.json.gz','.github/workflows/ci.yml'):
            with self.assertRaises(ValueError):backup.check_paths(files|{extra})
        with self.assertRaises(ValueError):backup.check_paths({backup.REPORT})

    def test_real_remote_refuses_racing_update_after_last_read(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            git=backup.git
            git(root,'init','--bare','-q','-b','main','remote.git')
            git(root,'init','-q','-b','main','work')
            work=root/'work'
            git(work,'remote','add','origin',str(root/'remote.git'))
            git(work,'config','user.email','test@localhost')
            git(work,'config','user.name','test')
            git(work,'commit','--allow-empty','-qm','base')
            base=git(work,'rev-parse','HEAD')
            git(work,'push','origin','main')
            tree=git(work,'write-tree')
            candidate=git(work,'commit-tree',tree,'-p',base,'-m','verified')
            other=git(work,'commit-tree',tree,'-p',base,'-m','concurrent')
            def race(directory):
                tip=backup.git(directory,'ls-remote','origin','refs/heads/main').split()[0]
                git(directory,'push','origin',other+':refs/heads/main')
                return tip
            with patch.object(backup,'today',return_value=DAY),patch.object(backup,'running',return_value=False), \
                 patch.object(backup,'remote',side_effect=race),patch.object(backup,'api',return_value=dict(
                     state='open',base=dict(ref='main'),head=dict(sha=candidate))):
                with self.assertRaisesRegex(RuntimeError,'Git failed: push'):
                    backup.publish(work,DAY,base,candidate,123)
            self.assertEqual(backup.remote(work),other)

    def test_install_is_limited_and_skips_overlapping_instances(self):
        script=(backup.SCRIPTS/'install-local-backup.ps1').read_text()
        self.assertIn('-LogonType Interactive -RunLevel Limited',script)
        self.assertIn('-MultipleInstances IgnoreNew',script)
        self.assertIn('-RunOnlyIfNetworkAvailable',script)
        self.assertNotIn('-ExecutionPolicy',script)
        self.assertIn("'08:45','13:35','19:35'",script)
        self.assertNotIn('-Password',script)
