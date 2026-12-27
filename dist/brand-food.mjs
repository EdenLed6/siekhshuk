// Canonical labels require the product type in the same consumer-facing title.
// Never assign the parent company, local distributor or a supplier's other lines.
export const foodExtensions=[
  ['מחלבות גד','גד'],["מונסטר אנרג'י",'מונסטר'],['וינסטון','ווינסטון']
];

const ice=/ארטיק|שלגון|שלגוני|גליד|סורבה|אסקימ|ice cream|popsicle/;
const wine=/^(?!.*(?:כוס|כוסות|פותחן|בקבוק ריק|מעמד|סדרת כוסות|wine glass)).*(?:יין|רוזה|מוסקטו|קברנ|סוביניו|מרלו|שרדו|שירז|שיראז|בלאנקו|מבעבע|גוורצטרמינר|בלנד לבן|סירה 750|אינדגו 750|הר חרמון לבן 750|wine|merlot|cabernet|sauvignon)/;
const beer=/^(?!.*(?:כוס|פותחן|בקבוק ריק|מעמד|beer glass)).*(?:בירה|beer|weissbier)/;
const tobacco=/^(?!.*(?:תיק |נרתיק|מצת|מצית|מאפר|כיסוי|ארנק|lighter|case)).*(?:^| )(?:טבק|פאקט|סיגריות|סיגריה|cigarettes|tobacco)(?: |$)/;

const sources=[
  // https://chocolatepanda.co.il/
  [['פנדה','Panda'],/^(?!.*(?:בובה|בובת|אריזה בצורת|ציור)).*(?:ממתק|שוקולד|קאפס חמאת בוטנים|קאפס קרם אגוזים|פנדה קרם אגוזים|chocolate)/],
  // https://www.tamaratlv.co.il/ארטיקים, https://rud.ua/en/products/ice-cream/, https://dadu.lt/
  [['תמרה','Tamara'],ice],[['RUD','RUD'],ice],[['DADU','DADU'],ice],
  // https://heidi-chocolate.com/en/products/our-chocolate, https://wedel.com/our-products/
  [['היידי','Heidi'],/^(?!.*(?:קמיל|בירה)).*(?:שוקולד|טבלת היידי חלב|chocolate)/],
  [['ואדל','E. Wedel'],/שוקולד|chocolate/],
  // https://neto.org.il/product-category/מזון-יבש/שימורי-דגים/טונה-פוסידון/
  [['פוסידון','Poseidon'],/טונה|tuna/],
  // https://baladi.co.il/ - avoid herbs, cooking styles and other brands.
  [['בלדי','Baladi'],/^(?!.*(?:black|בסגנון|תיבול|תבלין)).*(?:בשר בקר טחון|בשר טחון עוף|בשר עוף קפוא|נקניקיות|קבב (?:ביתי|טלה|בלדי ה?קצביה)|מיני מרגז|מארז משפחתי המבורגר|ground beef)/],
  // https://www.ceremonietea.co.il/, https://www.aromashop.co.il/, https://www.rejwancoffee.co.il/
  [['סרמוני','Ceremonie Tea'],/חליט|תה |tea/],
  [['ארומה','Aroma'],/קפסולות ארומה (?:אספרסו|אמריקנ|נטול ק|קפוצינ)|aroma coffee capsules/],
  [['רג׳ואן','Rejwan'],/קפה|coffee/],
  // https://www.sappe.com/en/aloe-vera-en/, https://www.tempo.co.il/brands/soda-mei-soda/
  [['סאפה','Sappé'],/אלוורה|משקה סאפה (?:ענבים|אפרסק|תפוח)|aloe vera/],
  [['טמפו','Tempo'],/טמפו סודה|סודה טמפו|tempo soda|soda tempo/],
  // https://www.golanwines.co.il/en/wine-series/gamla/, https://www.golanwines.co.il/wine-series/hermon/
  [['גמלא','Gamla'],wine],[['הר חרמון','Mount Hermon'],wine],
  // https://www.hayotzerwine.co.il/virtuoso, https://www.bluenun.wine/
  [['היוצר','Hayotzer'],wine],[['בלו נאן','Blue Nun'],wine],
  // https://teperbergwinery.co.il/teperberg/impression/cabernet-sauvignon-impression/
  [['אימפרשן','Impression'],wine],
  // https://www.tempo.co.il/brands/segal-uf
  [['סגל','Segal'],/יין סגל|תירוש ענבים אדום סגל|segal wine/],
  // https://www.bluemoonbrewingcompany.com/, https://www.franziskaner-weissbier.de/, https://chouffe.com/
  [['בלו מון','Blue Moon'],beer],[['פרנזיסקאנר','Franziskaner'],beer],
  [['לה שוף','La Chouffe'],beer],[['מק שוף','Mc Chouffe'],beer],[['צ׳רי שוף','Cherry Chouffe'],beer],
  // https://www.finlandia.com/en/about, https://stoli.com/product/stoli-premium, https://www.chivas.com/
  [['פינלנדיה','Finlandia'],/וו?דקה|vodka/],
  [['סטולי','Stoli'],/וו?דקה|סטולי פרימיום ליטר|vodka/],
  [['שיבאס ריגאל','Chivas Regal','שיבאס רגאל'],/וו?יסקי|whisky/],
  // https://www.pmi.com/faq-section/smoking-and-cigarettes, https://www.jti.com/en/our-brands
  [['נקסט','Next'],tobacco],[['צ׳סטרפילד','Chesterfield','צ סטרפילד'],tobacco],
  [['אל אם','L&M','אל אמ'],tobacco],[['אל די','LD'],tobacco],[['כאמל','Camel'],tobacco],
  // https://www.bat.com/brands, https://dubek.co.il/en/the-history-of-dubek/
  [['קנט','Kent'],tobacco],[['ווג','Vogue'],tobacco],[['טיים','Time'],tobacco],
  [['נובלס','Nobles'],tobacco],[['שרתון','Sheraton'],tobacco],[['ברודווי','Broadway'],tobacco]
];

export const foodLabels=sources.map(([row])=>row);
export const foodContexts=[
  ...sources.map(([[key],kind])=>[key,kind]),
  // https://www.gad-dairy.co.il/, https://www.monsterenergy.com/en-us/energy-drinks/
  ['מחלבות גד',/^(?!.*(?:זרעי גד|תבלין|פיצה|מאפה|תוספת גבינה|רביולי|במילוי גבינ)).*(?:מחלבות גד|gad dair(?:y|ies)|גבינ|גב שמנת|גב כחול|יוגורט|יוג יווני|לאבנה|מוצרלה|מסקרפונה|ריקוטה|בוראטה|קשקבל|משולש ברי|רוטב מק אנד ציז|שמנת 24 ריבת בצל)/],
  ["מונסטר אנרג'י",/אנרגי|אנר גי|monster energy|אולטה פייסטה|מונסטר מנגו 500|מונסטר full zero פחית/]
];
