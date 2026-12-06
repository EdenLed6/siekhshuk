# Shopper test | Build a basket and compare branches

Can a shopper get from the home page to a result they can use to decide where to shop? This test follows the shopping experience separately from the price-engine tests.

| Task | What the shopper should be able to do |
| --- | --- |
| Choose a product | Find a product by name or barcode, identify its brand and package size, add two units and check the quantity in the basket. |
| Compare | Select an area and determine which branches offer the full quantity at what price. |
| Understand missing data | Identify the product missing a price at a branch and distinguish a partial subtotal from a whole-basket price. |
| Edit the basket | Change a quantity or remove an item and check that the change survives a reload. |
| Recover from an empty search | Search for an unknown barcode and return to the catalog with the basket intact. |
| Change location | Change the area, identify branches in it, and understand the dates and coverage even with device location denied. |
| Use a phone-width screen | Reach products, the basket and comparison without scrolling horizontally. |

## Reporting problems

Each report records the steps, observed result, expected outcome and effect on the shopper’s choice. After a fix, repeat the same scenario.

## First round in Chrome on the running site

The shopper used the catalog and live responses on November 24, 2026. The figures below describe those observations.

| Attempt | Observed result |
| --- | --- |
| Identify and add | Opening fresh 3% mehadrin milk showed Tnuva, 1 litre and barcode 7290004131074. Adding two cartons and one 500 g pack of Osem spaghetti produced three units on two lines. |
| Ranking and tie | Rami Levy Ramat HaHayal and Osher Ad Kremnitski tied in Tel Aviv at ₪19.30. The first branch’s line items were 2 × ₪7.20 and 1 × ₪4.90. The live directory returned 116 complete baskets, 9 partial baskets and 48 additional branches without a price for either item. |
| Missing price | Super Yuda Nahalat Binyamin showed ₪14.70 for two milk cartons and a missing spaghetti price. It appeared in the partial group. |
| Area and saved basket | Switching to Givatayim with the same basket put Carrefour Market Yahalomim first at ₪20.60. After reducing the milk by one and refreshing, the basket showed one carton and one pack of spaghetti in Givatayim. |
| Barcode, filtering and recovery | After the national lookup completed, searching for Bissli barcode 7290000066134 showed one Osem product, 70 g, under snacks and sweets. Searching for an all-zero barcode produced an empty state. Returning to the catalog kept the basket. |
| Unknown locality | Entering a fictional locality showed zero branches and an option to change the area. Both basket lines remained. |

Support received U01 for the 116 cards preceding partial results and pricing terms, and U02 for an ambiguous summary date of November 22 alongside a branch date of November 24. The designer tested the mobile layout separately.

## Second round: shopping channel and location

On first entry, in-store, online and both were available with no preselection. Submitting without choosing left the dialog open. I selected in-store in Tel Aviv. When the browser declined location access, the interface offered manual entry. Switching to Givatayim and both channels, then reloading, restored those preferences and all three units.

| Scenario | Observed after online shopping was added |
| --- | --- |
| Both channels in Givatayim | The same basket appeared in two sections. Carrefour Yahalomim offered ₪20.60 in-store. Online, Hetzi Hinam quoted ₪21.50 for the products, below its ₪500 minimum. No online winner was declared when every offer was below its minimum. |
| Online in Tel Aviv | The catalog omitted physical shelf prices. Two Wolt Market stores quoted ₪22.60 before delivery. The delivery fee and minimum were listed as unknown. Hetzi Hinam was grouped below its minimum. The result explained that the retailer would confirm the address and time slot. |
| City without online coverage | A message explained that there was no verified online result for this basket in the area, with an option to change preferences. An upstream source outage provided a separate message and retry option. |
| Pricing terms and dates | The shopper retested U01 and U02. Counts of complete, partial and entirely unpriced baskets appeared near the first result, with pricing terms. Each group started with five branches. Expanding it added ten. A date range appeared when branches reported on different dates. |

U03 identified two Wolt stores described as separate providers. After the fix, the shopper confirmed that the screen described the lowest product subtotal as shared by two online offers. The browser did not grant real GPS access in this round. Manual city entry allowed the shopper to complete it.

## Third round: one branch by default, split on request

Using Chromium and the prices returned through the interface, I added 1 kg of Sugat basmati rice and a 750 g sliced Berman standard loaf in Givatayim. Eight of 18 branches priced the whole basket. The lowest one-branch total was ₪25.28. No partial subtotal appeared on the main screen. Opening the two-branch split showed rice at Carrefour Korazin for ₪12.90 and bread at Carrefour Givatayim Mall for ₪8.38. Together they cost ₪21.28, a saving of ₪4.00 before travel.

In Ramat Gan I selected Berman bread 750 g, Achva raw tahini 500 g and Wissotzky tea, 25 bags. None of the 28 branches returned a complete basket. The default result showed no alternative price or allocation. Opening the split revealed three products, two addresses and two subtotals. Closing the section hid them again.

### Browser location

| Method | Action and observation |
| --- | --- |
| Denied permission on the original page | Chromium denied the request after I clicked Use current location. The interface explained location settings and offered a link to open in a browser and immediate manual entry. |
| Tel Aviv street address | The interface found 69 Ibn Gabirol. The first lookup for 76 Yigal Alon failed because the map stored the street name in the opposite order. After the fix, I entered 76 Yigal Alon, selected the local record for 76 Alon Yigal and saved it. A fictional address could not replace a known point. |
| Street, neighborhood and map point | I selected and saved Yigal Alon Street and the Florentin neighborhood and chose a 1 km straight-line radius. A direct map selection returned a point in Tel Aviv-Yafo. |
| Successful simulated GPS | A temporary page in Chromium used the same interface with clean storage and a simulated Tel Aviv position accurate to 14 metres. The locality and accuracy appeared after the button click. I chose both channels and a 1 km radius, then added 1 litre of 3% milk. The result showed a saved price source, distances from the point and 21 complete baskets from 22 mapped branches. This exercised the browser flow. A physical phone sensor was not used. The temporary page was removed before publication. |

### Household shopping

In the previous version, the first four toilet-paper results had icons only. After the catalog expansion, the shopper checked the first eight toilet-paper photos and the first five dishwashing-liquid photos. The browser decoded them, and the screenshot clearly showed Lily and TNX packages. I added Lily toilet paper, 30 rolls (7290000190853), and lemon dishwashing liquid, 1 litre (7290001246979). This was a visual sample of the catalog.

I repeated the reported searches. Toilet paper containing the word “butter” in its source name was assigned to household goods. A manufacturer value consisting entirely of hyphens disappeared. Two baby-department results had no next-page control, and similar Sano Spark products showed their package size or a barcode when size was unavailable.

After the branch points had been mapped, I entered the address of an actual supermarket, **76 Yigal Alon, Tel Aviv**. A 1 km search returned live data from seven mapped branches. Five priced Tnuva 3% milk, 1 litre. Shufersal Deal at the same address quoted ₪7.35 and its distance rounded to 0.0 km. I then marked a point on the map and saved a 2 km radius. The response listed 35 mapped branches, 24 with milk prices. These included a Givatayim branch 1.5 km from the point identified as Tel Aviv.

### Phone-width test

In Chromium I tested a content window 390 CSS pixels wide and 744 high. Empty test storage triggered first-time setup. I selected in-store, entered Tel Aviv and 76 Yigal Alon, and chose the address match. Vertical scrolling reached the option to open the catalog. The dialog and its content both measured 330 pixels wide. I reopened preferences, tapped the map, saved a 2 km radius and verified the selected point in the heading. The interaction was tested in a browser at phone width. A physical Android device was not tested.

In the same narrow window, I switched to Givatayim, added rice and bread, opened the mobile basket and compared. The split total remained hidden until expanded, when ₪21.28 and a ₪4.00 saving appeared. Closing the section hid the details. The temporary width-test files were removed.

After another branch-name correction in Ramat Gan, I repeated the bread, tahini and tea comparison. Of the 30 branches examined, the selected two-stop plan totaled ₪29.77. The label for Machsanei HaShuk BaCity on Jabotinsky in Ramat Gan matched the source record at 128 Jabotinsky, Ramat Gan.

**Final comparison of the same barcode by city and address.** After refreshing, I added only Lily toilet paper, 30 rolls (7290000190853). The Tel Aviv comparison checked 174 branches, 40 with a price. Shufersal at 76 Yigal Alon showed ₪42.90. I switched to a 1 km radius around that address. One of seven mapped branches priced the barcode. Shufersal Deal at the same address again showed ₪42.90, dated November 24, 2026. The test connected a household-product search beyond the starter sample to an exact package, address, distance, branch and matching price in both search modes.
