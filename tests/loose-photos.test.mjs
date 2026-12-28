import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {classifyProduct} from '../dist/departments.mjs';
import {reviewedShelf} from '../dist/reviewed-shelves.mjs';
import {packMatch} from '../dist/pack-cards.mjs';
import {productImage} from '../dist/catalog-images.mjs';

const data=JSON.parse(readFileSync(new URL('../dist/data/produce.json',import.meta.url)));
test('five reviewed fronts remain specific to the exact item even for same-size blueberries',async()=>{
  const rows=(await import('../dist/pack-card-data.mjs')).default;
  const ids=["7290008644235","7290010051076","7290016334609","7754879000410","7800122000420"];
  const hashes=new Set();
  for(const id of ids){
    const p=rows[id];
    assert.ok(p,id);
    assert.equal(packMatch(p)?.id,id);
    assert.equal(p.code,id);
    assert.match(productImage(p),new RegExp('data-exact="'+id+'"'));
    hashes.add(p.hash);
    for(const patch of [{size:'999 גרם'},{brand:'Other'},{review:'missing'},{name:p.name+' שונה'}])
      assert.equal(packMatch({...p,...patch}),null);
  }
  assert.equal(hashes.size,ids.length);
  const choices=ids.slice(-2).map(id=>rows[id]);
  assert.doesNotMatch(productImage({choices}),/data-exact=/);
});

test('every reviewed loose variety loads a photo while netted oranges have no loose match',()=>{
  const loose=['orange','orange-juice','orange-organic','orange-blood','orange-navel','kumquat',
    'lemon','banana','avocado','apple','apple-pink','tomato','cucumber','carrot','potato','onion','onion-red','pear'];
  for(const key of [...loose,'orange-net','orange-juice-net']){
    const p=data.products.find(p=>p.id==='produce:'+key);
    assert.ok(p,key);
    const photo=packMatch(p);
    if(key.endsWith('-net')){
      assert.equal(photo,null);
      assert.doesNotMatch(productImage(p),/data-exact=|data-visual="fresh-/);
      continue;
    }
    const id=key==='orange-organic'?'produce:orange':p.id;
    assert.equal(photo?.id,id);
    assert.ok(productImage(p).includes('data-exact="'+id+'"'));
    assert.equal(packMatch({...p,packaged:true}),null);
    assert.equal(packMatch({...p,brand:'Other'}),null);
    assert.equal(packMatch({...p,name:p.name+' ארוז'}),null);
  }
});

test('the regular cucumber no longer uses a mini cultivar and the avocado shows a whole fruit and half',()=>{
  for(const [id,source] of [['produce:cucumber','Cucumber_1.jpg'],['produce:avocado','Avocado_Hass_-_single_and_halved.jpg']]){
    const photo=packMatch(data.products.find(p=>p.id===id));
    assert.equal(photo.revision,source);
    assert.equal(photo.license,'https://creativecommons.org/licenses/by-sa/4.0/');
  }
});

test('planting seeds and preserved beetroot are kept out of fresh cards by reviewed identity',()=>{
  for(const [id,name,size,path] of [
    ['7290116820606','טרגון(לענה דרקונית) יחיד','1 יחידות','cleaning/garden'],
    ['7290016634907','מיקס צנונית','1 יחידות','cleaning/garden'],
    ['4009309456453','סלק אדום אורגני','1 קילוגרם','pantry/preserves'],
  ]){
    const p={id,name,size,category:'מוצרים נוספים'};
    assert.equal(reviewedShelf(p),path);
    assert.equal(classifyProduct(p).id,path.split('/')[0]);
    assert.doesNotMatch(productImage(p),/data-art="(?:veg-|lettuce-)|data-visual="(?:fresh-|studio-beet)/);
    for(const patch of [{name:name+' שונה'},{brand:'Other'},{size:'200 גרם'},{kind:'weighed'},{id:'other'}])
      assert.equal(reviewedShelf({...p,...patch}),'');
  }
});
