import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import rows from '../dist/pack-card-data.mjs';
import {creditHtml,loadPackCards,packMatch} from '../dist/pack-cards.mjs';
import {productImage} from '../dist/catalog-images.mjs';
import {validateCards} from '../scripts/verify-card-photos.mjs';

const credits=JSON.parse(readFileSync(new URL('../dist/assets/pack-cards/credits.json',import.meta.url)));
test('alternate panels stay pinned to the reviewed originals and listing sizes',()=>{
  const ids=['7290000474502','7290114310536','4750616001217','5000289925440','5411681014005'];
  for(const id of ids){
    const p=rows[id],r=credits[id];
    assert.ok(p&&r,id);
    assert.equal(packMatch(p),p);
    assert.equal(packMatch({...p,size:'different'}),null);
    assert.equal(r.code,id);
    assert.match(r.revision,/^original-[0-9]+-[0-9]+$/);
    assert.equal(r.selection,id==='4750616001217'?'collective':'community');
    assert.ok(creditHtml(p).includes(r.product));
  }
  const id=ids[0];
  const swapped={...credits,[id]:{...credits[id],sourceHash:credits[ids[1]].sourceHash}};
  assert.throws(()=>validateCards(rows,swapped),/Unreviewed original/);
  assert.match(credits['5411681014005'].changes,/Rotation/);
  const drained=rows['7290011587307'];
  assert.equal(drained.size,'200 גרם');
  assert.equal(packMatch({...drained,size:'400 גרם'}),null);
});

test('paired evidence stays with its exact front and unit count',()=>{
  const ids=['7290008752244','7290018893401','7290019153078','7290119380916','7290019790167',
    '7290120669697','7290120669895','037600297943','4823077647567','7290000120874'];
  for(const id of ids){
    const p=rows[id],r=credits[id];
    assert.ok(p&&r,id);
    assert.equal(packMatch(p),p);
    assert.equal(r.selection,'community');
    assert.equal(r.code.padStart(14,'0'),id.padStart(14,'0'));
    assert.equal(r.sourceHash.length,64);
    assert.ok(creditHtml(p).includes(r.product));
    assert.equal(packMatch({...p,name:p.name+' אחר'}),null);
    assert.equal(packMatch({...p,size:'different'}),null);
  }
  assert.equal(new Set(ids.map(id=>credits[id].sourceHash)).size,ids.length);
  const snakes=rows['7290120669697'],hearts=rows['7290120669895'];
  assert.notEqual(snakes.hash,hearts.hash);
  assert.equal(packMatch({...snakes,id:hearts.id}),null);
  assert.equal(packMatch({...rows['7290119380916'],name:'אקטימל תות 8*108ג'}),null);
  assert.equal(credits['7290000120874'].revision,'original-4-29');
  assert.match(credits['4823077647567'].changes,/rotation/i);
});

test('manual food fronts preserve producer and app credits, exact unit sizes and GTIN padding',()=>{
  for(const [id,selection,revision] of [
    ['8076809574631','producer','original-30-168'],
    ['8076809576352','producer','original-12-70'],
    ['7290006775894','contributor-org','original-3-21'],
    ['7610008056874','contributor-org','original-1-14'],
    ['712963004390','contributor-org','original-1-15']
  ]){
    const r=credits[id],p=rows[id];
    assert.equal(r.revision,revision);
    assert.equal(r.selection,selection);
    assert.equal(r.uploader,selection==='producer'?'org-barilla-france-sa':'org-app-foodbowel');
    assert.ok(creditHtml(p).includes('https://world.openfoodfacts.org/product/'+r.code));
    assert.equal(packMatch(p),p);
    assert.equal(packMatch({...p,size:'different'}),null);
  }
  assert.equal(credits['712963004390'].code,'0712963004390');
  const id='7290006775894';
  assert.throws(()=>validateCards(rows,{...credits,[id]:{...credits[id],selection:'producer'}}),/Organization uploader mismatch/);
  assert.throws(()=>validateCards(rows,{...credits,[id]:{...credits[id],sourceHash:credits['7610008056874'].sourceHash}}),/Unreviewed original/);
});

test('each beauty original needs a pinned provider, source file and digest',()=>{
  const id='3474636397891',r=credits[id];
  assert.equal(r.provider,'beauty');
  assert.match(r.source,/\/3\.400\.jpg$/);
  assert.match(creditHtml(rows[id]),/world\.openbeautyfacts\.org\/product\/3474636397891/);
  for(const change of [{source:r.source.replace('/3.400.jpg','/4.400.jpg')},{sourceHash:'0'.repeat(64)}]){
    assert.throws(()=>validateCards(rows,{...credits,[id]:{...r,...change}}),/Unreviewed original|400\.jpg/);
  }
  assert.throws(()=>validateCards({...rows,[id]:{...rows[id],provider:'petfood'}},
    {...credits,[id]:{...r,provider:'petfood',product:r.product.replace('beauty','petfood'),source:r.source.replace('beauty','petfood')}}),/Unreviewed original/);
  for(const key of [id,'3474636954766','8710447275313','8901138509231','9000100549837','8809598454644']){
    assert.equal(packMatch(rows[key]),rows[key]);
    assert.equal(packMatch({...rows[key],size:'other'}),null);
  }
});

test('reviewed originals stay bound to their exact listing, revision and digest',()=>{
  const id='7290110557478';
  assert.equal(credits['033617322616'].code,'0033617322616');
  assert.throws(()=>validateCards(rows,{...credits,[id]:{...credits[id],sourceHash:'1'.repeat(64)}}),/Unreviewed original/);
  const other='8076800195019',revision=credits[id].revision;
  assert.throws(()=>validateCards({...rows,[other]:{...rows[other],revision}},
    {...credits,[other]:{...credits[other],revision}}),/Unreviewed original/);
});

test('household variants retain distinct pictures and cannot switch their source',()=>{
  const id='7290116536262',a=rows[id],b=rows['7290116536279'];
  assert.equal(a.provider,'products');
  assert.notEqual(a.hash,b.hash);
  assert.equal(packMatch({...a,id:b.id}),null);
  assert.throws(()=>validateCards({...rows,[id]:{...a,provider:'food'}},
    {...credits,[id]:{...credits[id],provider:'food'}}),/openproductsfacts/);
});

test('a household front links only to its exact Open Products Facts record',()=>{
  const r={provider:'products',code:'8720181043093',uploader:'libra'};
  const html=creditHtml(r);
  assert.ok(html.includes('https://world.openproductsfacts.org/product/'+r.code));
  assert.ok(html.includes('Open Products Facts'));
  assert.ok(html.includes('CC BY-SA 3.0'));
  assert.ok(!creditHtml({...r,provider:'unknown'}).includes('world.unknown'));
});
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
