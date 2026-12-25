# Quality assurance · SiekhShuk

## Regional comparison and fresh produce

The regional release passed 93 automated checks. The shopper reproduced an empty results screen for Netiv HaAsara and an “orange” search that returned drinks in unrelated flavors. After the fixes, the shopper repeated the scenarios in both shopping channels and tested additional places. The regression suite covers cross-boundary distances, nationwide estimates, missing local prices, retailer-specific produce codes, delivery charges and kiosk menus. [Regional test results](/en/project/regional-qa/)

## Previous location test run · 24 November 2026

This release passed 61 automated checks covering the pricing engine, server routes and application event handlers. Form tests used simulated browser controls and a simulated location sensor. Live checks contacted the price and photo sources. The shopper report records visual tests of the site itself.

| Area | What the team verified |
| --- | --- |
| Location granted | The test supplied known coordinates near 10 Marmorek Street. The app identified Tel Aviv against the Central Bureau of Statistics boundary. Choosing 2 km sent the same coordinates and radius to the store search and the destination point to the delivery search. |
| GPS failures | Cases included denied permission, unavailable location, timeout, a silent sensor, a lower-accuracy retry, an out-of-range point, an insecure connection and a frame that blocks location sharing. After denial or a blocked frame, shoppers could immediately save a city manually. A blocked frame also offered a link to open the site on its own. |
| Position accuracy | The address database placed 10 Marmorek Street less than a meter from the municipal address register point. Florentin returned a Tel Aviv neighborhood point. An unknown house number did not inherit a street-level match. Near a city boundary, every branch distance matched an independent calculation, including branches in neighboring cities. |
| Complete and split baskets | A store or online seller with a missing price could not appear as a complete offer. The shopper could explicitly request a two-store comparison. The suite checked 96 simulated baskets against every possible distribution of their units between each pair of branches. It verified quantities, line totals, store subtotals and the grand total. Baskets requiring three stores received no two-store plan. |
| Delivery to a point | A point without a recognized locality could match a service polygon published by the supplier. City-level service alone could not qualify a seller for the verified-address ranking, even with cheaper goods. Separate checks covered minimum orders, delivery fees, missing compulsory charges, snapshots and supplier errors. |
| Price source link | Opening a branch produced a link specific to the barcode, subchain, branch and record date. The live link for a liter of Tnuva 3% milk, barcode 7290004131074, at the Shufersal branch at 10 Marmorek Street returned ₪7.35 for 24 November 2026. |

Run `npm test` from the project root. A GPS test with injected coordinates confirms the application path. Eden’s Android device hardware and app-level permissions require a test on that device.

## Historical product photo review

All 38,785 unique barcodes and their display names in the expanded catalog matched the original Shufersal file or Rami Levy and Victory source records. Checks covered check digits, duplicate barcodes and assignment to packaged products. Each branch has its own subset of known prices.

- A distinct photo file opened and decoded for all 28 starter products. The team visually compared the photos with the product names. Before the fix, 13 of 28 had a local photo.
- One product from each of the 14 expanded catalog categories was selected. After adding Shufersal’s official image source and adjusting handling for slow sources, the same 14 barcodes were retested. Pillow opened 12 photos, up from eight, and the team visually reviewed each one. Seven came from Rami Levy, four from Zoozola and one from Shufersal. Ciabatta bread (7290000093031) and paper cups (7290108278675) displayed a missing package photo message. These figures describe the sample.
- An earlier photo source returned sunglasses for barcode 7290000093031, which the retailer file assigns to ciabatta. The check had previously accepted a matching barcode and a valid image file. The team removed the incorrect source and retested the product.

Current checks use `node tests/catalog-photos-live.mjs` for local illustrations and `node tests/photos-live.mjs` for offline archive integrity with Pillow. Public API and asset boundaries are covered by `node --test tests/photo-boundary.test.mjs`.

## Verifying prices and branches

All 5,473 prices and 235 addresses in the snapshot matched the responses used for ingestion. All 21 catalog prices published for Shufersal at 10 Marmorek Street also matched the branch’s official PriceFull file. A live comparison at that address returned ₪6.90 for 80 g Bamba and ₪5.90 for 70 g falafel-flavored Bissli.

A live radius search used two bags of Bamba and one of Bissli. Four branches within 500 m of Marmorek Street in Tel Aviv returned a complete basket. Two branches within 1 km of Agrippas Street in Jerusalem did so. Within 1.5 km of the Tel Aviv–Ramat Gan boundary, seven complete baskets appeared across three cities. An early Jerusalem request returned HTTP 503 and succeeded on retry. Radius coverage depends on documented branch coordinates and available price reports.

Repeat the live comparisons with `node --use-env-proxy tests/api-live.mjs` and `node --use-env-proxy tests/nearby-live.mjs`. The raw price check uses `tests/verify_cached_source.py` with the ingestion response directory and corresponding XML. The expanded catalog check uses `tests/verify_assortment.py` with the XML and cached catalog records.
