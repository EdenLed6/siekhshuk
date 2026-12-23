from collections import defaultdict
import gzip
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from xml.etree import ElementTree

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import refresh_online_prices as online
import refresh_assortment as assortment
import refresh_price_ranges as ranges
import refresh_produce as produce
import refresh_snapshot as regional
from retailer_reconciliation import parse_items


DAY = "2026-12-13"
QUOTE = dict(chain="test", sub_chain_id="1", store_id="2", item_code_bare="123", city_code=3,
             is_current=True, item_status=1, item_price="2.50", is_weighted=0, as_of=DAY)
OTHER = dict(QUOTE, item_code_bare="456")


class StatusZero(unittest.TestCase):
    def online(self, rows):
        store = dict(chainId="test", subChainId="1", storeId="2")
        directory = dict(stores=[dict(QUOTE, store_type=2)], truncated=False)
        with patch.object(online, "load", side_effect=[directory, dict(rows=rows, has_more=False)]):
            return online.fetch_store(store, ["123","456"], None)["prices"]

    def regional(self, rows):
        store = dict(id="test/1/2", chainId="test", cityCode=3, city="A", chain="Test", name="Store", prices={})
        with patch.object(regional, "CITIES", {"a":(3,"A")}), patch.object(regional, "geocode"), \
                patch.object(regional, "city_stores", return_value={("test","1","2"):store}), \
                patch.object(regional, "read_featured", return_value=[{"id":"123"},{"id":"456"}]), \
                patch.object(regional, "load", return_value={"chains":[dict(chain="test", source_url="test")]}), \
                patch.object(regional, "add_price_rows", return_value=rows):
            return regional.build(None)["stores"][0]["prices"]

    def produce(self, rows):
        records = produce.market_values([dict(r, is_weighted=1) for r in rows], "test",
                                        {"123":"produce:orange", "456":"produce:orange"})
        return {r[5]:r[2] for r in records if r[0]=="test|1|2"}

    def test_blank_padded_zero_never_creates_a_price(self):
        for collect in (self.online,self.regional,self.produce):
            with self.subTest(collector=collect.__name__):
                self.assertEqual(collect([dict(QUOTE,item_status=" 0 "),OTHER]), {"456":250})

    def test_current_zero_cancels_only_same_or_older_exact_code_in_either_order(self):
        for collect in (self.online,self.regional,self.produce):
            for day in (DAY,"2026-12-14"):
                inactive = dict(QUOTE, item_code_bare="0123", item_status=0, item_price=None, as_of=day)
                for rows in ([QUOTE,inactive,OTHER],[inactive,OTHER,QUOTE]):
                    with self.subTest(collector=collect.__name__,day=day,first=rows[0]["item_status"]):
                        self.assertEqual(collect(rows), {"456":250})

    def test_unrelated_or_older_zero_does_not_hide_current_price(self):
        for collect in (self.online,self.regional,self.produce):
            with self.subTest(collector=collect.__name__):
                self.assertEqual(collect([QUOTE]), {"123":250})
                inactive = dict(QUOTE, item_status="0")
                rows = [dict(inactive,as_of="2026-12-12"), dict(inactive,store_id="3"),
                        dict(inactive,sub_chain_id="9"), dict(inactive,chain="other"), QUOTE]
                self.assertEqual(collect(rows), {"123":250})

    def test_noncurrent_and_unrelated_city_withdrawals_are_ignored(self):
        inactive = dict(QUOTE, item_status=0)
        self.assertEqual(self.regional([QUOTE,dict(inactive,city_code=4)]), {"123":250})
        for collect in (self.online,self.produce):
            self.assertEqual(collect([QUOTE,dict(inactive,is_current=False)]), {"123":250})

    def test_invalid_withdrawal_date_never_cancels_a_valid_quote(self):
        for stamp in (None, "", "unknown", "2027-02-29", "2026-13-01", "9999-12-31"):
            with self.subTest(stamp=stamp):
                inactive = dict(QUOTE, item_status=0, as_of=stamp)
                self.assertEqual(list(regional.active_price_rows([QUOTE,inactive])), [QUOTE])

    def test_direct_xml_reports_mixed_status_without_using_inactive_amount(self):
        code = "7290000060880"
        def item(status, price):
            return (f"<Item><ItemCode>{code}</ItemCode><ItemStatus>{status}</ItemStatus>"
                    f"<bIsWeighted>0</bIsWeighted><ItemPrice>{price}</ItemPrice></Item>")
        active, inactive = item("1", "5"), item(" 0 ", "1")
        for data in (active+inactive, inactive+active, active, inactive):
            prices, audit = parse_items(ElementTree.fromstring("<Root>"+data+"</Root>"), {})
            self.assertEqual(prices, {code:500} if active in data else {})
            self.assertEqual(audit.get("mixedStatusCodes", []), [code] if active in data and inactive in data else [])

    def test_xml_status_zero_exclusion_preserves_empty_and_missing_status(self):
        code = "7290000060880"
        with tempfile.TemporaryDirectory() as folder:
            listing = Path(folder,"listing.xml")
            online_file = Path(folder,"PriceFull7290027600007-002-413-20261213-001000.gz")
            for status in (" 0 ", "0", "1", "", None):
                tag = "" if status is None else f"<ItemStatus>{status}</ItemStatus>"
                raw = f"""<Root><ChainID>7290027600007</ChainID><SubChainID>002</SubChainID><StoreID>413</StoreID>
                <Item><ItemName>Milk</ItemName><ItemCode>{code}</ItemCode><ItemPrice>2.50</ItemPrice>
                {tag}<bIsWeighted>0</bIsWeighted><ItemType>1</ItemType></Item></Root>""".encode()
                listing.write_bytes(raw)
                online_file.write_bytes(gzip.compress(raw))
                accepted = status not in (" 0 ", "0")
                expected = {code:250} if accepted else {}
                with self.subTest(status=status,source="assortment"):
                    self.assertEqual([r[0] for r in assortment.shufersal(listing)], [code] if accepted else [])
                with self.subTest(status=status,source="direct"):
                    self.assertEqual(parse_items(ElementTree.fromstring(raw),{})[0],expected)
                with self.subTest(status=status,source="online"):
                    self.assertEqual(ranges.online_quotes(Path(folder),{code},True)[0],expected)

    def test_cached_produce_withdrawal_overrides_another_page_but_not_an_alias(self):
        with tempfile.TemporaryDirectory() as folder:
            active = dict(QUOTE, as_of=produce.RUN_DATE.isoformat(), is_weighted=1)
            pages = [[active, dict(active, item_code_bare="456", item_price="4.50")],
                     [dict(active, item_status=0, item_price=None)]]
            for i, rows in enumerate(pages):
                Path(folder, f"{i}.json").write_text(json.dumps(dict(table="prices_market", rows=rows)))
            aliases = [("produce:orange","test",code) for code in ("123","456")]
            with patch.object(sys,"argv",["refresh_produce","--cache",folder,"--cached-only"]), \
                    patch.object(produce,"verify_records",return_value=aliases), patch.object(produce,"save") as save:
                produce.main()
            quote = save.call_args.args[1]["test|1|2"]["produce:orange"]
            self.assertEqual((quote["code"],quote["agorot"]),("456",450))

    def test_produce_xml_whitespace_zero_never_creates_a_quote(self):
        xml = """<Root><ChainID>7290027600007</ChainID><SubChainID>1</SubChainID><StoreID>2</StoreID>
        <Item><ItemName>תפוז</ItemName><ItemCode>123</ItemCode><ItemPrice>2.50</ItemPrice>
        <ItemStatus> 0 </ItemStatus><bIsWeighted>1</bIsWeighted><UnitQty>kg</UnitQty></Item></Root>"""
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder, f"PriceFull-{produce.RUN_DATE:%Y%m%d}-001.gz")
            path.write_bytes(gzip.compress(xml.encode()))
            observations = {}
            produce.primary(path,defaultdict(lambda:defaultdict(set)),observations)
            self.assertEqual(observations,{})
