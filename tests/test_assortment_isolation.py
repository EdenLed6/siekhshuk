import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import refresh_assortment as catalog


def row(code, name="Food"):
    return dict(item_type="1", is_weighted="0", item_code=code, item_name=name,
                manufacturer_item_description="", manufacturer_name="Brand",
                quantity="500", unit_qty="g")


class AssortmentIsolation(unittest.TestCase):
    def test_invalid_xml_price_does_not_discard_good_sibling(self):
        prices = ["invalid", "NaN", "Infinity", "0", "-1", "5.90"]
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "source.xml"
            items = [f"""<Item><ItemType>1</ItemType><bIsWeighted>0</bIsWeighted>
                      <ItemPrice>{price}</ItemPrice><ItemName>Food</ItemName>
                      <ItemCode>7290017088822</ItemCode></Item>""" for price in prices]
            path.write_text("<Root>" + "".join(items) + "</Root>")
            self.assertEqual([p[0] for p in catalog.shufersal(path)], ["7290017088822"])

    def test_malformed_rows_keep_page_offset_and_non_product_raw_entry(self):
        bad = row("7290008344272")
        pages = [dict(rows=[None, {}, dict(bad, quantity="9"*400), dict(bad, item_name=["bad"]),
                            row("7290017088822")], has_more=True),
                 dict(rows=[row("7290000000091", "דמי משלוח - אתר אינט")], has_more=False)]
        with patch.object(catalog, "cached", side_effect=pages) as cached:
            products = catalog.chain_rows("victory", None)
        self.assertIn("offset=5&", cached.call_args.args[0])
        self.assertEqual([p[0] for p in products], ["7290017088822", "7290000000091"])

    def test_bad_page_contract_remains_a_source_failure(self):
        for page in [dict(rows={}, has_more=False), dict(rows=[], has_more=True),
                     dict(rows=[row("7290017088822")], has_more=None),
                     dict(rows=[row("7290017088822")], has_more=0)]:
            with self.subTest(page=page), patch.object(catalog, "cached", return_value=page):
                with self.assertRaises(ValueError):
                    catalog.chain_rows("victory", None)

    def test_bad_quantity_or_missing_name_is_reviewed_without_text_or_price_leakage(self):
        invalid = row("7290017088822", "Example")
        inputs = [dict(invalid, quantity="NaN"), dict(invalid, quantity=float("inf")),
                  dict(invalid, item_name=" "), dict(invalid, quantity="-20")]
        reviews = []
        with patch.object(catalog, "cached", return_value=dict(rows=inputs, has_more=False)):
            self.assertEqual(catalog.chain_rows("victory", None, reviews), [])
        self.assertEqual(reviews, [dict(source="victory",code=invalid["item_code"],
                                        reason="invalid_source_listing",action="omitted")] * len(inputs))
        self.assertNotIn("Example", json.dumps(reviews))

    def test_weekly_source_conflict_keeps_saved_name_brand_and_pack(self):
        original = json.loads((catalog.ROOT / "dist/data/assortment.json").read_bytes())["rows"][:12]
        prior = dict(updated="2026-01-01", rows=original)
        conflict = [original[0][0], "Conflicting name", "Wrong brand", "20 ml", "Other"]
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "scripts").mkdir()
            (root / "scripts/featured-products.tsv").write_text("barcode\tname\tbrand\tsize\tcategory\n")
            dest = root / "dist/data/assortment.json"
            dest.parent.mkdir(parents=True)
            dest.write_text(json.dumps(prior))
            with patch.object(catalog, "ROOT", root), patch.object(sys, "argv", ["refresh", "--cache", tmp]), \
                    patch.object(catalog, "shufersal", return_value=original + [conflict, original[1]]), \
                    patch.object(catalog, "chain_rows", return_value=original[1:]):
                catalog.main()
            current = json.loads(dest.read_bytes())
            self.assertEqual(catalog.catalog_index(current["rows"]), catalog.catalog_index(original[1:]))
            self.assertEqual(current["preserved"], [[original[0], prior["updated"], "missing"]])
            reviews = json.loads((root / "catalog-review.json").read_bytes())
            self.assertEqual([(r["code"], r["reason"]) for r in reviews],
                             [(original[0][0], "conflicting_source_listing")])
