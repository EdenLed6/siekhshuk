import {catalogText} from './catalog-search.mjs';
import {familyForSku} from './equivalents.mjs';
import {specificShelf,additionalShelf,unpack,remainingShelf} from './shelf-rules.mjs';
import {corroboratedShelf} from './shelf-evidence.mjs';

function department(id,he,en,subs){
  return {id,he,en,subs:subs.map(([id,he,en])=>({id,he,en}))};
}
export const departments=[
  department('dairy','חלב ומעדנים','Milk & dairy',[
    ['milk','חלב','Milk'],['yogurt','יוגורט ומעדנים','Yogurt & desserts'],['butter','חמאה ושמנת','Butter & cream'],
    ['plant','תחליפים מהצומח','Plant-based'],['flavored','משקאות חלב','Milk drinks'],['style','מוצרים בסגנון יוגורט','Yogurt alternatives']]),
  department('eggs','ביצים','Eggs',[
    ['dozen','12 ביצים','12 eggs'],['eighteen','18 ביצים','18 eggs'],['thirty','30 ביצים','30 eggs'],['more','אריזות נוספות','Other packs']]),
  department('vegetables','ירקות','Vegetables',[
    ['salad','ירקות לסלט','Salad vegetables'],['roots','שורשים ובצלים','Roots & onions'],['greens','עלים ועשבי תיבול','Greens & herbs'],
    ['mushrooms','פטריות','Mushrooms'],['more','ירקות נוספים','More vegetables']]),
  department('fruit','פירות','Fruit',[
    ['berries','פירות יער ותותים','Berries'],['orchard','תפוחים ואגסים','Apples & pears'],['citrus','פירות הדר','Citrus'],
    ['tropical','פירות טרופיים','Tropical fruit'],['more','פירות נוספים','More fruit']]),
  department('cheese','גבינות','Cheese',[
    ['soft','גבינות רכות','Soft cheese'],['hard','גבינות קשות','Hard cheese'],['brined','גבינות מלוחות','Brined cheese'],['style','תחליפי גבינה','Cheese alternatives'],['more','גבינות נוספות','More cheese']]),
  department('bakery','לחם ומאפים','Bakery',[
    ['bread','לחמים וחלות','Bread & challah'],['rolls','פיתות ולחמניות','Pitas & rolls'],['more','מאפים נוספים','More baked goods']]),
  department('meat','בשר ודגים','Meat & fish',[
    ['meat','בשר','Meat'],['poultry','עוף והודו','Chicken & turkey'],['fish','דגים','Fish'],['deli','נקניקים ופסטרמה','Deli meats'],['plant','תחליפי בשר','Meat alternatives']]),
  department('frozen','קפואים','Frozen',[
    ['produce','פירות וירקות','Fruit & vegetables'],['ice','גלידות וארטיקים','Ice cream & popsicles'],['more','קפואים נוספים','More frozen foods']]),
  department('pantry','מזווה','Pantry',[
    ['grains','אורז ופסטה','Rice & pasta'],['spreads','סלטים וממרחים','Salads & spreads'],['preserves','שימורים וחמוצים','Canned & pickled'],
    ['sauces','שמנים ותיבול','Oils & seasoning'],['baking','אפייה','Baking'],['legumes','קטניות ודגנים','Pulses & grains'],
    ['nuts','פיצוחים ופירות יבשים','Nuts & dried fruit'],['breakfast','דגני בוקר','Breakfast cereal'],['meals','מרקים וארוחות','Soup & meals'],['more','מוצרי מזווה נוספים','More pantry items']]),
  department('drinks','משקאות','Drinks',[
    ['water','מים וסודה','Water & soda water'],['juice','מיצים','Juice'],['soft','משקאות קלים','Soft drinks'],['hot','קפה ותה','Coffee & tea'],['alcohol','אלכוהול','Alcohol']]),
  department('snacks','חטיפים ומתוקים','Snacks & sweets',[
    ['salty','חטיפים מלוחים','Savory snacks'],['cookies','עוגות ועוגיות','Cakes & cookies'],['sweet','שוקולד וממתקים','Chocolate & candy'],['more','חטיפים נוספים','More snacks']]),
  department('cleaning','בית וניקיון','Household',[
    ['clean','חומרי ניקוי','Cleaning'],['laundry','כביסה','Laundry'],['paper','מוצרי נייר','Paper goods'],['kitchen','כלי מטבח','Kitchenware'],
    ['garden','גינה ופרחים','Garden & flowers'],['linens','מגבות ומצעים','Towels & bedding'],['home','לבית','Home']]),
  department('care','טיפוח והיגיינה','Personal care',[
    ['hair','שיער','Hair'],['teeth','היגיינת הפה','Oral care'],['bath','רחצה וגוף','Bath & body'],['beauty','איפור','Makeup'],
    ['perfume','בשמים','Fragrances'],['shaving','גילוח והסרת שיער','Shaving & hair removal'],['hygiene','היגיינה אישית','Personal hygiene'],
    ['health','בריאות ועזרה ראשונה','Health & first aid'],['more','טיפוח נוסף','More personal care']]),
  department('baby','תינוקות','Baby',[
    ['diapers','חיתולים ומגבונים','Diapers & wipes'],['food','מזון לתינוקות','Baby food'],['more','אביזרים','Accessories']]),
  department('pets','בעלי חיים','Pets',[
    ['dogs','כלבים','Dogs'],['cats','חתולים','Cats'],['more','מוצרים נוספים','More pet supplies']]),
  department('other','מוצרים נוספים','More products',[
    ['clothes','ביגוד ותיקים','Clothing & bags'],['electronics','חשמל ואלקטרוניקה','Electronics'],['toys','צעצועים ופנאי','Toys & leisure'],
    ['party','אירוח וחגיגות','Party supplies'],['stationery','כלי כתיבה ויצירה','Stationery & crafts'],['more','שונות','Other items']])
];

// These shelves affect browsing only. Comparison identity is independent.
const shelves=new Map(departments.flatMap(d=>d.subs.map(s=>[d.id+'/'+s.id,Object.freeze({id:d.id,sub:s.id})])));
const produce=[
  ['vegetables/roots',/^(?:תפוחי? אדמה|תפוא|בטטה|בצל|גזר|שום|צנון|צנונית|סלק|שורש|לפת(?= |$)|קולורבי|כרישה)/],
  ['vegetables/salad',/^(?:עגבני|מלפפו|פלפל|גמבה|צנוני)/],
  ['vegetables/greens',/^(?:חסה|פטרוזיליה|כוסברה|שמיר|נענע|בזיליקום|סלרי|עלי |נבט|מנגולד|תרד|ארוגולה|רוקט|קייל|עירית|רוזמרין)/],
  ['vegetables/mushrooms',/^פטרי(?:ות|ת|יה)/],
  ['vegetables/more',/^(?:כרוב|חציל|קישוא|זוקיני|ברוקולי|דלעת|דלורית|אספרגוס|שומר|במיה|ארטישוק)/],
  ['fruit/berries',/^(?:אוכמניות|תות שדה|תותים|תות עץ|פטל|דומדמניות|פירות יער)/],
  ['fruit/orchard',/^(?:תפוח(?:ים|י)?(?= |$)|אגס)/],
  ['fruit/citrus',/^(?:תפוז|קלמנטינ|אשכולית|לימו(?:ן|נים)|פומלה|פומלית|מנדרינה|ליים)/],
  ['fruit/tropical',/^(?:בננ(?:ה|ות)(?![א-ת])|אבוקדו|מנגו|אננס|פפאיה|פסיפלורה|קיווי|ליצי)/],
  ['fruit/more',/^(?:אבטיח|מלון |שזיף|אפרסק|ענבים|רימון |דובדבן|דובדבנים|נקטרינה|אפרסמון|תאנים|משמש)/]
];
const frozen=/מוקפא|מוקפ(?: |$)|קפוא|קפואה|סנפרוסט/;
const preserved=/חומץ|(?:^| )ב?מלח(?: |$)|במי מלח|עגבניות קצוצות|קלוי|שיפק|שום כתוש|מטוגן|פלפל צומה|שלמות תומר|חתוכות ויליגר|שלמות400|פלפל מתוק יבש|חמוץ|כבוש|חמוצ|בצנצנת|שימורי|מיובש|בשמן|מרוסק|מקולפ|בסירופ|פולפה|עגבניות קוביות|עגבניות חתוכ|חצאים|בלאדי|באלדי|טבעות|ללא חרצ|ללא גלעין|מגולען|יבשים|פרוס 820|ליצי שלם|אננס חתוך4/;
const nonFresh=/בטעם|מילוי|ממולא|מצופ|בציפוי|קרם|מיץ|תרכיז|שמפו|ציפורניים|ממתק|שוקולד|לקצפת|קינוח|מסוכר|צ.?יפס|סוכריות|משקה|סבון|סחוט|מוגז|מחית|דנונה|טחונ|תבלין|גרוס|זרעים|אבקה|כורכום|קוביות|על האש|ליקר|קונפיטור|חרדל|מוברק|לקרי|נפתח|קרמיקה|לסוכה|ספוג|נעלי|קופסא שחור|אוזבקי|ויליפוד|שקית 500 גרם תנ/;
function shelf(t,category,kind){
  if(/^(?:מברשת שיניים|מברשות שיניים|חוט דנטלי|מי פה |משחות שיניים)/.test(t))return 'care/teeth';
  if(/^(?:מרכך לשיער|מוס לשיער|ספריי לשיער|מסיכה לשיער|צבע לשיער)/.test(t))return 'care/hair';
  if(/^(?:עפרון עיניים|עיפרון עיניים|מסקרה |קונסילר |מייק אפ |פודרה |גלוס |צללית )/.test(t))return 'care/beauty';
  if(/^(?:אצבעות מוצרלה|ארלה גב|גבינת שמנת|נפוליאון גב|סימפוניה גב)/.test(t))return 'cheese/soft';
  if(/^\d+ *(?:פיתות|לחמניות)/.test(t))return 'bakery/rolls';
  if(/^(?:קערית|קערת |סט (?:קער|כוס|צלח|סכו|סיר)|קולפן |סכין (?:שף|מטבח|לחם)|כף הגשה)/.test(t))return 'cleaning/kitchen';
  if(/^(?:גזר מרוקאי|חציל(?:ים)? (?:במיונז|בטחינה)|סלק בוואקום)/.test(t))return 'pantry/spreads';
  if(/לכלב|לחתול|לכלבלב|(?:^| )(?:כלב|חתול)(?:ים)?(?: |$)|^(?:בונזו|פריסקיז|פנסי פיסט|פליקס חת|ויסקס|לה קט|מזון לבעלי חיים)/.test(t))
    return /חתול|ויסקס|פנסי פיסט|לה קט/.test(t)?'pets/cats':/כלב|בונזו/.test(t)?'pets/dogs':'pets/more';
  if(category==='תינוקות'||/^(?:מטרנה|סימילאק|חיתול|האגיס|פמפרס|מוצץ|מוצצי|תחליף חלב אם)/.test(t))
    return /חיתול|מגבו|האגיס|פמפרס/.test(t)?'baby/diapers':/מטרנה|סימילאק|דייס|תחליף חלב|מחית/.test(t)?'baby/food':'baby/more';
  if(category==='טיפוח והיגיינה'||/^(?:חלב (?:גוף|פנים|ומי פנים|ניקוי)|שמפו|סבון|מסכת |מרכך שיער|דאודורנט|קולגייט|דאב |דאו |דאו\.|ניוואה|פנטן|פלמוליב|אולטרסול|רקסונה|לק |שפתון|משחת שיניים)/.test(t))
    return /שיער|שמפו/.test(t)?'care/hair':/שיניים|קולגייט|מי פה/.test(t)?'care/teeth':/איפור|גלוס|מייקאפ|מסקרה|קונסילר|שפתון|צללית|לק |סומק/.test(t)?'care/beauty':/רחצה|סבון|גוף|דאודורנט/.test(t)?'care/bath':'care/more';
  if(category==='לבית ולניקיון'||/^(?:סנו |מבשם |ריצפז|אירוויק|בדין |מגב |מטאטא|שטיח|צלחת|כוסות|קערה|נר |פח |כיסא |שקיות אשפה|כוס |מגש |מחבת|סיר |קופסת אוכל|מרכך (?:כביס|בדים))/.test(t))
    return /כביסה|לבגדים/.test(t)?'cleaning/laundry':/נייר|מפיות/.test(t)?'cleaning/paper':/ניקוי|כלים|אקונומיקה|מגב |סנו |מטליות|מטאטא/.test(t)?'cleaning/clean':/צלח|כוס|קער|מגש|מחבת|סיר |אוכל/.test(t)?'cleaning/kitchen':'cleaning/home';
  if(/^(?:גליד|מאגדת גליד|גל\.קרמיסימו|\d* פרוזן יוגורט|שלגון|קרטיב|מגנום |ארטיק|טילון)/.test(t))return 'frozen/ice';
  const title=t.replace(/^(?:מארז |סלסלת |סלסילת |שקית |אריזת |רשת |אורגני )/,'');
  const fresh=produce.find(([,pattern])=>pattern.test(title));
  if(kind==='weighed')return fresh?.[0]||'other/more';
  if(frozen.test(t)||category==='קפואים')return fresh?'frozen/produce':'frozen/more';
  if(/^(?:משקה|חלב) (?:שקדים|אורז|סויה|שיבולת|שבלת|קוקוס)|^תחליף חלב/.test(t))return 'dairy/plant';
  if(/^(?:חלב מרוכז|אבקת חלב|קמח |סוכר |אבקת אפיה)/.test(t))return 'pantry/baking';
  if(/^חלב דג|^ביצי דג/.test(t))return 'meat/fish';
  if(/^(?:מארז )?\d* *(?:ביצים|ביצי (?:משק|חופש|אורגני|אומגה))/.test(t)&&!/שוקול|הפתעה|קינדר/.test(t))
    return /12/.test(t)?'eggs/dozen':/18/.test(t)?'eggs/eighteen':/30/.test(t)?'eggs/thirty':'eggs/more';
  if(/^חלב(?: |[0-9]|$)/.test(t))return /וניל|קפה וניל|בטעם/.test(t)?'dairy/flavored':'dairy/milk';
  if(/^(?:שוקו(?: |$)|משקה חלב|משקה יוגורט)/.test(t))return 'dairy/flavored';
  if(/^(?:יוגורט|יוג\.|מעדן|דנונה|דניאלה|מולר |אקטימל|דנונ\.|גמדים |מילקי|לבן |אשל )/.test(t))return 'dairy/yogurt';
  if(/^(?:חמאה|חמאת (?:תנובה|פרזידנט)|שמנת|קצפת)/.test(t))return 'dairy/butter';
  if(/^(?:גבינ|גב\.|\d+גבינות|פרוסות (?:עמק|גבינ|גאודה)|גליל גבינת|גבי\.|גוש חלב|קוטג|גאודה|בולגרית|לאבנה|לבנה |פטה |מוצרלה|פרמזן|מסקרפונה|ריקוטה|פתיתי גבינה|פרוסות גבינה|עמק פרוס|צדר )/.test(t))
    return /בולגר|פטה|צפתית|חלומי/.test(t)?'cheese/brined':/קוטג|לבנה|ריקוטה|לאבנה|שמנת|מסקרפונה/.test(t)?'cheese/soft':/צדר|גאודה|צהובה|עמק|פרמזן/.test(t)?'cheese/hard':'cheese/more';
  if(category==='קפה ותה'||/^(?:קפה |תה |חליטת|נסקפה)/.test(t))return 'drinks/hot';
  if(category==='משקאות'||/^(?:נביעות|מים |סודה |קוקה קולה)/.test(t))
    return /^(?:מים|סודה|נביעות|מי עדן)/.test(t)?'drinks/water':/מיץ|סחוט|נקטר/.test(t)?'drinks/juice':/יין |בירה|ויסקי|וודקה|ליקר|טקילה|ערק |שמפניה/.test(t)?'drinks/alcohol':'drinks/soft';
  if(/^(?:ריבת? |סלט |סחוג |ממרח|חומוס|מטבוחה|קונפיטור)/.test(t))return 'pantry/spreads';
  if(fresh&&/(?:פרשר|[0-9] *מל |זירו)/.test(t))return 'drinks/soft';
  if((preserved.test(t)&&fresh)||/^(?:שימורי|מלפפונים חמוצים|רסק )/.test(t))return 'pantry/preserves';
  if(fresh&&!nonFresh.test(t)&&!/^פלפל (?:שחור|לבן|אנגלי|צילי)/.test(t)&&!['חטיפים ומתוקים','מזווה'].includes(category))return fresh[0];
  if(category==='לחם ומאפים'||/^(?:לחם |פיתות|חלה |לחמני|פיתה |פיצה |בורקס|טורטיה|בגט )/.test(t))
    return /לחמני|פיתות|פיתה|טורטיה/.test(t)?'bakery/rolls':/^(?:לחם|חלה|בגט)/.test(t)?'bakery/bread':'bakery/more';
  if(category==='חטיפים ומתוקים'||/שוקולד|קינדר|^(?:חטיף|ביצי שוקול|עוגי|קרקר|ממתק|מנטוס|דוריטוס|פריכיות|מסטיק|חלווה|חלבה|שוק\.חלב|פרינגלס|תפוציפס|ציפס)/.test(t))
    return /עוג|ביסקוויט|וופל/.test(t)?'snacks/cookies':/שוקול|קינדר|מסטיק|סוכרי|ממתק|חלבה|מרשמלו/.test(t)?'snacks/sweet':/קרקר|במבה|ביסלי|בייגלה|ציפס|פרינגלס|תפוציפס|מלוח/.test(t)?'snacks/salty':'snacks/more';
  if(/^(?:אי?טרי|איטר\.|פסטה|פתיתים|נודלס|ניוקי|רביולי|ספגטי|אורז |קוסקוס)/.test(t))return 'pantry/grains';
  if(category==='סלטים וממרחים')return 'pantry/spreads';
  if(category==='מזווה'||/^(?:שמן |מרק |תבלין|טחינה|קטשופ|גרנולה|דגני |קורנפלקס|רוטב |סילאן|שומשום|טופו |כוסמת|אפונה |חיטה |גרעיני |זית |לבבות דקל)/.test(t))
    return /שמן|רוטב|תבלין|מלח|פפריקה|קטשופ/.test(t)?'pantry/sauces':/קמח|סוכר|אבקת אפיה/.test(t)?'pantry/baking':'pantry/more';
  if(category==='בשר ודגים'||/^(?:פסטרמה|שניצל|סלמי|בשר |טונה |דג |חזה עוף|נקניק)/.test(t))
    return /נקניק|סלמי|פסטרמה/.test(t)?'meat/deli':/עוף|הודו|שניצל/.test(t)?'meat/poultry':/דג |טונה|סלמון|אמנון|בורי/.test(t)?'meat/fish':'meat/meat';
  if(/^(?:גרבי|חולצה|גופיה|גופייה|נעל|מכנסי|כובע )/.test(t))return 'other/clothes';
  if(/^(?:כבל |מטען|מכשיר חשמלי|קומקום|שואב|סוללות)/.test(t))return 'other/electronics';
  if(/^(?:בובת|משחק |צעצוע|חוברת|סביבון|פאזל)/.test(t))return 'other/toys';
  return 'other/more';
}

function placement(title,category,kind){
  if(kind==='weighed')return shelf(title,category,kind);
  const unpacked=unpack(title);
  const specific=specificShelf(unpacked);
  if(specific)return specific;
  const basic=shelf(title,category,kind);
  if(basic!=='other/more')return basic;
  const extra=additionalShelf(unpacked);
  if(extra)return extra;
  return title===unpacked?basic:shelf(unpacked,category,kind);
}
const labels=new Map(departments.map(d=>[d.id,d.he]));
export function departmentLabel(product){
  return labels.get(classifyProduct(product).id);
}
export function classifyProduct(product){
  const family=familyForSku(product.id);
  if(family){
    return shelves.get(placement(catalogText(family.he),product.category,product.kind));
  }
  const path=placement(product.titleKey||catalogText(product.name),product.category,product.kind);
  if(path!=='other/more'||product.review||product.kind==='weighed')return shelves.get(path);
  const expanded=product.fullName||product.alias;
  const expandedPath=expanded?placement(catalogText(expanded),product.category,product.kind):path;
  const evidence=corroboratedShelf(product);
  if(evidence&&expandedPath!=='other/more'&&evidence!==expandedPath)return shelves.get(path);
  const fallback=!evidence&&expandedPath==='other/more'&&remainingShelf(product.titleKey||catalogText(product.name),catalogText(product.brand));
  return shelves.get(evidence||fallback||expandedPath);
}
