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
            self.assertEqual([x["status"] for x in result["chains"][1]["tables"]],
                             ["complete-file-present", "complete-file-present", "partial-file-present"])
            self.assertEqual(result["online"]["status"],"captured")
            self.assertEqual(result["chains"][0]["files"][0]["sha256"],hashlib.sha256(b"abc").hexdigest())
            self.assertFalse((root/"out"/"checkout.json").exists())
            self.assertEqual(json.loads((root/"out"/"manifest.json").read_text()),result)
            limited=capture_weekly(cache,root/"limited",chains,"2026-12-07",limit=8)
            self.assertEqual(limited["chains"][0]["status"],"budget-exceeded")
            self.assertEqual(limited["copiedBytes"],3)
            self.assertFalse(limited["complete"])
            self.assertFalse(any((root/"limited"/("one-"+t+".csv.gz")).exists() for t in TABLES))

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

class WeeklyCollectionRateLimitTest(unittest.TestCase):
    def test_429_stops_all_subsequent_weekly_downloads(self):
        from unittest.mock import patch
        from urllib.error import HTTPError
        import refresh_price_ranges as ranges
        chains=[{'chain':'a','dataset_id':'one'},{'chain':'b','dataset_id':'two'}]
        with patch.object(ranges,'download',side_effect=HTTPError('https://example.invalid',429,'Too Many Requests',{},None)) as call,patch.object(ranges.time,'sleep') as sleep:
            ranges.download_all(chains,Path('/unused'),0)
            call.assert_called_once_with(chains[0],'כיסוי יומי',Path('/unused'),0)
            sleep.assert_not_called()

    def test_download_never_retries_429(self):
        import tempfile
        from unittest.mock import patch
        from urllib.error import HTTPError
        import refresh_price_ranges as ranges
        with tempfile.TemporaryDirectory() as d,patch.object(ranges.urllib.request,'urlopen',side_effect=HTTPError('https://example.invalid',429,'Too Many Requests',{},None)) as call,patch.object(ranges.time,'sleep') as sleep:
            with self.assertRaises(HTTPError):
                ranges.download({'dataset_id':'test'},'מחירים',Path(d))
            call.assert_called_once();sleep.assert_not_called()

class ArchivePublicationOrderTest(unittest.TestCase):
    def test_newer_national_prices_win_even_when_archive_is_complete(self):
        from refresh_price_ranges import merge_archive_with_national
        national={'old':(500,'2026-12-07'),'new':(600,'2026-12-09'),'absentNew':(700,'2026-12-09'),
                  'absentOld':(800,'2026-12-07'),'inactiveOld':(900,'2026-12-09'),'tie':(100,'2026-12-08')}
        archive=('2026-12-08',{'old':450,'new':650,'inactiveOld':None,'tie':None,'archiveOnly':250})
        self.assertEqual(merge_archive_with_national(national,archive),
                         {'old':(450,'2026-12-08'),'new':(600,'2026-12-09'),'absentNew':(700,'2026-12-09'),
                          'inactiveOld':(900,'2026-12-09'),'tie':(None,'2026-12-08'),'archiveOnly':(250,'2026-12-08')})
        self.assertEqual(national['absentOld'],(800,'2026-12-07'))

    def test_missing_branch_and_partial_archive_are_not_product_removals(self):
        from refresh_price_ranges import merge_archive_with_national
        n={'a':(500,'2026-12-07')}
        self.assertEqual(merge_archive_with_national(n,None),n)
        self.assertEqual(merge_archive_with_national(n,('2026-12-08',{}),True),n)
        self.assertEqual(merge_archive_with_national(n,('2026-12-08',{})),{})
        self.assertEqual(merge_archive_with_national(n,('2026-12-08',{'a':None})),{'a':(None,'2026-12-08')})

    def test_range_regression_diagnostics_do_not_relax_validation(self):
        from nightly_price_refresh import range_candidate_diagnostics
        def fact(stamp,count): return (500,dt.date.fromisoformat(stamp),700,dt.date.fromisoformat(stamp),'a','b',count,1)
        old={('physical','111'):fact('2026-12-08',10),('physical','222'):fact('2026-12-08',5),('physical','333'):fact('2026-12-08',1)}
        new={('physical','111'):fact('2026-12-07',6),('online','222'):fact('2026-12-08',1),('physical','333'):fact('2026-12-08',1)}
        report=range_candidate_diagnostics(old,new,{'observations':16,'fullChainArchives':['a','b']},{'observations':8,'fullChainArchives':['a']})
        self.assertEqual(report['regressedPublicationCount'],1)
        self.assertEqual(report['regressedPublicationExamples'][0]['code'],'111')
        self.assertEqual(report['smallerBranchCoverageCount'],1)
        self.assertEqual(report['scopeChangedCount'],1)
        self.assertEqual(report['missingCompleteChains'],['b'])
        self.assertNotIn('price',report['regressedPublicationExamples'][0])
        with self.assertRaises(ValueError): validate(old,new,'ranges')

class RetailerFullFileTest(unittest.TestCase):
    def test_selects_newest_known_exact_branch_not_first_link(self):
        from retailer_fullfile import latest_file
        old='https://example.invalid/PriceFull/PriceFull7290027600007-002-229-20261208-030000.gz'
        new=old.replace('20261208','20261209')
        wrong=new.replace('-002-','-007-')
        invalid=new.replace('20261209','20261309')
        sid,stamp,file,url=latest_file([old,wrong,invalid,new],'229','https://example.invalid/list',{'shufersal:shufersal|2|229'})
        self.assertEqual(sid,'shufersal:shufersal|2|229')
        self.assertEqual(stamp.date(),dt.date(2026,12,9))
        self.assertEqual(url,new)
        with self.assertRaises(ValueError):
            latest_file([new,wrong],'229','https://example.invalid/list',{'shufersal:shufersal|2|229','shufersal:shufersal|7|229'})

    def test_conflicting_or_inactive_exact_code_is_not_accepted(self):
        from retailer_fullfile import parse_full_prices
        from xml.etree import ElementTree as ET
        a,b,c='7290000066318','7290000060880','4006381333931'
        def item(code,price,status='1',weighted='0'):
            return f'<Item><ItemCode>{code}</ItemCode><ItemPrice>{price}</ItemPrice><ItemStatus>{status}</ItemStatus><bIsWeighted>{weighted}</bIsWeighted></Item>'
        raw=[item(a,'5'),item(a,'5','0'),item(b,'6'),item(b,'7'),item(c,'8'),item(c,'8')]
        for data in (raw,list(reversed(raw))):
            prices,report=parse_full_prices(ET.fromstring('<root>'+''.join(data)+'</root>'),{a,b,c})
            self.assertEqual(prices,{c:800})
            self.assertEqual(report['missing'],2)
            self.assertEqual(report['missingReasons'],{'explicitly_inactive':1,'conflicting_prices':1})
            self.assertEqual({x['code'] for x in report['missingIdentities']},{a,b})
            self.assertTrue(all('price' not in x for x in report['missingIdentities']))

    def test_missing_report_is_bounded_without_inventing_stock_status(self):
        from retailer_fullfile import parse_full_prices
        from xml.etree import ElementTree as ET
        previous={str(i) for i in range(1201)}
        prices,report=parse_full_prices(ET.fromstring('<root/>'),previous)
        self.assertEqual(prices,{})
        self.assertEqual(report['missingReasons'],{'absent_or_unparseable':1201})
        self.assertEqual(len(report['missingIdentities']),1000)
        self.assertTrue(report['missingIdentitiesTruncated'])

class WeeklyBranchCompletenessTest(unittest.TestCase):
    def test_counts_include_rows_outside_catalog_and_never_infer_omission_from_short_export(self):
        from refresh_price_ranges import branch_archive_coverage,merge_archive_with_national
        a,b,c,d,e=('1','1'),('1','2'),('1','3'),('1','4'),('1','5')
        expected={a:100,b:100,c:100,d:100}
        actual={a:100,b:99,c:101,d:100}
        coverage=branch_archive_coverage(expected,actual,[a,b,c,d,e],duplicates=[d])
        self.assertEqual([coverage[x]['status'] for x in (a,b,c,d,e)],
                         ['count-consistent','short','excess','duplicate-identity','missing-count'])
        n={'a':(500,'2026-12-07')}
        for pair in (b,c,d,e):
            self.assertEqual(merge_archive_with_national(n,('2026-12-08',{}),coverage[pair]['status']!='count-consistent'),n)
        self.assertEqual(merge_archive_with_national(n,('2026-12-08',{}),False),{})
        # An explicit inactive observation is not a mere omission.
        self.assertEqual(merge_archive_with_national(n,('2026-12-08',{'a':None}),True),{'a':(None,'2026-12-08')})

    def test_sample_and_malformed_rows_do_not_prove_completeness(self):
        from refresh_price_ranges import branch_archive_coverage
        a=('1','1')
        for options,status in [({'sampled':True},'sampled'),({'malformed':True},'malformed-source')]:
            self.assertEqual(branch_archive_coverage({a:1},{a:1},[a],**options)[a]['status'],status)
        self.assertEqual(branch_archive_coverage({a:0},{a:0},[a])[a]['status'],'missing-count')

class RequiredRetailerBranchesTest(unittest.TestCase):
    def test_partial_failure_does_not_publish_or_continue_after_429(self):
        import json, tempfile
        from urllib.error import HTTPError
        from unittest.mock import Mock
        from refresh_retailer_pricebooks import refresh
        a,b,c=('shufersal:shufersal|2|'+n for n in ('1','2','3'))
        valid={a,b,c}
        old={'codes':['7290000066318'],'stores':{sid:{'asOf':'2026-12-05','prices':[0,500]} for sid in valid}}
        candidate={'asOf':'2026-12-06','file':'test.gz','prices':{'7290000066318':600}}
        collector=Mock(side_effect=[(a,candidate),HTTPError('https://example.invalid/',429,'Too Many Requests',{},None)])
        with tempfile.TemporaryDirectory() as directory:
            output=Path(directory)/'prices.json'
            evidence=Path(directory)/'evidence'
            evidence.mkdir()
            before=json.dumps(old).encode()
            output.write_bytes(before)
            with self.assertRaisesRegex(ValueError,'branch 2 unavailable: HTTPError 429'):
                refresh(output,valid,evidence,numbers=('1','2','3'),fetch_one=collector)
            self.assertEqual(output.read_bytes(),before)
            self.assertEqual([c.args[0] for c in collector.call_args_list],['1','2'])
            self.assertEqual(json.loads((evidence/'2.failure.json').read_text()),{'branchNumber':'2','error':'HTTPError 429'})

    def test_wrong_branch_and_removed_prior_branch_fail_closed(self):
        import json, tempfile
        from unittest.mock import Mock
        from refresh_retailer_pricebooks import refresh
        a,b='shufersal:shufersal|2|1','shufersal:shufersal|2|2'
        record={'asOf':'2026-12-06','file':'test.gz','prices':{'7290000066318':600}}
        with tempfile.TemporaryDirectory() as directory:
            output=Path(directory)/'prices.json'
            before=json.dumps({'codes':['7290000066318'],'stores':{a:{'prices':[0,500]},b:{'prices':[0,500]}}}).encode()
            output.write_bytes(before)
            for returned in (a,b):
                with self.assertRaises(ValueError):
                    refresh(output,{a,b},numbers=('1',),fetch_one=Mock(return_value=(returned,record)))
                self.assertEqual(output.read_bytes(),before)
            self.assertFalse(list(Path(directory).glob('*.failure.json')))

    def test_complete_collection_packs_only_new_source_and_is_readable(self):
        import json, tempfile
        from unittest.mock import Mock
        from refresh_retailer_pricebooks import refresh
        a,b='shufersal:shufersal|2|1','shufersal:shufersal|2|2'
        code='7290000066318'
        def record(p):
            return {'asOf':'2026-12-06','file':'test.gz','prices':{code:p}}
        with tempfile.TemporaryDirectory() as directory:
            output=Path(directory)/'prices.json'
            fetch=Mock(side_effect=[(a,record(600)),(b,record(700))])
            refresh(output,{a,b},numbers=('1','2'),fetch_one=fetch)
            self.assertEqual(observations(json.loads(output.read_bytes()),'retailer',TODAY),
                             {(a,code):(600,TODAY),(b,code):(700,TODAY)})
            self.assertEqual(list(Path(directory).iterdir()),[output])

    def test_nightly_wrapper_marks_failed_collector_retained(self):
        import json, tempfile, subprocess
        from unittest.mock import patch
        import nightly_price_refresh as nightly
        sid='shufersal:shufersal|2|1'
        data={'codes':['7290000066318'],'stores':{sid:{'asOf':'2026-12-05','prices':[0,500]}}}
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            path=root/'prices.json'
            before=json.dumps(data).encode()
            path.write_bytes(before)
            with patch.object(nightly,'ROOT',root),patch.object(nightly,'HISTORY_ROOT',root/'history'),patch.object(nightly.subprocess,'run',side_effect=subprocess.CalledProcessError(1,['collector'])) as run:
                report=nightly.refresh(('retailer-shufersal','collector.py','prices.json','retailer',360),TODAY)
            run.assert_called_once()
            self.assertEqual(path.read_bytes(),before)
            self.assertEqual(report['status'],'retained')
            self.assertEqual(report['latestPublication'],'2026-12-05')
            self.assertEqual(report['observations'],1)
            self.assertTrue((root/'history'/report['history']).is_file())



class RecoveryReuseTest(unittest.TestCase):
    def test_reuse_only_successful_unique_same_day_sources(self):
        from nightly_price_refresh import recovery_result
        prior = {"localDate": TODAY.isoformat(), "runId": "123", "sources": [
            {"source": "ok", "status": "updated", "history": "old.json.gz"},
            {"source": "failed", "status": "retained"},
            {"source": "weekly", "status": "not-due"},
            {"source": "duplicate", "status": "updated"},
            {"source": "duplicate", "status": "unchanged"}]}
        reused = recovery_result(prior, "ok", TODAY, False)
        self.assertEqual(reused["reusedFromRun"], "123")
        self.assertEqual(reused["history"], "old.json.gz")
        self.assertNotIn("reusedFromRun", prior["sources"][0])
        for name in ("failed", "duplicate", "missing"):
            self.assertIsNone(recovery_result(prior, name, TODAY, False))
        self.assertIsNone(recovery_result(prior, "weekly", TODAY, True, weekly=True))
        self.assertIsNotNone(recovery_result(prior, "weekly", TODAY, False, weekly=True))
        self.assertIsNone(recovery_result({**prior, "localDate": "2000-01-01"}, "ok", TODAY, False))

    def test_repeated_recovery_preserves_original_run(self):
        from nightly_price_refresh import recovery_result
        prior = {"localDate": TODAY.isoformat(), "runId": "456", "sources": [
            {"source": "ok", "status": "unchanged", "reusedFromRun": "123"}]}
        self.assertEqual(recovery_result(prior, "ok", TODAY, False)["reusedFromRun"], "123")


class WeeklyOfflineSafetyTest(unittest.TestCase):
    def test_offline_requires_saved_chain_registry_without_network(self):
        import sys
        import tempfile
        from unittest.mock import patch
        import refresh_price_ranges as ranges
        with tempfile.TemporaryDirectory() as d, patch.object(sys, 'argv', ['refresh_price_ranges.py', '--offline', '--cache', d]), patch.object(ranges.urllib.request, 'urlopen') as request:
            with self.assertRaises(SystemExit):
                ranges.main()
            request.assert_not_called()

    def test_throttled_weekly_collection_uses_only_cached_online_evidence(self):
        import sys
        import tempfile
        from unittest.mock import patch
        import refresh_price_ranges as ranges
        from pathlib import Path
        with tempfile.TemporaryDirectory() as d:
            registry = Path(d) / 'chains.json'
            registry.write_text('{"chains":[]}')
            with patch.object(sys, 'argv', ['refresh_price_ranges.py', '--cache', d, '--chains-json', str(registry)]), patch.object(ranges, 'read_json', side_effect=[{'chains':[]}, {'coverage':{'byChain':{}}}]), patch.object(ranges, 'download_all', return_value=False), patch.object(ranges, 'aggregate') as aggregate, patch.object(ranges.urllib.request, 'urlopen') as request:
                ranges.main()
                aggregate.assert_called_once_with([], Path(d), 0, True)
                request.assert_not_called()


class WeeklyEvidenceGapTest(unittest.TestCase):
    def test_missing_sample_and_unsafe_files_are_distinct(self):
        import tempfile
        from weekly_evidence import capture_weekly, TABLES
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            cache = root / "cache"
            cache.mkdir()
            (cache / ("one-" + TABLES[0] + ".csv.gz")).symlink_to(root / "absent")
            (cache / ("one-" + TABLES[2] + ".100.sample.csv.gz")).write_bytes(b"sample")
            report = capture_weekly(cache, root / "out",
                [{"chain": "a", "dataset_id": "one"}], "2026-12-09")
            self.assertEqual([x["status"] for x in report["chains"][0]["tables"]],
                             ["unsafe", "missing", "sample-file-present"])
            self.assertEqual(report["copiedBytes"], 0)
            self.assertFalse(report["complete"])


    def test_actual_downloader_partial_suffix_is_recognized(self):
        import tempfile
        from weekly_evidence import capture_weekly, TABLES
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            cache = root / "cache"
            cache.mkdir()
            path = cache / ("one-" + TABLES[2] + ".csv.gz")
            path.with_suffix(".part").write_bytes(b"unfinished")
            result = capture_weekly(cache, root / "out",
                [{"chain": "a", "dataset_id": "one"}], "2026-12-09")
            self.assertEqual(result["chains"][0]["tables"][2]["status"], "partial-file-present")
            self.assertEqual(result["copiedBytes"], 0)


class HistoryIntegrityTest(unittest.TestCase):
    def test_corrupt_or_substituted_archive_is_not_accepted_or_overwritten(self):
        import gzip
        import json
        import tempfile
        from nightly_price_refresh import archive_snapshot
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            relative = archive_snapshot(row(), "catalog", TODAY, root=root)
            path = root / relative
            original = path.read_bytes()
            payload = json.loads(gzip.decompress(original))
            payload["sourceData"] = row(cost=999)
            changed = gzip.compress(json.dumps(payload).encode())
            for invalid in (changed, b"not gzip"):
                path.write_bytes(invalid)
                with self.assertRaises((ValueError, OSError)):
                    archive_snapshot(row(), "catalog", TODAY, root=root)
                self.assertEqual(path.read_bytes(), invalid)
            path.write_bytes(original)
            self.assertEqual(archive_snapshot(row(), "catalog", TODAY, root=root), relative)

    def test_history_symlink_is_rejected_without_touching_target(self):
        import tempfile
        from nightly_price_refresh import archive_snapshot
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            relative = archive_snapshot(row(), "catalog", TODAY, root=root)
            path = root / relative
            target = root / "other"
            path.rename(target)
            before = target.read_bytes()
            path.symlink_to(target)
            with self.assertRaisesRegex(ValueError, "Unsafe history object"):
                archive_snapshot(row(), "catalog", TODAY, root=root)
            self.assertEqual(target.read_bytes(), before)


class SavedHistoryAuditTest(unittest.TestCase):
    def test_repository_history_is_readable_and_matches_fingerprints(self):
        from nightly_price_refresh import audit_history, HISTORY_ROOT, HISTORY_SCOPE
        from zoneinfo import ZoneInfo
        today = dt.datetime.now(ZoneInfo("Asia/Jerusalem")).date()
        counts = audit_history(HISTORY_ROOT, today)
        self.assertEqual(set(counts), set(HISTORY_SCOPE.values()))
        self.assertTrue(all(n > 0 for n in counts.values()))

    def test_audit_rejects_missing_scope_without_creating_files(self):
        import tempfile
        from nightly_price_refresh import audit_history
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            with self.assertRaisesRegex(ValueError, "Missing or unsafe history scope"):
                audit_history(root, TODAY)
            self.assertEqual(list(root.iterdir()), [])


class RefreshReportHistoryAuditTest(unittest.TestCase):
    def test_repository_report_references_valid_archives(self):
        import json
        from nightly_price_refresh import audit_refresh_report, HISTORY_ROOT, ROOT
        from zoneinfo import ZoneInfo
        today = dt.datetime.now(ZoneInfo("Asia/Jerusalem")).date()
        report = json.loads((ROOT / "dist/data/price-refresh-status.json").read_text())
        self.assertEqual(audit_refresh_report(report, HISTORY_ROOT, today), len(report["sources"]))

    def test_report_rejects_bad_scope_summary_and_duplicate_source(self):
        import tempfile
        from nightly_price_refresh import archive_snapshot, audit_refresh_report, summary
        from unittest.mock import patch
        import nightly_price_refresh as nightly
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            relative = archive_snapshot(row(), "catalog", TODAY, root=root)
            entry = {"source": "api-regional", "history": relative,
                     **summary(observations(row(), "catalog", TODAY), "catalog")}
            with patch.object(nightly, "SOURCES", (("api-regional", "unused", "unused", "catalog", 1),)):
                self.assertEqual(audit_refresh_report({"sources": [entry]}, root, TODAY), 1)
                for bad in ({**entry, "history": "../" + relative},
                            {**entry, "observations": 99},
                            {**entry, "latestPublication": "2026-12-06"}):
                    with self.assertRaises(ValueError):
                        audit_refresh_report({"sources": [bad]}, root, TODAY)
                with self.assertRaisesRegex(ValueError, "Duplicate"):
                    audit_refresh_report({"sources": [entry, entry]}, root, TODAY)


class OnlineHistoryPartitionTest(unittest.TestCase):
    def test_checkout_is_counted_separately_from_archived_facts(self):
        import tempfile
        from unittest.mock import patch
        import nightly_price_refresh as nightly
        data = row()
        data["stores"].append({"id": "checkout|1|2", "asOf": "2026-12-06",
                               "pricebookScope": "checkout-snapshot",
                               "prices": {"7290000066318": 600}})
        rows = observations(data, "online", TODAY)
        report = nightly.report_summary(data, rows, "online", TODAY)
        self.assertEqual(report["observations"], 2)
        self.assertEqual(report["excludedCheckoutObservations"], 1)
        self.assertEqual(report["archivedPriceFacts"]["observations"], 1)
        self.assertEqual(report["archivedPriceFacts"]["latestPublication"], "2026-12-05")
        with tempfile.TemporaryDirectory() as d, patch.object(nightly, "SOURCES", (("api-online", "unused", "unused", "online", 1),)):
            root = Path(d)
            relative = nightly.archive_snapshot(data, "online", TODAY, root=root)
            entry = {"source": "api-online", "history": relative, **report}
            self.assertEqual(nightly.audit_refresh_report({"sources": [entry]}, root, TODAY), 1)
            for bad in ({**entry, "excludedCheckoutObservations": 0},
                        {**entry, "archivedPriceFacts": {**report["archivedPriceFacts"], "observations": 2}}):
                with self.assertRaises(ValueError):
                    nightly.audit_refresh_report({"sources": [bad]}, root, TODAY)
