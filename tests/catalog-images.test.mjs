import assert from 'node:assert/strict';
import {test} from 'node:test';
import {browseProducts,indexItem} from '../dist/catalog-search.mjs';
import {productImage,variantImage,replaceMissingImage} from '../dist/catalog-images.mjs';
import assortment from '../dist/data/assortment.json' with {type:'json'};
import catalog from '../dist/data/catalog.json' with {type:'json'};
import weighed from '../dist/data/produce.json' with {type:'json'};

test('every listing has a local illustration with a visible disclaimer before a photo loads',t=>{
  const examples=new Set();
  let count=0;
  for(const p of [...browseProducts(assortment),...catalog.products,...weighed.products]){
    const markup=productImage(indexItem(p),'');
    assert.match(markup,/<svg /,p.id);
    assert.match(markup,/להמחשה בלבד/);
    assert.doesNotMatch(markup,/<img|<script|<foreignObject|href=|onerror=|style=/i);
    examples.add(markup.match(/<svg [\s\S]*?<\/svg>/)[0]);
    count++;
  }
  assert.ok(examples.size>=25);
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

test('photo failure preserves a local picture, escaped markup and an explicit caption in both languages',()=>{
  const p={id:'0"><script>',name:'אוכמניות 125 גרם'};
  const markup=productImage(p,'/api/photo?barcode=1" onerror="alert(1)');
  assert.doesNotMatch(markup,/<script>|" onerror=/);
  assert.match(markup,/data-sku="0&quot;&gt;&lt;script&gt;"[^>]*src="\/api\/photo/);
  assert.match(markup,/להמחשה בלבד/);
  const parent={innerHTML:markup};
  replaceMissingImage(parent,p);
  assert.doesNotMatch(parent.innerHTML,/<img/);
  assert.match(parent.innerHTML,/צילום אריזה חסר/);
  assert.match(parent.innerHTML,/data-art="blueberry"/);
  const before=globalThis.location;
  try {
    globalThis.location=new URL('https://example.invalid/en/');
    replaceMissingImage(parent,p);
    assert.match(parent.innerHTML,/For illustration only/);
    assert.match(productImage(p,'/asset.jpg'),/For illustration only/);
    assert.match(variantImage(p),/For illustration only/);
  } finally {
    if(before===undefined)delete globalThis.location;else globalThis.location=before;
  }
});
