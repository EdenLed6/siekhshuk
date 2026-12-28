import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import rows from '../dist/pack-card-data.mjs';
import {loadPackCards,packMatch} from '../dist/pack-cards.mjs';
import {productImage} from '../dist/catalog-images.mjs';

const credits=JSON.parse(readFileSync(new URL('../dist/assets/pack-cards/credits.json',import.meta.url)));
const packs=['7290017487557','7290107933155','8437005015180','7290115209174','7290115209198','7290110563462'];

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
