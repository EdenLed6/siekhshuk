import {test} from 'node:test';
import assert from 'node:assert/strict';
import {productImage} from '../dist/catalog-images.mjs';
import {packMatch} from '../dist/pack-cards.mjs';

const item=(id,name,size='1 יחידות',brand='',category='פירות וירקות')=>({id,name,size,brand,category});
const genericPhoto=/data-exact="produce:|data-visual="fresh-/;

test('certification alone cannot turn lettuce of unknown variety into iceberg',()=>{
  for(const p of [
    item('7290006265845','חסה מהדרין'),
    item('7290006878083','חסה מהדרין','1 קילוגרם'),
    item('7290018192573','חסה מהדרין','1 קילוגרם'),
    item('unknown','חסה'),
  ]){
    assert.equal(packMatch(p),null,p.id);
    assert.doesNotMatch(productImage(p),genericPhoto,p.id);
  }
});

test('the secondary image path cannot restore loose produce photos on ready or packaged goods',()=>{
  const extra='מוצרים נוספים';
  const products=[
    item('7290018732601','אבוקדו מוכן לאכילה','1 יחידות','גרנות'),
    item('611745285685','אבוקדו מוכן לאכילה','1 יחידות','מור'),
    item('7290015855082','ברוקולי ארוז א.אדמה','1 יחידות','',extra),
    item('7290019971030','ברוקולי ארוז','1 קילוגרם','',extra),
    item('7290016334319','קישוא זוקיני ארוז'),
    item('1230000292009','אוכמניות 125 גרם','125 גרם','',extra),
    item('033383220291','אוכמניות 125 גרם','1 יחידות','',extra),
  ];
  for(const p of products){
    assert.equal(packMatch(p),null,p.id);
    assert.doesNotMatch(productImage(p),genericPhoto,p.id);
  }
  assert.doesNotMatch(productImage({choices:products.slice(-2)}),genericPhoto);
});

test('washed vegetables on a stale snack shelf never show candy or loose produce photos',()=>{
  const washed=[
    ['7296073726104','עלי חסה לאליק שטופים (ק)','180 גרם'],
    ['7296073423133','עלי חסה סלנובה שטופי (ק)','200 גרם'],
    ['7296073108269','עלי חסה ערבית שטופים (ק)','250 גרם'],
    ['7290005938078','עלי כוסברה שטופים (ק)','1 יחידות'],
    ['7290005938061','עלי פטרוזיליה שטופים (ק)','1 יחידות'],
    ['7296073180203','עלי רוקט שטופים (ק)','150 גרם'],
    ['7290005938085','עלי שמיר שטופים (ק)','1 יחידות'],
    ['7296073719540','ברוקלי וכרובית שטופי (ק)','400 גרם'],
    ['7296073719526','פרחי ברוקולי שטופים (ק)','400 גרם'],
    ['7296073719533','פרחי כרובית שטופים (ק)','400 גרם'],
    ['7296073108320','שבבי גזר שטופים (ק)','400 גרם'],
  ];
  for(const [id,name,size] of washed){
    const html=productImage(item(id,name,size,'פרסקו חצבה 2006 בע"מ','חטיפים ומתוקים'));
    assert.doesNotMatch(html,/data-visual="(?:candy|sweets|greens)"/,id);
    assert.doesNotMatch(html,genericPhoto,id);
  }
});

test('produce photos stay specific to variety or reviewed packaged identity',()=>{
  for(const [p,expected] of [
    [item('7290016823462','חסה ערבית'),'produce:romaine'],
    [item('7290010051434','חסה סלנובה'),'produce:salanova-lettuce'],
    [item('7290015014922','עגבניות שרי צהוב'),'produce:yellow-cherry-tomato'],
    [item('7290010322015','עגבניות שרי תמר'),'produce:plum-cherry-tomato'],
    [item('7296073423126','לקט סלנובה עלי בייבי (ק)','200 גרם','פרסקו חצבה 2006 בע"מ','מוצרים נוספים'),'7296073423126'],
  ]){
    assert.equal(packMatch(p)?.id,expected);
    assert.ok(productImage(p).includes('data-exact="'+expected+'"'));
    assert.doesNotMatch(productImage({...p,brand:'Other'}),genericPhoto);
  }
});

test('seed packets, kitchen tools, cosmetics and candy remain distinct from produce',()=>{
  for(const p of [
    item('7290107779401','זרעי חסה מיקס 20 זרעים'),
    item('7290107779357','גזר לבן 100זרעים'),
    item('7290118074687','קולפן פרות וירקות','1 יחידות','','לבית ולניקיון'),
    item('7262626802199','תפוח קרמיקה','1 יחידות','','מוצרים נוספים'),
    item('7290012499005','תפוח מחזק ציפורניים יח','1 יחידות','TPOAH','טיפוח והיגיינה'),
    item('80926481','מסטיק מנטוס אבטיח90גרם','90 גרם','פרפטי ואן מלה','חטיפים ומתוקים'),
  ]){
    assert.doesNotMatch(productImage(p),genericPhoto,p.id);
    assert.doesNotMatch(productImage(p),/data-(?:art|visual)="(?:greens|apple|root|lettuce-[^"]*|veg-[^"]*)"/,p.id);
  }
});
