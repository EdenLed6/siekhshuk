import {test} from 'node:test';
import assert from 'node:assert/strict';
import {productShape} from '../dist/product-shapes.mjs';
import {productVisual} from '../dist/product-visuals.mjs';
import {productImage} from '../dist/catalog-images.mjs';
import {renderStudio} from '../dist/studio-art.mjs';
import {browseProducts,indexItem} from '../dist/catalog-search.mjs';
import assortment from '../dist/data/assortment.json' with {type:'json'};

test('a chip ingredient, a corn puff and a potato crisp never share potato artwork',()=>{
  for(const name of ['במבה חטיף בוטנים 200 גרם','ביסלי בצל 70 גרם','במבה ביסלי גריל מיקס','עוג.שוקוציפס','מאפין שוקולד ציפס','נטיפי ציפס שוקולד','דוריטוס','נאצוס','פרוט ציפס בננה','corn chips','chocolate chips','פרינגלס']){
    assert.notEqual(productShape({name}),'chips',name);
    assert.notEqual(productVisual({name}).key,'chips',name);
  }
  assert.equal(productShape({name:'תפוציפס טבעי'}),'chips');
  assert.equal(productShape({name:'potato chips'}),'chips');
});

test('wax strips, makeup tools and cosmetic products remain distinct',()=>{
  for(const name of ['רצועות שעווה להסרת שיער','עפרון גבות','קונסילר','מסיר איפור','מייק אפ']){
    assert.notEqual(productShape({name}),'cosmetics',name);
  }
  assert.notEqual(productVisual({name:'רצועות שעווה לפנים'}).key,productVisual({name:'פודרה לפנים'}).key);
});

test('brand, unrelated salt and ingredient claims cannot select the wrong product',()=>{
  for(const name of ['לורפק פחות שומן ל.מלח250','לורפק 200ג ללא מלח','מלפפון במלח','גרעיני חמניות עם מלח']){
    assert.notEqual(productVisual({name}).key,'spice',name);
  }
  for(const name of ['גלידת עוגיות פאי לימון','גלידת שרבט בגביע וופל','גלידה מגנום פופקורן'])assert.equal(productVisual({name}).studio.model,'gelato',name);
  assert.equal(productVisual({name:'פריט חסר פירוט',brand:'במבה',searchTerms:['שוקולד ציפס']}).key,'art-neutral');
  assert.notEqual(productVisual({name:'מארז בובת במבה'}).studio?.model,'puffs');
  assert.notEqual(productVisual({name:'פטה בטעם טונה ועוף'}).studio?.model,'feta');
});

test('studio distinguishes contents, pack counts and egg grades without guessing an unidentified shade',()=>{
  for(const names of [
    ['במבה חטיף בוטנים 200 גרם','במבה מתוקה','במבה במילוי קרם נוגט','במבה ביסלי גריל מיקס'],
    ['ביצים 12 יח L','ביצים 12 יח M','ביצים 30 יח L'],
    ['מאפין שוקולד ציפס','נטיפי ציפס שוקולד 250 ג','עוגת שוקולד ציפס 400 גר']
  ]){
    const art=names.map(name=>productVisual({name}));
    assert.ok(art.every(v=>v.studio),names.join(', '));
    assert.equal(new Set(art.map(v=>renderStudio(v.studio))).size,names.length);
    assert.equal(productVisual({choices:names.map(name=>({name}))}).key,'art-neutral');
  }
  const plain={name:'קונסילר',id:'123',brand:'one'};
  const changed={...plain,id:'321',brand:'two',image:'javascript:fake'};
  assert.deepEqual(productVisual(changed).studio,productVisual(plain).studio);
});

test('all studio keys in the assortment identify actual drawings with no phantom variants',t=>{
  const images=new Map(),keys=new Map(),models=new Set();
  let count=0;
  for(const row of browseProducts(assortment)){
    const {key,studio}=productVisual(indexItem(row));
    if(/במבה|ביסלי|שוקו.*ציפס|מאפין.*ציפס/.test(row.name))assert.notEqual(key,'chips',row.id);
    if(!studio)continue;
    const svg=productImage(indexItem(row)).match(/<svg [\s\S]*?<\/svg>/)?.[0];
    assert.ok(svg,row.id);
    assert.doesNotMatch(svg,/NaN|undefined|<text|href=|url\(|<image|<script|style=/i,row.id);
    assert.match(key,/^studio-[a-z0-9-]+$/);
    if(images.has(svg))assert.equal(images.get(svg),key,row.name);
    if(keys.has(key))assert.equal(keys.get(key),svg,row.name);
    images.set(svg,key);
    keys.set(key,svg);
    models.add(studio.model);
    count++;
  }
  assert.ok(count>0);
  t.diagnostic(count+' SKUs, '+models.size+' models, '+keys.size+' distinct unlabelled SVG drawings');
});

test('other snack formats never inherit jars or the wrong type of crisp',()=>{
  for(const [name,model] of [['ציפס בטטה 120 ג','rootchips'],['ציפס בטטה קפוא 500 גרם','fries'],['ציפס גלי שום פרמזן 45 ג','ridged'],['חטיף ציפס בננה 141','banana-slices'],['ציפס אמריקאי 1.5 קג','fries']]){
    assert.equal(productVisual({name,department:'snacks'}).studio?.model,model,name);
  }
  assert.notEqual(productVisual({name:'גולון שוקוציפס ללתס'}).key,'pantry-pack');
});

test('cream tableware is separate from skincare and food',()=>{
  for(const [name,model] of Object.entries({
    'כוס מרוקאי קרם (40יח':'tumbler','מזלג קרם 40 יחידות':'fork','סכינים חד"פ קרם 50יחידות':'table-knife',
    'כפות חדפ פרימיום קרם50':'spoon','ניו יורק כפית קרם (1':'teaspoon','8לפתניות נוגה קרם בראבו':'dessert-bowl',
    'מפה פירנצה אלבד קרם':'cloth','מגש אובלי עמוק קרם 12 יח פאלאס':'oval'
  })){
    const visual=productVisual({name});
    assert.equal(visual.category,'occasion',name);
    assert.equal(visual.studio?.model,model,name);
    assert.deepEqual(visual.studio.shades,['cream']);
  }
  for(const name of ['כף אשפה','כף איסוף לכלוך','כף טיגון','כף הגשה','מזלג הגשה']){
    assert.ok(!['spoon','fork'].includes(productVisual({name}).studio?.model),name);
  }
  for(const name of ['קרם לכפות הרגליים','סכין גילוח עם קרם','כוס קרם וניל','מזלג קרמיקה','כף קרם שוקולד']){
    assert.notEqual(productVisual({name}).studio?.shades?.[0],'cream',name);
  }
});
