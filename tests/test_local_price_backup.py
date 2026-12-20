import datetime as dt
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import local_price_backup as backup

DAY = dt.date(2026,12,13)
BASE, NEW = 'a'*40, 'b'*40
ROW = dict(source='retailer-shufersal', status='partial',retryBranches=['laib:mshuk|3|262'],
           retainedBranches=['laib:mshuk|3|262'],verifiedBranches=['laib:victory|1|1'])
REPORT = dict(localDate=str(DAY),pendingWeekly=[],runId='123-1',sources=[ROW])


class LocalBackup(unittest.TestCase):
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
