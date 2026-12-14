import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyProduct,departmentLabel} from '../dist/departments.mjs';
import {indexItem} from '../dist/catalog-search.mjs';

const check=(name,expected,category='מוצרים נוספים',extra={})=>{
  const {id,sub}=classifyProduct(indexItem({name,category,...extra}));
  assert.equal(id+'/'+sub,expected,name);
};
test('truncated, numbered and bundled groceries go to their own shelf',()=>{
  check('4מעדן סויה שוק.מריר אלפר','dairy/plant');
  check('מארז אקטימל תות 8*100מ"ל','dairy/yogurt');
  check('6ח.פריכיות שוק.חלב פיטנס','snacks/salty');
  check('אוראו מצופה שוק.חלב246ג','snacks/cookies');
  check('מאסטר שף איטריות דקי','pantry/grains');
  check('אינסטנ.פודינג ריבת חלב84','pantry/baking');
  check('ארוחת מקרוני עם גבינה206','pantry/grains');
  check('דואט פטריות פורטובלה','vegetables/mushrooms');
  check('ענב שחור/לבן יבוא 50','fruit/more');
  check('פורינה וואן מיני אקט','pets/more');
  check('אקוה פרש לשיני חלב50מ','care/teeth');
});
test('clear product types take precedence over upstream departments and flavor words',()=>{
  check('גלידת שמנת משובחת בטעם קרם ברולה בגביע וופל 70גרם','frozen/ice','טיפוח והיגיינה');
  check('טבסקו ראמן בקר חריף','pantry/grains','בשר ודגים');
  check('מקציף חלב KRUPS','electronics/kitchen','חלב וביצים');
  check('קרם גבינת שמנת','cheese/soft','טיפוח והיגיינה');
  check('זרעי גזר אדום 100 זרעים','cleaning/garden','פירות וירקות');
  check('יוגטה גומי מיני בננה','snacks/sweet','פירות וירקות');
  check('מסחטת תפוזים ידנית','cleaning/kitchen','פירות וירקות');
  check('מארז 4 לחמניות פרנה','bakery/rolls','לחם ומאפים');
  check('שמן לשיער יבש','care/hair','מזווה');
  check('משקה חלבון שוקולד','dairy/flavored','משקאות');
});
test('avoid guesses from source brand, incidental references or unclear names',()=>{
  check('אדידס יבואן רשמי','other/more');
  check('כחול 500','other/more','מוצרים נוספים',{brand:'מחלבת החלב'});
  check('שוקולד חלב במילוי קרם','snacks/sweet');
  check('משקה סויה בטעם וניל','dairy/plant');
  check('מעדן מזון לחתול בטעם עוף','pets/cats');
});
test('SKU evidence must never survive an ambiguous or replaced catalog row',()=>{
  const item={id:'5054563204226',name:'אקוהפרש לגילאי 6-8 שנים',brand:'',size:'50 מיליליטר',category:'מוצרים נוספים'};
  assert.equal(departmentLabel(item),'טיפוח והיגיינה');
  assert.equal(classifyProduct(item).sub,'teeth');
  for(const replacement of [{id:'1'},{name:'אקוהפרש לילדים'},{brand:'אחר'},{size:'60 מיליליטר'},{review:'changed'},{review:'missing'}]){
    assert.equal(classifyProduct({...item,...replacement}).id,'other');
  }
  assert.equal(classifyProduct({...item,id:'1',fullName:'משחת שיניים לילדים'}).sub,'teeth');
});
test('processed produce, meat alternatives and flavored products keep their distinctions',()=>{
  check('בשר בקר טרי','meat/meat');
  check('שניצל תירס','meat/plant','בשר ודגים');
  check('בנוסח מוצרלה 350 גרם','cheese/style');
  check('בסגנון יוגורט יווני 140','dairy/style');
  check('אפונה ירוקה קפואה','frozen/produce');
  check('ציפס קלאסי קפוא 2.5 קג','frozen/more');
  check('חתיכות אננס בסירופ 850ג','pantry/preserves');
  check('דורות פטרוזיליה קצוצה 70','pantry/sauces');
  check('ברילה פסטה ביצים 250גר','pantry/grains');
  check('אנרגי תחתית שוק.חלב6*24ג','snacks/more');
  check('אפקטיב קר מים מיסלרי','care/bath');
});
test('recognize abbreviated dairy, grocery and care labels without assuming a brand identifies all its products',()=>{
  check('ג.שמנת טבעי9% נפוליאון','cheese/soft');
  check('ברילה צ.מ טליאטלה 50','pantry/grains');
  check('חטיפוני גזר 130 גרם','vegetables/roots');
  check('טלויזיה 75 אינץ מולר ANDROID','electronics/screens','חלב וביצים');
  check('אלביב מרכך משקם 500 מל','care/hair');
  check('מאג.גלידל בננה פקאן8*50ג','frozen/ice');
  check('שקיות לאחסון חלב אם25 יח','baby/more');
});
test('everyday goods have direct shelves and lookalikes keep their actual purpose',()=>{
  for(const [name,path] of [
    ['נעלי ריצה','fashion/shoes'],['תיק גב','fashion/bags'],['גרביי ספורט','fashion/socks'],
    ['כבל טעינה','electronics/mobile'],['שואב אבק','electronics/home'],
    ['חוברת צביעה','leisure/crafts'],['פאזל לילדים','leisure/toys'],
    ['תחתונים סופגים קוטקס8יח','care/hygiene'],['גרנייה מדבקות פצעונים22י','care/bath'],
    ['ראש למברשת חשמלית סנסטיב','care/teeth'],['מדבקות לבד לרהיטים ע','cleaning/tools'],
    ['קישוט לסוכה מובייל ב','occasion/holidays'],['בלונים יום הולדת','occasion/party']
  ])check(name,path);
});
test('explicit product type wins over a shared flavor, fragrance or brand word',()=>{
  for(const [name,path] of [
    ['קרם קרקר 250 גרם ARDO','snacks/salty'],['קרם קוקוס אורגני 250 מ"ל','pantry/more'],
    ['גלטו וניל+קרם אגוזים473','frozen/ice'],['דגנים במילוי קרם שוק','pantry/breakfast'],
    ['פולי קפה Starbucks בלונד','drinks/hot'],['פרש הום נוזלי לתינוק','cleaning/clean'],
    ['זוג מגבות מטבח 100%','cleaning/linens'],['רצועות שעווה לגוף קמומיל מגע הדבש','care/shaving'],
    ['נרות יום הולדת עם מע','occasion/party'],['סרדינים בשמן חמניות','meat/fish']
  ])check(name,path);
  check('שעועית ירוקה טרייה מארז','vegetables/more');
  check('שעועית ירוקה עדינה ש','frozen/produce','מזווה',{brand:'הומיפריז'});
  check('זרעי שעועית ירוקה','cleaning/garden');
  check('מארז אטום','other/more','מוצרים נוספים',{brand:'הומיפריז'});
});
