import base64
import datetime as dt
import json
import os
from pathlib import Path
import sys
import tempfile
import textwrap
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import local_price_backup as backup
import nightly_price_refresh as nightly

DAY = backup.today().isoformat()
NOW = dt.datetime.fromisoformat(DAY+'T08:45:00')
WORKFLOW = (ROOT/'.github/workflows/nightly-prices.yml').read_text(encoding='utf8')


def interrupted(**changes):
    row = dict(source='catalog-price-ranges', status='partial', aggregateRetained=True,
               verifiedArchivesOn=DAY, completedChains=['one'], missingRequiredChains=['two'],
               newVerifiedExports=5, retryNotBefore=1)
    row.update(changes)
    return dict(runId='123-1', localDate=DAY, pendingWeekly=[], sources=[row])


class WeeklyWatchdog(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.marker = self.root/'last-weekly-request.txt'

    def test_marker_requires_accepted_dispatch_and_is_daily(self):
        with patch.object(backup, 'api', side_effect=PermissionError):
            with self.assertRaises(PermissionError):
                backup.request_weekly(interrupted(), NOW, self.marker)
        self.assertFalse(self.marker.exists())
        with patch.object(backup, 'api') as api:
            self.marker.write_text('2001-01-01')
            for hour in (8,13,19):
                backup.request_weekly(interrupted(), NOW.replace(hour=hour), self.marker)
            api.assert_called_once_with('/actions/workflows/nightly-prices.yml/dispatches',
                                        dict(ref='main',inputs=dict(weekly_day=DAY)))
            self.assertEqual(self.marker.read_text(),DAY)

    def test_guarded_dispatch_does_not_override_supplier_or_publication(self):
        with patch.object(backup,'api') as api:
            for report in (dict(interrupted(),localDate='2001-01-01'),dict(interrupted(),runId=''),
                           dict(interrupted(),weeklyRecoveryDate=DAY),dict(interrupted(),pendingWeekly=['catalog-price-ranges']),
                           interrupted(status='updated'),interrupted(verifiedArchivesOn='2001-01-01'),
                           interrupted(newVerifiedExports=0),interrupted(newVerifiedExports=True),
                           interrupted(retryNotBefore=None),interrupted(retryNotBefore=9999999999),
                           interrupted(completedChains=['one','one']),interrupted(missingRequiredChains=['one']),
                           interrupted(missingRequiredChains='two'),interrupted(aggregateRetained='false'),
                           interrupted(completedChains=[]),interrupted(missingRequiredChains=[])):
                backup.request_weekly(report,NOW,self.marker)
            api.assert_not_called()

    def test_direct_completion_first_and_stale_report_is_rechecked(self):
        report=interrupted()
        report['sources'].append(dict(source='retailer-shufersal',status='partial',retryBranches=['one']))
        def encode(data):
            return dict(content=base64.b64encode(json.dumps(data).encode()))
        def deliver(*args):
            events.append('direct')
        def api(path, payload=None):
            if payload:
                events.append('weekly')
                return
            return encode(fresh if events else report)
        for stale in (True,False):
            events=[]
            fresh=dict(report, weeklyRecoveryDate=DAY) if stale else report
            with patch.object(backup,'SCRIPTS',self.root/'scripts'), patch.object(backup,'running',return_value=False), \
                    patch.object(backup,'api',side_effect=api), patch.object(backup,'local_now',return_value=NOW), \
                    patch.object(backup,'checkout'), patch.object(backup,'read',return_value=report), \
                    patch.object(backup,'collect',return_value=['one']), patch.object(backup,'deliver',side_effect=deliver), \
                    patch.object(sys,'argv',['backup','--scheduled','--publish']):
                backup.main()
            self.assertEqual(events,['direct'] if stale else ['direct','weekly'])

    def test_dry_run_manual_or_running_job_cannot_request_weekly(self):
        data=dict(content=base64.b64encode(json.dumps(interrupted()).encode()))
        for flags,active in ((['--scheduled'],False),(['--publish'],False),(['--scheduled','--publish'],True)):
            with patch.object(sys,'argv',['backup',*flags]),patch.object(backup,'running',return_value=active), \
                    patch.object(backup,'local_now',return_value=NOW),patch.object(backup,'api',return_value=data) as api:
                backup.main()
                self.assertTrue(all(len(c.args)==1 for c in api.call_args_list))

    def test_queued_fallback_rechecks_main_and_preserves_weekly_continuation(self):
        snippet=textwrap.dedent(WORKFLOW.split("python - <<'PY'\n",1)[1].split('\n          PY',1)[0])
        def gate(report, **changes):
            env=dict(EVENT='workflow_dispatch',SCHEDULE='',MISSED_DAY='',WEEKLY_OPTIONS='false',BOOKS_ONLY='false',
                     STAGE='refresh',WEEKLY_DAY=DAY,GITHUB_OUTPUT=str(self.marker))
            env.update(changes)
            self.marker.write_text('')
            with patch.dict(os.environ,env),patch.object(sys,'path',sys.path.copy()), \
                    patch.object(Path,'read_text',return_value=json.dumps(report)),patch.object(Path,'exists',return_value=True):
                exec(snippet,{})
            return self.marker.read_text().splitlines()[0]
        self.assertEqual(gate(interrupted()),'collect=true')
        self.assertEqual(gate(interrupted(),WEEKLY_DAY='2001-01-01'),'collect=false')
        self.assertEqual(gate(interrupted(retryNotBefore=9999999999)),'collect=false')
        previous=dict(interrupted(),weeklyRecoveryDate=DAY,pendingWeekly=['catalog-price-ranges'])
        self.assertEqual(gate(previous),'collect=false')
        self.assertEqual(gate(previous,STAGE='weekly'),'collect=true')
        for flag in ('WEEKLY_OPTIONS','BOOKS_ONLY','MISSED_DAY'):
            with self.assertRaises(SystemExit):
                gate(interrupted(),**{flag:'true'})
        self.assertEqual(WORKFLOW.count('WEEKLY_DAY: ${{ inputs.weekly_day }}'),2)

    def test_collector_only_requests_weekly_for_same_day_eligible_report(self):
        dest=self.root/'dist/data/price-refresh-status.json'
        dest.parent.mkdir(parents=True)
        with patch.object(nightly,'ROOT',self.root),patch.object(sys,'argv',
                ['refresh','--run-id','42-1','--stage','refresh','--recovery']),patch('sys.stderr'), \
                patch.object(nightly,'collect_stage',side_effect=InterruptedError) as collect:
            with patch.dict(os.environ, WEEKLY_DAY=DAY, PRICE_SCHEDULE='', MISSED_DAY=''):
                for report in (interrupted(newVerifiedExports=0),dict(interrupted(),weeklyRecoveryDate=DAY)):
                    dest.write_text(json.dumps(report))
                    with self.assertRaises(SystemExit):
                        nightly.main()
                collect.assert_not_called()
                dest.write_text(json.dumps(interrupted()))
                with self.assertRaises(InterruptedError):
                    nightly.main()
                self.assertTrue(collect.call_args.args[-1])

    def test_one_dispatch_runs_only_weekly_then_suppresses_late_morning_schedule(self):
        previous=interrupted()
        row=previous['sources'][0]
        row.update(history='ranges',produceHistory='api-produce')
        previous['sources'].extend(dict(source=s[0],status='updated',history=s[0])
                                   for s in (*nightly.METADATA,*nightly.SOURCES) if s[0]!=row['source'])
        previous['attemptedAt']=DAY+'T00:00:00Z'
        dest=self.root/'dist/data/price-refresh-status.json'
        dest.parent.mkdir(parents=True)
        (dest.parent/'branches.json').write_text('{"stores":[]}')
        dest.write_text(json.dumps(previous))
        with patch.object(nightly,'ROOT',self.root),patch.object(nightly,'HISTORY_ROOT',self.root), \
                patch.dict(os.environ,WEEKLY_DAY=DAY,PRICE_SCHEDULE='',MISSED_DAY='',PRICE_DIAGNOSTICS=''), \
                patch.object(nightly,'refresh_metadata') as metadata,patch.object(nightly,'refresh',return_value=row.copy()) as collect:
            for stage in ('refresh','weekly'):
                with patch.object(sys,'argv',['refresh','--run-id','42-1','--stage',stage,'--recovery']):
                    nightly.main()
                saved=json.loads(dest.read_text())
                self.assertEqual(saved['weeklyRecoveryDate'],DAY)
                self.assertFalse(nightly.collection_due(saved,'schedule',DAY,nightly.MORNING))
                if stage=='refresh':
                    self.assertEqual(saved['pendingWeekly'],['catalog-price-ranges'])
                    collect.assert_not_called()
            metadata.assert_not_called()
            collect.assert_called_once()
            self.assertEqual(collect.call_args.kwargs['weekly_report']['completedChains'],['one'])
            self.assertEqual(saved['pendingWeekly'],[])
            self.assertFalse(nightly.weekly_fallback_due(saved,DAY))
