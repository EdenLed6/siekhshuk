import {test} from 'node:test';
import assert from 'node:assert/strict';
import {productImage} from '../dist/catalog-images.mjs';
import {classifyProduct} from '../dist/departments.mjs';
import {packMatch} from '../dist/pack-cards.mjs';

const fruit=name=>({name,category:'פירות וירקות',size:'1 יחידות'});
test('packed berries and unidentified desert mushrooms avoid the loose studio renders',()=>{
  for(const name of ['אוכמניות 125 גרם','צמד פטריות המדבר']){
    assert.doesNotMatch(productImage(fruit(name)),/data-visual="(?:blueberry|mushroom)"/,name);
  }
});
test('fruit color, type and preparation change the actual drawing',()=>{
  for(const names of [
    ['ענבים אדומים 450 גרם','ענבים ירוקים 500 גרם','ענב שחור 500 גרם','ענב שחור/לבן יבוא 50'],
    ['קיווי גרין','קיווי סאן גולד כ-500','ליצי ארוז','גרגירי רימונים','פומלה קלופה 250גרם'],
    ['מארז אבוקדו בשל האס','מיני אבוקדו האס בשל','אבוקדו בתפזורת'],
    ['תפוזים ברשת','תפוזים בתפזורת','תפוזי דם'],
  ]){
    const drawings=names.map(name=>productImage(fruit(name)).match(/<svg [\s\S]*?<\/svg>/)[0]);
    assert.equal(new Set(drawings).size,names.length,names.join(', '));
  }
});

test('washed produce, wine and frozen desserts do not inherit a misleading shelf',()=>{
  for(const name of ['עלי רוקט שטופים (ק)','ברוקלי וכרובית שטופי (ק)','פרחי ברוקולי שטופים (ק)','פרחי כרובית שטופים (ק)','שבבי גזר שטופים (ק)']){
    const item={name,category:'חטיפים ומתוקים'};
    assert.equal(classifyProduct(item).id,'vegetables');
    assert.doesNotMatch(productImage(item),/data-visual="candy"/);
  }
  assert.equal(classifyProduct({name:'סוכריות טופי',category:'חטיפים ומתוקים'}).id,'snacks');
  const wine={name:'סלקטד פרנץ גוורצטרמי',brand:'יקבי כרמל',category:'מוצרים נוספים'};
  assert.equal(classifyProduct(wine).sub,'alcohol');
  assert.match(productImage(wine),/data-visual="wine"/);
  assert.equal(classifyProduct({name:'מאגדת דובדבן אננס כלפ',brand:'גלידות נסטלה'}).sub,'ice');
});
test('processed vegetables do not inherit a whole fresh vegetable',()=>{
  for(const name of ['עגבניות קלופות שלמות','פלפל רצועות פלפל מרוקאי חריף','פלפל חלפניו פרוס כבו','סלק וואקום 500 גרם','סלק רצועות חמיצות מת']){
    assert.doesNotMatch(productImage(fruit(name)),/data-visual="tomato"|data-art="veg-chili-|data-studio="studio-(?:bellpepper|beet)/,name);
  }
});
test('loose photographs require positive identity even when another rendering path exists',()=>{
  assert.equal(packMatch(fruit('חסה אייסברג'))?.id,'produce:lettuce');
  for(const name of ['אוכמניות בתפזורת','ברוקולי טרי','אבוקדו בתפזורת','חסה אייסברג']){
    for(const flags of [{brand:'Acme'},{alias:'מארז'},{manufacturer:'Acme'},{packaged:true},{review:'hold'},{size:'125 גרם'},{identityConflict:true}]){
      assert.doesNotMatch(productImage({...fruit(name),...flags}),/data-exact="produce:|data-visual="fresh-/);
    }
  }
  for(const name of ['קיווי משחת נעליים שח','ענבים בציפוי שוקולד','תפוח קרמיקה','אוכמניות מוקפאות']){
    assert.doesNotMatch(productImage({name}),/data-art="fruit-|data-visual="fresh-/);
  }
});
