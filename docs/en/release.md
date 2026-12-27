# ChicShuk release notes

## 27 December 2026 | Deployment verification after pricebook recovery

Recovery can update a report under the same run ID. Deployment now checks the full report and regional revision on both public hosts with bounded backoff. Price acceptance rules and collection schedules are unchanged.

## Weekly recovery and price data review

The local backup can request one weekly continuation per day when the morning schedule is delayed. It checks the report date, verified progress and provider cooldown again before collection. Each collection stage reports verified gaps and unavailable evidence in the run diagnostics. Price acceptance rules are unchanged.

## Produce ranges during directory updates

Each produce range is checked against its original branch list and price observations. A new weekly index must also match the updated physical branch directory.

## Weekly recovery and branch identity

Weekly collection can resume after a short valid HTTP 503 delay using exports verified on the same Israel calendar day. It allows at most seven passes within the existing request rate and time budget. Each additional pass requires newly verified files. HTTP 429 stops downloads. The morning check can also resume a partial report with verified progress after its cooldown.

The evidence report lists branch numbers shared across subchains without mapping them. A valid dated status zero in current market data rules out an equal or older quote for the same branch, unit and barcode. Direct file diagnostics flag accepted codes that also have inactive rows.

## Publication verification and weekly recovery

When an archive lacks one file, the scheduler reserves its request slot across concurrent workers. Other downloads can proceed once it starts, subject to provider limits. Verified cache hits consume no network requests.

Local recovery identifies the service and compares the complete live report with the published file. Transient failures use the existing budget of 20 checks. Redirects, access denials, rate limits and explicit retry instructions stop verification. Verification never repeats publication.

During a same-day resume, a candidate missing a previously verified chain leaves the exact confirmed snapshot in place and the report partial. Recovery never combines offers from different attempts. It prioritizes archives with fewer files left and records a provider cooldown even after partial success. Price acceptance rules and request limits are unchanged.

## Price publication and branch recovery

The price service parses large snapshots once at startup and searches sorted branch prices directly. The build validates barcode and price ordering. An explicit Cloudflare startup CPU rejection can trigger one retry of the identical private price service after rechecking the deployed version and privacy settings.

A direct-only retry preserves a Shufersal file published yesterday and verified today when the current report and archived data agree. The original date and exclusions stay intact. Daily collection still checks for new publications.

## Recovery after interrupted price exports

Open downloads can finish validation when the weekly provider responds with HTTP 503 and requests a delay. If no chain finished and the stated wait has elapsed, the existing morning job can retry weekly exports once without repeating daily collection. Older offers stay excluded.

An unknown pricebook encoding or an HTTP error without headers preserves other verified branch files. The job reports why Rami Levy listings were skipped and which LAIB listing request failed.

## Regional delivery and nightly recovery

The browser requests groups of branches using a shared directory and price revision. The saved price request contains group numbers only. Wide areas may use the national index. Exact branch filtering stays on the device. Switching areas keeps live rejections in effect.

The private price service handles public price data and comparisons. Accounts and saved baskets remain on the storefront. Unchanged site code can skip uploads on price updates. Once reinstalled, the local task can request a missing daily run at 01:17 Israel time while the user is signed in and online. Price acceptance stays unchanged.

## Changing produce codes

Nightly checks verify that each chain-local produce code identifies one product. Each OVER observation must match the chain, subchain, branch, code and date in its source URL. A retired code can disappear along with its observations. Separate collector tests cover Rami Levy, Carrefour and Keshet examples. Price acceptance and coverage thresholds are unchanged.

## Export recovery and branch discovery

The weekly collector prioritizes chains one verified file short. Repeated 502 and 503 responses across chains limit duplicate requests. A server backoff signal stops new requests. The diagnostic artifact includes `weekly-exports.json` even if no chain completes.

Existing City Market, Rami Levy, Victory and Machsanei Hashuk listings feed `pricebook-candidates.json` when available. Ranking uses incremental historical overlap with uncovered barcodes. It never accepts prices or expands the download list. Shufersal queries are branch-specific.

For an interrupted weekly stage only, `PRICE_RANGE_VERIFIED_ONLY=1` with `PRICE_RANGE_CACHE` recovers complete same-day export sets without network calls. Use the existing same-day weekly resume flow in a separate checkout. The directory and every receipt must match. This path cannot replace the national index. Review the candidate report, withdrawals and active offers before publication.

## More City Market pricebooks and faster local search

Added 25 Shenkar in Holon and 25 Daniel in Tel Aviv. The three branches share one listing. Each pricebook passes independent identity and coverage checks. A request to back off pauses the remaining downloads from this provider.

The browser requests a shared barcode dictionary with prices grouped by branch, date and source. Each shared link is checked once per group. Older clients retain the original response. Both formats share the same freshness check.

## Recovered Rami Levy and Stop Market branch prices

The partial update for 20 December 2026 completed exports for 2 of 13 chains. It added 162,689 offers at 92 branches. Of 3,335 barcodes with a local comparison gap, 2,374 gained at least one verified offer. A reported branch price does not confirm stock.

Local comparisons check the source and date once per weekly branch group and keep an individual evidence link for each barcode. Price acceptance and freshness rules are unchanged.

## City Market Ein Ganim pricebook

The existing direct publication budget now includes 65 Ein Ganim, Petah Tikva. The listing, date, attachment and XML chain, subchain and store IDs must agree. If the latest publication is ambiguous or fails validation, previous prices remain available only as history. A branch price does not establish stock availability.

## Local pricebook recovery

An optional Windows task checks for outstanding same-day pricebooks after the hosted refresh. New data must preserve existing verified branches and pass pull request checks before publication. Concurrent main updates stop publication.

## Same-day pricebook recovery

Two additional daily checks target missing pricebooks. If a retry stops unexpectedly, the previous verified subset is checked against the restored data and branch exclusions before it can remain visible.

## Estimates while checking nearby prices

While a branch comparison is in progress, a saved estimate can show prices from one location, with dates, sources and partial basket counts. The direct pricebook list includes 23 more branches. Afula now uses its verified map point in distance searches.

## Direct branch pricebooks

Official files now cover nine selected Rami Levy, Victory and Machsanei Hashuk locations. Saved prices have a date and a source. They do not confirm stock. Missing pricebooks can be retried separately. Daily and weekly runs report large national and chain-level coverage losses.

## Shop by department

Browse departments and subcategories, then filter by brand, pack size or the lowest estimated in-store price. The price filter uses saved nationwide estimates per pack or kg and hides products without a matching estimate. Classification uses product titles and supplier categories. Unclassified items are available under More products.

Matching listings share a card with a barcode picker. The 125 g blueberry card separates older listings and uncertain pack sizes. The basket and price comparison use the exact item selected. No substitutions are made.

## Browser and release protections

Pages only load scripts from this site and prevent embedding in frames. Release checks now include a local recovery drill with synthetic baskets, dependency checks and verification of the starting commit for price updates.

## Partial price updates

Verified prices can update even when some retailers’ price lists are unavailable. Retained prices keep their original publication dates. If an update problem persists, the status message shows the latest known source date when available. Weekly ranges refresh separately from daily prices.

## Comparing while prices refresh

When retailer checks take time, saved prices appear with their sources and dates. Results update when checks finish. Searches continue even when there is no saved match.

## Saved baskets and price comparisons

Opening or creating a saved basket replaces the active basket, even when empty. Product and quantity changes save automatically. Edit changes the name, description and tag. If the same basket changes on another device, keep local edits as a temporary copy.

Online price checks start alongside branch location lookup. When a feed times out, you can review partial results and retry the affected channel with a longer wait.

## Reinstall ChicShuk

The storefront footer now includes an “Install the app” button even after you dismiss the offer or uninstall the app. It opens the browser installation prompt when available and shows installation instructions otherwise.

## Google sign-in

Worker deployments enable redirect rejection for Google token and signing key requests so the initial requests can run safely.

## Preserve saved basket settings during deployment

Worker uploads retain D1 bindings, text variables and secrets configured in Cloudflare. Sign-in requires both the Google configuration and a connected database.

## Verify the report after publication

Nightly publication now reads the live report with the morning health check client. The entire report must match the current run. Access denial or rate limiting still stops verification immediately.

## Isolate records during nightly refreshes

When a reviewed branch changes identity, the directory keeps its previous details and date and holds new physical prices for review. Other branches can update. Map checks run before price processing.

Invalid records can reuse previous listings or ranges only with valid evidence. When one date covers an entire branch, a conflict may require retaining that branch's previous book. Unverified records are omitted.

The report flags partial updates and counts records under review. Diagnostic files contain the details. Isolated records alone do not trigger another collection that day. Widespread coverage loss blocks the affected source. Publication still requires validated prices and passing checks.

## Weekly refresh reliability

- Keep the previous spelling if the only change is a missing space before a final house number for the same physical branch, chain, name and town. Preserve the reported address separately.
- Download previously complete archives first, with up to three concurrent transfers and a one-hour range budget. Price, date and coverage checks still apply.

## Retaining products across catalog updates

- Search and baskets keep the original barcode and dated description when a weekly catalog omits or changes a listing.
- A changed listing prompts shoppers to verify the pack in place of a price estimate. Basket comparisons still use barcodes and identify affected items.
- A prior listing establishes neither current availability nor a new price. The refresh report counts added, missing and changed listings separately.

## Contact and branch address searches

- Added a dedicated email link to the privacy, accessibility and terms pages in both languages. Controller identification remains under review.
- Five branch addresses from the Maayan 2000, Yohananof and Shufersal directories support search when the original branch record still matches. No price, pin or branch identity changes.

## Directions, installation and public pages

- Project and design documents remain in the repository. Both public and preview servers exclude them.
- Google Maps links use a store destination. Approximate points use route preview and numbered addresses without a point use search.
- A first-visit install offer and menu action provide native installation when supported or browser instructions.
- Bilingual privacy, accessibility and terms pages describe the online service. Controller identity, contact channels and applicable accessibility obligations still need operator review.

## Branch price updates and data quality

- For eight physical Shufersal branches, keep historical observations separate from active offers. An omission in a verified full file does not prove stock status. Older prices for that branch cannot fill the gap in a basket. Weekly estimates keep their own observation dates.
- Reject mismatched branches, older publications and files retaining less than 80% of prior branch barcodes. Hold price moves beyond a factor of five in either direction for review. Flag partial updates and retain barcode and date diagnostics in GitHub Actions for up to 30 days.
- Show refresh health in both languages and check the published report daily. Require valid mandatory fees for complete delivery totals.
- Withhold kiosk menu items and nine map pins pending source review. Keep place listings searchable. Improve English product titles and baking powder search.

## Store listings and map sources

The area guide and public downloads keep business links and withhold 28 historical entries from seven ordering menus while permissions are under review. The map also withholds points from Google business cards and embedded address searches pending independent verification.

## Checkout data publication gate — release candidate

Public online pricebook downloads apply the same permission and expiry checks as basket rankings. The local online data response excludes raw checkout evidence; ordering links remain available. Unit and Worker smoke checks cover the boundary. Source records and Git history are not deleted. Delivery geometry, local menus, photo rights and repository redistribution still need review; no legal clearance or account launch is claimed.

## December 6, 2026 · SiekhShuk in Hebrew and English

Choose English or Hebrew in the site header or during first-time setup. The English site has a shareable address at `/en/`. Your basket and shopping area carry over when you switch languages.

English searches such as `orange` and `orange juice` use the same barcodes and price data as Hebrew. Retailer-supplied names without an English translation are transliterated. The online ordering prompt follows the chosen language.

The shopper test near Netiv HaAsara included two packs of Tnuva milk, loose oranges and netted oranges. A shopper compared both channels, copied the English Shufersal order prompt and switched languages without losing any quantities.

## December 6, 2026 · Prepare an order in chat

Select a store in the online results and choose “Create order prompt.” Review the instructions and copy them into a chat that supports browser control. They include the retailer’s ordering site, locality, products, quantities and available prices. The chat is asked to check stock, delivery charges and the final total, and to get approval before placing the order. Enter your full address and payment details directly with the store. If the browser blocks copying, select and copy the text manually.

## November 24, 2026 release

[Open SiekhShuk](/en/?lang=en) · [Shopper’s report](/en/project/user-test/) · [Issue log](/en/project/feedback/)

## Regional search in small communities

Selecting Netiv HaAsara, Gan HaDarom or Ben Ami brings up local shops, chain stores in neighboring communities and verified delivery options for the moshav. Physical basket comparisons in rural communities default to the 12 nearest mapped stores. You can choose a radius of 1–50 km or limit the search to the locality. Cities start with their municipal area. Distances are measured in a straight line from an address, a chosen location or the locality’s Central Bureau of Statistics reference point.

1. Choose **Both** and enter **Netiv HaAsara**. The directory at the top of the catalog includes Amit and Afik Grocery and delivery links for Shufersal and Rami Levy. The chains’ guest ordering forms were checked. On the test date, Rami Levy’s available delivery slots showed a ₪35.90 fee. The retailer confirms the conditions for a particular address and slot.
2. Search for **orange**. Loose oranges come first with a per-kilogram price and a representative photo. Filter to fresh produce or juices and drinks. Searching for **orange juice** prioritizes drinks. Cards show price ranges and the basket shows an estimate before comparison. Open an item to see the dates, sources and number of branches in the sample.
3. Compare 1 L of Tnuva Mehadrin 3% milk in Netiv HaAsara. In the test, H. Cohen in Sderot was the closest store with a price at ₪7.35, 7.7 km from the locality’s reference point. Rami Levy in Ashkelon quoted ₪7.20 at 11.4 km. The same barcode also cost ₪7.20 in Rami Levy’s online delivery catalog for the moshav.

Of the 38,785 packaged items in the catalog, 37,815 have a saved estimate. Of those, 32,169 have physical store prices and 5,646 have online prices before delivery. A verified per-kilogram price was found for 17 of 19 loose produce items. When a package has no estimate, the site attempts to fetch a price for its barcode during search.

[Shopper’s checks in three moshavim and five cities](/en/project/regional-qa/) · [Kiosk and grocery prices](/en/project/kiosks/) · [Estimate sources](/en/project/price-ranges/) · [Delivery coverage](/en/project/online-coverage/)

## Previous round · Location, packages and photos

### What the shopper checked

The shopper agent compared baskets in the browser, changed city and continued after declining location permission. The run covered a small selection of the featured products. Physical Android geolocation and broad photo coverage across search results had yet to be checked. In the next round, the shopper repeated the actions Eden had reported. The shopper’s report gives the device, how the location was obtained and the observed results.

### Three checks from that round

1. Choose **In store** or **Both**. In the location dialog, share your position or select an address such as **10 Marmorek Street, Tel Aviv-Yafo** and choose a radius. After changing the address, compare the same basket again. A street or neighborhood uses a representative point. When a house number matches, the search uses the address point.
2. Search for **toilet paper** or **dishwashing liquid**. Open a product, check the package or barcode and select a quantity. The built-in catalog includes 38,785 packaged product barcodes from three price lists, with additional results from the public database. Each of the 28 featured products has a photo. When a matching photo is missing, the card says so.
3. Choose a citywide search in **Givatayim** and add **Berman bread, 750 g**, and **Sugat basmati rice**. The main results rank stores that price the complete basket. Expand the option at the end to see the cost of shopping at two stores and which items to buy at each. In the test, the shopper saw ₪25.28 at one store and ₪21.28 across two stores, before travel costs.

The shopper also checked the link between a catalog item, address and price. A 30-roll pack of Lily toilet paper (7290000190853) cost ₪42.90 at Shufersal Deal, 76 Yigal Alon Street, both when searching Tel Aviv and when using a 1 km radius around that address. The branch’s November 24 price file quoted the same amount.

Selecting a unit price opens the source record for that branch and barcode, or the retailer publication used for the amount. For example, the November 24 record for Tnuva 3% milk (7290004131074) at Shufersal Express, 10 Marmorek Street, quoted ₪7.35 per carton. The reported price and date remain available even when the retailer publishes no shelf stock information.

### Coverage at the end of the previous round

| Area | What the site showed |
| --- | --- |
| Location | Device location on request, address, street, neighborhood or area, map point and entire locality. Radius search uses the shopper’s point and branches with identified coordinates. |
| In-store prices | Prices by barcode and branch, computed in agorot for the chosen quantity. Of 1,874 physical stores in the directory, 704 had a verified map point across 87 localities. Locality search also included branches with an address and no map point. [Coverage details](/en/project/coverage/) |
| Online prices | 31 comparable delivery price lists, comprising 30 Wolt Market stores and one Hetzi Hinam list. Results included service area evidence, an item subtotal and the available information on delivery and minimums. [Online coverage](/en/project/online-coverage/) |
| Catalog | Packaged products identified by barcode. Variable-weight items and local store codes require separate identification to compare the same quantity and product across chains. [Sources and photos](/en/project/catalog/) |
| Price-source failure | A national snapshot for 28 barcodes contained 26,659 prices from 1,237 stores, with source dates from November 13–24. A further 52,260 barcode-and-branch prices came from eight full Shufersal files published November 24. A fallback price carries a label and its source date. If the comparison server is also unavailable, the browser can use a smaller snapshot of 5,473 prices from 235 stores in six cities. Radius filtering remains in effect. |

## Team and release process

| Role | What can be checked |
| --- | --- |
| Team lead | Coordinates decisions with Eden, supplies a working link and test scenario, and reports the outcome of fixes. |
| Product manager | Turns shopping needs into acceptance criteria and prioritizes issues. |
| Architect | Checks price lists, addresses, package identity and delivery service boundaries. |
| Designer | Maintains the design system and checks it in the working interface, including mobile widths. |
| Developer | Builds the catalog, comparison engine and shopping flow, and fixes defects. |
| Automated QA | Runs regression tests, cross-checks data against source records and measures basket calculation time. |
| Shopper agent | Shops independently in the browser, compares totals and tries cases with missing information. |
| Support | Receives findings, reproduces them, sends suggested fixes to product and tracks retesting. |

The agents worked in the project conversation. The role definitions, acceptance criteria, code and issue log are kept for future rounds. To report a finding, share the locality and shopping mode you chose, the products you added and what you expected to see.

## Build infrastructure · December 6, 2026

A Markdown-to-HTML converter built with the Python standard library replaced Pandoc. It supports the syntax used by the 13 project documents and blocks raw HTML and links with unsupported schemes. CI includes dedicated converter tests. The change was limited to the documentation build.

## Cloudflare publishing infrastructure

A dedicated Worker named `siekhshuk` was created. A Cloudflare API deployment command and a build-output check that runs without deployment permissions were added. At the time of this entry, connecting GitHub and publishing for the first time still required connection approval and a live-site check. This release concerned publishing infrastructure.
