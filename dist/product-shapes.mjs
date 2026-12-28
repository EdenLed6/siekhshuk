import {catalogText} from './catalog-search.mjs';
import {classifyProduct} from './departments.mjs';

// Illustrations only. Never derive a barcode, brand, diet or comparison match from a shape.
function milkShape(t){
  const reduced=/(?:דל|מופחת) לקטו?ז|(?:low|reduced) lactose/.test(t);
  const free=/(?:נטול|נטו|ללא) לקטו?ז|lactose free|without lactose/.test(t);
  if(reduced&&free||!free&&!reduced&&/לקטו?ז|lactose/.test(t))return '';
  return free?'milk-free':reduced?'milk-low':'milk';
}

function milkIllustration(product,title){
  if(/(?:גרם|\b(?:kg|g|grams)\b)/i.test(product.size))return '';
  const shape=milkShape(title);
  if(product.fullName){
    const full=catalogText(product.fullName).replace(/[.\x60]/g,' ');
    if(!/חלב|\bmilk\b/.test(full)||/שוקולד|יוגורט|מעדן|חלבון בלבד|סויה|שקדים|שיבולת|שבולת|קוקוס|תחליף|chocolate|yogh?urt|soy|almond|oat|coconut/.test(full))return '';
    if(milkShape(full)!==shape)return '';
  }
  return shape;
}

// English-only records do not always carry a Hebrew shelf. Match the whole product
// phrase, allowing pack suffixes, never an ingredient inside a longer title.
const english=[
  ['plant',/^(?:soy|soya|almond|oat|rice) (?:milk|drink)(?: lactose free)?$/],
  ['milk',/^(?:(?:whole|skimmed|fresh|low fat|lactose free|low lactose|reduced lactose) )*milk(?: without lactose| lactose free| low lactose)?$/],
  ['yogurt',/^(?:(?:greek|plain|lactose free|low fat|blueberry|strawberry) )*yogh?urt$/],
  ['cheese',/^(?:cheddar |hard |swiss )?cheese$/],['butter',/^(?:unsalted |salted )?butter$/],['eggs',/^(?:free range |organic )?eggs?(?: xl| l| m| s)?$/],
  ['blueberry',/^(?:fresh )?blueberr(?:y|ies)$/],['berry',/^(?:fresh )?(?:black|rasp)berr(?:y|ies)$/],
  ['apple',/^(?:fresh )?apples?$/],['banana',/^(?:fresh )?bananas?$/],['orange',/^(?:fresh )?oranges?$/],
  ['tomato',/^(?:fresh )?(?:cherry )?tomato(?:es)?$/],['cucumber',/^(?:fresh )?cucumbers?$/],['mushroom',/^(?:fresh )?mushrooms?$/],
  ['bread',/^(?:white |brown |sourdough |whole wheat )?bread$/],['cookie',/^(?:chocolate |chocolate chip |butter )?(?:biscuits?|cookies?)$/],['chocolate',/^(?:milk |dark |white )?chocolate(?: bar)?$/],
  ['chips',/^potato chips$/],['juice',/ juice$/],['coffee',/^(?:instant |ground )?coffee$/],['tea',/^(?:green |black |herbal )?tea$/],
  ['shampoo',/shampoo$/],['cleaner',/^dish soap$/],['soap',/(?:soap|body wash)$/],['dental',/toothbrush$/],['toothpaste',/toothpaste$/],
  ['mascara',/^mascara$/],['nail-polish',/^nail polish$/],['makeup',/^lipstick$/],['pacifier',/^pacifiers?$/],['pads',/^(?:baby |wet )wipes$/],
  ['diaper',/diapers$/],['laundry',/laundry detergent$/],['pet',/(?:cat|dog) food$/],
  ['glass',/^(?:wine |drinking )glass(?:es)?$/],['pot',/^(?:cooking |stock )pot$/],['knife',/^(?:kitchen |chef )?kni(?:fe|ves)$/],
  ['bowl',/^(?:salad |soup |mixing )?bowls?$/],['tissue',/^(?:facial )?tissues$/],
];

function produce(t,sub){
  if(/מיובש|שימור|קפוא|חמוצ|מרוסק|מלח|חומץ|כבוש|מטוגן|מסוכר|טחון|ציפוי|מצופ|שוקולד|קצוצ|בטעם|מילוי|ריבה|מיץ|משקה|קינוח|יוגורט|שמפו|זרעי|קרם|סוכריות|סבון/.test(t))return '';
  if(sub==='greens'&&/חסה|עלים|עלי |סלנובה|קייל|תרד/.test(t))return 'greens';
  if(sub==='mushrooms'&&/שמפיניון|שמפניון/.test(t))return 'mushroom';
  if(sub==='roots'&&/^גזר/.test(t))return 'root';
  if(/^אוכמניות(?: |$)/.test(t))return 'blueberry';
  if(sub==='berries'&&/פטל|פירות יער/.test(t))return 'berry';
  if(/^עגבני/.test(t))return 'tomato';
  if(/^מלפפו/.test(t))return 'cucumber';
  if(/^תפוח(?:ים|י)?(?: |$)/.test(t)&&!t.includes('אדמה'))return 'apple';
  if(/^בננ(?:ה|ות)(?: |$)/.test(t))return 'banana';
  if(/^תפוז(?:ים?)?(?: |$)/.test(t))return 'orange';
  return '';
}

function pantry(t,sub){
  if(sub==='sauces'){
    if(/^(?:שמן |תרסיס שמן)/.test(t))return /זית|קנולה|חמני|סויה|תירס|אבוקדו|שומשום|זרעי ענבים|לטיגון/.test(t)?'oil':'';
    if(/רוטב|קטשופ|צילי מתוק|טבסקו|טריאקי/.test(t))return 'sauce';
    if(/לורפק|חמאה|ממרח|גרעיני|שימור|מלפ|במי מלח|ציפס|כעכ|קרקר|חטיף|בוטנים/.test(t))return '';
    if(/תבלין|^(?:מלח |מטחנ[תה] מלח)|פפריקה|פלפל|כמון|אגוז מוסקט|קינמון|כורכום|תיבול|כורכם|זעתר|טחון|אבקת שום|טימין|אורגנו|בהרט|קארי|סומק/.test(t))return 'spice';
  }
  if(sub==='spreads')return /שוקולד|חמאת בוטנים|ממרח אגוזים|נוטלה|ממרח תמרים/.test(t)?'spread':'';
  if(sub==='preserves')return /שימור|פחית/.test(t)?'can':'';
  if(sub==='breakfast')return 'cereal';
  if(/אגוז|שקד|פיסטוק|פקאן|בוטנ|קשיו|מקדמיה/.test(t)&&sub==='nuts')return 'nuts';
  if(/^קמח(?: |$)/.test(t))return 'flour';
  if(/^(?:פסטה|מקרוני|פנה |פוזילי)/.test(t)&&!/ספגטי|רביולי|לזניה|אטרי/.test(t))return 'pasta';
  if(/^אורז(?: |$)/.test(t))return 'grain';
  if(/^(?:אגוז|שקדים|בוטנ|קשיו|פקאן)/.test(t))return 'nuts';
  if(['grains','legumes','baking','meals','nuts'].includes(sub)||/^(?:עדשים|שעועית|אפונה|גריסי|בורגול|חיטה|כוסמת|קינואה|שומשום|מחית|תערובת|קמח|תירס|סוכר)/.test(t))return 'pantry-pack';
  return '';
}

function snacks(t,sub){
  if(/חטיף (?:מקסימוס|צרלי)|ראפ עור|לכלב|לחתול/.test(t))return '';
  if(/^שוקולד למריחה/.test(t))return 'spread';
  if(/^קרואסון/.test(t))return 'pastry';
  if(/פתי בר|ביסקוו?יט|עוגי|קוקיז/.test(t))return 'cookie';
  if(/תפוציפס|ציפס תפוחי אדמה/.test(t)&&!/שוקו|עוג|מאפין|קפוא|מיקס|במבה|ביסלי|מתוק|בטטה|מקלות|חישוק|ירקות|פופס/.test(t))return 'chips';
  if(/ציפס/.test(t))return '';
  if(sub==='salty'||/פופקורן|קרקר|בייגלה|פריכיות/.test(t))return 'pantry-pack';
  if(/סוכרי|(?:^| )טופי/.test(t))return 'candy';
  if(/^(?:שוקולד|שוקולדה|טבלת שוקולד|פרה שוקולד)/.test(t))return 'chocolate';
  if(sub==='sweet'||/קינדר|בונבוני|פרלינ|ממתק|חטיף שוקולד|חלבה|חלווה|מרשמלו|מסטיק|קיט קט|לקקן|גומי|סוכריות/.test(t))return 'sweets';
  if(sub==='cookies'||/וו?פל|חטיף|חטיפי/.test(t))return 'pantry-pack';
  return '';
}

function care(t,sub){
  if(/אבקת קרם|פודינג|עוגיו|וופלים|בטעם קרם|קרם סויה|פחזני|קרם ציפוי|קרם וניל|קרם פטיסי|מלית/.test(t))return '';
  if(/מגבונ|מטליות לחות|מגב מסירי/.test(t))return 'pads';
  if(sub==='teeth'){
    if(/קיסמי/.test(t))return '';
    if(/מברשת|מברשות|מבר שיניים|מב שיניים|ראשי/.test(t))return 'dental';
    if(/משח[תה]|סנסודיין|אלמקס|קולגייט.*מל/.test(t)&&!/מי פה|שטיפ/.test(t))return 'toothpaste';
    return '';
  }
  if(/דאו|דיאודורנט|הזעה/.test(t))return 'body-care';
  if(sub==='perfume')return 'perfume';
  if(sub==='beauty'){
    if(/שפתון|אודם/.test(t))return 'makeup';
    if(/מסקרה|מסקארה/.test(t))return 'mascara';
    if(/(?:^| )לק(?: |$)|לקה לציפורניים/.test(t)&&!/מסיר/.test(t))return 'nail-polish';
    return /פודרה|פלטת איפור/.test(t)?'cosmetics':'';
  }
  if(sub==='hygiene'&&/תחבוש|פדים|מג[ןנ]י? תחתו|אולוויז|קרפרי|קוטקס|תחתונית/.test(t)&&!/טמפון|תחתונים/.test(t))return 'hygiene';
  if(sub==='shaving'&&/סכי[נן]|תער|גילט|מכשיר גילוח/.test(t))return 'razor';
  if(/שמפו|מרכך|מתיר קשרים/.test(t))return 'shampoo';
  if(/רחצה|סבון|אל סבון|שמפו גוף/.test(t))return 'soap';
  if(sub==='hair'&&/מסכה|מסיכה|מסכת|סרום|קרטין|קרם|שמן |תרסיס|עיצוב|צבע לשיער/.test(t)&&!/מברשת|מכשיר/.test(t))return 'hair-care';
  if(/קרם|קמטים/.test(t)&&!/צבע|פודינג|ביסקו|עוג|מילוי|שוקו/.test(t))return 'cream';
  if(/לחות|מסכה|מסיכה|מסכת|תחליב|סרום|משחה|הגנה מהשמש|אולטרסול|לפנים/.test(t))return 'skincare';
  if(/שפתון/.test(t))return 'makeup';
  if(sub==='bath'&&/גוף|רחיצ|ידיים|לעור|שמן|פילינג|ניוואה|דאב/.test(t))return 'body-care';
  return '';
}

function home(t,sub){
  if(sub==='clean'&&/אקנה|פנים|לעור|ניקוי בוקר|גל מקציף|ניקוי עור|איפור/.test(t))return '';
  if(/כף (?:אשפה|גינה)|מצי?ת למטבח|נייר אפיה/.test(t))return '';
  if(/מגבונ|מטליות לחות/.test(t))return 'pads';
  if(/ממחטות|טישו|קלינקס/.test(t))return 'tissue';
  if(/נייר סופג|נייר טואלט|נייר ט |מגבות נייר/.test(t))return 'paper';
  if(/מטליות|מטלית|מגבת|מגבות/.test(t))return 'towel';
  if(/ספוג|סקוץ|כרי[תו]ת? קרצוף/.test(t))return 'sponge';
  if(/שקי(?:ת|ות).*(?:נייר|מתנה|קרטון)/.test(t))return 'bag';
  if(sub==='laundry'&&!/אטב|מתלה|סל כביס|מייבש|רשת|חבל|קרש/.test(t))return 'laundry';
  if(sub==='clean'&&/סבון כלים|נוזל|תרסיס|ספריי|אקונומיקה|מסיר |מבשם|מרסס|חומר ניקוי|מנקה|קצף|גל |לניקוי.*מל/.test(t))return 'cleaner';
  if(sub==='clean'&&/ניקוי|שטיפה|ניקיון|מגב |מטאטא|קרצוף|דלי|מדיח|חיטוי|לכלים|רצפה|אסלה|אבנית/.test(t))return 'cleaning';
  if(/קער[יתהו]|מרקי[יה]|לפתני|צלוחי/.test(t))return 'bowl';
  if(/צלח[תו]|מגש|אובלי/.test(t)&&!/מראה|מטפח|מתקן|צעצוע|מעופפת|מתלה|מעמד|מכסה|חבק|סבון|נוזל|מברשת/.test(t))return 'plate';
  if(/גביע(?:י)? (?:יין|שמפניה)|כוס(?:ות)? .*(?:זכוכית|יין |יין$|בירה|וויסקי|ויסקי|שמפניה|שוט|ליקר)/.test(t))return 'glass';
  if(/כוס(?: |ות|$)|ספל/.test(t)&&!/חלוקה|מחזיק/.test(t))return /ספל|מאג|לקפה|חמה/.test(t)?'cup':'glass';
  if(/^(?:סט )?(?:סיר(?:ים)? |סירי |קלחת|סוטאז)/.test(t)&&!/אורז|חשמל/.test(t))return 'pot';
  if(/^(?:סט )?(?:מחבת|ווק )/.test(t))return 'pan';
  if(/סכום|מזלג|כפית|כפיות|כפות|כף |סכין .*יח/.test(t))return 'cutlery';
  if(/סכין|סכיני/.test(t)&&!/משחיז|מעמד|גילוח|להב חלופי/.test(t))return 'knife';
  if(/^(?:סט )?(?:\d+ *)?(?:קופס[אתהו]|תיבת |מכל אחסון)/.test(t))return 'box';
  if(sub==='kitchen'&&/כלי בישול|כלי מטבח|למטבח|תבנית|תבניות|מרית|מערוך|מצקת|מלקחיים|מטרפה|מסננת|מגרדת|קולפן|פותחן|קרש חיתוך/.test(t))return 'cookware';
  return '';
}

export function productShape(product){
  const name=product?.name||product?.titleKey;
  if(!name)return '';
  const t=catalogText(name).replace(/[.\x60]/g,' ').replace(/\s+/g,' ').trim().replace(/^(?:מארז|סלסלת|סלסילת|שקית|אריזת|רשת) /,'');
  if(!/[א-ת]/.test(t)){
    const phrase=catalogText(name).replace(/^\d+ +/,'').replace(/(?: +\d+(?:\.\d+)? *(?:kg|g|ml|l|%|pcs))+$/,'').trim();
    const key=english.find(([,pattern])=>pattern.test(phrase))?.[0]||'';
    return key==='milk'?milkIllustration(product,phrase):key;
  }

  const {id,sub}=classifyProduct(product);
  switch(id){
    case 'vegetables':case 'fruit':return produce(t,sub);
    case 'eggs':return 'eggs';
    case 'dairy':
      if(/תחליף חלב|תחליף שמנת|לבישול|חלב (?:אם|גוף|פנים|אבקה|מרוכז|נטול אגוזי)|לתינוק|לניקוי|שמפו|מסיר איפור/.test(t))return '';
      if(/יוגורט|מעדן|יוג /.test(t)||sub==='yogurt'||sub==='style')return 'yogurt';
      if(sub==='plant')return /משקה|מש סויה|נוטמילק|חלב סויה|חלב שקדים|שי?בולת שועל/.test(t)&&!/גרם/.test(product.size)?'plant':'';
      if(/^(?:חלב|משקה) (?:סויה|שקדים|אורז|שי?בולת|שבלת|צמחי)/.test(t))return 'plant';
      if(sub==='butter')return /^חמא/.test(t)?'butter':'';
      if(/^חלב(?: |$|\d)/.test(t))return milkIllustration(product,t);
      return '';
    case 'cheese':return sub==='hard'&&!/טבעונ|צמחי|מהצומח|תחליף|ללא חלב/.test(t)?'cheese':'';
    case 'drinks':
      if(/^תה קר(?: |$)|חוואי|תבלין לקפה|מלבין קפה|מכונת קפה/.test(t))return '';
      if(sub==='hot')return /תה |חליט|ליפטון|פומפדור|צמחים/.test(t)?'tea':/קפה|קפסול|אספרסו|קפוצינו|נספרסו|טורקי/.test(t)?'coffee':'';
      if(/בירה|הייניקן|קרלסברג|טובורג|גולדסטאר/.test(t))return 'beer';
      if(sub==='alcohol')return /יין |יינות|קברנה|למברוסקו|מרלו|שמפניה|סוביניון|ריזלינג|שרדונה|רוזה|שיראז|פרוסקו|גוורצטרמי/.test(t)?'wine':'spirit';
      if(sub==='water')return 'water';
      if(sub==='juice')return 'juice';
      return 'soda';
    case 'pantry':return pantry(t,sub);
    case 'snacks':return snacks(t,sub);
    case 'frozen':return sub==='ice'&&!/שלגון|קרחון|ארטיק/.test(t)?'ice':'frozen';
    case 'bakery':
      if(sub==='bread'||/לחמני|בגט|באגט/.test(t))return 'bread';
      return /קרואסון|רוגלך|דניש/.test(t)?'pastry':'';
    case 'meat':
      if(sub==='plant'||/טבעונ|מהצומח|צמחו|צמחי|ללא בשר|תחליף|טופו|ציפוי|סייטן|טבעול|ביונד|פטריות|עדשים|ברוקולי|קינואה|כרובית/.test(t)||/טבעול|טבע דלי|ביונד/.test(product.brand))return '';
      if(sub==='deli')return /פסטרמה|סלמי|פרוס/.test(t)?'deli':'';
      if(/טונה|סרדין|סרדינים/.test(t)&&/שמן|מים|שימור/.test(t))return 'can';
      if(sub==='fish'||/סרדין/.test(t))return 'fish';
      if(sub==='poultry')return /שוקיים|עוף טרי|כרעיים|ירכי/.test(t)?'chicken':'';
      return /סטייק|סינטה|אנטריקוט|כתף|נתח|אסאדו|צלעות|פילה/.test(t)?'meat':'';
    case 'care':return care(t,sub);
    case 'cleaning':case 'occasion':return home(t,sub);
    case 'pets':
      if(/חול |רצוע|רטוב|קערת|שימור|צעצוע|שמפו|מיטה|מגבונ|קולר|מתק[ןנ]|מקלות|שלוק/.test(t))return '';
      return /מזון|אוכל|חטיף|בונזו|דוגלי|פריסקיז|יבש/.test(t)?'pet':'';
    case 'baby':
      if(/מגבונ/.test(t))return 'pads';
      if(sub==='diapers'&&!/משטח/.test(t))return 'diaper';
      if(/מוצ[צץ]/.test(t)&&!/מחזיק|שרשרת/.test(t))return 'pacifier';
      if(/בקבוק/.test(t)&&!/מנקה|מברשת|מחמם|מייבש/.test(t))return 'baby';
      return /נשכן|פטמה|פטמות|קרם|שמן|סבון|משחה|תחליב/.test(t)?'baby-care':'';
    case 'fashion':
      if(/גרב|קרסוליות|עקביות/.test(t))return 'sock';
      if(/חולצ|גופיי?/.test(t))return 'shirt';
      return '';
    case 'electronics':
      if(/סולל|דורסל/.test(t))return 'battery';
      return /כבל/.test(t)&&sub==='mobile'?'cable':'';
    case 'leisure':
      if(sub==='toys')return /דובי|דובון|בובת דב/.test(t)?'toy':'';
      if(/(?:^| )(?:עט|עטים|עטי)(?: |$)/.test(t))return 'pen';
      return sub==='stationery'||sub==='crafts'&&/צבעי|ציור|עפרו|חוברת|טוש|דפי|מחברת/.test(t)?'stationery':'';
    default:return '';
  }
}
