# Prices before selecting a store

Product cards and the cart show a nationwide estimate before a comparison. A barcoded price applies to the exact package. A loose-produce price is per kilogram of the item described. Loose and netted oranges have separate estimates.

Each estimate includes minimum and maximum shelf prices, distinct branch and chain counts and source dates. One branch is labeled as a single reported price. Identical prices across branches are labeled as a uniform sample price. Missing data has its own status. Product details link to the observations behind the two endpoints.

Adding the low and high prices of the selected quantities produces a basket estimate. The endpoints can come from different stores. After selecting the area and channel, the comparison recalculates the exact basket separately for each branch.

If no physical quote is available for the exact package, a Shufersal online quote can appear as an online price before delivery. This is a single online store's product price. Eligibility depends on the delivery area. When physical observations are available, the national in-store estimate uses those branches. [Online price book](https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=2&storeId=413)

## Coverage on November 24, 2026

| Measure | Count |
| --- | ---: |
| Exact packages in catalog | 38,785 |
| Packages with a saved estimate | 37,815 |
| Packages with physical store prices | 32,169 |
| Packages with online prices only | 5,646 |
| Packages with on-demand lookup because a saved estimate is missing | 970 |
| Fresh produce entries with a verified per-kg price | 17 of 19 |
| Physical branches contributing observations | 1,241 |
| Accepted price observations | 2,575,819 |

The window includes the check day and the preceding 29 days. This release accepted October 26 to November 24. The reported prices actually included were dated November 13–24. The rule applies to in-store, online, weighed and live-query observations. A saved range ages out when one of its underlying endpoint dates falls outside the window.

Sources include Victory's complete current price file, sampled source rows from Rami Levy, Shufersal, Carrefour and Tiv Taam, and the dated sources below. The downloadable index records how many source rows each sample examined. Some failed checks for identity, unit, date or branch.

Loose oranges ranged from ₪3.90–12.90/kg across 737 physical branches. Netted oranges ranged from ₪2.90–9.90/kg across 258 branches. Loose juicing oranges and loose potatoes had no verified link between a recent quote and a particular physical branch. [Rami Levy branch orange price](https://www.over.org.il/api/prices/table/prices_market?chain=cerberus%3Aramilevi&sub_chain_id=1&store_id=19&item_code=7290000000122&current=true)

## Sources and calculation

For each available chain, three public files identify item units/barcodes, regular shelf prices and publication dates by branch. The join uses chain, subchain, branch and package barcode. Fresh produce additionally requires the chain-specific item code and kilogram unit. [Source documentation](https://www.over.org.il/api) · [Download estimate data](/data/price-ranges.json)

One observation in agorot is accepted per product and branch. Identical reports count once. Inactive items, conflicting prices at the same branch, nonpositive amounts and fractional agorot are excluded. Units and weights are checked at item level. The shelf price field supplies the amount. Promotion and membership files are outside this calculation.

Sources also include previously verified prices and copies of official Shufersal branch files. For packages absent from the local index, the server queries the exact barcode, reads every page and calculates the physical branch endpoints. An incomplete search reports source availability. [Shufersal file publication](https://prices.shufersal.co.il/) · [Live shelf prices](https://www.over.org.il/api/prices/table/prices_market)

## Refresh

```sh
python3 scripts/refresh_price_ranges.py
node --test tests/price-ranges.test.mjs
```

Use `--sample-rows 250000` for a bounded sample of a source that has not yet been cached. Use `--offline` for previously downloaded responses. The script atomically updates `dist/data/price-ranges.json` and records coverage counts, complete versus sampled sources, the dates of the range and the branch IDs behind both prices.
