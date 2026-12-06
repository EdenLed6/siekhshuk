# Price data architecture

## Sources and scope

Israel's Consumer Protection and Fair Trade Authority lists the large retailers' price publications. Each retailer publishes files by branch. A full price file reports a product price at publication time. Separate files cover changes, promotions and branches. Establishing stock on a shop floor requires additional information from the retailer.

The application also uses Over, an independent public service that brings the publications together. The team tested product searches, branch lists, price rows and basket calculations by city.

[Consumer Protection Authority](https://www.gov.il/he/departments/consumer_protection_and_fair_trade_authority/govil-landing-page) · [Over API](https://www.over.org.il/api) · [OpenAPI schema](https://www.over.org.il/openapi.json) · [Retailer sources and dates](https://www.over.org.il/api/prices/chains) · [Shufersal Express Marmorek 380 full file](https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=2&storeId=380) · [Tel Aviv municipal address layer](https://gisn.tel-aviv.gov.il/ArcGIS/rest/services/IView2MapHeb/MapServer/33)

## Place, online and catalog directories

Radius searches use the nationwide branch directory. A product barcode's price is linked to the chain, subchain and branch IDs. [Branch coverage](/en/project/coverage/) · [Catalog and photos](/en/project/catalog/) · [Online coverage](/en/project/online-coverage/)

## Small fallback for the 28 starter products

1. Each package has a GTIN-13 barcode with a verified check digit. Short names, sizes and brands come from the published descriptions. Similar names with different barcodes remain separate choices.
2. Each city has a directory of physical branches with matching locality code, address and store type. An explicit chain filter excludes pharmacies and delivery hubs. AM:PM is filtered within Dor Alon. Records missing an address or locality code, and branches identified as fulfillment facilities, are omitted.
3. The service queries current rows of `prices_market` for each city and group of barcodes. Each row must match a listed branch and the exact package. Weighed items, nonpositive prices, fractional agorot and conflicting prices for an item at one branch are excluded from this package snapshot.
4. A price is stored as integer agorot. Missing prices remain missing. The data includes the date, the community service's branch record and the retailer's original portal. Observation dates are separate from build dates.
5. Tel Aviv–Yafo addresses are checked against the municipality's point layer. A unique street and house-number match supplies both coordinates and a source record. City search can still use an unlocated address. Radius searches measure straight-line distance.
6. Once validation passes the new public file replaces the old one atomically. A failed import leaves the earlier version available. Start a fresh cache directory for a new refresh so that old responses cannot carry forward.

## Refresh

From the project root, with Python 3.10+ and access to the public sources:

```sh
python3 scripts/refresh_snapshot.py
```

This command needs no API key or external Python packages. It writes `dist/data/catalog.json`. Use `--cache /path/to/new-directory` to resume interrupted downloads or inspect the original responses. Publish a new version to distribute the result. Add starter products to `scripts/featured-products.tsv`. New cities require a name and a CBS code in `CITIES`.

## Requests while shopping

Catalog searches return product names, barcodes, package measures and units, weighed status and reporting chains. Basket results contain unit prices, quantities, line totals, branch and date, matched-item count and missing barcodes. Each requested barcode must appear once with the correct quantity before a basket can rank as complete. A partial basket has a subtotal and a list of missing items. Promotions, membership, actual availability, delivery and journey times require separate evidence.

The public provider's basket endpoint is capped at 50 branches. The application instead pages through city product records in `prices_market`, validates them and computes branch baskets. A radius requires mapped branch coordinates as well as prices. If the service is down, the snapshot can answer only for the barcodes and branches it contains, with its date and coverage visible.

## Extending the data pipeline

If demand, refresh frequency or dependency costs justify independent ingestion, the unit of work is a chain/subchain/branch file. Retain the raw source, date and branch association. Build a complete state from a full file, then apply changes chronologically and idempotently. A provider failure should expose the branch's last publication date. A promotion engine should accept only rules whose behavior can be verified against known baskets.

### Conflicting branch locations

Three erroneous branch/city combinations were excluded after manual review. The evidence for each conditional exclusion is in `dist/data/branch-exclusions.json`. The filter applies only while the city code is wrong. Rami Levy 64 in Or Akiva and Shufersal 368 in Nesher had been assigned to Haifa. Carrefour 752 in Ramat Efal, Ramat Gan, had been assigned to Tel Aviv. Additional corrections require identifiable external evidence. [Rami Levy directory](https://www.rami-levy.co.il/he/stores-accessibility) · [Carrefour branches](https://brand.carrefour.co.il/branches?iframemode=1) · [Shufersal HaMarganit address](https://easy.co.il/page/22181651)

## Selecting a location and channel

The device resolves localities against 1,231 CBS boundary areas. The November 23, 2026 OpenStreetMap snapshot adds 158,385 address points, 36,542 street records and 1,340 neighborhoods and areas in 651 locality files. A shopper can select a point, street, address or device location. A missing house number can optionally be looked up in an external address register. The chosen location is saved on the device.

The comparison API receives the point by POST. Physical search uses the requested radius. Online search checks published delivery areas associated with online price lists. External price requests contain store IDs and barcodes. A locality alone supports area comparisons. The retailer confirms address, cost and slot at checkout. [Online coverage and evidence](/en/project/online-coverage/)

The address index is built by `scripts/refresh-address-index.py` from Geofabrik's Israel and Palestinian Territories PBF file. Each channel uses its own price list. Online refresh procedures are in the delivery coverage report. [Geofabrik](https://download.geofabrik.de/asia/israel-and-palestine.html)

## Finding stores near a settlement

For a regional council settlement, the default is the 12 mapped physical stores nearest the locality reference point. Cities default to stores inside their boundaries. Shoppers can switch to nearest stores, a listed radius from 1 to 50 km, or stores within the locality. GPS, a selected address or a map pin takes precedence. Straight-line searches can cross municipal boundaries.

The 2023 CBS locality file provides reference coordinates and regional council membership. `scripts/refresh-locality-anchors.py` reads each page, verifies counts and converts EPSG:2039 to WGS84 with pyproj. The index has 1,221 localities with population and valid coordinates. These are explicitly approximate points. Address-specific delivery checks use a point supplied by the shopper. [CBS locality data](https://data.gov.il/he/datasets/lamas/localities-in-israel/d47a54ff-87f0-44b3-b33a-f284c0c38e5a)

A POST to `/api/basket` with `lat`, `lon` and `searchMode: "nearest"` selects branches by distance before requesting prices. A radius request supplies `radiusKm`. Clients with only a locality can send `city` with `searchMode` set to `nearest` or `radius`. The server returns the reference point's source and year in `origin`, considered branches in `locations`, and quoted prices in `results`. The screen distinguishes the cheapest complete basket and the nearest complete basket, then lists addresses by distance. Branches without prices retain their directory entry. A price report does not guarantee stock.

Run `node --test tests/settlement-nearby.test.mjs` for independent branch selections in Netiv HaAsara, Gan HaDarom, Ben Ami, Haifa, Nahariya, Tel Aviv, Be'er Sheva and Eilat. The tests cover six radii per locality and baskets with no quotes.
