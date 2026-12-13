import datetime as dt
import json
import sys
import unittest
from copy import deepcopy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from price_row_review import review_price_rows
from nightly_price_refresh import observations, validate

TODAY = dt.date(2026, 12, 12)
OLD, NEW = "2026-12-11", "2026-12-12"
SID = "chain|1|123"

def book(sid=SID):
    return {"id":sid.replace("|","/"), "prices":{"01234567":300,"789":400}, "asOf":OLD}

def produce(code="51", amount=520, stamp=OLD):
    return {"agorot":amount, "date":stamp, "code":code, "sourceUrl":"https://example.org/proof"}

class PriceRowReview(unittest.TestCase):
    def test_national_reordered_dictionary_regression_invalid_index_and_duplicate(self):
        old = {"stores":{SID:[0,300,0,1,400,0]}, "codes":["01234567","789"],"dates":[OLD]}
        for invalid in [[1,700,1], [1,0,0], [1,700,9], [1,700,0,1,800,0], [1,True,0]]:
            new={"stores":{SID:[0,550,0]+invalid}, "codes":["789","01234567"], "dates":[NEW,"2026-12-09"]}
            issues=review_price_rows(old,new,"national",TODAY)
            result=observations(new,"national",TODAY)
            self.assertEqual(result[(SID,"01234567")],(300,dt.date.fromisoformat(OLD)))
            self.assertEqual(result[(SID,"789")],(550,TODAY))
            self.assertEqual(issues[0]["code"],"01234567")
            self.assertEqual(issues[0]["action"],"retained")
            validate(observations(old,"national",TODAY),result,"national")

    def test_new_invalid_observation_omitted_and_absences_not_guessed(self):
        old={"stores":{SID:[0,300,0,1,400,0]}, "codes":["01234567","789"],"dates":[OLD]}
        new={"stores":{SID:[0,450,0,9,300,0]}, "codes":["01234567","789"],"dates":[NEW]}
        self.assertEqual(review_price_rows(old,new,"national",TODAY)[0]["action"],"omitted")
        self.assertEqual(new["stores"][SID],[0,450,0])
        with self.assertRaises(ValueError):
            validate(observations(old,"national",TODAY),observations(new,"national",TODAY))

    def test_ambiguous_structure_and_widespread_corruption_are_not_accepted(self):
        old={"stores":{SID:[0,300,0,1,400,0]}, "codes":["01234567","789"],"dates":[OLD]}
        for changes in [{"codes":["789","789"]},{"stores":{SID:[0,123]}},{"stores":{SID:[0,0,0,1,0,0]}}]:
            with self.assertRaises(ValueError):
                review_price_rows(old,{**old,**changes},"national",TODAY)

    def test_recovered_records_do_not_mask_simultaneous_coverage_loss(self):
        old={"codes":["01234567"],"dates":[OLD],"stores":{str(i):[0,400,0] for i in range(10)}}
        new={"codes":["01234567"],"dates":[NEW],"stores":{str(i):[0,500 if i>1 else 0,0] for i in range(9)}}
        with self.assertRaises(ValueError):
            review_price_rows(old,new,"national",TODAY)

    def test_bad_alias_or_duplicate_store_never_attaches_to_another_branch(self):
        old = {"stores":[book(),book("chain|1|124")]}
        new = deepcopy(old)
        new["stores"].extend([book(),dict(book("chain|1|125"),chainId="other",subChainId="1",storeId="125")])
        new["stores"][1].update(asOf=NEW,prices={"789":500})
        issues = review_price_rows(old,new,"catalog",TODAY)
        self.assertEqual(len(issues),2)
        self.assertEqual([s["id"] for s in new["stores"]],["chain/1/124"])
        self.assertEqual(new["stores"][0]["prices"]["789"],500)

    def test_invalid_price_in_newer_book_is_not_redated(self):
        old={"stores":[book(),book("chain|1|124")]}
        for kind in ("catalog","online"):
            new=deepcopy(old)
            new["stores"][0].update(asOf=NEW,prices={"01234567":-1,"789":500})
            issues=review_price_rows(old,new,kind,TODAY)
            self.assertEqual(issues[0]["action"],"omitted")
            self.assertEqual(new["stores"][0]["prices"],{"789":500})
            self.assertEqual(new["stores"][0]["asOf"],NEW)

    def test_same_day_repairs_cannot_reattribute_a_price_to_another_source(self):
        for kind,field in (("catalog","sourceUrl"),("online","priceSourceUrl")):
            old={"stores":[book(),book("chain|1|124")]}
            old["stores"][0][field]="https://example.org/original"
            new=deepcopy(old)
            new["stores"][0][field]="https://example.org/replacement"
            new["stores"][0]["prices"]["789"]=0
            review_price_rows(old,new,kind,TODAY)
            self.assertNotIn("789",new["stores"][0]["prices"])

    def test_produce_proof_must_match_store_and_date(self):
        old={"stores":{SID:{"produce:a":produce(),"produce:b":produce("53")}}}
        for link in ("https://www.over.org.il/api/prices_market?chain=chain&sub_chain_id=1&store_id=124&item_code=51&date="+NEW,
                     "https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=2&storeId=124"):
            new=deepcopy(old)
            new["stores"][SID]["produce:a"].update(agorot=990,date=NEW,sourceUrl=link)
            review_price_rows(old,new,"produce",TODAY)
            self.assertEqual(new["stores"][SID]["produce:a"],produce())

    def test_last_bad_offer_preserves_previous_book_date_and_other_store_updates(self):
        old={"stores":[book(),{**book("chain|1|124"),"prices":{"789":200}}]}
        for stamp in [NEW, "2026-12-13", "2026-12-08", None]:
            new=deepcopy(old)
            new["stores"][0].update(asOf=stamp,prices={"01234567":0,"789":800})
            new["stores"][1].update(asOf=NEW,prices={"789":230})
            review_price_rows(old,new,"catalog",TODAY)
            self.assertEqual(new["stores"][0],old["stores"][0])
            self.assertEqual(new["stores"][1]["prices"],{"789":230})
            self.assertEqual(new["oldestAsOf"],OLD)
            self.assertEqual(new["asOf"],NEW)

    def test_produce_preserves_branch_proof_only_if_in_window_and_still_aliased(self):
        old={"stores":{SID:{"produce:banana":produce(),"produce:orange":produce("61")}}}
        for earliest,alias,retained in [(OLD,"51",True),(NEW,"51",False),(OLD,"91",False)]:
            new={"freshness":{"from":earliest,"through":NEW},"stores":{SID:{
                "produce:banana":produce("91",0,NEW),"produce:orange":produce("61",780,NEW)}}}
            aliases={"produce:banana":{"chain":[alias]},"produce:orange":{"chain":["61"]}}
            review_price_rows(old,new,"produce",TODAY,produce_aliases=aliases)
            self.assertEqual(new["stores"][SID].get("produce:banana"),produce() if retained else None)
            self.assertEqual(new["stores"][SID]["produce:orange"]["agorot"],780)

    def test_disputed_branch_only_keeps_existing_matches_across_physical_formats(self):
        old={"stores":[book(),book("chain|1|124")]}
        new=deepcopy(old)
        new["stores"][0].update(asOf=NEW,prices={"01234567":500,"1234":400})
        new["stores"][1].update(asOf=NEW)
        review_price_rows(old,new,"catalog",TODAY,blocked_stores={SID})
        self.assertEqual(new["stores"][0]["prices"],{"01234567":300})
        self.assertEqual(new["stores"][0]["asOf"],OLD)
        for kind,prior,fresh in [
            ("national",{"dates":[OLD],"codes":["789"],"stores":{SID:[0,300,0],"b":[0,300,0]}},
             {"dates":[NEW],"codes":["789"],"stores":{SID:[0,700,0],"b":[0,600,0]}}),
            ("produce",{"stores":{SID:{"produce:a":produce()},"b":{"produce:a":produce()}}},
             {"stores":{SID:{"produce:a":produce("51",600,NEW)},"b":{"produce:a":produce("51",600,NEW)}}})]:
            review_price_rows(prior,fresh,kind,TODAY,blocked_stores={SID})
            checked=observations(fresh,kind,TODAY)
            self.assertEqual(next(v[1] for k,v in checked.items() if k[0]==SID),dt.date.fromisoformat(OLD))
            self.assertEqual(next(v for k,v in checked.items() if k[0]=="b"),(600,TODAY))

    def test_saved_ordinary_feeds_round_trip_without_repairs(self):
        aliases=json.loads((ROOT/"server/produce-aliases.json").read_bytes())
        for kind,rel in [("national","dist/data/branch-prices.json"),("catalog","dist/data/catalog.json"),
                         ("online","dist/data/online-stores.json"),("produce","server/produce-observations.json")]:
            old=json.loads((ROOT/rel).read_bytes())
            new=deepcopy(old)
            self.assertEqual(review_price_rows(old,new,kind,dt.date.today(),produce_aliases=aliases),[])
            self.assertEqual(new,old)
