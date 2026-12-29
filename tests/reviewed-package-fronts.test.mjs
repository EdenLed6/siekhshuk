import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import rows from '../dist/pack-card-data.mjs';
import {loadPackCards,packMatch} from '../dist/pack-cards.mjs';
import {productImage} from '../dist/catalog-images.mjs';

const credits=JSON.parse(readFileSync(new URL('../dist/assets/pack-cards/credits.json',import.meta.url)));
const packs=['7290017487557','7290107933155','8437005015180','7290115209174','7290115209198','7290110563462'];

test('alternative languages and zero-padded GTINs retain the reviewed front and provider',()=>{
  for(const [id,code,revision,domain] of [
    ['8437001615049','8437001615049','front_fr-10-39','openfoodfacts'],
    ['7290008644945','7290008644945','front_en-1-3','openfoodfacts'],
    ['5410126726947','5410126726947','front_de-9-14','openfoodfacts'],
    ['3574661501901','3574661501901','front_fr-2-8','openbeautyfacts'],
    ['829274007030','0829274007030','front_en-1-3','openpetfoodfacts'],
  ]){
    const p=rows[id];
    assert.equal(packMatch(p)?.code,code,id);
    assert.equal(p.revision,revision);
    assert.equal(credits[id].product,'https://world.'+domain+'.org/product/'+code);
    assert.equal(credits[id].revision,revision);
    assert.equal(packMatch({...p,size:'999 גרם'}),null);
    assert.equal(packMatch({...p,identityConflict:true}),null);
  }
  assert.notEqual(rows['8437001615049'].hash,rows['8437005015180'].hash);
  assert.match(credits['4009900536486'].changes,/rotation/i);
});

test('herbs, mixed leaves, blueberries, snacks and lactose-free milk retain distinct licensed fronts',()=>{
  const sources=new Set();
  for(const id of packs){
    const p=rows[id];
    assert.ok(p,id);
    assert.equal(packMatch(p)?.code,id);
    assert.equal(credits[id].hash,p.hash);
    assert.equal(credits[id].license,'https://creativecommons.org/licenses/by-sa/3.0/');
    assert.ok(credits[id].uploader);
    assert.ok(credits[id].sourceHash);
    assert.ok(productImage(p).includes('data-exact="'+id+'"'));
    const previous=globalThis.Image;
    try{
      let src;
      globalThis.Image=class {
        decode(){src=this.src;return Promise.resolve();}
      };
      loadPackCards({querySelectorAll:()=>[{dataset:{exact:id},isConnected:false}]});
      assert.equal(src,'/assets/pack-cards/'+credits[id].hash+'.webp');
    }finally{
      if(previous===undefined)delete globalThis.Image;
      else globalThis.Image=previous;
    }
    sources.add(credits[id].sourceHash);
  }
  assert.equal(sources.size,packs.length);
});

test('a different size, a blend, or a conflicting identity cannot inherit the photo',()=>{
  const small=rows['7290115209174'],large=rows['7290115209198'];
  assert.equal(small.size,'60 גרם');
  assert.equal(large.size,'80 גרם');
  assert.notEqual(large.hash,small.hash);
  assert.equal(packMatch({...small,size:large.size}),null);
  for(const id of packs){
    const p=rows[id];
    for(const patch of [{brand:'Other'},{choices:[small,large]},{brandConflict:true},{family:'mix'},{review:true},{name:p.name+' אחר'}]){
      assert.equal(packMatch({...p,...patch}),null);
    }
  }
});
