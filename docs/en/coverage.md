# Store and shelf-price coverage

The comparison ranks branches in the selected area that report a price for every item. Searching within a locality includes branches with an address even if their coordinates are unknown. A radius around an address, neighborhood, street or device location can cross a municipal boundary.

## Branch directory

The import reads all pages of active records. A branch is identified by chain, subchain and store number. Convenience stores can qualify as physical stores. Pharmacies, fulfillment centers and branches with a known conflicting city are excluded from the physical supermarket comparison. The government emergency directory provides independent evidence for some addresses. [Branch directory](https://www.over.org.il/api/prices/table/prices_stores) · [Regulator’s price publication list](https://www.gov.il/he/pages/cpfta_prices_regulations)

| Records | November 24, 2026 |
|---|---:|
| Active records, all channels | 2,452 |
| Source chain IDs, including pharmacies and online | 33 |
| Physical stores | 1,874 |
| Physical stores with verified coordinates | 704 |
| Physical stores awaiting verified coordinates | 1,170 |
| Localities with a mapped branch | 87 |
| Physical chains represented on the map | 29 of 29 |

The physical list excludes 490 pharmacy records, 79 fulfillment records, six non-stores and three known city conflicts. Local shops and retailers without suitable publications may be absent altogether.

Location sources include Carrefour and Victory branch maps, the Tel Aviv municipal register, the Ministry of Economy's emergency directory, OpenStreetMap house points and the address register exposed through Over. Matching requires a city, street and house number, or a verified match to the retailer's own map. The emergency directory contains 658 sites, a smaller number of which match addresses in the price directory. Distances require evidence for the particular point. [Ministry of Economy data](https://data.gov.il/he/datasets/moital/iron-branches/f7d9c47e-3414-4524-a187-a0f0e057b08a) · [Carrefour](https://brand.carrefour.co.il/branches?iframemode=1) · [Victory](https://www.victory.co.il/branches/) · [OpenStreetMap](https://www.openstreetmap.org/copyright) · [Address register](https://www.over.org.il/openapi.json)

Mahsanei HaShuk 91 was reported as being in Tel Aviv. Its verified address is 128 Jabotinsky Street, Ramat Gan. The display was corrected while retaining the original entry and evidence. Ministry record 579 lists Shufersal Deal 229, 76 Yigal Alon Street in Tel Aviv, with the two parts of the street name reversed. Both records match the same city and house number. [Ramat Gan branch listing](https://www.d.co.il/80021803/35760/) · [Shufersal ministry record](https://data.gov.il/api/3/action/datastore_search?resource_id=f7d9c47e-3414-4524-a187-a0f0e057b08a&filters=%7B%22_id%22%3A579%7D)

## Coverage by reporting chain

| Chain | Active records | Physical stores | Mapped for distance |
|---|---:|---:|---:|
| Shufersal | 418 | 318 | 130 |
| Paz Retail and Energy | 242 | 242 | 28 |
| Dor Alon | 157 | 155 | 44 |
| Carrefour | 147 | 143 | 127 |
| Ray Market | 129 | 121 | 27 |
| Rami Levy Shivuk Hashikma | 99 | 97 | 48 |
| Netiv HaHesed – Super Chesed | 91 | 90 | 31 |
| Freshmarket | 73 | 73 | 32 |
| City Market | 72 | 71 | 35 |
| Mahsanei HaShuk | 72 | 68 | 21 |
| Victory | 70 | 68 | 42 |
| Almashhadawi King Store | 48 | 48 | 4 |
| M. Yohananof & Sons | 51 | 48 | 1 |
| Tiv Taam | 54 | 47 | 26 |
| G.M. Maayan 2000 (07) | 38 | 38 | 15 |
| Zol UveGadol | 35 | 35 | 13 |
| City Tzafrir | 32 | 31 | 6 |
| Super Yuda | 26 | 26 | 21 |
| Keshet Teamim | 28 | 25 | 6 |
| Osher Ad | 24 | 24 | 8 |
| Shefa Birkat Hashem | 22 | 22 | 7 |
| Shuk HaIr | 26 | 18 | 4 |
| Super Bareket | 15 | 15 | 7 |
| Dabach | 12 | 12 | 1 |
| Hazi Hinam | 13 | 12 | 10 |
| Stop Market | 11 | 11 | 6 |
| Politzer | 8 | 8 | 1 |
| KT Imports and Marketing | 4 | 4 | 1 |
| H. Cohen | 5 | 4 | 2 |
| Good Pharm | 85 | 0 | 0 |
| Mishnat Yosef – KT Imports and Marketing | 1 | 0 | 0 |
| Super-Pharm Israel | 307 | 0 | 0 |
| Wolt Market | 37 | 0 | 0 |

The complete directory includes store IDs and location evidence for each mapped branch. [Download branch data (JSON)](/data/branches.json)

## Prices and dates

A shelf price belongs to the full package barcode and specific branch. Amounts are computed in agorot. Invalid zero prices, loose goods in package comparisons, conflicting prices and inactive products are excluded. Each line carries its source date. The existence of a price file does not establish current shelf availability. [Shelf-price rows](https://www.over.org.il/api/prices/table/prices_market)

When a query fails, the server retries by city or branch and checks the original branch identity again. The November 24 snapshot contains 26,659 observations of 28 barcodes at 1,237 physical branches, each dated November 13–24. Cached nationwide observations are marked and used in case of live-source failure.

Eight Shufersal PriceFull files downloaded on November 24 supplied 52,260 prices for 9,143 distinct barcodes in Tel Aviv–Yafo, Jerusalem, Haifa, Be'er Sheva, Eilat, Karmiel and Ashdod. Chain, subchain and branch IDs were checked against the directory. The stored price links to the retailer's publication, including products missing from the national index. An explicit live inactive, zero-price or conflicting record prevents fallback from overriding it.

The Shufersal Deal 229 file for November 24 contained 24 of the 28 starter products. All 24 prices matched the nationwide record to the agora. Tnuva 5% white cheese, 250 g, barcode 7290000048185, was ₪5.87. Osem spaghetti, 500 g, barcode 7290000060880, was ₪6.50. The full file also listed Lily toilet paper, barcode 7290000190853, at ₪42.90. [Shufersal 229 full file](https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=2&storeId=229)

## Refresh

Update the address index first. The mapping script uses Python 3 and pyproj to convert the Israeli grid to WGS84. The directory and per-chain counts are written to `dist/data/branches.json`. The last command updates coordinates in the browser price snapshot.

```sh
python3 scripts/refresh_branches.py --register
python3 scripts/refresh_branch_prices.py
python3 scripts/refresh_retailer_pricebooks.py
python3 scripts/refresh_snapshot.py --enrich-coordinates
```
