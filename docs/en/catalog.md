# Catalog and product photos

On November 24, 2026 the catalog contained 38,785 distinct packaged-product barcodes. Browse 14 departments, search by name, manufacturer, pack size or barcode, and load further results. Leading zeroes can be omitted for lookup. Product details show the barcode, manufacturer and measure available from the sources. When the pack size is unknown, the card itself shows the barcode.

## Fresh produce and search intent

An orange or oranges search starts with loose oranges per kilogram. Choose fresh fruit and vegetables, juices and drinks, or other products. Orange juice starts with juices. Tapuzina can be searched by brand. Its grape drink is excluded from a search for oranges. Filters also cover department, brand or manufacturer and pack size. Alternative retailer names are searchable. Recognized starter products retain their reviewed consumer brand on the card.

The 19 produce entries each have an internal catalog ID mapped to equivalent descriptions and local codes in individual chains. Regular oranges use code 1552 at Carrefour, 122 or 7290000000122 at Rami Levy, and 7290000964508 in a Shufersal price book. A price per kilogram requires an item marked as weighed and a unit of 1 kg or 1,000 g. Product matching uses the whole description. Juicing, blood, organic and netted oranges have separate entries. When a branch reports several equivalent codes for one product, the snapshot retains its lowest price on the latest report date. [Official Shufersal prices](https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=2&storeId=413) · [Weighed item records](https://www.over.org.il/api/prices/table/prices_products?q=%D7%AA%D7%A4%D7%95%D7%96&is_weighted=1&current=true)

The November 24 snapshot contained 9,584 product/branch prices for 19 produce types at 1,031 source branch IDs. We combined Shufersal branch files with the chain price table. The 30-day window, October 26 through November 24 inclusive, excluded 530 product/branch pairs last verified earlier. Loose oranges had mapped product codes in 22 chains and recent prices from 912 branch IDs in 13 chains. Matching the physical store directory yielded estimates for 17 of 19 products. Loose juicing oranges and loose potatoes had no exact physical branch match. Location and store-type filters also apply at comparison time. Every price line retains source, date, retailer item code and agorot per kg. [Rami Levy example](https://www.over.org.il/api/prices/table/prices_market?chain=cerberus%3Aramilevi&sub_chain_id=1&store_id=19&item_code=7290000000122&current=true)

All 19 produce entries have a visually reviewed local illustrative photograph of the fruit or vegetable, including variety or packaging where applicable. The credits list sources, photographers, licenses and format changes. [Photo credits](/en/photo-credits/)

## Catalog sources

| Source | Unique barcodes before merging chains |
| --- | ---: |
| [Shufersal PriceFull, store 413](https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=2&storeId=413) | 14,710 |
| [Current Rami Levy product records at Over](https://www.over.org.il/api/prices/table/prices_products?chain=ramilevi&current=true&limit=1) | 24,232 |
| [Current Victory product records at Over](https://www.over.org.il/api/prices/table/prices_products?chain=victory&current=true&limit=1) | 14,679 |

Merging requires a valid check digit and filters weighed products, internal codes and inactive records from the packaged catalog. Department assignment uses the retailer's description. Unclassified items appear under Other products. The initial catalog remains accessible if national search is slow. A separate query prices the selected products at each branch.

National search reads additional chain publications through Over. Pagination continues through the product table and deduplicates barcodes. A live coffee search returned 100 barcodes in its initial batch and 227 new ones on the next page. [Data source documentation](https://www.over.org.il/api)

## Package photos

All 28 starter products have a local photograph with documented provenance. A further 101 photos from common searches are stored on site, 91 from Rami Levy and 10 from Zoozola. All 129 files decoded successfully and had their SHA-256 checked. The extra 101 thumbnails also received a gallery review.

For other barcodes the service tries Rami Levy, the official Shufersal product page, Open Food Facts, then Zoozola. For Shufersal it checks the barcode on both page and image URL. For the latter two providers it checks the barcode and published image URL in the metadata. A valid photo needs a supported format and at least 48 pixels on each axis. An unavailable source falls through to the next one. Products with no suitable image display a missing package photo label.

Shopper QA checked toilet-paper images in the browser. Separate QA reviewed 28 starter photos and a sample of 14 departments. A supplier linked sunglasses to ciabatta barcode 7290000093031. That link was blocked and a regression test added. A repeat check of the 14 barcodes found 12 visibly matched package photos. The bread and hot-drink paper cups retained missing-photo labels. A decodable file alone cannot verify the current package design.

In a repeat test, the top five results for toilet paper, Tnuva milk, Bamba, coffee, tuna, diapers, olive oil and shampoo all had readable photos (40 results). National search answered four of the eight queries in time. The remaining results and photos came from the local catalog. Coverage elsewhere depends on supplier records and availability.

### Refresh and verification

```
python3 scripts/refresh_assortment.py
python3 scripts/refresh_produce.py --cache /tmp/sal-produce-2026-11-24
python3 scripts/fetch-photos.py
node --use-env-proxy scripts/warm-product-photos.mjs
node --test tests/catalog-search.test.mjs tests/catalog.test.mjs tests/produce-search.test.mjs
node --use-env-proxy tests/catalog-photos-live.mjs
node --use-env-proxy tests/photos-live.mjs
```

Pass a saved Shufersal XML file with `--shufersal-xml`. The `--cache` option saves original responses in the chosen working directory. Use a new cache directory per source day. Compare every barcode and name against the same XML and cache using `tests/verify_assortment.py`. Starter photo details are on the photo credits page and in `/data/photo-provenance.json`. Saved search photos are in `/data/search-photo-provenance.json`. Live photo provenance is available at `/api/photo?barcode=BARCODE&info=1`.

For produce, pass a directory of Shufersal PriceFull files with `--primary-dir`. Use `--cached-only` to rebuild from already downloaded pages. Each retrieval date must have its own cache.
