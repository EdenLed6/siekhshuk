# Regional shopping and fruit search tests

On November 24, 2026, the shopper selected each locality in the website, added one 1 L carton of Tnuva Mehadrin 3% milk (barcode 7290004131074) and compared it in both channels. The test used the locality alone, without a personal address.

## Reproducing the previous version

| Browser action | What the shopper saw |
| --- | --- |
| Select Netiv HaAsara, choose Both and compare the milk | The in-store view said it had found no stores with data in the selected area and offered no direct regional alternative. The online view said there was no verified online result for the basket in the area. |
| Search for “orange” in Hebrew in Netiv HaAsara | The first seven items were Tapuzina drinks, including mint lemonade, grape and strawberry-banana. Their cards said the price would be shown during comparison. |
| Compare the same barcode directly through the service with the same settings | Netiv HaAsara, Gan HaDarom and Ben Ami each returned zero physical stores. In Gan HaDarom, Wolt Market Ashdod and Hetzi Hinam both quoted ₪7.35 for the item. Final order charges were unknown. Netiv HaAsara and Ben Ami returned zero online results. |

### Baseline for eight localities

The requests went to the service used by the website with a locality and no point or radius. The in-store column counts stores with a milk price against all stores searched. The online column counts matching price lists that quoted the product. Enquiry links without an identifiable price were excluded.

| Locality | Stores with a milk price / stores searched | Lowest in-store milk price | Online lists with a price |
| --- | --- | --- | --- |
| Netiv HaAsara | 0 / 0 | — | 0 |
| Gan HaDarom | 0 / 0 | — | 2 |
| Ben Ami | 0 / 0 | — | 0 |
| Haifa | 60 / 68 | ₪7.20 | 2 |
| Nahariya | 5 / 6 | ₪7.20 | 0 |
| Tel Aviv-Yafo | 127 / 174 | ₪5.90 | 10 |
| Be’er Sheva | 42 / 53 | ₪6.10 | 1 |
| Eilat | 13 / 14 | ₪6.20 | 0 |

## Browser tests after the fix

| Scenario | What the shopper saw |
| --- | --- |
| Netiv HaAsara, using the default search scope | The heading explained that straight-line distances were measured from the Central Bureau of Statistics reference point. Of 12 stores, nine had a milk price. Rami Levy Ashkelon North was cheapest at ₪7.20, 11.4 km away. H. Cohen in Sderot was the closest store with a price for the full basket at ₪7.35, 7.7 km away. |
| Netiv HaAsara, changing the radius | Within 1 km there were no mapped stores. Choosing “Check the 12 nearest stores” restored the results and the milk. Within 20 km, 14 of 18 stores had a price. |
| Netiv HaAsara, item without a regional price | None of the 12 stores had a price for S4 headphones (barcode 7290119740109). The website showed addresses, distances and a message about the missing basket prices. It left the ranking empty. |
| Search for the singular and plural of “orange” in Hebrew | Loose oranges appeared first. The fresh produce filter showed eight varieties. The card showed a national estimate of ₪3.90–12.90/kg. Its details named the 737 sampled stores, the November 23–24, 2026 dates and both price sources. The basket showed 1 kg and an estimate before comparison. |
| Loose fruit and packaged drinks | Searching for “orange juice” returned 1 L Priniv juice first. The drinks filter on the broader search showed bottles with a per-package estimate. Nine of the 12 stores near Netiv HaAsara priced 1 kg of loose oranges. Three Carrefour branches shared the lowest price of ₪5.90. The nearest store with a price, H. Cohen in Sderot, quoted ₪7.90. |
| Netiv HaAsara, empty basket | The local shopping guide listed three stores by distance, ordering links for Shufersal Online and Rami Levy and a fruit tray delivery service, HaSalsila Sheli, that published a maximum charge of ₪50. Four businesses had contact details and another kiosk had a delivery menu. The entry for Amit and Afik Grocery said that no public price list had been found. Its link opened the Yellow Pages listing. HaSalsila Sheli’s link opened its delivery areas, and the two chains’ links opened their ordering sites. In a final comparison for two milk cartons, Rami Levy Online quoted ₪14.40 before delivery from its November 24 list 1197. Its delivery charge and minimum were unknown. Shufersal appeared as an additional provider without a verified item price. In store, the two cartons cost ₪14.40 at Rami Levy Ashkelon North and ₪14.70 at the closer H. Cohen. The 7 Express menu in Sderot, 7.2 km away, was recorded; the price example is withheld pending permission review. The link opened the business’s snacks menu on Wolt. |
| Gan HaDarom, milk and deliveries | Nine of 12 physical stores priced the milk at ₪7.35. Wolt Market Ashdod quoted ₪7.35 before delivery, with the delivery charge and minimum unknown. Hetzi Hinam quoted the same price with a ₪500 minimum. Once regional lists were added, a direct service check also found the milk at Tiv Taam Ashdod for ₪7.35. |
| Gan HaDarom, independent kiosk menu | With an empty basket, the kiosk and grocery section showed the Sweet 365 delivery menu in Gan Yavne, 0.8 km away. The price example is withheld pending permission review. Its full-menu link opened the shop’s snacks on Wolt. The listing for Shalom and Sons Grocery said no price list had been found. The shopper reported a repeated package size, then verified the size appeared only once and the check date was November 24, 2026. |
| Ben Ami, regional provider | Keshet Teamim North quoted ₪7.35 for the milk and ₪6.40 for 500 g Osem spaghetti, before delivery and subject to address confirmation. The pasta price was labeled as a dated November 24 copy after the live source failed to respond. Delivery charges and minimums were shown as unknown. Shufersal Online and Shlomit Market also appeared. The area guide listed Shlomit Market’s published delivery service to the locality, Ben Ami Grocery with no price list and Mastop menu items in Nahariya. The Shlomit Market link opened its delivery policy. |

## Service checks in eight localities

For each locality the service was asked for the 12 mapped branches closest to the official reference point, using the milk barcode. Branch assignments were independently checked by calculating great-circle distances from each mapped store. Eligible online lists were checked for the point. The business directory was checked by locality name alone. It includes providers with documented service even when there is no product list. The online price count only includes responses that quoted the item.

| Locality | Stores with a milk price / 12 | Lowest in-store milk price | Online lists with a price | Providers in the delivery guide | Businesses in the kiosk guide |
| --- | --- | --- | --- | --- | --- |
| Netiv HaAsara | 9 / 12 | ₪7.20 | 1 | Shufersal Online, Rami Levy Online, HaSalsila Sheli | 5 |
| Gan HaDarom | 9 / 12 | ₪7.35 | 3 | Shufersal Online, Hetzi Hinam, Wolt Market, Tiv Taam, HaSalsila Sheli | 2 |
| Ben Ami | 8 / 12 | ₪7.20 | 1 | Shufersal Online, Shlomit Market, Keshet Teamim | 2 |
| Haifa | 9 / 12 | ₪7.35 | 4 | Mahsanei HaShuk, Carrefour, Wolt Market, Keshet Teamim, Tiv Taam | 2 |
| Nahariya | 8 / 12 | ₪7.20 | 2 | Shlomit Market, Keshet Teamim, Tiv Taam | 2 |
| Tel Aviv-Yafo | 8 / 12 | ₪7.35 | 7 | Hetzi Hinam, Wolt Market, Keshet Teamim, HaSalsila Sheli | 1 |
| Be’er Sheva | 10 / 12 | ₪7.35 | 3 | Mahsanei HaShuk, Carrefour, Wolt Market, Keshet Teamim, Tiv Taam, HaSalsila Sheli | 1 |
| Eilat | 12 / 12 | ₪6.20 | 1 | Carrefour, Mahsanei HaShuk | 1 |

All 12 branch IDs matched the independent distance calculation in all eight localities. Netiv HaAsara had 0, 18 and 113 branches within 1, 20 and 50 km respectively. The branch IDs also matched for each of those radii.

All eight destinations had at least one online list that quoted the milk. Delivery-inclusive totals remained unverified for all the single-carton baskets. In Netiv HaAsara, a direct check confirmed that Rami Levy still appeared once in the guide after list 1197 was added. Service for a particular address and the terms of the order still require confirmation. Search, comparison, locality selection and links were tested in the browser for the scenarios above. The service checks cover the eight named localities and the specified milk barcode.

## Default citywide search in five cities

The physical price service was also called with the city name alone. This is the default citywide request. It includes branches with a reported address whose coordinates have yet to be verified.

| City | Stores in the citywide search | Stores with a milk price | Lowest milk price |
| --- | --- | --- | --- |
| Haifa | 68 | 60 | ₪7.20 |
| Nahariya | 6 | 5 | ₪7.20 |
| Tel Aviv-Yafo | 174 | 127 | ₪5.90 |
| Be’er Sheva | 53 | 42 | ₪6.10 |
| Eilat | 14 | 13 | ₪6.20 |

### Fruit filter retest

During visual testing the designer waited for the live results after selecting the filter. A 2 L bottle of Crystal sparkling orange drink then appeared among the fruit. The classification was corrected and a regression test was added for the delayed result. The next run returned eight fruit results and listed the bottle under drinks.
