import datetime as dt
import sys
from pathlib import Path
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from nightly_price_refresh import observations, validate

TODAY = dt.date(2026, 12, 6)
def row(stamp="2026-12-05", cost=500):
    return {"stores": [{"id":"test|1|1","asOf":stamp,"prices":{"7290000066318":cost}}]}

class TestNightlyPriceRefresh(unittest.TestCase):
    def test_positive_integer_price_and_source_date(self):
        self.assertEqual(observations(row(), "catalog", TODAY)[("test|1|1","7290000066318")], (500,dt.date(2026,12,5)))
        for value in (0,-1,1.5,True):
            with self.assertRaises(ValueError):
                observations(row(cost=value), "catalog", TODAY)
        with self.assertRaises(ValueError):
            observations(row("2026-12-07"), "catalog", TODAY)

    def test_date_regression_and_empty_coverage_fail(self):
        old=observations(row(), "catalog", TODAY)
        with self.assertRaises(ValueError):
            validate(old, observations(row("2026-12-04"), "catalog", TODAY))
        with self.assertRaises(ValueError):
            validate(old,{})
        validate(old,observations(row("2026-12-06",550),"catalog",TODAY))

    def test_national_and_retailer_formats(self):
        self.assertEqual(observations({"codes":["7290000066318"],"dates":["2026-12-05"],"stores":{"test|1|1":[0,500,0]}},"national",TODAY),
                         observations(row(),"catalog",TODAY))
        self.assertEqual(observations({"codes":["7290000066318"],"stores":{"test|1|1":{"asOf":"2026-12-05","prices":[0,500]}}},"retailer",TODAY),
                         observations(row(),"catalog",TODAY))
        with self.assertRaises(ValueError):
            observations({"codes":["7290000066318"],"dates":["2026-12-05"],"stores":{"test|1|1":[0,500,9]}},"national",TODAY)

    def test_existing_source_files_match_validation_contract(self):
        import json
        from nightly_price_refresh import ROOT, SOURCES
        from zoneinfo import ZoneInfo
        today = dt.datetime.now(ZoneInfo('Asia/Jerusalem')).date()
        for name, script, path, kind, timeout in SOURCES:
            with self.subTest(source=name):
                rows = observations(json.loads((ROOT/path).read_text()), kind, today)
                self.assertGreater(len(rows), 0)
                validate(rows, rows)

    def test_archive_is_immutable_and_deduplicated_by_source_facts(self):
        import gzip, json, tempfile
        from nightly_price_refresh import archive_snapshot
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            one=archive_snapshot(row(), "catalog", TODAY, root=root)
            duplicate=archive_snapshot({**row(), "generatedAt":"another collection time"}, "catalog", TODAY, root=root)
            two=archive_snapshot(row("2026-12-06", 510), "catalog", TODAY, root=root)
            self.assertEqual(one, duplicate)
            self.assertNotEqual(one, two)
            self.assertEqual(len(list(root.rglob("*.json.gz"))), 2)
            self.assertEqual(json.loads(gzip.decompress((root/one).read_bytes()))["sourceData"]["stores"][0]["asOf"], "2026-12-05")

    def test_range_history_is_not_a_branch_quote(self):
        data={"dates":["2026-12-04","2026-12-05"],"stores":["a","b"],"rows":{"7290000066318":[500,700,2,0,1,2,0,1]}}
        result=observations(data,"ranges",TODAY)
        self.assertEqual(result[("physical","7290000066318")][:4],(500,dt.date(2026,12,5),700,dt.date(2026,12,4)))
        data["rows"]["7290000066318"][1]=300
        with self.assertRaises(ValueError):
            observations(data,"ranges",TODAY)

    def test_direct_storefront_collectors_are_paused_and_not_archived(self):
        from nightly_price_refresh import SOURCES, METADATA, PAUSED_SOURCES, archival_source_data
        active = {s[0] for s in SOURCES + METADATA}
        self.assertFalse(active.intersection(PAUSED_SOURCES))
        self.assertIn("retailer-online-local", PAUSED_SOURCES)
        self.assertIn("online-delivery-coverage", PAUSED_SOURCES)
        source = {"stores":[{"chainId":"official","subChainId":"1","storeId":"1","asOf":"2026-12-05","prices":{"7290000066318":500},"deliveryArea":{"private":"irrelevant"}},
                            {"chainId":"direct","subChainId":"online","storeId":"2","pricebookScope":"checkout-snapshot","prices":{"7290000066318":1}}]}
        archive = archival_source_data(source,"online")
        self.assertEqual(len(archive["stores"]),1)
        self.assertNotIn("deliveryArea",archive["stores"][0])
        self.assertEqual(archive["stores"][0]["prices"]["7290000066318"],500)

    def test_bootstrap_and_recovery_avoid_duplicate_successful_runs(self):
        from nightly_price_refresh import collection_due, full_collection_due
        monday = dt.date(2026, 12, 7)
        success = {"localDate":monday.isoformat(),"fullRefresh":True,"sources":[{"status":"updated"},{"status":"permission-review"}]}
        failed = {**success,"sources":[{"status":"retained"}]}
        self.assertTrue(collection_due({}, "push", monday.isoformat()))
        self.assertFalse(collection_due(success,"schedule",monday.isoformat()))
        self.assertFalse(collection_due(success,"push",monday.isoformat()))
        self.assertTrue(collection_due(failed,"schedule",monday.isoformat()))
        self.assertFalse(collection_due(failed,"push",monday.isoformat()))
        self.assertFalse(collection_due(success,"push","2026-12-08"))
        self.assertTrue(collection_due(success,"workflow_dispatch",monday.isoformat()))
        self.assertTrue(full_collection_due({},monday))
        self.assertTrue(full_collection_due(failed,monday))
        self.assertFalse(full_collection_due(success,monday))
        self.assertTrue(collection_due(success,"schedule","2026-12-08"))

    def test_new_produce_without_attributed_photo_keeps_price_identity(self):
        from refresh_produce import produce_photo_fields
        photos = {"produce:orange":{"localPath":"/assets/produce/orange.webp","caption":"Illustrative photo"}}
        self.assertEqual(produce_photo_fields("produce:apple",photos),{"imageStatus":"unavailable"})
        self.assertEqual(produce_photo_fields("produce:orange",photos),{"image":"/assets/produce/orange.webp","imageCaption":"Illustrative photo"})
        with self.assertRaises(ValueError):
            produce_photo_fields("produce:orange",{"produce:orange":{"localPath":"/assets/produce/orange.webp"}})

    def test_regional_429_stops_queued_network_requests_without_retry(self):
        import tempfile
        from unittest.mock import patch
        from urllib.error import HTTPError
        import refresh_snapshot as regional
        url = "https://example.invalid/prices"
        with tempfile.TemporaryDirectory() as directory, patch.object(regional, "_rate_limited", False), patch.object(regional, "_next_request", 0.0), patch.object(regional, "urlopen", side_effect=HTTPError(url,429,"Too Many Requests",{},None)) as request, patch.object(regional.time,"sleep") as sleep:
            with self.assertRaises(HTTPError):
                regional.load(url,Path(directory))
            with self.assertRaises(ValueError):
                regional.load(url+"?next=1",Path(directory))
            request.assert_called_once()
            sleep.assert_not_called()

    def test_retailer_candidate_diagnostics_do_not_hide_missing_codes_behind_new_codes(self):
        from nightly_price_refresh import retailer_coverage_change
        old={("branch1","100"):(500,TODAY),("branch1","200"):(500,TODAY),("branch2","100"):(500,TODAY)}
        new={("branch1","100"):(550,TODAY),("branch1","300"):(500,TODAY),("branch2","100"):(500,TODAY)}
        report=retailer_coverage_change(old,new)
        self.assertEqual(report["barcodes"],{"previous":2,"candidate":2,"missing":1,"added":1})
        self.assertEqual(report["observations"],{"previous":3,"candidate":3,"missing":1,"added":1})
        self.assertEqual(report["branches"][0],{"id":"branch1","previous":2,"candidate":2,"missing":1,"added":1})
        self.assertEqual(report["branches"][1]["missing"],0)
        with self.assertRaisesRegex(ValueError,"Previously covered barcodes disappeared"):
            # Four additional common observations ensure aggregate coverage passes.
            common={("branch2",str(i)):(500,TODAY) for i in range(400,404)}
            validate({**old,**common},{**new,**common},"retailer")

    def test_retailer_diagnostics_include_disappeared_and_new_branches(self):
        from nightly_price_refresh import retailer_coverage_change
        old={("a","100"):(500,TODAY)}
        new={("b","100"):(500,TODAY)}
        report=retailer_coverage_change(old,new)
        self.assertEqual(report["barcodes"]["missing"],0)
        self.assertEqual(report["observations"]["missing"],1)
        self.assertEqual(report["branches"],[
            {"id":"a","previous":1,"candidate":0,"missing":1,"added":0},
            {"id":"b","previous":0,"candidate":1,"missing":0,"added":1}])

# Independent regression fixtures for the daily derived index.
from copy import deepcopy
from produce_range_index import rebuild_produce_ranges

RANGE_DAY = dt.date(2026, 12, 8)

def produce_range_fixture():
    a, b, c, d, e, online = 'a|1|1', 'a|1|2', 'b|1|3', 'c|1|4', 'd|1|5', 'a|1|413'
    index = {'stores':[a,b,online], 'dates':['2026-11-24','2026-12-07'], 'onlineStoreId':online,
             'rows':{'123':[500,700,2,0,1,1,0,1], '456':[400,400,1,1,1,1,2,2],
                     'produce:orange':[300,900,3,0,1,1,0,1,'12','13'],
                     'produce:obsolete':[200,200,1,0,0,1,0,0,'14','14']},
             'coverage':{'generatedOn':'2026-12-07','firstEligibleDate':'2026-11-08','branches':2,
                         'fullChainArchives':['a'],'pricedProduce':2,'observations':7}}
    directory = {'stores':[{'id':s,'status':status} for s,status in [(a,'physical'),(b,'physical'),(c,'physical'),(d,'physical'),(e,'pharmacy'),(online,'online')]]}
    def quote(amount, stamp, code):
        return {'agorot':amount,'date':stamp,'code':code,'sourceUrl':'https://example.invalid/price'}
    produce = {'stores':{a:{'produce:orange':quote(600,'2026-12-08','21')},
                         b:{'produce:orange':quote(100,'2026-11-08','22')},
                         c:{'produce:orange':quote(450,'2026-11-09','31'), 'produce:new':quote(800,'2026-12-08','32')},
                         d:{'produce:orange':quote(900,'2026-12-07','41')},
                         e:{'produce:orange':quote(1,'2026-12-08','51')},
                         online:{'produce:orange':quote(9999,'2026-12-08','61')}}}
    return index, produce, directory

class ProduceRangeIndexTest(unittest.TestCase):
    def test_daily_sync_replaces_ranges_and_preserves_package_rows(self):
        index, produce, directory = produce_range_fixture()
        before = deepcopy(index)
        result = rebuild_produce_ranges(index,produce,directory,RANGE_DAY)
        self.assertEqual(index,before)
        for key in ('123','456'):
            self.assertEqual(result['rows'][key],index['rows'][key])
        self.assertEqual(result['stores'][:len(index['stores'])],index['stores'])
        self.assertEqual(result['dates'][:len(index['dates'])],index['dates'])
        row = result['rows']['produce:orange']
        self.assertEqual(row[:3],[450,900,3])
        self.assertEqual([result['dates'][i] for i in row[3:5]],['2026-11-09','2026-12-08'])
        self.assertEqual(row[5],3)
        self.assertEqual([result['stores'][i] for i in row[6:8]],['b|1|3','c|1|4'])
        self.assertEqual(row[8:],['31','41'])
        self.assertNotIn('produce:obsolete',result['rows'])
        self.assertIn('produce:new',result['rows'])
        self.assertEqual(result['coverage']['generatedOn'],'2026-12-07')
        self.assertEqual(result['coverage']['produceGeneratedOn'],'2026-12-08')
        self.assertEqual(result['coverage']['observations'],7)
        self.assertEqual(result['coverage']['produceBranches'],3)
        self.assertEqual(result['coverage']['fullChainArchives'],['a'])
        self.assertEqual(rebuild_produce_ranges(result,produce,directory,RANGE_DAY),result)

    def test_invalid_price_date_and_provenance_fail_closed(self):
        for field,value in [('agorot',True),('agorot',1.2),('agorot',0),('date','2026-12-09'),('date','2026-02-30'),('code','bad'),('sourceUrl','http://example.invalid')]:
            with self.subTest(field=field,value=value):
                index, produce, directory = produce_range_fixture()
                produce['stores']['a|1|1']['produce:orange'][field]=value
                with self.assertRaises(ValueError):
                    rebuild_produce_ranges(index,produce,directory,RANGE_DAY)

    def test_removed_branch_and_expired_observations_are_not_carried_forward(self):
        index, produce, directory = produce_range_fixture()
        directory['stores'][0]['status']='closed'
        result = rebuild_produce_ranges(index,produce,directory,RANGE_DAY)
        self.assertEqual(result['rows']['produce:orange'][:3],[450,900,2])

    def test_equal_price_ties_use_existing_store_order(self):
        index, produce, directory = produce_range_fixture()
        for sid in ('a|1|1','b|1|3','c|1|4'):
            produce['stores'][sid]['produce:orange']['agorot']=600
        row = rebuild_produce_ranges(index,produce,directory,RANGE_DAY)['rows']['produce:orange']
        self.assertEqual(row[:3],[600,600,3])
        self.assertEqual(row[6:], [0,0,'21','21'])

    def test_december_8_count_regression(self):
        index, _, _ = produce_range_fixture()
        branches = [f'x|1|{i}' for i in range(737)]
        directory = {'stores':[{'id':sid,'status':'physical'} for sid in branches]}
        index['rows']['produce:orange'][2] = 737
        produce = {'stores':{sid:{'produce:orange':{'agorot':500+i%100,'date':'2026-12-08',
                     'code':'42','sourceUrl':'https://example.invalid/price'}} for i,sid in enumerate(branches[:717])}}
        result = rebuild_produce_ranges(index,produce,directory,RANGE_DAY)
        self.assertEqual(result['rows']['produce:orange'][:3],[500,599,717])
        self.assertEqual(result['rows']['produce:orange'][5],1)
        self.assertEqual(index['rows']['produce:orange'][2],737)

    def test_daily_sync_archives_and_preserves_index_on_validation_failure(self):
        import json
        import tempfile
        from unittest.mock import patch
        import nightly_price_refresh as nightly
        index, produce, directory = produce_range_fixture()
        del index['rows']['produce:obsolete']
        index['coverage']['observations'] = 6
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            files = {'dist/data/price-ranges.json':index,'server/produce-observations.json':produce,
                     'dist/data/branches.json':directory}
            for path, data in files.items():
                dest = root/path
                dest.parent.mkdir(parents=True,exist_ok=True)
                dest.write_text(json.dumps(data))
            with patch.object(nightly,'ROOT',root), patch.object(nightly,'HISTORY_ROOT',root/'history'), patch.object(nightly.subprocess,'run',side_effect=AssertionError('No collection allowed')):
                report = nightly.sync_produce_ranges(RANGE_DAY)
                self.assertEqual(report['cadence'],'daily-derived')
                self.assertEqual(report['status'],'updated')
                self.assertTrue((root/'history'/report['history']).exists())
                self.assertEqual(len(list((root/'history').rglob('*.json.gz'))),2)
                dest = root/'dist/data/price-ranges.json'
                saved = dest.read_bytes()
                self.assertEqual(json.loads(saved)['rows']['produce:orange'][:3],[450,900,3])
                self.assertEqual(nightly.sync_produce_ranges(RANGE_DAY)['status'],'unchanged')
                produce['stores']['a|1|1']['produce:orange']['agorot']=0
                (root/'server/produce-observations.json').write_text(json.dumps(produce))
                with self.assertRaises(ValueError):
                    nightly.sync_produce_ranges(RANGE_DAY)
                self.assertEqual(dest.read_bytes(),saved)

class WeeklyEvidenceTest(unittest.TestCase):
    def test_retains_only_complete_trios_with_hashes_and_separate_online_file(self):
        import tempfile, hashlib, json
        from weekly_evidence import capture_weekly, TABLES
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);cache=root/"cache";cache.mkdir()
            for table in TABLES:
                (cache/("one-"+table+".csv.gz")).write_bytes(b"abc")
            (cache/("two-"+TABLES[0]+".csv.gz")).write_bytes(b"abc")
            (cache/("two-"+TABLES[1]+".csv.gz")).write_bytes(b"abc")
            (cache/("two-"+TABLES[2]+".csv.gz.part")).write_bytes(b"abc")
            online="PriceFull7290027600007-002-413-20261207-010000.gz"
            (cache/online).write_bytes(b"def")
            (cache/"checkout.json").write_bytes(b"not public evidence")
            chains=[{"chain":"a","dataset_id":"one"},{"chain":"b","dataset_id":"two"}]
            result=capture_weekly(cache,root/"out",chains,"2026-12-07",limit=12)
            self.assertEqual(result["copiedBytes"],12)
            self.assertEqual([x["status"] for x in result["chains"]],["captured","missing-full-files"])
            self.assertFalse(result["complete"])
            self.assertEqual(result["online"]["status"],"captured")
            self.assertEqual(result["chains"][0]["files"][0]["sha256"],hashlib.sha256(b"abc").hexdigest())
            self.assertFalse((root/"out"/"checkout.json").exists())
            self.assertEqual(json.loads((root/"out"/"manifest.json").read_text()),result)
            limited=capture_weekly(cache,root/"limited",chains,"2026-12-07",limit=8)
            self.assertEqual(limited["chains"][0]["status"],"budget-exceeded")
            self.assertEqual(limited["copiedBytes"],3)
            self.assertFalse(limited["complete"])
            self.assertFalse(any((root/"limited"/("one-"+t+".csv.gz")).exists() for t in TABLES))

class WeeklyReplayPartitionsTest(unittest.TestCase):
    def test_partition_preserves_branch_identity_duplicates_and_manifest(self):
        import json, tempfile
        from weekly_replay_partitions import partition_weekly
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp); raw=root/'events.ndjson'
            header={'type':'header','version':1,'chain':'a','completeness':'cached-full-files','asOf':'2026-12-09','sha256':{}}
            events=[{'type':'event','branch':'a|1|'+str(i%3),'code':str(i%2),'status':'unverified'} for i in range(9)]
            raw.write_text('\n'.join(map(json.dumps,[header,*events,{'type':'end','count':len(events)}]))+'\n')
            parts=partition_weekly(raw,root/'parts',parts=4)
            found=[];branches={}
            for path,count in parts:
                rows=[json.loads(x) for x in path.read_text().splitlines()]
                self.assertEqual(rows[0],header)
                self.assertEqual(rows[-1],{'type':'end','count':count})
                self.assertEqual(len(rows)-2,count)
                for row in rows[1:-1]:
                    self.assertEqual(branches.setdefault(row['branch'],path),path)
                    found.append(json.dumps(row,sort_keys=True))
            self.assertEqual(sorted(found),sorted(json.dumps(row,sort_keys=True) for row in events))

    def test_truncation_count_wrong_chain_and_budget_fail_closed(self):
        import json,tempfile
        from weekly_replay_partitions import partition_weekly
        header={'type':'header','version':1,'chain':'a','completeness':'cached-full-files'}
        event={'type':'event','branch':'a|1|1','code':'7290000066318'}
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);raw=root/'events.ndjson'
            cases=[[header,event],[header,event,{'type':'end','count':2}],
                   [header,{**event,'branch':'wrong|1|1'},{'type':'end','count':1}],
                   [header,event,{'type':'end','count':1},event]]
            for i,rows in enumerate(cases):
                raw.write_text('\n'.join(map(json.dumps,rows))+'\n')
                with self.assertRaises(ValueError):
                    partition_weekly(raw,root/str(i))
            raw.write_text('\n'.join(map(json.dumps,[header,event,{'type':'end','count':1}]))+'\n')
            with self.assertRaises(ValueError):
                partition_weekly(raw,root/'budget',max_bytes=128)

class ProduceExactCodeTest(unittest.TestCase):
    def setUp(self):
        from unittest.mock import patch
        import refresh_produce as produce
        self.module=produce
        self.day=dt.date(2026,12,8)
        self.patches=[patch.object(produce,'RUN_DATE',self.day),patch.object(produce,'FIRST_DATE',self.day-dt.timedelta(days=29))]
        for p in self.patches:
            p.start()
            self.addCleanup(p.stop)
        self.store='a|1|2'
        self.product='produce:orange'
        self.aliases={self.product:{'a':{'12','13','14'}}}

    def project(self,rows,aliases=None):
        observations={}
        for amount,day,code,url in rows:
            self.module.note(observations,self.store,self.product,amount,day,url,code)
        return self.module.project_observations(observations,self.aliases if aliases is None else aliases)

    def test_conflicting_exact_code_is_excluded_not_replaced_by_older_price(self):
        u='https://example.invalid/a'
        rows=[(500,'2026-12-07','12',u),(390,'2026-12-08','00012',u),(400,'2026-12-08','12',u)]
        for values in (rows,list(reversed(rows))):
            out,diagnostics=self.project(values)
            self.assertEqual(out,{})
            self.assertEqual(diagnostics['conflictingCodes'],1)

    def test_new_publication_resolves_previous_conflict(self):
        u='https://example.invalid/a'
        out,diagnostics=self.project([(390,'2026-12-07','12',u),(400,'2026-12-07','12',u),(600,'2026-12-08','12',u)])
        self.assertEqual(out[self.store][self.product]['agorot'],600)
        self.assertEqual(diagnostics['conflictingCodes'],0)

    def test_separate_verified_codes_follow_existing_live_rule_and_ties_are_stable(self):
        u='https://example.invalid/a'
        rows=[(400,'2026-12-08','12',u),(390,'2026-12-08','12',u),(290,'2026-12-07','13',u),(750,'2026-12-08','13',u),(650,'2026-12-08','14','https://example.invalid/z'),(650,'2026-12-08','14',u)]
        for values in (rows,list(reversed(rows))):
            out,diagnostics=self.project(values)
            self.assertEqual(out[self.store][self.product],{'agorot':650,'date':'2026-12-08','sourceUrl':u,'code':'14'})
            self.assertEqual(diagnostics['conflictingCodes'],1)

    def test_invalid_amount_date_and_ambiguous_chain_alias_are_not_published(self):
        u='https://example.invalid/a'
        rows=[(True,'2026-12-08','12',u),(2.5,'2026-12-08','13',u),(500,'2026-12-09','14',u),(500,'2026-12-08','14',u)]
        aliases={**self.aliases,'produce:orange-net':{'a':{'14'}}}
        out,diagnostics=self.project(rows,aliases)
        self.assertEqual(out,{})
        self.assertEqual(diagnostics['ambiguousAliases'],1)

class WeeklyOutcomeReportTest(unittest.TestCase):
    def test_missing_and_unknown_are_never_counted_as_inactive(self):
        from weekly_replay_partitions import weekly_outcomes, summarize_captured_chains
        counts={"identities":3,"available":1,"notAvailable":2}
        states={"available":1,"unverified":1,"inactive":1}
        d={"weeklyRows":4,"physical":{"byView":{"weekly":counts},"byViewStatus":{"weekly":states}}}
        self.assertEqual(weekly_outcomes(d),(counts,states))
        row={"chain":"a","capture":"captured","replay":"completed","weeklyRows":4,
             "weeklyIdentities":counts,"weeklyResolvedStatuses":states}
        result=summarize_captured_chains([row,{**row,"chain":"b"},{"chain":"c","capture":"missing-full-files","replay":"skipped"}])
        self.assertEqual(result["chainsCompleted"],2)
        self.assertEqual(result["weeklyIdentities"],{"identities":6,"available":2,"notAvailable":4})
        self.assertEqual(result["weeklyResolvedStatuses"],{"available":2,"unverified":2,"inactive":2})
        with self.assertRaises(ValueError):
            summarize_captured_chains([row,row])

    def test_inconsistent_or_unrecognized_status_counts_are_rejected(self):
        from weekly_replay_partitions import weekly_outcomes
        counts={"identities":2,"available":0,"notAvailable":2}
        for states in ({"unverified":1},{"unverified":-1,"inactive":3},{"inactive":True,"unverified":1},
                       {"available":2},{"unknown-label":2}):
            with self.subTest(states=states), self.assertRaises(ValueError):
                weekly_outcomes({"weeklyRows":2,"physical":{"byView":{"weekly":counts},"byViewStatus":{"weekly":states}}})
        self.assertEqual(weekly_outcomes({"weeklyRows":0,"physical":{"byView":{},"byViewStatus":{}}}),
                         ({"identities":0,"available":0,"notAvailable":0},{}))
