import base64
import datetime as dt
import json
import os
from pathlib import Path
import sys
import tempfile
import textwrap
import unittest
from unittest.mock import patch, MagicMock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import local_price_backup as backup
import nightly_price_refresh as nightly

NOW = dt.datetime(2026, 12, 21, 1, 17)
DAY = str(NOW.date())
OLD = '2026-12-20'
PARTIAL = dict(localDate=DAY, sources=[dict(status='retained', source='api-national')])
WORKFLOW = (ROOT/'.github/workflows/nightly-prices.yml').read_text(encoding='utf8')


class MissedNightly(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.marker = Path(tmp.name)/'last-request'

    def test_one_dated_request_only_for_missing_day(self):
        with patch.object(backup, 'api') as api:
            for stamp in (DAY, '2026-12-22'):
                backup.request_nightly(dict(localDate=stamp), NOW, self.marker)
            for h, m in ((1, 16), (3, 15), (8, 45)):
                backup.request_nightly(dict(localDate=OLD), NOW.replace(hour=h, minute=m), self.marker)
            api.assert_not_called()
            for _ in range(2):
                backup.request_nightly(dict(localDate=OLD), NOW, self.marker)
            api.assert_called_once_with('/actions/workflows/nightly-prices.yml/dispatches',
                                        dict(ref='main', inputs=dict(missed_day=DAY)))
            self.assertEqual(self.marker.read_text(), DAY)

    def test_denied_request_fails_and_does_not_claim_success(self):
        with patch.object(backup, 'api', side_effect=PermissionError):
            with self.assertRaises(PermissionError):
                backup.request_nightly(dict(localDate=OLD), NOW, self.marker)
        self.assertFalse(self.marker.exists())

    def test_existing_account_dispatch_accepts_no_content(self):
        response = MagicMock(status=204)
        with patch.object(backup, 'git', return_value='password=fixture'), patch.object(backup, 'build_opener') as opener:
            opener.return_value.open.return_value.__enter__.return_value = response
            self.assertIsNone(backup.api('/actions/workflows/nightly-prices.yml/dispatches', dict(ref='main')))
            response.read.assert_not_called()

    def test_active_work_and_pricebook_retries_are_never_started_at_night(self):
        data = dict(content=base64.b64encode(json.dumps(PARTIAL).encode()))
        with patch.object(sys, 'argv', ['backup','--publish','--scheduled']), \
                patch.object(backup, 'local_now', return_value=NOW), \
                patch.object(backup, 'api', return_value=data) as api, \
                patch.object(backup, 'running', side_effect=[True,False]), \
                patch.object(backup, 'request_nightly') as dispatch, patch.object(backup, 'collect') as collect:
            backup.main()
            api.assert_not_called()
            backup.main()
            dispatch.assert_called_once()
            collect.assert_not_called()
        installer = (backup.SCRIPTS/'install-local-backup.ps1').read_text()
        self.assertIn("'01:17'", installer)
        self.assertIn('--publish --scheduled', installer)

    def test_late_midnight_does_not_duplicate_partial_day_but_recovery_still_runs(self):
        self.assertFalse(nightly.collection_due(PARTIAL, 'schedule', DAY, '0 0 * * *'))
        self.assertTrue(nightly.collection_due(PARTIAL, 'schedule', DAY, '15 3 * * *'))
        self.assertTrue(nightly.collection_due(PARTIAL, 'workflow_dispatch', DAY))

    def test_collector_rechecks_target_if_day_changes_after_workflow_gate(self):
        today = str(dt.datetime.now(backup.ZoneInfo('Asia/Jerusalem')).date())
        with patch.object(nightly, 'ROOT', self.marker.parent), patch.object(sys, 'argv',
                ['nightly', '--stage', 'refresh', '--run-id', '1-1', '--recovery']), \
                patch.object(nightly, 'collect_stage', side_effect=InterruptedError) as collect, patch('sys.stderr'):
            with patch.dict(os.environ, MISSED_DAY='2001-01-01'), self.assertRaises(SystemExit):
                nightly.main()
            collect.assert_not_called()
            with patch.dict(os.environ, MISSED_DAY=today), self.assertRaises(InterruptedError):
                nightly.main()
            collect.assert_called_once()
            path = self.marker.parent/'dist/data/price-refresh-status.json'
            path.parent.mkdir(parents=True)
            path.write_text(json.dumps(dict(PARTIAL, localDate=today)))
            with patch.dict(os.environ, MISSED_DAY=today), self.assertRaises(SystemExit):
                nightly.main()
            collect.assert_called_once()

    def test_workflow_rechecks_after_queue_and_keeps_weekly_continuation(self):
        snippet = textwrap.dedent(WORKFLOW.split("python - <<'PY'\n",1)[1].split('\n          PY',1)[0])
        self.assertIn('MISSED_DAY: ${{ inputs.missed_day }}', WORKFLOW)
        self.assertIn('cancel-in-progress: false', WORKFLOW)
        self.assertIn('args+=(--recovery)', WORKFLOW)
        today = str(dt.datetime.now(backup.ZoneInfo('Asia/Jerusalem')).date())
        env = dict(EVENT='workflow_dispatch', SCHEDULE='', WEEKLY_OPTIONS='false', BOOKS_ONLY='false',
                   STAGE='refresh', MISSED_DAY=today, GITHUB_OUTPUT=str(self.marker))
        def gate(stamp, **changes):
            self.marker.write_text('')
            report = dict(PARTIAL, localDate=stamp)
            with patch.dict(os.environ, {**env, **changes}), patch.object(sys, 'path', sys.path.copy()), \
                    patch.object(Path, 'read_text', return_value=json.dumps(report)), patch.object(Path,'exists',return_value=True):
                exec(snippet, {})
            return self.marker.read_text().splitlines()[0]
        self.assertEqual(gate('2001-01-01'), 'collect=true')
        self.assertEqual(gate(today), 'collect=false')
        self.assertEqual(gate('2001-01-01', MISSED_DAY='2001-01-02'), 'collect=false')
        self.assertEqual(gate(today, STAGE='weekly'), 'collect=true')
        self.assertEqual(gate(today, MISSED_DAY=''), 'collect=true')
        for option in ('BOOKS_ONLY','WEEKLY_OPTIONS'):
            with self.assertRaises(SystemExit):
                gate('2001-01-01', **{option:'true'})
