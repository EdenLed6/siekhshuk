import datetime as dt
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import nightly_price_refresh as nightly
from price_row_review import review_price_rows

DAY = dt.date(2026, 12, 14)
OLD = '2026-12-13'
ERROR = 'transport_http_500'


class Recovery(unittest.TestCase):
    def test_partial_resume_requires_same_day_progress_and_elapsed_cooldown(self):
        previous,row=self.interrupted_report(DAY)
        row.update(retryNotBefore=1,newVerifiedExports=0)
        self.assertFalse(nightly.weekly_recovery_due(previous,str(DAY)))
        row.update(status="partial",aggregateRetained=True,verifiedArchivesOn=str(DAY),
                   completedChains=["one"],missingRequiredChains=["two"],retryNotBefore=1,newVerifiedExports=2)
        def due():
            return nightly.collection_due(previous,"schedule",str(DAY),nightly.MORNING)
        self.assertTrue(due())
        for key,value in [("verifiedArchivesOn",OLD),("newVerifiedExports",0),("newVerifiedExports",True),
                          ("retryNotBefore",9999999999),("retryNotBefore",None),("status","updated"),
                          ("completedChains",[]),("missingRequiredChains",[])]:
            with self.subTest(key=key),patch.dict(row,{key:value}):
                self.assertFalse(due())
        with patch.dict(previous,weeklyRecoveryDate=str(DAY)):
            self.assertFalse(due())
        with patch.dict(previous,pendingWeekly=["catalog-price-ranges"]):
            self.assertFalse(due())
        for cron in nightly.BOOK_SCHEDULES:
            self.assertFalse(nightly.collection_due(previous,"schedule",str(DAY),cron))

    def interrupted_report(self, day):
        sources=[dict(source=s[0],status="updated",history=s[0]) for s in (*nightly.METADATA,*nightly.SOURCES)]
        row=next(s for s in sources if s["source"]=="catalog-price-ranges")
        row.update(status="retained",produceHistory="api-produce")
        return dict(localDate=str(day),attemptedAt=f"{day}T03:00:00+00:00",pendingWeekly=[],sources=sources),row

    def test_backoff_resume_respects_unexpired_provider_wait(self):
        previous,row=self.interrupted_report(DAY)
        row.update(retryNotBefore=9999999999)
        with self.assertRaisesRegex(ValueError,"cooldown"):
            nightly.collect_stage(previous,DAY,"refresh","42-1",resume_weekly=True)

    def test_backoff_morning_recovery_once_without_daily_requests(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            dest=root/"dist/data/price-refresh-status.json"
            dest.parent.mkdir(parents=True)
            (dest.parent/"branches.json").write_text('{"stores":[]}')
            day=str(dt.datetime.now(nightly.ZoneInfo("Asia/Jerusalem")).date())
            previous,row=self.interrupted_report(day)
            row.update(retryNotBefore=1)
            cron="37 6 * * *"
            def due(report):
                return nightly.collection_due(report,"schedule",day,cron)
            self.assertTrue(due(previous))
            self.assertFalse(due(dict(previous,weeklyRecoveryDate=day)))
            self.assertFalse(due(dict(previous,pendingWeekly=[row["source"]])))
            for extra in [dict(status="updated"),dict(aggregateRetained=True),dict(retryNotBefore=9999999999),
                          dict(retryNotBefore=True),dict(retryNotBefore=None)]:
                self.assertFalse(due(dict(previous,sources=[dict(row,**extra)])))
            dest.write_text(json.dumps(previous))
            with patch.object(nightly,"ROOT",root),patch.object(nightly,"HISTORY_ROOT",root), \
                    patch.dict(nightly.os.environ,PRICE_SCHEDULE=cron,PRICE_DIAGNOSTICS="",MISSED_DAY=""), \
                    patch.object(nightly,"refresh",return_value=row.copy()) as run,patch.object(nightly,"refresh_metadata") as meta:
                for stage in ("refresh","weekly"):
                    with patch.object(sys,"argv",["refresh","--run-id","42-1","--stage",stage,"--recovery"]):
                        nightly.main()
                    report=json.loads(dest.read_bytes())
                    self.assertEqual(report["attemptedAt"],previous["attemptedAt"])
                    self.assertFalse(due(report))
                    if stage=="refresh":
                        self.assertEqual(report["pendingWeekly"],["catalog-price-ranges"])
                        run.assert_not_called()
                meta.assert_not_called()
                run.assert_called_once()
                self.assertEqual(run.call_args.args[0][3],"ranges")
                self.assertEqual(report["pendingWeekly"],[])

    def test_morning_fallback_only_fills_a_missing_daily_report(self):
        cron = '37 6 * * *'
        def fallback(report):
            return nightly.collection_due(report, 'schedule', str(DAY), cron)
        report = dict(localDate=str(DAY), sources=[dict(source='api-national', status='retained')])
        self.assertTrue(fallback({}))
        self.assertTrue(fallback(dict(report, localDate=OLD)))
        self.assertTrue(fallback(dict(report, sources=[])))
        self.assertFalse(fallback(report))
        self.assertFalse(fallback(dict(report, pendingWeekly=['catalog-price-ranges'])))
        self.assertFalse(fallback(dict(report, sources=[dict(status='updated')])))
        self.assertTrue(nightly.collection_due(report, 'schedule', str(DAY), '15 3 * * *'))
        self.assertFalse(nightly.collection_due(report, 'push', str(DAY)))
        self.assertTrue(nightly.collection_due(report, 'workflow_dispatch', str(DAY)))
        workflow = (ROOT/'.github/workflows/nightly-prices.yml').read_text(encoding='utf-8')
        self.assertIn(f"cron: '{cron}'", workflow)
        self.assertIn('github.event.schedule', workflow)
        self.assertIn('collection_due(previous, os.environ["EVENT"], today, os.environ["SCHEDULE"])', workflow)

    def test_isolated_weekly_export_has_a_long_first_pass_and_bounded_resume(self):
        budget = nightly.SPLIT_LIMITS["catalog-price-ranges"]
        self.assertLessEqual(budget, (150 - 20) * 60)
        with tempfile.TemporaryDirectory() as cache:
            Path(cache, "a.csv.gz").touch()
            with patch.object(nightly.subprocess, "run", side_effect=[subprocess.TimeoutExpired("fetch", 6600), None]) as run:
                nightly.run_collector(["fetch"], "ranges", cache, budget, {})
        self.assertEqual([c.kwargs["timeout"] for c in run.call_args_list], [6600, 1200])
        self.assertEqual(sum(c.kwargs["timeout"] for c in run.call_args_list), budget)
        self.assertEqual(run.call_args_list[0].kwargs["env"]["PRICE_RANGE_OPTIONAL_SECONDS"], "6000")

    def test_only_failed_barcode_restored_with_its_own_date_and_index(self):
        old = dict(codes=['2','1'], dates=[OLD], sourceUrl='https://feed',
                   stores={str(i):[1,100,0,0,120,0] for i in range(6)})
        new = dict(codes=['1','2'], dates=[str(DAY)], sourceUrl='https://feed',
                   stores={str(i):[0,200,0,1,210,0] for i in range(5)})
        new['stores']['5'] = [0,200,0]
        old['stores']['5'].extend([2,90,0])
        old['codes'].append('3')
        new['codes'].append('3')
        issues = review_price_rows(old,new,'national',DAY,failed_books={'3':ERROR})
        rows = nightly.observations(new,'national',DAY)
        self.assertEqual(rows['5','3'],(90,dt.date.fromisoformat(OLD)))
        self.assertNotIn(('5','2'),rows)
        self.assertEqual(rows['5','1'],(200,DAY))
        self.assertEqual(issues[0]['reason'],ERROR)
        with self.assertRaises(ValueError):
            review_price_rows(old,dict(new,sourceUrl='https://other'),'national',DAY,failed_books={'3':ERROR})

    def test_retention_cannot_fake_coverage(self):
        old = dict(codes=['1','2'], dates=[OLD], sourceUrl='https://feed', stores={'a':[0,111,0,1,112,0],'b':[0,110,0]})
        new = dict(codes=['2','1'], dates=[str(DAY)], sourceUrl='https://feed', stores={'a':[0,201,0]})
        with self.assertRaisesRegex(ValueError,'Insufficient valid'):
            review_price_rows(old,new,'national',DAY,failed_books={'1':ERROR})

    def test_produce_retention_checks_exact_chain_alias_and_window(self):
        row = dict(agorot=400,code='123',date=OLD,sourceUrl='https://example.org/price')
        key='produce:banana'
        old = {'stores':{f'{i}|1|1':{key:row} for i in range(7)}}
        for start,alias,keep in [(OLD,'123',True),(str(DAY),'123',False),(OLD,'456',False)]:
            new = {'stores':{f'{i}|1|1':{key:dict(row,date=str(DAY),agorot=900)} for i in range(7)},
                   'freshness':{'from':start,'through':str(DAY)}}
            aliases={key:{str(i):['123' if i else alias] for i in range(7)}}
            issues=review_price_rows(old,new,'produce',DAY,produce_aliases=aliases,failed_books={'0|'+key:ERROR})
            self.assertEqual(new['stores']['0|1|1'].get(key),row if keep else None)
            self.assertEqual(new['stores']['1|1|1'][key]['agorot'],900)
            self.assertEqual(issues[0]['reason'],ERROR)

    def test_recovery_is_targeted_and_weekly_failure_crosses_midnight(self):
        report=dict(localDate=OLD,fullRefresh=True,sources=[
            dict(source='api-national',status='partial',reviewCount=1,reviewsByReason={ERROR:1}),
            dict(source='api-online',status='updated'),
            dict(source='catalog-price-ranges',status='retained')])
        self.assertTrue(nightly.retry_needed(report['sources'][0]))
        self.assertEqual(nightly.weekly_due(report,DAY),{'catalog-price-ranges'})
        self.assertFalse(nightly.weekly_due(report,dt.date.fromisoformat(OLD)))
        self.assertFalse(nightly.retry_needed(dict(status='partial',reviewCount=2)))
        self.assertTrue(nightly.collection_due(report,'schedule',OLD))
        self.assertFalse(nightly.collection_due(report,'push',OLD))
        self.assertTrue(nightly.collection_due(dict(localDate=OLD,sources=[dict(status='updated')],
                                                   pendingWeekly=['branch-directory']),'schedule',OLD))

    def test_timeout_reuses_only_same_run_cache_once(self):
        for marker, count in [(False,2),(True,1)]:
            with tempfile.TemporaryDirectory() as cache:
                def fail(cmd,**kwargs):
                    Path(cache,'a.csv.gz').touch()
                    if marker:
                        Path(cache,'.rate-limited').touch()
                    raise subprocess.TimeoutExpired(cmd,60)
                with patch.object(nightly.subprocess,'run',side_effect=fail) as call:
                    with self.assertRaises(subprocess.TimeoutExpired):
                        nightly.run_collector(['fetch','--cache',cache], 'ranges', cache, 5400, {})
                    self.assertEqual(call.call_count,count)
                    ids={c.kwargs['env']['PRICE_RANGE_RUN_ID'] for c in call.call_args_list}
                    self.assertEqual(len(ids),1)
                    self.assertLessEqual(sum(c.kwargs['timeout'] for c in call.call_args_list),5400)

    def test_repeated_staleness_warns_without_relabeling_or_changing_status(self):
        row=dict(source='api-online',status='retained',latestPublication=OLD)
        nightly.track_freshness(row,{},DAY)
        second=dict(source='api-online',status='retained',latestPublication=OLD)
        with patch('builtins.print') as log:
            nightly.track_freshness(second,row,DAY)
            self.assertTrue(any('::warning::' in str(c) for c in log.call_args_list))
        self.assertEqual(second['status'],'retained')
        self.assertEqual(second['latestPublication'],OLD)
        fresh=dict(source='api-online',status='updated',latestPublication=str(DAY))
        nightly.track_freshness(fresh,second,DAY)
        self.assertEqual(fresh.get('staleAttempts',0),0)

    def test_daily_published_before_weekly_and_push_cannot_trigger_collection(self):
        workflow=(ROOT/'.github/workflows/nightly-prices.yml').read_text(encoding='utf-8')
        self.assertIn('needs: refresh',workflow)
        self.assertIn('steps: *refresh_steps',workflow)
        self.assertIn('pendingWeekly',workflow)
        self.assertIn('--stage',workflow)
        self.assertIn('github.job',workflow)

    def test_resume_date_migration_does_not_relabel_pending_archives(self):
        previous,row=self.interrupted_report(DAY)
        row.update(status="partial",aggregateRetained=True,completedChains=["one"])
        for pending,stamp,expected in [([],None,str(DAY)),(["catalog-price-ranges"],None,None),
                                       ([],OLD,OLD),(["catalog-price-ranges"],OLD,OLD)]:
            previous["pendingWeekly"]=pending
            if stamp:
                row["verifiedArchivesOn"]=stamp
            rows,_=nightly.collect_stage(previous,DAY,"refresh","222-1",resume_weekly=True)
            result=next(r for r in rows if r["source"]==row["source"])
            self.assertEqual(result.get("verifiedArchivesOn"),expected)
            self.assertEqual(row.get("verifiedArchivesOn"),stamp)

    def test_explicit_weekly_resume_reuses_only_todays_published_stage(self):
        today = DAY
        previous,ranges = self.interrupted_report(today)
        with patch.object(nightly, 'refresh') as run, patch.object(nightly, 'refresh_metadata') as meta:
            rows,pending = nightly.collect_stage(previous,today,'refresh','222-1',resume_weekly=True)
            self.assertEqual(pending,['catalog-price-ranges'])
            self.assertEqual(next(r for r in rows if r['source']=='catalog-price-ranges'),ranges)
            run.assert_not_called()
            meta.assert_not_called()
            for date,force in [(today+dt.timedelta(days=1),False),(today,True)]:
                with self.assertRaises(ValueError):
                    nightly.collect_stage(previous,date,'refresh','222-1',force=force,resume_weekly=True)
            ranges.update(status='updated',aggregateRetained=False)
            previous['pendingWeekly']=[]
            with self.assertRaises(ValueError):
                nightly.collect_stage(previous,today,'refresh','222-1',resume_weekly=True)

    def test_stages_do_not_recollect_successes_or_relabel_range_evidence(self):
        report=json.loads((ROOT/'dist/data/price-refresh-status.json').read_bytes())
        today=dt.date.fromisoformat(report['localDate'])
        report['runId']='999-1'
        def collect(source, date, full, blocked, *, weekly_report=None):
            if weekly_report is not None:
                self.assertEqual(source[0],"catalog-price-ranges")
                self.assertEqual(weekly_report["verifiedArchivesOn"],str(date))
                self.assertEqual(weekly_report["completedChains"],before["completedChains"])
            return dict(source=source[0],status='updated',history='verified-'+source[0])
        def metadata(source, full):
            return dict(source=source[0],status='updated')
        with patch.object(nightly,'refresh_metadata',side_effect=metadata) as meta, \
                patch.object(nightly,'refresh',side_effect=collect) as run:
            initial, pending = nightly.collect_stage({},today,'refresh','999-1')
            self.assertEqual(pending,[])
            self.assertEqual(initial[-1]['produceHistory'],'verified-api-produce')
            run.reset_mock()
            meta.reset_mock()
            before=next(r for r in report['sources'] if r['source']=='catalog-price-ranges')
            rows,pending=nightly.collect_stage(report,today,'refresh','999-1',force=True)
            self.assertEqual(meta.call_count,2)
            self.assertEqual(pending,['catalog-price-ranges'])
            self.assertEqual(rows[-1]['produceHistory'],before['produceHistory'])
            self.assertEqual(run.call_count,5)
            self.assertEqual([c.args[0][-1] for c in run.call_args_list[:2]],[900,1200])
            daily=dict(report,sources=rows,pendingWeekly=pending)
            run.reset_mock()
            with self.assertRaises(ValueError):
                nightly.collect_stage(daily,today,'weekly','000-1')
            completed,pending=nightly.collect_stage(daily,today,'weekly','999-1')
            self.assertEqual(run.call_count,1)
            self.assertEqual(run.call_args.args[0][-1],7800)
            self.assertEqual(completed[-1]['produceHistory'],'verified-api-produce')
            self.assertEqual(pending,[])
            completed[2]['status']='retained'
            run.reset_mock()
            nightly.collect_stage(dict(daily,sources=completed,pendingWeekly=[]),today,'refresh','999-2',recovery=True)
            self.assertEqual([c.args[0][0] for c in run.call_args_list],['api-regional'])
