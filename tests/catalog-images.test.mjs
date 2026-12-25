import assert from 'node:assert/strict';
import {test} from 'node:test';
import {browseProducts,indexItem} from '../dist/catalog-search.mjs';
import {productImage,variantImage} from '../dist/catalog-images.mjs';
import assortment from '../dist/data/assortment.json' with {type:'json'};
import catalog from '../dist/data/catalog.json' with {type:'json'};
import weighed from '../dist/data/produce.json' with {type:'json'};

test('every listing has a local illustration with a visible disclaimer and no image dependencies',t=>{
  const examples=new Set();
  let count=0;
  for(const p of [...browseProducts(assortment),...catalog.products,...weighed.products]){
    const markup=productImage(indexItem(p));
    assert.match(markup,/<svg /,p.id);
    assert.match(markup,/להמחשה בלבד/);
    assert.doesNotMatch(markup,/<img|<script|<foreignObject|href=|onerror=|style=/i);
    examples.add(markup.match(/<svg [\s\S]*?<\/svg>/)[0]);
    count++;
  }
  assert.ok(examples.size>=45);
  t.diagnostic(count+' listings, '+examples.size+' distinct SVG illustrations');
});

test('fresh fruit, eggs and milk get distinct illustrations including in flexible cards',()=>{
  const images=['אוכמניות 125 גרם','תות שדה','חלב טרי','ביצים L','תפוחי עץ','תפוחי אדמה'].map(name=>variantImage({name}));
  assert.equal(new Set(images).size,images.length);
  assert.match(images[0],/data-art="blueberry"/);
  for(const image of images)assert.match(image,/להמחשה בלבד/);
  assert.match(variantImage({choices:[{name:'אוכמניות 125 גרם'}]}),/data-art="blueberry"/);
  assert.doesNotMatch(variantImage({name:'יוגורט בטעם אוכמניות'}),/data-art="blueberry"/);
});

test('loose produce has a product illustration and brand names do not imply fresh fruit',()=>{
  for(const p of weighed.products)assert.doesNotMatch(productImage(p,''),/data-art="(?:other|fruit|vegetables)"/,p.name);
  for(const name of ['תפוזינה תפוזים','בננית','אוכמניות בציפוי שוקולד חלב','מלפפונים בחומץ']){
    assert.doesNotMatch(variantImage({name}),/data-art="(?:orange|banana|blueberry|cucumber)"/,name);
  }
  assert.match(variantImage({name:'גבינה לבנה 5%'}),/data-art="whiteCheese"/);
  assert.match(variantImage({name:'חומוס'}),/data-art="hummus"/);
});

test('distinct pantry staples get specific artwork on product, grouped and variant cards',()=>{
  for(const [name,id] of [['תה קלאסיק','tea'],['שוקולד פרה מריר','chocolate'],['טחינה גולמית','tahini'],['פתיתים אפויים','ptitim'],['קורנפלקס','cereal'],['בייגלה שמיניות','pretzel'],['גבינת גאודה פרוסה','slices']]){
    const image=productImage({name});
    assert.ok(image.includes('data-art="'+id+'"'),name);
    assert.equal(variantImage({name}),image);
    assert.equal(variantImage({choices:[{name}]}),image);
  }
  for(const name of ['תה קר','תהילים','שוקולד למריחה','גבינת שמנת','פתיתים לשוקולד']){
    assert.doesNotMatch(productImage({name}),/data-art="(?:tea|chocolate|slices|ptitim)"/,name);
  }
});

test('stale metadata and legacy image arguments cannot introduce a photo or markup in either language',()=>{
  const p={id:'0"><script>',name:'אוכמניות 125 גרם',image:'https://legacy.invalid/x.jpg',imageCaption:'<img onerror="alert(1)">'};
  for(const path of [p.image,'/assets/products/x.webp','/api/photo?barcode=1" onerror="alert(1)']){
    const markup=productImage(p,path);
    assert.doesNotMatch(markup,/<script>|<img|onerror=|href=|src=|legacy|צילום/);
    assert.match(markup,/להמחשה בלבד/);
    assert.match(markup,/data-art="blueberry"/);
    assert.equal(markup,variantImage(p));
  }
  const before=globalThis.location;
  try {
    globalThis.location=new URL('https://example.invalid/en/');
    assert.equal(productImage(p,'/asset.jpg'),variantImage(p));
    assert.match(variantImage(p),/For illustration only/);
  } finally {
    if(before===undefined)delete globalThis.location;else globalThis.location=before;
  }
});
