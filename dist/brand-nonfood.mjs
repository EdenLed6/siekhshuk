// Consumer labels must be explicit and accompanied by their product type.
// Source pages document label and range names only. No inference about the maker.
export const nonfoodLabels=[
  ['בליסטקס','Blistex'],['אנרגייזר','Energizer'],
  ['נרסיסו רודריגז','Narciso Rodriguez','נרסיסו'],['דולצ׳ה וגבאנה','Dolce & Gabbana','דולצה'],
  ['נטורטינט','Naturtint'],
  ['או בה','o.b.','או בי'],
  ['ברף','Bref'],
  ['בנפיט','Benefit'],
  ['לאבי','LOVI'],
  ['מוסטלה','Mustela'],
  ['קרסטס','Kérastase','קרסטאס'],
  ['סול דה ז׳ניירו','Sol de Janeiro'],
  ['ג׳ייד','GA-DE'],
  ['פרמיו','PREMIO']
];
export const nonfoodContexts=[
  // https://blistex.com/ and https://energizer.com/
  ['בליסטקס',/אינפיוזן|שפתיים|בליסטקס תות בליסטר|אולטרא spf|lip balm/],
  ['אנרגייזר',/סולל(?:ה|ות)|batter(?:y|ies)/],
  // https://www.narcisorodriguezparfums.com/ and https://www.dolcegabbana.com/en-us/sitemap
  ['נרסיסו רודריגז',/אדפ|אדט|מאסק ניוד|וטיבר מאסק|eau de parfum/],
  ['דולצ׳ה וגבאנה',/דולצה (?:די?בושן (?:מסקרה|אדפ)|לייט ?בלו אדט|קיו פרפיום)|dolce gabbana (?:light blue|devotion)/],
  // https://naturtint.com/coloring/
  ['נטורטינט',/צבע לשיער|שיער|בלונד|ערמונים|מהגוני|שחור דובדבן|hair color/],
  // https://www.ob.de/produkte/ob-procomfort/procomfort-normal
  ['או בה',/טמפוני|טמפון|פרו ?קומפורט|tampon/],
  // https://www.henkel.com/bref-logo-554388
  ['ברף',/אסלה|לאסלה|toilet/],
  // https://www.benefitcosmetics.com/en-us/product/goof-proof-eyebrow-pencil-GOOFP.html
  ['בנפיט',/ברונזר|מסקרה|גבות|mascara|brow/],
  // https://lovibaby.com/gb_EN/products/soothing/soothers/lp-prime
  ['לאבי',/מוצץ|מוצצי|בקבוק|pacifier|soother|bottle/],
  // https://www.mustelausa.com/products/diaper-rash-spray
  ['מוסטלה',/החתלה|diaper/],
  // https://www.kerastase-usa.com/collections/chroma-absolu-colored-hair-care.html
  ['קרסטס',/שמפו|שיער|מסכה|מרכך|shampoo|conditioner/],
  // https://soldejaneiro.com/products/brazilian-bum-bum-cream
  ['סול דה ז׳ניירו',/קרם גוף|בושם|body cream/],
  // https://gade.co.il/collections/keren-shaham/products/idyllic-loose-powder-101
  ['ג׳ייד',/מייק ?אפ|פודרה|סרום|קונסילר|קרם|מסקרה|foundation|concealer/],
  // https://www.inter-pet.co.il/product/פרמיו-דליקט-מוס-דג-קוד-וחמוציות-לחתול-בוגר
  ['פרמיו',/חתול|חתלתול|לחת(?: |[0-9]|$)|לחתלת|קיטן|דליקט|כלב|פטה|סטרילייז|כריות דנטל|כריות אנטי היי|כריות עור ופרו|dog food|cat food/]
];

// Each match is against one normalized title, never across multiple fields.
// Avoid references to other brands, accessories, replacement parts and dupes.
const exclude='משאבה|כיסוי|תואם|תואמת|מתאים ל|לשימוש עם|תחליף|במקום|חיקוי|בסגנון|דמוי|בניחוח|בטעם|compatible|refill for|dupe|alternative to|pump|case for';
const seriesNames=[];
function range(series,kind){
  seriesNames.push(series);
  return new RegExp('^(?=.*(?:^| )(?:'+series+')(?= |[0-9]|$))'+
    '(?=.*(?:^| )(?:'+kind+')(?= |[0-9]|$))(?!.*(?:'+exclude+'))');
}
export const nonfoodSeries=[
  // https://www.nyxcosmetics.com/lip/lip-balm/smushy-matte-lip-balm/NYX_1143.html/
  ['ניקס',range('smushy','באלם|balm')],
  // https://www.nyxcosmetics.com/lip/lip-gloss/lip-i.v.-hydrating-lip-stain-gloss/800897267087.html
  ['ניקס',range('lip iv','גלוס|gloss')],
  // https://www.nyxcosmetics.com/lip/lip-oil/fat-oil-slick-click/800897250072.html
  ['ניקס',range('fat oil|slick click','שפתיים|באלם|lip')],
  // https://www.nyxcosmetics.com/eye/eyeliner/epic-wear-liquid-liner/NYX_806.html
  ['ניקס',range('epic wear','אייליינר|eyeliner')],
  // https://www.nyxcosmetics.com/face/concealer/bare-with-me-concealer-serum/800897129866.html
  ['ניקס',range('bare with me','קונסילר|concealer')],
  // https://www.nyxcosmetics.com/lip/liquid-lipstick/lip-lingerie-xxl-matte-liquid-lipstick/800897003944.html
  ['ניקס',range('lip lingerie','שפתון|lipstick')],
  // https://www.nyxcosmetics.com/face/primer/the-face-glue-gripping-primer/800897266004.html
  // https://www.nyxcosmetics.com/face/primer/the-marshmellow-smoothing-primer/800897005078.html
  ['ניקס',range('the face glue|marshmellow','פריימר|primer')],
  // https://www.nyxcosmetics.com/lip/lip-liner/duck-plump-plumping-lip-liner/800897266691.html
  ['ניקס',range('duck plump','תוחם|liner')],
  // https://www.nyxcosmetics.com/eye/eyebrow-makeup/the-brow-glue-instant-brow-styler/800897233815.html
  ['ניקס',range('the brow glue','גבות|styler')],
  // https://www.nyxcosmetics.com/face/concealer/pro-fix-stick-correcting-concealer/800897249274.html
  ['ניקס',range('pro fix','קורקטור|corrector')],
  // https://www.nyxcosmetics.com/face/bronzer/buttermelt-bronzer/800897254704.html
  ['ניקס',range('buttermelt','ברונזר|bronzer')],
  // https://www.nyxcosmetics.com/face/foundation/buttermelt-glaze-spf-skin-tint/NYX_1127.html
  ['ניקס',range('butterme?lt glaze','טינט|tint')],
  // https://www.nyxcosmetics.com/eye/mascara/on-the-rise-volume-liftscara/NYX_752.html
  ['ניקס',range('on the rise','מסקרה|mascara')],
  // https://www.nyxcosmetics.com/eye/eyebrow/lift-snatch--brow-tint-pen/800897004552.html
  ['ניקס',range('lift n snat?ch','גבות|brow')],
  // https://www.benefitcosmetics.com/en-us/product/goof-proof-eyebrow-pencil-GOOFP.html
  ['בנפיט',range('goof proof','עי?פרון גבות|brow pencil')],
  // https://www.benefitcosmetics.com/en-us/product/fan-fest-fanning-volumizing-mascara-FANFEST.html
  // https://www.benefitcosmetics.com/en-us/product/badgal-bang-volumizing-mascara-EM75.html
  ['בנפיט',range('badgal bang|באדגאל באנג|fan fest','מסקרה|mascara')],
  // https://www.lancome-usa.com/skincare/eye-serum/absolue-the-eye-cream/LAN1036.html
  ['לנקום',range('absolue','קרם|cream')],
  // https://www.lancome-usa.com/skincare/skincare-by-collection/renergie/
  // https://www.lancome-usa.com/skincare/face-serum/genifique-ultimate-recovery-serum/3614274299151.html
  // https://www.lancome-usa.com/hydra-zen-cream/3605532532950.html
  ['לנקום',range('רנרגי|renergie|גניפיק|genifique|הידרה זן|hydra zen','קרם|סרום|cream|serum')],
  // https://www.lancome-usa.com/makeup/eye-makeup/mascaras/hypnose-mascara/3614272161795.html
  ['לנקום',range('היפנוז|hypnose','מסקרה|mascara')],
  // https://www.lancome-usa.com/makeup/lipcolor/labsolu-rouge.htm
  ['לנקום',range('ל?אבסולו רוג|l ?absolu rouge','שפתון|lipstick')],
  // https://www.lancome-usa.com/makeup/face-makeup/blushes-and-bronzers/teint-idole-ultra-wear-skin-transforming-powder-bronzer/3614274110104.html
  // https://www.lancome-usa.com/makeup/face-makeup/foundation/teint-idole-ultra-wear-care-and-glow-serum-foundation/3614273676175.html
  ['לנקום',range('טיינט אי?ידול|teint idole','ברונזר|קר גלואו|care glow|bronzer')],
  // https://www.lancome-usa.com/fragrance/fragrance-by-collection/la-vie-est-belle/la-vie-est-belle-eau-de-parfum/100606.html
  ['לנקום',range('la vie est belle','אדפ|parfum')],
  // https://www.revlon.com/en/us/products/colorstay-blot-setting-powder-7260330001/7260330001
  // https://www.revlon.com/products/colorstay-flex-wear-full-cover-concealer
  ['רבלון',range('קולורסטיי|colorstay','קונסילר|פודרה|concealer|powder')],
  // https://www.revlon.com/en/us/products/super-lustrous-glass-shine-balm-7270536xxx/7270536xxx
  ['רבלון',range('סופר לסטרוס|super lustrous','שפתון|lipstick')],
  // https://www.maybelline.com/lip-makeup/lipstick/superstay-24-liquid-lipstick
  // https://www.maybelline.com/lip-makeup/lipstick/super-stay-vinyl-ink-longwear-liquid-lipstick
  // https://www.maybelline.com/lip-makeup/lipstick/superstay-matte-ink-liquid-lipstick
  ['מייבלין',range('super stay|superstay|סופר ?סטיי|אינק וויניל|מאט אינק|vinyl ink|matte ink','שפתון|lipstick|מייב')],
  // https://www.maybelline.com/face-makeup/foundation-makeup/super-stay-lumi-matte-foundation
  ['מייבלין',range('super stay|superstay|סופר ?סטיי|לומי מאט|lumi matte','מייק ?אפ|foundation')],
  // https://www.maybelline.com/face-makeup/fit-me
  ['מייבלין',range('פיט מי|fit me','פודרה|powder')],
  // https://www.maybelline.com/eye-makeup/mascara/lash-sensational-sky-high-mascara
  // https://www.maybelline.com/eye-makeup/mascara/snapscara-washable-mascara
  ['מייבלין',range('לאש סנסישנאל|סקיי היי|סנאפסקרה|lash sensational|sky high|snapscara','מסקרה|mascara')],
  // https://www.lorealparisusa.com/brands/excellence
  ['לוריאל',range('אקסלנס|excellence','צבע ל?שיער|בלונד|ניודס|קרם [0-9]+ חום|חום מהגוני|hair color')],
  // https://www.lorealparisusa.com/makeup/lip-color/liquid-lip/infallible-matte-resistance-liquid-lipstick-645-crush-alert
  ['לוריאל',range('אינפיי?לבל|אינפלבל|infallible','שפתון|lipstick')],
  // https://www.lorealparisusa.com/makeup/face/foundation-makeup/infallible-pro-matte-foundation-ivory-beige-107-5
  ['לוריאל',range('infallible matte','מייק ?אפ|foundation')],
  // https://www.yslbeautyus.com/makeup/eye-makeup/mascara/lash-clash-extreme-volume-mascara/WW-50914YSL.html
  ['איב סן לורן',range('lash clash','מסקרה|mascara')],
  // https://www.yslbeautyus.com/makeup/lip/lipstick/ysl-loveshine-lip-oil-stick/3614274132694.html
  ['איב סן לורן',range('loveshine','שפתון|lipstick')],
  // https://www.yslbeautyus.com/fragrance/womens-fragrances/black-opium/black-opium-eau-de-parfum/252YSL.html
  // https://www.yslbeautyus.com/fragrance/womens-fragrances/libre/libre-flowers-flames/3614274151701.html
  ['איב סן לורן',range('בלאק אופיום|black opium|ליברה פלאוור|libre flowers','אדפ|parfum')],
  // https://www.yslbeautyus.com/fragrance/mens-fragrances/myslf/
  ['איב סן לורן',range('מייסלף|מיי סלף|myslf','א ד פ|א ד ט|parfum')],
  // https://www.neutrogena.com/products/skincare/neutrogena-hydro-boost-hydrating-gel-cleanser/6807299
  ['נוטרוגינה',range('hydro boost|הידרו ?בוסט','ניקוי|סרום|קרם|cleanser|serum')],
  // https://www.esteelauder.com/product/642/131399/product-catalog/makeup/face/concealer/double-wear/stay-in-place-24-hour-concealer
  ['אסתי לאודר',range('דאבל וור|double wear','קונסילר|concealer')],
  // https://www.clinique.com/products/moisture-surge-active-glow-serum
  ['קליניק',range('moisture surge','סרום|serum')],
  // https://www.kerastase-usa.com/collections/chroma-absolu-colored-hair-care.html
  // https://www.kerastase-usa.com/collections/blond-absolu/3474636881260.html
  // https://www.kerastase-usa.com/collections/curl-manifesto/3474636968688.html
  // https://www.kerastase-usa.com/collections/densifique/bain-densite-shampoo.html
  // https://www.kerastase-usa.com/collections/chronologiste/3474637332433.html
  ['קרסטס',range('כרומה אבסולו|בלונד אבסולו|קרל מניפסטו|דנסיפיק|כרונולוגיסט|chroma absolu|blond absolu|curl manifesto|densifique|chronologiste','שמפו|מרכך|מסכה|שיער|סרום|ספריי|shampoo|conditioner|mask|serum')],
  // https://www.lorealprofessionnel.com/all-products/hair-care/absolut-repair-molecular-shampoo
  // https://www.lorealprofessionnel.com/all-products/hair-care/metal-detox-shampoo
  ['לוריאל פרופסיונל',range('מטאל די?טוקס|אבס ריפר מולקולר|metal detox|absolut repair molecular','שמפו|לשיער|קרם|סרום|shampoo|serum')],
  // https://natashadenona.com/collections/primer
  ['נטשה דנונה',range('hy gen','פריימר|primer')],
  // https://www.ob.de/produkte/ob-procomfort/procomfort-normal
  ['או בה',range('פרו ?קומפורט|procomfort','טמפון|טמפוני|tampons')],
  // https://lovibaby.com/lovi/pdf-files/catalog/LOVI_catalog_2025_GB-www.pdf#page=64
  ['לאבי',range('mamm?afeel','בקבוק|bottle')],
  // https://soldejaneiro.com/products/brazilian-bum-bum-cream
  ['סול דה ז׳ניירו',range('ברזיליאן בום בום|brazilian bum bum','240|cream|קרם')],
  // https://gade.co.il/collections/איפור-פנים/products/longevity-second-skin-powder-505
  // https://gade.co.il/products/longevity-concealer-27
  ['ג׳ייד',range('לונגיו{1,2}י?טי','פודרה|קונסילר')],
  // https://gade.co.il/collections/keren-shaham/products/idyllic-loose-powder-101
  // https://gade.co.il/products/idyllic-brightening-concealer-34
  // https://gade.co.il/products/idyllic-foundation-303
  ['ג׳ייד',range('אי{1,2}די?ליק|idyllic','קונסילר|פודרה|מייק ?אפ|concealer|foundation|powder')],
  // https://gade.co.il/products/seedology-serum-30-ml
  ['ג׳ייד',range('סידאולוגי|seedology','סרום|קרם|serum')],
  // https://gade.co.il/products/hydra-sublime
  ['ג׳ייד',range('hydra sublime','קרם|cream')],
  // https://www.loreal-paris.co.uk/true-match/true-match-radiant-serum-concealer-2r
  ['לוריאל',range('טרו מאץ|true match','קונסילר|קוניסלר|concealer')]
];
// Same boundaries as range(). No divergent hand-maintained allowlist.
export const mentionsNonfoodSeries=new RegExp('(?:^| )(?:'+seriesNames.join('|')+')(?= |[0-9]|$)');
