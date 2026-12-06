# SiekhShuk design system

## Guiding principle

Shoppers look for an identifiable product in the catalog and for a branch that can price their whole list in the comparison. Keep the catalog and basket within reach throughout the task. In results, give coverage and total price the most prominent positions.

## Color, type and shape

| Use | Color or rule | Where it appears |
| --- | --- | --- |
| Background | Cream paper #FAF9F5, ivory card #FFFEFA | Catalog, basket and results |
| Text and primary action | Green #194D39, heading green #143E2F, secondary text #59695F | Headings, adding products, opening the basket and comparing |
| Accent | Citrus yellow #F4BC52 with green text #194D39 | Brand mark, selected highlights and illustration |
| Complete basket | Background #E6F3E7 with text #12422C | Text and icon next to a complete offer |
| Partial basket | Background #FFF0D5 with text #77420C | Missing information in the optional split-shopping flow |
| Error | Background #FFE9E2 with text #8A352B | Loading errors and failed location attempts |
| Type | Local Rubik files for Hebrew and Latin. Fallbacks are Arial and sans-serif | Main title 34–79 px, screen heading 24–32 px, body 15–17 px, short labels at least 13 px |
| Spacing | Steps of 4, 8, 12, 16, 24, 32 and 48 px | 16 px outer margin on mobile, at least 24 px on desktop |
| Shape | Card corner radii 16–20 px, controls 8–12 px | Subtle shadows or thin borders with clear action boundaries |
| Numbers | Tabular digits for amounts and quantities, bidirectional isolation for barcodes | Prices in shekels with two decimal places |

The brand colors define the palette. Aim for a contrast ratio of at least 4.5:1 on active controls and ordinary text. Text labels distinguish complete and partial baskets alongside their colors. Heading green on cream measures 11.3:1, green on yellow 5.6:1 and secondary text on cream 5.5:1.

## Components

| Component | Content and action | States and acceptance checks |
| --- | --- | --- |
| First visit | Choose physical stores, online shopping or both. Allow location access or enter a city manually. | All three options work with keyboard and touch. A shopper who declines location can still enter a city. Saving opens the catalog. |
| Comparison channels | Tabs or clearly titled groups for physical stores and online sellers | Rank the groups independently when both are visible. The online subtotal identifies which goods it covers, the fee status and whether address coverage is known. |
| Header | Logo, catalog, comparison, area and basket button with count | Show the current area. Give icon buttons accessible names. |
| Search | Product name, brand or barcode with one-click clearing | Support empty input, typing, results and zero results. Clearing returns to the catalog and preserves the basket. |
| Filters | Choose a category or return to all products | Identify the active choice visually and to screen readers. On phones, allow labels to scroll or wrap. |
| Product card | Name from the source, brand and size when available, add and quantity controls | Check large quantities, long names, missing fields, keyboard focus and removal of the last unit. |
| Basket | Each product’s name, quantity and removal action, plus the comparison button | Give an empty basket a clear starting point. Keep the counter and rows in sync. |
| Area selection | Available city or device location, with a radius description when coordinates are verified | Handle denied permission, lookup failures and no stores in range. Always keep manual selection accessible. |
| Comparison | Retailer, branch name, address, coverage, source date and total | Cover complete prices, ties, explicit discovery of a two-store split at the end and areas without results. |
| Dialog | Action heading and close button | Escape closes. Keep focus within the open dialog and return it to the trigger when closed. |
| Feedback | Confirmation next to the added product and a polite screen reader announcement | Adding several items in succession preserves focus. Errors include a way forward. |

## Choosing a channel and location

On a first visit, ask how the shopper wants to shop and offer “In stores”, “Online” and “Both”. Identify the selected choice visually and through control semantics. In the same flow, provide a location permission button and a city field that remains usable with location turned off. After saving, a visible header setting lets the shopper change channel or area while keeping the basket.

Where many branches qualify, lead with a few of the cheapest offers and keep the others accessible. Online, show product cost, delivery fees and address eligibility separately. When a fee or eligibility is unverified, explain what the subtotal includes and where to check the remaining details. Show the two result groups and their pricing definitions in “Both” mode. The comparison uses regular prices available to all shoppers.

## Images and wording

A photo of a vegetable basket gives the header the character of a local grocery. Eight original illustrations represent dairy, coffee, eggs, snacks, pantry goods, drinks, baked goods and household supplies. Identify a category illustration explicitly when it appears beside an item. Use the name, package and barcode to identify the exact product. Show the brand or weight when the source provides it. Keep actions short, for example “Add to basket”, “Compare basket” and “Choose area”.

## Layout and interaction

- **Desktop.** In the Hebrew layout, the heading and search sit on the right with the photo on the left. The main catalog column sits on the right with a persistent basket to its left. Tab order moves from navigation and search to results and comparison.
- **Phone.** Keep the header short and the search field readable. Use vertical scrolling for the products and keep the basket accessible while scrolling. Reserve space below the content for a fixed bottom action.
- **Accessibility.** Aim for primary touch targets of at least 44×44 px. Use a visible keyboard focus ring, semantic headings and a skip link. Scroll-locking components and dialogs accommodate larger text and restore the previous position.
- **Direction.** Use `lang=he` with RTL for Hebrew and `lang=en` with LTR for English. Keep English text, prices and barcodes readable in their own order. Mirror back and forward arrows for the reading direction. Search and basket icons keep their orientation.
- **Sources.** Show the geographic coverage and date for each ranking. When coverage is incomplete, offer a way to change area or basket. Rankings use items with actual prices.

## Design handoff review

The design review covers long product names, action order on phones and desktops, keeping the split option hidden until requested, image loading and quantity changes in the counter. Findings below refer to the version that was tested.

### A phone-size browser

The browser viewport measured 390×728 CSS pixels. Its available width after the scrollbar was 375 px, which matched the measured content width. The add-product button measured 44×44 px. The heading, search field, scrolling categories and two-column product cards remained legible.

| Finding | Retest |
| --- | --- |
| With one product in the basket, the Hebrew basket button and announcement used the plural for “1 unit”. | The fixed button, basket title, header button and screen reader announcement all used the singular. |
| When comparison finished, the fixed basket button partly hid the cheapest seller. | With two units of milk and one package of spaghetti, the comparison heading appeared 33 px from the screen edge and both branches tied for the lowest price were visible without further scrolling. |
| Editing a quantity after comparing closed the basket when prices refreshed. | The basket stayed open through two consecutive quantity edits during a refresh. |

### Choosing how and where to shop

On a clean visit, all three shopping choices, the location request, the city field and the button to show the catalog were fully visible. The device permission request began on click. The reviewer manually entered Tel Aviv-Yafo, chose “Both”, checked the compact header indicator and followed the “Stores” and “Online” links in comparison. The accessibility tree exposed all three choices as radio buttons.

With milk in the basket, the online section labeled the item total as *before delivery*. It identified unknown delivery fees and minimum orders when the supplier had no fixed published amount. An offer below a known minimum appeared in a separate group. Changing from “Both” to “Online” retained all three basket units. The guide’s phone demo has its own temporary basket that resets on the next visit.
