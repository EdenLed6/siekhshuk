import assert from 'node:assert/strict';
import {test} from 'node:test';
import {productShape} from '../dist/product-shapes.mjs';
import {visualKind} from '../dist/visual-library.mjs';
import {browseProducts,indexItem} from '../dist/catalog-search.mjs';
import assortment from '../dist/data/assortment.json' with {type:'json'};

test('lactose-free, reduced-lactose and plant drinks have distinct illustrations',()=>{
  for(const [shape,names] of Object.entries({
    milk:['חלב 3% בקרטון 2 ליטר','Whole milk 1L'],
    'milk-free':['חלב מוע.נטול לקטוז2% 1.5','חלב נטול לקטז2% 1ל תנובה','חלב נטו.לקטוז מועשר2% 1ל','Lactose-free milk 2%','Milk without lactose'],
    'milk-low':['חלב טרי 2% דל לקטוז 1 ל','Reduced lactose milk'],
    plant:['משקה שקדים ללא סוכר','משקה שיבולת שועל','חלב שבולת שועל','Oat milk lactose free','Soy drink']
  }))for(const name of names)assert.equal(productShape({name}),shape,name);
});

test('ingredients, flavors, brand and false friends must not imply a milk product',()=>{
  for(const name of [
    'שוקולד חלב','חלב גוף','חלב קוקוס לבישול','מעדן חלב נטול לקטוז','גבינת נעם נטול לקטוז200ג',
    'יוגורט נטול לקטוז 3%','שוקו נטול לקטוז ללת"ס350','נוטרילון ללא לקטוז 400גר',
    'חלב מרוכז','שוקולד ללא לקטוז','חלבון מי גבינה','תחליף חלב אם',
    'Lactose-free yogurt','Milk chocolate','Milk powder','Milk frother','Lactose-free milk biscuits','Body milk','Soy sauce'
  ])assert.doesNotMatch(productShape({name,brand:'חלב נטול לקטוז'}),/^(?:milk.*|plant)$/,name);
});

test('fresh produce is distinct from preserves, flavors, cosmetics and gardening supplies',()=>{
  for(const name of ['אוכמניות 125 גרם','Blueberries 125 g'])assert.equal(productShape({name}),'blueberry',name);
  for(const name of [
    'שמפו תפוח','שוקולד אוכמניות','אוכמניות בציפוי שוקולד חלב','יוגורט אוכמניות',
    'מיץ תפוזים','תפוזינה','בננית','ממרח פטריות','זרעי עגבניות','מלפפונים בחומץ','עגבניות קצוצות',
    'Blueberry yogurt','Apple juice','Banana shampoo','Frozen blueberries','Orange flavored candy','Tomato sauce'
  ])assert.doesNotMatch(productShape({name}),/^(?:blueberry|berry|apple|orange|banana|tomato|cucumber|mushroom)$/,name);
});

test('unknown items and conflicting claims have no inferred shape',()=>{
  for(const value of [null,{}, {name:'X-12',brand:'חלב'}, {name:'חלב דל לקטוז ללא לקטוז'},
    {name:'חלב נטול לקטוז',fullName:'חלב דל לקטוז תנובה'}, {name:'חלב נטול לקטוז',size:'250 גרם'},
    {name:'Milk',size:'50 g'},{name:'חלב 3%',fullName:'יוגורט חלב עזים'}]){
    assert.equal(productShape(value),'');
  }
});

test('plant alternatives and infant formula cannot inherit animal or drink imagery from a shelf',()=>{
  for(const p of [
    {name:'המבורגר ביונד מיט 2*'},{name:'נקניקיות קוקטייל צ.680גר',brand:'טבעול'},
    {name:'שניצל ברוקולי 99 קלוריות'},{name:'קציצות קינואה וברוקולי'},{name:'פסטרמה צמחית'},
    {name:'גבינה טבעונית'},{name:'גבינת פטה על בסיס צמחי'},{name:'חלב נטול אגוזי לוז'},
    {name:'תחליף חלב מהדרין שלב'},{name:'תחליף שמנת על בסיס אורז'},
    {name:'מעדן סויה'},{name:'4מעדן סויה שוק.מריר אלפר'}
  ])assert.doesNotMatch(productShape(p),/^(?:chicken|meat|fish|deli|cheese|milk.*|plant)$/,p.name);
});

test('household and grocery homonyms stay separate',()=>{
  for(const [name,shape] of [
    ['מרכך כביסה','laundry'],['מרכך לשיער','shampoo'],['שמפו תפוח','shampoo'],
    ['מגבות נייר','paper'],['סבון כלים','cleaner'],['Dish soap','cleaner'],['Hand soap','soap'],
    ['קערת סלט','bowl'],['כוס יין','glass'],['סיר נירוסטה','pot'],['ממחטות נייר','tissue'],
    ['סכין מטבח','knife'],['סכין גילוח','razor'],['Kitchen knife','knife'],['Wine glass','glass'],
    ['חמאת בוטנים','spread'],['סוכריות בטעם תפוז','candy'],['יוגורט אוכמניות','yogurt']
  ])assert.equal(productShape({name}),shape,name);
  for(const name of ['תה קר','חוואיג לקפה','תבלין לקפה'])assert.doesNotMatch(productShape({name}),/^(?:coffee|tea)$/,name);
});

test('avoid pictures of unrelated items within the same shelf',()=>{
  for(const [name,wrong] of [
    ['מוצץ לתינוק','baby'],['משחת שיניים','dental'],['מסקרה שחורה','makeup'],['עדשים','grain'],
    ['בצל יבש','root'],['שום קלוף','root'],['אטריות דקות','pasta'],['מגבונים לחים','hygiene'],
    ['נקניקיות','deli'],['טחינה גולמית','spread'],['מגבות נייר','towel'],['דיור דאודורנט','perfume'],
    ['מזון חתולים רטוב','pet'],['מוצץ','baby'],['בובת מכונית','toy']
  ])assert.notEqual(productShape({name}),wrong,name);
});

test('ambiguous supplier names cannot turn facial care into cleaners or pet treats into pantry food',()=>{
  for(const name of ['גל ניקוי לעור מעורב/שמן','גל ניקוי עמוק לפנים','קליר&דפנד ניקוי אקנה200מ','קצף ניקוי פנים 150 מ"ל']){
    assert.doesNotMatch(productShape({name}),/^(?:cleaner|cleaning)$/,name);
  }
  for(const name of ['כף אשפה יחידה','מיני כף גינה','מצית למטבח','2מב.שיניים אלמקס לילד0-3','חטיף מקסימוס ראפ עור','חטיף צרלי משקולת ברווז']){
    assert.doesNotMatch(productShape({name}),/^(?:cookware|cutlery|toothpaste|pantry-pack)$/,name);
  }
});

test('indexed assortment uses bounded illustration keys, with explicit evidence for milk claims',t=>{
  const shapes=new Set();
  let total=0,matched=0;
  for(const listing of browseProducts(assortment)){
    const p=Object.freeze(indexItem(listing));
    const key=productShape(p);
    total++;
    if(!key)continue;
    matched++;
    shapes.add(key);
    assert.match(key,/^[a-z]+(?:-[a-z]+)?$/,p.id);
    assert.equal(visualKind(key),'render',key);
    if(key==='milk-free')assert.match(p.name,/(?:נטו|ללא).*לקטו?ז|lactose.free|without lactose/i,p.id);
    if(key==='milk-low')assert.match(p.name,/(?:דל|מופחת).*לקטו?ז|(?:low|reduced).lactose/i,p.id);
  }
  assert.ok(matched>total/2);
  t.diagnostic(matched+' of '+total+' listings, '+shapes.size+' different shape keys');
});
