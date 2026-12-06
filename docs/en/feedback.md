# Support and shopper feedback

## Reports from Netiv HaAsara, November 24, 2026

| Report | Fix | Verification |
| --- | --- | --- |
| Choosing Netiv HaAsara showed an empty screen for both channels. | Physical searches cross locality boundaries by distance. Online results list retailers with confirmed service to the village, with matching prices where available. | The shopper compared Tnuva milk, narrowed the radius to 1 km, then returned to the nearest branches. |
| “Orange” returned mainly drinks. | Added loose fruit, ranking by search intent and filters for product type. | The shopper searched for “orange” and “orange juice,” used a filter and compared 1 kg of oranges. |
| Shoppers could not estimate product cost before comparison or look up the local kiosk. | Product cards show a range with dated sources. The area guide includes business records and identifiable menu prices. | The shopper opened the price sources and local grocery listing. Research found no verified public price list for Amit and Afik Grocery. |

[Regional retest](/en/project/regional-qa/) · [Kiosk research sources](/en/project/kiosks/)

## Reporting to Eden and the team

In the project chat, Eden can describe the action she tried and what appeared. For a checkout-price difference, include the branch name and city, barcode and package size, quantity, observation date, displayed price and whether a public promotion applied. A cropped image showing the item and price can help. The shopper agent records what they saw in the version tested. Every ticket identifies its source and supporting evidence.

## Ticket handling

| Stage | Owner | Deliverable |
| --- | --- | --- |
| Intake and reproduction | Support | ID, action, expected and observed outcomes, version and reporter. For prices, also record the price source and its date. |
| Prioritization | Product manager | Product requirement, impact, response and acceptance criteria. A wrong total, wrong package identity or incomplete basket ranked as a winner suspends the affected recommendation. |
| Fix | Developer, architect or designer | Update implementation, data ingestion or wording according to the cause. |
| Verification | QA and shopper | QA reproduces and verifies the fix. The shopper repeats the failing journey. Document any verification still outstanding. |
| Response | Support and team lead | Explain the outcome in shopping terms and give the version and link or steps for a retest. |

## Ticket log

### F01 · A zero price could win

| Field | Details |
| --- | --- |
| Source | QA-01, automated reproduction in the comparison engine using synthetic data. |
| Reproduction | Add one package. Provide a branch reporting a base price of zero and another reporting 300 agorot. |
| Result | The first branch appeared with a complete zero-cost basket. |
| Impact | An invalid source price could produce an incorrect recommendation. No shopper received this price in the reported case. |
| Product proposal | P04 and P05. Treat a zero shelf price as missing when comparing individual packages. A free-unit promotion would need separate support for its terms. |
| Acceptance | Only the branch at 300 agorot qualifies as complete. The zero-price branch is missing the item. |
| Status | Closed after engine verification. QA confirmed that only the 300-agorot branch had a complete basket and that zero counted as missing. |

### F02 · An inactive item and an invalid price completed a basket

| Field | Details |
| --- | --- |
| Source | QA-02, synthetic API test. |
| Reproduction | Compare three packages priced at ₪3.90, ₪1.235, and ₪3.20 with the last one marked inactive by the source. |
| Result | The service returned a complete basket at ₪8.34. |
| Impact | An ineligible record could complete a basket that should be partial. The report involved no actual shopper or price displayed in production. |
| Product proposal | P04 and P05. Accept active package records with a positive price representable in whole agorot. Report missing data when no record qualifies. |
| Acceptance | The example has a partial subtotal of ₪3.90. Both other packages are shown as missing. |
| Status | Closed after independent QA verification. The service returned 390 agorot and two missing items. |

### F03 · Searching removed the known Bissli package size

| Field | Details |
| --- | --- |
| Source | QA-03, real search response cross-checked against the display for barcode 7290000066134. |
| Reproduction | Compare the catalog's Bissli card with a search for the same barcode after the upstream search finishes. |
| Result | The known 70 g size disappeared and the snacks-and-sweets category became generic. |
| Impact | The shopper had difficulty identifying the requested package. The barcode and price match were still correct. |
| Product proposal | P01 and P09, medium priority. When records have the same barcode, retain known package size and detailed category. |
| Acceptance | The search still shows 70 g and the matching snack category. |
| Status | Closed. After live search the shopper saw one Falafel Bissli card in Chrome, listing Osem, 70 g, under snacks and sweets. |

### Reports from the shopper and designer

| ID and source | Reproduction and observation | Product request and acceptance | Status |
| --- | --- | --- | --- |
| U01 · Shopper | In Tel Aviv, two cartons of 3% milk and spaghetti returned 173 branches. All 116 complete results came before partial branches, with promotion and stock terms at the bottom. | P05–P07. Show pricing terms and counts near the first result. Let shoppers reach partial branches immediately and expand groups on demand. | Closed. The shopper verified an explanation and counts at the top and five offers plus an expand control per group. |
| U02 · Shopper | The source header showed November 22, 2026. The winner had a November 24 price and another branch a November 23 price. The header date was unclear. | P06. Identify the oldest date in the header or show a range. Retain each branch’s actual reporting date. | Closed. The shopper verified a heading for dates at branches with prices and a range of November 22–24. |
| D01 · Designer, mobile | With one milk carton, the basket and accessible button label used the plural “1 units.” | P09. Use “one unit” and check the spoken text. | Fixed. The designer verified singular wording in the mobile heading, button and screen-reader announcement. |
| D02 · Designer, mobile | At a viewport width of 390 pixels, comparing scrolled to results, but the basket bar covered part of the winning card. | P09. Leave enough space for the fixed bar so the heading and first branch are immediately accessible. | Fixed. Once loaded, the heading and both tied winners appeared together on the mobile display. |
| D03 · Designer, mobile | Opening the basket after comparison and changing the quantity triggered an automatic refresh that closed the basket during editing. | P02 and P09. Keep the basket open and preserve focus on automatic updates. Close it only in response to the appropriate shopper action. | Closed. The designer changed the quantity from 1 to 2, waited for refresh and increased it to 3 in the same open basket. |

## Product decisions for the three shopping modes

| Tickets | Priority | Release condition |
| --- | --- | --- |
| F01, F02 | Price accuracy blocker | Retests confirmed the fixes. Online calculations also require active, positive package prices in whole agorot. |
| F03 | Product identification | Approved after reproduction. Use the same product identity across all three modes. |
| U01 | High | Start each result with scope, price and stock conditions, and counts of complete and partial baskets. Expand long groups progressively to keep partial results easy to reach. |
| U02 | High | Clarify whether a displayed date is the oldest update, a range or a branch date. Keep a date beside the specific result. |
| D02 | High | The shopper can see the mobile result without the basket bar covering it. |
| D01 | Small improvement | Apply singular/plural wording to the accessible label too. |

For delivery complaints, support records the channel, locality or neighborhood, destination match, product subtotal, fee and minimum status, and sources. A report does not require payment details or an exact address. When evidence of delivery eligibility or final cost is insufficient, the offer cannot win on delivered price. In both-channels mode, reproduce each channel independently and verify that the functioning one remains usable.

## Eden’s instructions for the next round

On first entry the site should ask for location and offer in-store shopping, online shopping or both. Support should confirm that the shopper can continue when location access is denied, can identify the type of branch being priced, and can see what is known about delivery to the chosen destination. Eden excluded cards and membership benefits from scope.

### F04 · An online total with unknown charges

In a synthetic QA test, products cost ₪11, minimum and delivery fee were zero, and additional fees were unknown. The server reported an unknown final total, but the interface displayed ₪11 as final. Support asked product to align the two interpretations. The acceptance condition was to display ₪11 as the product subtotal and calculate a final total only when all applicable charges are known. An offer with unknown charges is ineligible to win on delivered price. Closed after QA verified that both server and interface treated the total as unknown when additional service fees were missing.

### U03 · Two stores from one chain were counted as separate providers

Two Wolt Market online offers in Tel Aviv had the same product subtotal and were labeled “2 providers.” Support requested “2 online offers.” The shopper confirmed the revised wording in a browser retest. The two Wolt offers shared a product subtotal of ₪22.60 before delivery.

In Givatayim and Tel Aviv, both-channels mode displayed separate results for each channel. Denied browser location produced an explanation, and the shopper could continue by entering a city.

## Branches and location round

Under Eden’s updated requirement, the normal comparison ranks complete baskets at a single store. A two-branch split is available at the bottom of the page and opens on request. This replaces the earlier U01 decision to display a group of partial branches.

| Ticket | Reproduction and effect | Fix and verification |
| --- | --- | --- |
| U04 · Known address missing | The map lists Yigal Alon as Alon Yigal, so a search for 76 Yigal Alon, Tel Aviv, found only the street. | Location matching now accepts the alternate word order and preserves the house number. The shopper found 76 again through the local interface and saved the exact address. |
| U05 · Toilet paper appeared under dairy | “Butter” in the source name of a toilet-paper package (7290103707798) caused misclassification. Lemon dishwashing liquid (7290001246979) appeared under general products. | The catalog team revised its household rules. New searches showed the toilet paper under household and detergents under cleaning supplies. |
| U06 · Unnecessary next-page button and unclear packages | Filtering to a department with one result left the option to show more. Some household cards showed “---” as manufacturer. Similar cleaning products lacked identifying details. | The team corrected filtering and displayed the barcode when package size was missing. Verification covered two baby products without an extra button, no hyphens in the manufacturer for 7290103704964, and Sano package 7290108350555 identified by barcode. |
| U07 · The supermarket at the search address was absent from radius results | 76 Yigal Alon in Tel Aviv is a Shufersal branch. Even after that exact address was found, the initial snapshot lacked verified coordinates for the branch. | The branches team checked the building point and added it to the index. The location team improved fallback data. In the browser, a milk comparison within 1 km returned seven mapped branches including Shufersal Deal at 76 Yigal Alon, 0.0 km rounded, at ₪7.35. |
| U08 · A split result named the wrong city | A two-stop plan used “Jabotinsky – Tel Aviv” for a verified Ramat Gan address. This could send a shopper to the wrong city. | Closed after a Chrome retest. In a 30-branch Ramat Gan comparison, a ₪29.77 two-stop plan showed Machsanei HaShuk BaCity on Jabotinsky, Ramat Gan, beside its address at 128 Jabotinsky, Ramat Gan. |
| U09 · Lily toilet paper in city versus radius search | A report asked whether changing from city to street address changed the price of Lily toilet paper, 30 rolls (7290000190853), at Shufersal branch 229. | Chromium checked the final version. In Tel Aviv, 40 of 174 branches priced the package. Within 1 km of 76 Yigal Alon, one of seven mapped branches priced it. Both modes showed ₪42.90 for the same branch on November 24, 2026. Closed. |

## Handoff to product after testing

| Area | Verified and outstanding |
| --- | --- |
| Complete basket and optional split | In Givatayim, Sugat rice and Berman bread cost ₪25.28 in one shop. Opening the two-stop option revealed a combined ₪21.28 and ₪4.00 saving before travel. In Ramat Gan, none of the 28 branches covered a three-product test basket, and the main screen showed neither a winner nor a partial subtotal. Product can accept P05 for the tested browser journey. |
| Mobile location | The successful path passed in Chromium with a simulated sensor. With permission blocked in the original browser, the shopper could enter an address or open the site separately. **Eden’s GPS ticket remains open for physical-phone verification.** To close it, Use current location must return a real point in the expected area on an Android device. Record whether the site was opened inside the app or in Chrome and what appeared after permission was granted. |
| Address and radius | After U04 and U07, Shufersal at 76 Yigal Alon appeared within 1 km. Selecting a Tel Aviv point with a 2 km radius also included a Givatayim branch 1.5 km away. Product can accept manual address entry and the tested cross-boundary case. |
| Identifying products in photos | The shopper identified and added Lily toilet paper, 30 rolls, and 1 litre of lemon dishwashing liquid. QA verified a photo for each of the 28 starter items. In the first cross-department sample, 8 of 14 had photos. After adding Shufersal as an image source, 12 of those 14 had matching package photos. Ciabatta bread and paper cups still lacked verified photos. Product can accept the tested shopping journey. Work on photos across the full catalog remains open. |
