# SiekhShuk product specification

The shopper chooses the exact products they buy, selects an area and compares the price of shopping at a branch or ordering delivery there. In-store totals are branch-specific. Delivery requires a connection between the destination and a fulfillment location, plus the delivery terms. The shopper should be able to verify every amount.

## Shopping flow

1. Choose in-store, online or both on first visit. Share a location or enter the area manually. If permission is denied, blocked or unavailable, manual entry remains available. The location and shopping method can be changed later.
2. Search by name or barcode, identify the product and pack size, and add the desired quantities.
3. Get the results for the selected method. In both mode, two separate summaries describe the same basket and destination.
4. View the price breakdown, change quantities, remove products or change the area or channel, then compare again.

## Changes following shopper testing

A locality, full address, street or neighborhood reference point, map pin or device location can be selected. A radius starts from a known point and measures straight-line distance. Nearby branches across municipal boundaries can qualify. The delivery channel uses published service areas where available. If a precise point has only locality-level delivery evidence, the offer is shown separately for address confirmation.

The shopper tests denied permission, successful location and saved preferences. The report distinguishes mock GPS signals from physical devices. In catalog testing, the shopper opens cleaning supplies and paper goods, checks the photos, adds packs and follows a unit-price source to verify the branch, barcode, date and amount.

## Acceptance criteria

| ID | Behavior to verify |
|---|---|
| P01 | Search by name or barcode returns matching items. A shopper can clear or change an unsuccessful query. Different sizes or flavors remain separate barcode choices. |
| P02 | Two units of one barcode share a single row. Quantity controls work on mobile. Removing the last item empties the basket. |
| P03 | Every branch has an ID distinct from other branches of the same chain. Only physical branches in the selected area enter the physical ranking. An online hub in the same city uses P11. Show an appropriate state outside coverage. |
| P04 | An active, positive package price must match the barcode, fulfillment location and channel. Prices use integer agorot. Invalid, zero or inactive prices are missing. Line totals multiply unit price by package count. Loose produce uses matched local codes and descriptions and is measured in kilograms. One increment adds one kilogram. |
| P05 | Only a branch that priced every line may rank for a complete basket. Two-store comparison is collapsed after all the regular results. A partial subtotal cannot win. Show no winner when no single store covers everything. Identify a tie for first place. |
| P06 | Show the chain, branch, coverage, date and a verifiable source link. Label historical data. A published price does not prove stock. |
| P07 | Explain what the price includes, including base prices. At a branch, sum the selected products. Show online delivery conditions separately under P12. Explain pricing and availability at the start of results. |
| P08 | An empty basket, an area with no stores and an incomplete basket have distinct explanations and recovery options. City selection works without GPS. Distances require documented coordinates and are labeled as straight-line distances. |
| P09 | On mobile the shopper can identify a pack, change quantity and read the price breakdown. Inputs and controls have accessible names and support keyboard interaction. |
| P10 | On first visit no location or shopping channel is assumed. All three modes work with keyboard or touch. GPS refusal, failure or out-of-area coordinates never silently assign a different city. |
| P11 | The source must explicitly identify online fulfillment. Require service evidence for the selected destination. A locality is sufficient only where supported. If address confirmation is pending, show the status and a retailer link when available. A nearby branch, headquarters or hub address does not establish coverage. |
| P12 | A lowest delivered-total claim requires every product, verified coverage, a known delivery fee and all mandatory charges, plus a satisfied known minimum. Zero fees also need evidence. Show the known product subtotal with unknown terms. State when a basket is below the minimum and by how much if known. |
| P13 | In both mode, each channel has its own status. One can succeed while the other is unavailable or awaiting verification. Reopening the comparison uses the same basket. |
| P14 | Show the coverage, number of complete baskets, date or date range and availability caveat. Reveal long branch lists progressively. Mobile comparison scrolls into view without being covered by the basket bar. |
| P15 | Rural localities default to the 12 nearest mapped branches. Shoppers can choose a radius or locality boundaries. With no basket price, they can still see nearby addresses and widen the area. |
| P16 | Show product and basket estimates, units, source channel and dates before comparison. Identify how many products are covered by a partial estimate. |
| P17 | An orange search prioritizes fresh fruit with filters for produce, drinks and other products. An orange juice search prioritizes drinks. |
| P18 | Even with an empty basket, show nearby branches, delivery options and local businesses. Label delivery-menu prices by channel. A local business without a price list can still appear with contact details. |

### Numerical acceptance test

With two packs of A and one of B, prices of ₪8.90 and ₪4.50 at the first branch total ₪22.30. Prices of ₪8.40 and ₪6.00 at the second total ₪22.80, a difference of ₪0.50. A third branch pricing only A at ₪7.00 cannot rank. Removing one A yields ₪13.40 and ₪14.40 respectively. Also test a reversal after changing quantity, a tie, a missing complete basket and a change of area.

### Optional two-stop shopping

Rank single branches by default. Splitting is an explicit action at the bottom of the results. Minimize the product total for all quantities at exactly two different physical branches in scope, assigning at least one unit to each. Show both names and addresses, units, quantities, line totals, branch subtotals, source dates, combined total and difference from the cheapest complete single-store basket if available. Report the number of tied pairs or the absence of a complete pair. Totals exclude travel cost.

## Interpreting the data

Cheapest refers to the precise basket, the branches covered, the source dates and the type of price. A different barcode, larger pack, private label or local product code does not authorize substitution. Unknown prices remain missing. Failure to ingest a file is a coverage gap. Track publication, ingestion and last successful refresh separately.

### Channel scenarios

- A verified delivery offer with ₪65 in products, a ₪20 delivery fee, a satisfied minimum and no other charges totals ₪85. Another supplier offering ₪60 before unknown fees has only a product subtotal.
- Remove the delivery evidence for a destination. Both mode displays the outstanding verification alongside the physical result. Test the reverse and each mode independently.
- Deny location permission and select a different locality manually. Verify that coverage updates while the basket remains intact.
- Payment-card benefits, personal programs and membership discounts are outside the scope set by Eden. The project has no related input fields or discount logic.

## Delivery stages

| Stage | Shopper experience | Exit criteria |
|---|---|---|
| 1. Onboarding and basket | Required channel choice, location with manual fallback, exact packages and an editable basket | Complete keyboard and mobile journeys, including refusal and changed preferences |
| 2. Basket comparison | Physical prices by branch, online prices with coverage and verified delivery costs, independent channel results | Verifiable totals meeting P04–P14, with coverage, terms and recency gaps labeled |
| 3. Broader coverage and refresh | More areas, chains and delivery destinations, repeatable ingestion and coverage tracking | Repeated ingestion is idempotent, failures preserve good data and delivery extensions have sources |
| 4. Public promotions | Promotions open to everyone with dates, quantities and units | Every reduction can be explained and reproduced on a test basket |

Pilot measures include searches resulting in a product choice, comparisons with at least two complete baskets, and branches meeting recency checks. Set coverage targets using the pilot observations.

## Decisions for Eden

A locality, list of packs and set of chains can be chosen for personal acceptance testing. Channel selection, location permission and manual entry are established. Additional coverage depends on source verification and requested destinations.

## Testing and support

Each release includes a link and a short scenario. Automated QA checks sources, calculations and requirements; a shopper uses the actual interface. Support records what happened, what was expected, the branch and barcode where relevant, and how to verify a fix. Product assigns priority and an acceptance criterion. An identity or total error, a partial winner, or stale prices shown as current blocks a reliable recommendation. Recalculate and repeat the shopper journey after a fix. The team lead reports verified outcomes and remaining gaps.
