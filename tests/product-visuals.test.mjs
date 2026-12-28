import {test} from 'node:test';
import assert from 'node:assert/strict';
import {productImage} from '../dist/catalog-images.mjs';

test('separate milk variants, never carry a specific pack across a mixed family',()=>{
  const choices=['חלב נטול לקטוז 3%','חלב דל לקטוז 2%','חלב טרי 3%'].map(name=>({name}));
  assert.match(productImage(choices[0]),/data-visual="milk-free"/);
  assert.match(productImage(choices[1]),/data-visual="milk-low"/);
  assert.match(productImage(choices[2]),/data-visual="milk"/);
  assert.doesNotMatch(productImage({choices}),/data-visual=/);
  assert.match(productImage({choices:[choices[0],{...choices[0],id:'2'}]}),/data-visual="milk-free"/);
});
test('no fresh blueberry pack for flavored or processed products',()=>{
  assert.match(productImage({name:'אוכמניות בתפזורת',category:'פירות וירקות',size:'לפי ק״ג',kind:'weighed',unit:'kg'}),/data-visual="fresh-blueberry"/);
  assert.doesNotMatch(productImage({name:'אוכמניות 125 גרם'}),/data-visual="fresh-blueberry"/);
  for(const name of ['אוכמניות קפואות','אוכמניות מיובשות','אוכמניות בציפוי שוקולד','יוגורט אוכמניות']){
    assert.doesNotMatch(productImage({name}),/data-visual="fresh-blueberry"/,name);
  }
});

import ledger from '../docs/visual-rights.json' with {type:'json'};
import {validateVisuals} from '../scripts/visual-rights.mjs';
import {visualKeys} from '../dist/visual-library.mjs';
import {isPublicAsset} from '../scripts/public-assets.mjs';
import {loadVisuals} from '../dist/catalog-images.mjs';
import {readFileSync} from 'node:fs';

test('each public image must have a permitted source, exact digest and complete visible credit',()=>{
  const credits=validateVisuals(ledger);
  assert.equal(readFileSync('dist/assets/visuals/credits.txt','utf8').replaceAll('\r\n','\n'),credits);
  for(const key of visualKeys)assert.ok(isPublicAsset('/assets/visuals/'+key+'.webp'));
  for(const name of ['pending.webp','constructor.webp','milk.jpg','extra/milk.webp','hidden.json']){
    assert.equal(isPublicAsset('/assets/visuals/'+name),false);
  }
  for(const corrupt of [
    l=>l.assets.milk.sha256='0'.repeat(64),
    l=>l.sources['fresh-avocado'].license='CC0-1.0',
    l=>l.sources['fresh-apple'].source='https://invalid.example/',
    l=>delete l.assets['milk-low'],
    l=>l.sources['studio-1'].type='photo'
  ]){
    const changed=structuredClone(ledger);
    corrupt(changed);
    assert.throws(()=>validateVisuals(changed));
  }
});

test('failed decode leaves SVG in place, rejects unaudited keys, and permits a subsequent retry',async t=>{
  const seen=[],ready=[];
  const original=globalThis.Image;
  t.after(()=>{if(original===undefined)delete globalThis.Image;else globalThis.Image=original;});
  globalThis.Image=class{
    decode(){seen.push(this.src);return seen.length===1?Promise.reject(new Error('offline')):Promise.resolve();}
  };
  const nodes=['milk-low','https://bad.invalid/','../milk','milk-low'].map(visual=>({
    isConnected:true,dataset:{visual},style:{},classList:{add:key=>ready.push(key)}
  }));
  const container={querySelectorAll:()=>nodes};
  loadVisuals(container);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(ready,[]);
  loadVisuals(container);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(ready,['visual-loaded','visual-loaded']);
  assert.deepEqual(seen,Array(2).fill('/assets/visuals/milk-low.webp'));
});

test('single and grouped images have a shared frame and readable milk variant names',async()=>{
  assert.match(readFileSync('dist/catalog-images.css','utf8'),/:is\(\.product-art,\.variant-art\):has\(\.visual-loaded\)/);
  const {productLabel}=await import('../dist/locale.mjs');
  const before=globalThis.location;
  try{
    globalThis.location=new URL('https://example.invalid/');
    assert.equal(productLabel('חלב נטול לקטז2% 1ל תנובה'),'חלב נטול לקטוז 2% · 1 ליטר תנובה');
    globalThis.location=new URL('https://example.invalid/en/');
    assert.match(productLabel('חלב נטול לקטז2% 1ל תנובה'),/Lactose-free milk 2% 1 L Tnuva/i);
    assert.match(productLabel('חלב נטו.לקטוז מועשר2% 1ל'),/Lactose-free milk/i);
    assert.doesNotMatch(productLabel('חלב נטול אגוזי לוז'),/Lactose-free/i);
    assert.doesNotMatch(productLabel('חלב דל לקטוז 2%'),/Lactose-free/i);
  }finally{if(before===undefined)delete globalThis.location;else globalThis.location=before;}
});
