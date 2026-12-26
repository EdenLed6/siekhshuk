# Shopping flow | Local review

Use the same switcher and save states in both languages. No changes to prices, permissions or illustration rights.

## Catalog
[סל זמני · 2 / Temporary basket · 2](#temporary) | [בחירת סל / Switch basket](#picker)

חלב 2% / Milk 2% · 1 L · [2] | ביצים / Eggs L · 12 · [0]

## Temporary
[המשך קנייה / Continue shopping](#catalog) | [שמירת הסל / Save basket](#save) | [בחירת סל / Switch basket](#picker)

חלב / Milk · 2 units · [השוואה / Compare](#results)

## Save
השבוע שלי / My week · 1 product · 2 units

[שמירה ופתיחה / Save and open](#saved) | [ביטול / Cancel](#temporary) | [ניתוק / Disconnect](#failed)

## Picker
[השבוע שלי / My week · milk × 2](#saved) | [בית / Home · empty](#home) | [חזרה לטיוטה / Return to draft](#temporary)

Show one tab-only draft after leaving a nonempty temporary basket. If storage is unavailable or occupied, offer save and switch, discard and switch, or cancel. Never silently overwrite a different draft.

## Home
בית / Home · 0 · נשמר בחשבון / Saved to account

[הוספת מוצרים / Add products](#catalog) | [החלפת סל / Switch basket](#picker)

## Saved
השבוע שלי / My week · [בחירת סל / Switch basket](#picker)

חלב / Milk × 2 · שומרים שינויים / Saving changes → נשמר בחשבון / Saved to account

[כשל / Failed write](#failed) | [השוואה / Compare](#results)

## Failed
השינויים לא נשמרו. השאירו את הדף פתוח. / Changes not saved. Keep this page open.

[ניסיון נוסף / Retry](#saved) | [העתקת רשימה / Copy list](#failed)

## Results
השבוע שלי / My week · 1/1 · ₪12.00 · 2 × ₪6.00 (fixture)

[חזרה לסל / Back to basket](#saved) | [סלים / Baskets](#picker)

## Coverage

| ID | Area | Implementation or fixture | Chromium regression |
| --- | --- | --- | --- |
| B1 | שמירה בשם | dist/saved-baskets.mjs:87,265 · server/saved-baskets.mjs:115 | tests/browser-basket-recovery.mjs |
| B2 | החלפה וחזרה לטיוטה | dist/privacy.mjs:45 · dist/saved-baskets.mjs:319 | tests/browser-basket-recovery.mjs |
| B3 | אימות שמירה | dist/app.js:865 · dist/active-basket.mjs:39 | tests/browser-basket-recovery.mjs |
| B4 | הסל הפעיל בקטלוג | dist/app.js:894 | tests/browser-basket-recovery.mjs |
| B5 | מבט על הקנייה | dist/app.js:841,946 · dist/basket.css:55 | tests/browser-basket-recovery.mjs |
| B6 | בחירה ועריכת פרטים | dist/saved-baskets.mjs:65,405 | tests/browser-shopping-flow.mjs |
| B7 | חשבון וחזרה מהתחברות | dist/saved-baskets.mjs:124 · dist/app.js:969 | tests/browser-basket-recovery.mjs |
| C1 | הוספה מהקטלוג | dist/product-choice.css:41 | tests/browser-catalog-controls.mjs |
| C2 | חיפוש וסינון | dist/brand-picker.mjs:1 · dist/app.js:722 | tests/browser-catalog-controls.mjs |
| C3 | בחירה מדויקת | dist/app.js:1047 · dist/product-choice.css:41 | tests/browser-catalog-controls.mjs |
| D1 | החלטה בין חנויות | dist/comparison.css:1 · tests/browser-comparison-ux.mjs:52 | tests/browser-comparison-ux.mjs |
| D2 | כיסוי חלקי וכשל | dist/app.js:2313 · tests/browser-comparison-ux.mjs:52 | tests/browser-comparison-ux.mjs |
| D3 | חלופות והכנת הזמנה | dist/order-prompt.mjs:1 · tests/browser-swaps.mjs:1 | tests/browser-comparison-ux.mjs |
| M1 | כניסה ובחירת אזור | dist/location.css:1 · tests/browser-locations.mjs:1 | tests/browser-locations.mjs |
| M2 | חנויות בסביבה | dist/store-map.mjs:10 · tests/browser-nearby.mjs:1 | tests/browser-nearby.mjs |
| N1 | ניווט, התקנה ופרטיות | dist/pwa.js:44 · dist/app.js:1883 | tests/browser-pwa.mjs |
| N2 | דפי מידע | dist/notices.js:1 · dist/privacy/index.html:32 | tests/browser-notice-navigation.mjs |

## Verification

- Use npm ci and npm test. Run the Chromium commands listed in .github/workflows/ci.yml against local preview servers. Only mock account requests and local fixtures are needed.
- Use npm run build and node scripts/deploy-cloudflare.mjs --dry-run. Check checkout boundaries and equivalent product exclusions separately.
- Save a two-line basket with Enter and a button. Confirm name, products, quantities, swaps, service acknowledgement and refresh. Interrupt the response after creation and retry. Reuse the scoped key and verify one row.
- Open an empty basket, recover a draft, repeat with storage disabled, then cancel. Validate separate account scopes, cleanup and no implicit cloud save. Try a pending write and two competing tabs.
- Exercise a stale version, expired session, missing basket, rate limit, unavailable service and local quota. Check that the visible message protects the only remaining copy.
- Use names up to 80 characters, 100 saved baskets, 12 and 80 rows, both scripts, keyboard and touch emulation. Check pointer hit tests for the last quantity control and comparison button.
- Real assistive technologies, physical keyboards, platform installation and moderated user research require separate human verification. No production account changes are part of this local review.
